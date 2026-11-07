"""Advance durable mission state; model and sandbox work stay in their existing queues."""

from __future__ import annotations

import hashlib
import uuid

from daftar_api.autopilot_service import (
    ACTIVE,
    attempts,
    latest_check,
    queue_build,
    stop_children,
    transition,
)
from daftar_api.build_context import approved_build_context
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.models import (
    BuildAgentReview,
    MissionAutopilot,
    Plan,
    Project,
    ProjectRepository,
    TaskCriterionReview,
    TeamVerification,
)
from daftar_api.task_progress import task_progress
from daftar_api.team_access import require_member
from daftar_api.verification_service import verification_event
from sqlalchemy import select


class AutopilotCoordinator:
    def __init__(self, workspace_id: uuid.UUID) -> None:
        self.workspace_id = workspace_id
        self.execution_backend = get_settings().execution_backend

    def tick(self) -> None:
        with SessionLocal() as db:
            identities = db.scalars(
                select(MissionAutopilot.id)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id,
                    MissionAutopilot.state.in_(ACTIVE),
                    MissionAutopilot.execution_backend == self.execution_backend,
                )
                .order_by(MissionAutopilot.created_at)
                .limit(100)
            ).all()
        for identity in identities:
            self.advance(identity)

    def advance(self, identity: uuid.UUID) -> None:
        with SessionLocal() as db, db.begin():
            row = db.get(MissionAutopilot, identity)
            if (
                row is None
                or row.state not in ACTIVE
                or row.execution_backend != self.execution_backend
            ):
                return
            project = db.scalar(
                select(Project)
                .where(Project.id == row.project_id)
                .with_for_update(skip_locked=True)
            )
            if project is None or project.workspace_id != self.workspace_id:
                return
            db.refresh(row)
            if row.state not in ACTIVE:
                return
            children = attempts(db, row.id)
            if not children:
                transition(
                    db, row, "FAILED", "Mission attempt has no source job; start a new attempt"
                )
                return
            build = children[-1]
            try:
                require_member(db, project.workspace_id, row.requested_by, owner=True)
                approved_build_context(db, row.plan_id, "Continue the approved mission")
                link = db.get(ProjectRepository, project.id)
                if link is None or (link.repository_id, link.full_name) != (
                    build.repository_id,
                    build.repository_name,
                ):
                    raise ApiError(409, "REPOSITORY_CHANGED", "The project repository changed")
            except ApiError as error:
                stop_children(db, row)
                transition(db, row, "NEEDS_INPUT", error.message)
                return
            if row.state == "BUILDING":
                if build.state in {"QUEUED", "GENERATING"}:
                    return
                if build.state != "REVIEW":
                    transition(
                        db,
                        row,
                        "NEEDS_INPUT",
                        build.error_message
                        or "Source generation stopped; no automatic replay was attempted",
                    )
                    return
                check = latest_check(db, build.id)
                if check is None:
                    check = TeamVerification(
                        build_id=build.id,
                        requested_by=row.requested_by,
                        idempotency_key=f"autopilot-{row.id}-{build.autopilot_iteration}",
                        state="QUEUED",
                        phase="Queued by mission worker",
                        patch_digest=hashlib.sha256(build.patch.encode()).hexdigest(),
                        source_transfer_consented_at=row.consented_at,
                        execution_backend=row.execution_backend,
                    )
                    db.add(check)
                    db.flush()
                    verification_event(
                        db,
                        check,
                        EventType.VERIFICATION_QUEUED,
                        "Autopilot queued isolated checks under the owner's recorded consent.",
                    )
                transition(
                    db, row, "CHECKING", f"Checking attempt {len(children)} of {row.max_attempts}"
                )
                return
            check = latest_check(db, build.id)
            if check is None:
                transition(db, row, "FAILED", "The isolated check record is unavailable")
                return
            if check.state in {"QUEUED", "RUNNING"}:
                return
            if check.state == "PASSED":
                review = db.scalar(
                    select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id)
                )
                if review is None:
                    if not row.provider_policy:
                        transition(
                            db, row, "NEEDS_INPUT", "Choose a provider for independent review"
                        )
                        return
                    db.add(
                        BuildAgentReview(
                            build_id=build.id,
                            verification_id=check.id,
                            patch_digest=check.patch_digest,
                            provider_policy=dict(row.reviewer_policy or row.provider_policy),
                        )
                    )
                    transition(db, row, "CHECKING", "Independent review queued")
                    return
                if review.state in {"QUEUED", "RUNNING"}:
                    return
                if review.state != "COMPLETED" or not review.assessment:
                    transition(
                        db, row, "NEEDS_INPUT", review.error_message or "Independent review stopped"
                    )
                    return
                verdict = review.assessment["verdict"]
                if verdict == "REQUEST_CHANGES" and len(children) < row.max_attempts:
                    queue_build(db, row, build, build.repository_id, build.repository_name)
                    return
                if verdict != "PASS":
                    transition(
                        db,
                        row,
                        "NEEDS_INPUT",
                        "Independent review requested changes"
                        if verdict == "REQUEST_CHANGES"
                        else "Independent review needs input",
                    )
                    return
            plan = db.get(Plan, row.plan_id)
            assert plan is not None
            if check.state == "PASSED" and db.scalar(
                select(TaskCriterionReview.build_id)
                .where(
                    TaskCriterionReview.build_id == build.id,
                    TaskCriterionReview.verified.is_(False),
                )
                .limit(1)
            ):
                transition(
                    db,
                    row,
                    "NEEDS_INPUT",
                    "Owner reopened task criteria; repair the retained patch",
                )
                return
            expected = {
                str(task.id): set(range(len(task.acceptance_criteria))) for task in plan.tasks
            }
            actual = {
                str(task.get("task_id")): [item.get("index") for item in task.get("criteria", [])]
                for task in build.task_results
            }
            if check.state == "PASSED" and (
                len(actual) != len(build.task_results)
                or set(actual) != set(expected)
                or any(
                    len(indices) != len(expected[key]) or set(indices) != expected[key]
                    for key, indices in actual.items()
                )
            ):
                transition(
                    db, row, "NEEDS_INPUT", "Task coverage is incomplete; review the retained patch"
                )
                return
            accepted = set()
            if check.state == "PASSED":
                progress = task_progress(db, plan)
                accepted = {
                    (str(task.task_id), item.index)
                    for task in progress.tasks
                    for item in task.criteria
                    if item.status in {"VERIFIED", "REVIEWED"}
                }
            outstanding = [
                criterion
                for task in build.task_results
                for criterion in task.get("criteria", [])
                if criterion.get("status") == "NOT_ADDRESSED"
                and (str(task.get("task_id")), criterion.get("index")) not in accepted
            ]
            uncovered = len(outstanding)
            code_blockers = sum(criterion.get("blocker") == "CODE" for criterion in outstanding)
            can_repair = (check.state == "PASSED" and code_blockers > 0) or (
                check.state == "FAILED"
                and check.error_code in {"EXECUTION_CHECK_FAILED", "BROWSER_INTERACTION_FAILED"}
            )
            if can_repair and len(children) < row.max_attempts:
                queue_build(db, row, build, build.repository_id, build.repository_name)
            elif check.state == "PASSED":
                counts = {
                    name: sum(item.get("blocker") == kind for item in outstanding)
                    for name, kind in (
                        ("code", "CODE"),
                        ("human", "HUMAN"),
                        ("external", "EXTERNAL"),
                        ("evidence", "EVIDENCE"),
                        ("unclassified", None),
                    )
                }
                breakdown = ", ".join(f"{name} {count}" for name, count in counts.items() if count)
                transition(
                    db,
                    row,
                    "NEEDS_INPUT" if uncovered else "REVIEW",
                    f"Checks passed; {uncovered} criteria unaddressed ({breakdown})"
                    if uncovered
                    else "Checks passed; ready for human and browser acceptance review",
                )
            else:
                transition(
                    db,
                    row,
                    "NEEDS_INPUT",
                    check.error_message or "Checks stopped; no command was replayed automatically",
                )
