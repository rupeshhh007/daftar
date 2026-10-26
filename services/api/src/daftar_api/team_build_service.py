from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.events import append_run_event
from daftar_api.models import Plan, TeamBuild
from daftar_api.schemas import EventPayload


def configured(workspace_id: uuid.UUID) -> bool:
    settings = get_settings()
    return bool(
        settings.team_builds_enabled
        and settings.planning_provider == "chatgpt"
        and settings.planning_workspace_id == workspace_id
    )


def build_event(db: Session, build: TeamBuild, kind: EventType, message: str) -> None:
    plan = db.get(Plan, build.plan_id)
    if plan:
        append_run_event(
            db, plan.run_id, kind, EventPayload(plan_id=plan.id, build_id=build.id, message=message)
        )
