from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from daftar_api.config import Settings, get_settings
from daftar_api.domain import AgentRole, EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.models import Plan, TeamBuild
from daftar_api.provider_accounts import default_policy, policy_for
from daftar_api.schemas import EventPayload


def provider_policy(
    settings: Settings | None = None,
    *,
    db: Session | None = None,
    workspace_id: uuid.UUID | None = None,
) -> dict[str, str]:
    if db is not None and workspace_id is not None:
        return policy_for(db, workspace_id, "ENGINEER")
    return default_policy(settings)


def require_provider_consent(
    provider_id: str, *, db: Session, workspace_id: uuid.UUID
) -> dict[str, str]:
    policy = provider_policy(db=db, workspace_id=workspace_id)
    if provider_id != policy["provider_id"]:
        raise ApiError(
            409,
            "BUILD_PROVIDER_CHANGED",
            "The selected provider changed; review the new source destination",
        )
    return policy


def configured(workspace_id: uuid.UUID) -> bool:
    settings = get_settings()
    return bool(
        settings.team_builds_enabled
        and settings.planning_provider in {"chatgpt", "claude_subscription", "workspace"}
        and settings.planning_workspace_id == workspace_id
    )


def build_event(
    db: Session,
    build: TeamBuild,
    kind: EventType,
    message: str,
    *,
    task_id: uuid.UUID | None = None,
) -> None:
    plan = db.get(Plan, build.plan_id)
    if plan:
        append_run_event(
            db,
            plan.run_id,
            kind,
            EventPayload(
                plan_id=plan.id,
                build_id=build.id,
                task_id=task_id,
                message=message,
                role=AgentRole.ENGINEER,
                provider_id=(build.provider_policy or {}).get("provider_id"),
                model=(build.provider_policy or {}).get("model"),
            ),
        )
