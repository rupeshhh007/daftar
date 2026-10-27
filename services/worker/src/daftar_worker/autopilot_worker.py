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
from daftar_api.db import SessionLocal
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.models import MissionAutopilot, Project, ProjectRepository, TeamVerification
from daftar_api.team_access import require_member
from daftar_api.verification_service import verification_event
from sqlalchemy import select


class AutopilotCoordinator:
    def __init__(self, workspace_id: uuid.UUID) -> None:
        self.workspace_id = workspace_id

    def tick(self) -> None:
        with SessionLocal() as db:
            identities = db.scalars(
                select(MissionAutopilot.id)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id,
                    MissionAutopilot.state.in_(ACTIVE),
                )
                .order_by(MissionAutopilot.created_at)
                .limit(100)
            ).all()
        for identity in identities:
            self.advance(identity)

    def advance(self, identity: uuid.UUID) -> None:
        with SessionLocal() as db, db.begin():
            row = db.get(MissionAutopilot, identity)
            if row is None or row.state not in ACTIVE:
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
            uncovered = sum(
                criterion.get("status") == "NOT_ADDRESSED"
                for task in build.task_results
                for criterion in task.get("criteria", [])
            )
            can_repair = (check.state == "PASSED" and uncovered > 0) or (
                check.state == "FAILED" and check.error_code == "EXECUTION_CHECK_FAILED"
            )
            if can_repair and len(children) < row.max_attempts:
                queue_build(db, row, build, build.repository_id, build.repository_name)
            elif check.state == "PASSED":
                transition(
                    db,
                    row,
                    "NEEDS_INPUT" if uncovered else "REVIEW",
                    f"Checks passed; {uncovered} criteria unaddressed in {len(children)} "
                    + ("attempt" if len(children) == 1 else "attempts")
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
