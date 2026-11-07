from __future__ import annotations

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import select

from daftar_api.config import get_settings
from daftar_api.errors import ApiError
from daftar_api.models import AgentProviderAssignment, Workspace
from daftar_api.provider_accounts import (
    AgentProviderResponse,
    AssignProvider,
    ProviderChoice,
    ProviderRole,
    ProviderSettingsResponse,
    account_catalog,
    default_policy,
)
from daftar_api.team_access import require_member
from daftar_api.team_api import CurrentUser, DbSession

router = APIRouter(prefix="/api/v1", tags=["providers"])


def settings_response(
    db: DbSession, workspace_id: uuid.UUID, user_id: uuid.UUID
) -> ProviderSettingsResponse:
    rows = {
        row.role: row
        for row in db.scalars(
            select(AgentProviderAssignment).where(
                AgentProviderAssignment.workspace_id == workspace_id,
            )
        )
    }
    agents = []
    for role in ("MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"):
        row = rows.get(role)
        try:
            policy = (
                row.provider_policy
                if row
                else (
                    default_policy()
                    if get_settings().planning_workspace_id == workspace_id
                    else None
                )
            )
        except ApiError:
            policy = None
        agents.append(
            AgentProviderResponse(
                role=role,
                revision=row.revision if row else 0,
                selection=ProviderChoice.model_validate(policy) if policy else None,
            )
        )
    return ProviderSettingsResponse(
        accounts=account_catalog(db, workspace_id, user_id),
        agents=agents,
        hosted_connection_available=get_settings().runtime_credential_backend
        == "encrypted_database"
        and get_settings().runtime_provider_token_key is not None,
    )


@router.get("/workspaces/{workspace_id}/agent-providers", response_model=ProviderSettingsResponse)
def get_providers(
    workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession, response: Response
) -> ProviderSettingsResponse:
    require_member(db, workspace_id, identity.user_id, owner=True)
    response.headers["Cache-Control"] = "no-store"
    return settings_response(db, workspace_id, identity.user_id)


@router.put(
    "/workspaces/{workspace_id}/agent-providers/{role}", response_model=ProviderSettingsResponse
)
def assign_provider(
    workspace_id: uuid.UUID,
    role: ProviderRole,
    payload: AssignProvider,
    identity: CurrentUser,
    db: DbSession,
) -> ProviderSettingsResponse:
    require_member(db, workspace_id, identity.user_id, owner=True)
    if payload.provider_id == "codex_chatgpt_plan" and role != "ENGINEER":
        raise ApiError(422, "PROVIDER_ROLE_UNSUPPORTED", "Codex is available for engineering")
    db.scalar(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update())
    if not any(
        account.policy() == payload.policy()
        for account in account_catalog(db, workspace_id, identity.user_id)
    ):
        raise ApiError(404, "PROVIDER_ACCOUNT_UNAVAILABLE", "Choose one of your verified accounts")
    row = db.get(AgentProviderAssignment, (workspace_id, role))
    revision = row.revision if row else 0
    if payload.expected_revision != revision:
        if (
            row
            and payload.expected_revision == revision - 1
            and row.provider_policy == payload.policy()
        ):
            return settings_response(db, workspace_id, identity.user_id)
        raise ApiError(
            409, "PROVIDER_ASSIGNMENT_CHANGED", "Agent settings changed; refresh before saving"
        )
    if row is None:
        row = AgentProviderAssignment(workspace_id=workspace_id, role=role)
        db.add(row)
    row.provider_policy, row.updated_by, row.revision = (
        payload.policy(),
        identity.user_id,
        revision + 1,
    )
    db.commit()
    return settings_response(db, workspace_id, identity.user_id)
