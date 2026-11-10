from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.events import append_run_event
from daftar_api.models import Plan, TeamBuild, TeamVerification
from daftar_api.schemas import EventPayload


def configured(workspace_id: uuid.UUID) -> bool:
    settings = get_settings()
    return bool(settings.team_execution_enabled and settings.planning_workspace_id == workspace_id)


def verification_event(
    db: Session, attempt: TeamVerification, kind: EventType, message: str
) -> None:
    build = db.get(TeamBuild, attempt.build_id)
    assert build is not None
    plan = db.get(Plan, build.plan_id)
    assert plan is not None
    append_run_event(
        db,
        plan.run_id,
        kind,
        EventPayload(
            plan_id=plan.id, build_id=build.id, verification_id=attempt.id, message=message
        ),
    )
