from __future__ import annotations

import uuid
from copy import deepcopy
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.domain import EventType
from daftar_api.events import append_run_event
from daftar_api.models import BuildAgentReview, MissionAutopilot, Plan, TeamBuild, TeamVerification
from daftar_api.schemas import EventPayload
from daftar_api.task_execution import stop_task_executions
from daftar_api.team_build_service import build_event
from daftar_api.verification_service import verification_event

ACTIVE = {"BUILDING", "CHECKING"}


def active_autopilot(db: Session, project_id: uuid.UUID) -> MissionAutopilot | None:
    return db.scalar(
        select(MissionAutopilot).where(
            MissionAutopilot.project_id == project_id,
            MissionAutopilot.state.in_(ACTIVE),
        )
    )


def attempts(db: Session, identity: uuid.UUID) -> list[TeamBuild]:
    return list(
        db.scalars(
            select(TeamBuild)
            .where(TeamBuild.autopilot_id == identity)
            .order_by(TeamBuild.autopilot_iteration)
        ).all()
    )


def latest_check(db: Session, build_id: uuid.UUID) -> TeamVerification | None:
    return db.scalar(
        select(TeamVerification)
        .where(TeamVerification.build_id == build_id)
        .order_by(TeamVerification.created_at.desc(), TeamVerification.id.desc())
        .limit(1)
    )


def transition(db: Session, row: MissionAutopilot, state: str, phase: str) -> None:
    row.state, row.phase = state, phase
    plan = db.get(Plan, row.plan_id)
    assert plan is not None
    append_run_event(
        db,
        plan.run_id,
        EventType.AUTOPILOT_UPDATED,
        EventPayload(
            plan_id=plan.id,
            autopilot_id=row.id,
            message=phase,
        ),
    )


def queue_build(
    db: Session,
    row: MissionAutopilot,
    parent: TeamBuild | None,
    repository_id: int,
    repository_name: str,
    *,
    reuse: bool = False,
) -> TeamBuild:
    iteration = len(attempts(db, row.id)) + 1
    build = TeamBuild(
        project_id=row.project_id,
        plan_id=row.plan_id,
        requested_by=row.requested_by,
        idempotency_key=f"autopilot-{row.id}-{iteration}",
        state="QUEUED",
        parallel_tasks=row.parallel_tasks,
        provider_policy=deepcopy(
            parent.provider_policy if reuse and parent else row.provider_policy
        ),
        repository_id=repository_id,
        repository_name=repository_name,
        parent_build_id=parent.id if parent else None,
        autopilot_id=row.id,
        autopilot_iteration=iteration,
        created_at=datetime.now(UTC),
    )
    db.add(build)
    if reuse and parent:
        build.state = "REVIEW"
        build.base_commit, build.patch, build.summary = (
            parent.base_commit,
            parent.patch,
            parent.summary,
        )
        build.changes, build.task_results = deepcopy(parent.changes), deepcopy(parent.task_results)
        build.source_inspections = deepcopy(parent.source_inspections)
    db.flush()
    build_event(
        db,
        build,
        EventType.BUILD_READY if reuse and parent else EventType.BUILD_QUEUED,
        "Autopilot reused the retained patch for fresh isolated checks; no generation requested."
        if reuse and parent
        else f"Autopilot queued source attempt {iteration} of {row.max_attempts}.",
    )
    transition(
        db,
        row,
        "BUILDING",
        "Preparing the retained patch for checks"
        if reuse and parent
        else f"Generating attempt {iteration} of {row.max_attempts}",
    )
    return build


def stop_children(db: Session, row: MissionAutopilot) -> None:
    for child in attempts(db, row.id):
        reviews = db.scalars(
            select(BuildAgentReview)
            .where(
                BuildAgentReview.build_id == child.id,
                BuildAgentReview.state.in_(["QUEUED", "RUNNING"]),
            )
            .with_for_update()
        ).all()
        for review in reviews:
            review.state, review.lease_token, review.lease_until = "CANCELLED", None, None

        # Child workers lock their row when committing; fences prevent late results.
        build = db.scalar(
            select(TeamBuild)
            .where(TeamBuild.id == child.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        assert build is not None
        if build.state in {"QUEUED", "GENERATING"}:
            build.state, build.lease_token, build.lease_until = "CANCELLED", None, None
            stop_task_executions(db, build.id)
            build_event(
                db, build, EventType.BUILD_CANCELLED, "Autopilot stopped this source attempt."
            )
        check = latest_check(db, build.id)
        if check:
            check = db.scalar(
                select(TeamVerification)
                .where(TeamVerification.id == check.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
            assert check is not None
            if check.state in {"QUEUED", "RUNNING"}:
                check.state, check.phase = "CANCELLED", "Cancelled"
                check.lease_token, check.lease_until = None, None
                verification_event(
                    db,
                    check,
                    EventType.VERIFICATION_CANCELLED,
                    "Autopilot stopped isolated checks.",
                )
