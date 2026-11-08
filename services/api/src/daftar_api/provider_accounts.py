"""Non-secret account metadata and workspace role assignments; credentials stay native."""

from __future__ import annotations

import shutil
import uuid
from datetime import UTC, datetime
from typing import Literal

from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.config import Settings, get_settings
from daftar_api.errors import ApiError
from daftar_api.models import (
    AgentProviderAssignment,
    ProviderConnection,
    RuntimeAccount,
    WorkspaceMember,
)
from daftar_api.schemas import ApiModel

ProviderRole = Literal["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"]


class ProviderChoice(ApiModel):
    account_id: uuid.UUID
    provider_id: Literal[
        "chatgpt_plan", "codex_chatgpt_plan", "gemini_subscription", "claude_subscription"
    ]
    model: str = Field(min_length=1, max_length=200)

    def policy(self) -> dict[str, str]:
        return {
            "account_id": str(self.account_id),
            "provider_id": self.provider_id,
            "model": self.model,
        }


class ProviderAccountResponse(ProviderChoice):
    managed: bool = False
    label: str
    verified_at: datetime | None = None


class AgentProviderResponse(ApiModel):
    role: ProviderRole
    revision: int
    selection: ProviderChoice | None


class ProviderSettingsResponse(ApiModel):
    hosted_connection_available: bool = False
    accounts: list[ProviderAccountResponse]
    agents: list[AgentProviderResponse]


class AssignProvider(ProviderChoice):
    expected_revision: int = Field(ge=0)


def default_policy(settings: Settings | None = None) -> dict[str, str]:
    settings = settings or get_settings()
    if settings.planning_provider not in {"chatgpt", "claude_subscription"}:
        raise ApiError(409, "BUILD_SETUP_REQUIRED", "Configure a subscription provider")
    if not settings.planning_account_id or not settings.planning_model:
        raise ApiError(409, "BUILD_SETUP_REQUIRED", "Select an account and model")
    return {
        "provider_id": "chatgpt_plan"
        if settings.planning_provider == "chatgpt"
        else settings.planning_provider,
        "account_id": str(settings.planning_account_id),
        "model": settings.planning_model,
    }


def policy_for(db: Session, workspace_id: uuid.UUID, role: ProviderRole) -> dict[str, str]:
    row = db.get(AgentProviderAssignment, (workspace_id, role))
    if row is None and get_settings().planning_provider == "workspace":
        raise ApiError(
            409,
            "AGENT_SETUP_REQUIRED",
            f"Choose an account for {role.replace('_', ' ').title()} in Team → Connections",
        )
    policy = dict(row.provider_policy) if row else default_policy()
    validate_connection(db, workspace_id, policy)
    return policy


def validate_connection(db: Session, workspace_id: uuid.UUID, policy: dict[str, str]) -> None:
    if policy["provider_id"] == "gemini_subscription":
        raise ApiError(409, "PROVIDER_DEFERRED", "Google integration is deferred")
    if policy["provider_id"] in {"chatgpt_plan", "codex_chatgpt_plan"}:
        connection = db.get(ProviderConnection, uuid.UUID(policy["account_id"]))
        if connection is not None:
            if (
                connection.workspace_id != workspace_id
                or connection.state != "CONNECTED"
                or connection.provider_id != "chatgpt_plan"
                or db.scalar(
                    select(WorkspaceMember.user_id).where(
                        WorkspaceMember.workspace_id == workspace_id,
                        WorkspaceMember.user_id == connection.owner_id,
                        WorkspaceMember.role == "owner",
                    )
                )
                is None
            ):
                raise ApiError(
                    409,
                    "PROVIDER_DISCONNECTED",
                    "Reconnect the selected account for this workspace",
                )
        elif get_settings().planning_workspace_id != workspace_id:
            raise ApiError(409, "PROVIDER_DISCONNECTED", "Connect an account for this workspace")
        # Legacy operator connections are scoped to the configured workspace.
        # Approved runs keep their pinned account when the future default changes.
        # OAuth checks current authorization and refresh at the moment of inference.
        return
    connection = db.get(ProviderConnection, uuid.UUID(policy["account_id"]))
    if connection is None or (
        connection.workspace_id != workspace_id
        or connection.state != "CONNECTED"
        or connection.provider_id != policy["provider_id"]
        or connection.model != policy["model"]
        or db.scalar(
            select(WorkspaceMember.user_id).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.user_id == connection.owner_id,
                WorkspaceMember.role == "owner",
            )
        )
        is None
    ):
        raise ApiError(409, "PROVIDER_DISCONNECTED", "Reconnect the selected subscription account")


def account_catalog(
    db: Session, workspace_id: uuid.UUID, user_id: uuid.UUID
) -> list[ProviderAccountResponse]:
    settings = get_settings()
    result = []
    if settings.planning_workspace_id == workspace_id and settings.planning_provider == "chatgpt":
        account = (
            db.get(RuntimeAccount, settings.planning_account_id)
            if settings.planning_account_id
            else None
        )
        if account and account.state == "CONNECTED" and settings.planning_model:
            result.append(
                ProviderAccountResponse(
                    account_id=account.id,
                    provider_id="chatgpt_plan",
                    model=settings.planning_model,
                    label=f"ChatGPT · {account.display_name}"
                    if account.display_name
                    else "ChatGPT",
                    verified_at=None,
                )
            )
            if shutil.which(settings.runtime_codex_binary):
                result.append(
                    result[-1].model_copy(
                        update={
                            "provider_id": "codex_chatgpt_plan",
                            "label": "Codex",
                        }
                    )
                )
    for row in db.scalars(
        select(ProviderConnection)
        .where(
            ProviderConnection.workspace_id == workspace_id,
            ProviderConnection.owner_id == user_id,
            ProviderConnection.state == "CONNECTED",
            ProviderConnection.provider_id != "gemini_subscription",
        )
        .order_by(ProviderConnection.created_at)
        .limit(100)
    ):
        if row.provider_id == "chatgpt_plan":
            account = db.get(RuntimeAccount, row.id)
            if account is None or account.state != "CONNECTED":
                continue
        choice = ProviderAccountResponse(
            account_id=row.id,
            provider_id=row.provider_id,
            model=row.model,
            label=row.label,
            verified_at=row.verified_at,
            managed=row.provider_id == "chatgpt_plan",
        )
        if not any(item.policy() == choice.policy() for item in result):
            result.append(choice)
        if row.provider_id == "chatgpt_plan" and shutil.which(settings.runtime_codex_binary):
            codex = choice.model_copy(
                update={"provider_id": "codex_chatgpt_plan", "label": "Codex"}
            )
            if not any(item.policy() == codex.policy() for item in result):
                result.append(codex)
    return result


def planning_policies(db: Session, workspace_id: uuid.UUID) -> dict[str, dict[str, str]] | None:
    settings = get_settings()
    workspace_mode = settings.planning_provider == "workspace"
    if not workspace_mode and (
        settings.planning_workspace_id != workspace_id
        or settings.planning_provider not in {"chatgpt", "claude_subscription"}
    ):
        return None
    roles: tuple[ProviderRole, ...] = ("MANAGER", "PRODUCT_MANAGER")
    policies: dict[str, dict[str, str]] = {
        role: policy_for(db, workspace_id, role) for role in roles
    }
    if workspace_mode and any(p["provider_id"] != "chatgpt_plan" for p in policies.values()):
        raise ApiError(
            409, "PROVIDER_ROLE_UNSUPPORTED", "Hosted planning requires ChatGPT accounts"
        )
    return policies


def register_native_account(
    db: Session,
    workspace_id: uuid.UUID,
    account_id: uuid.UUID,
    provider_id: str,
    model: str,
    *,
    owner_id: uuid.UUID | None = None,
) -> None:
    """Called only by the local operator after a successful native inference check."""
    if provider_id != "claude_subscription":
        raise ApiError(409, "PROVIDER_DEFERRED", "This subscription integration is unavailable")
    owners = list(
        db.scalars(
            select(WorkspaceMember.user_id).where(
                WorkspaceMember.workspace_id == workspace_id,
                WorkspaceMember.role == "owner",
            )
        )
    )
    if owner_id is None:
        if len(owners) != 1:
            raise ApiError(409, "PROVIDER_OWNER_REQUIRED", "Choose the account owner explicitly")
        owner_id = owners[0]
    if owner_id not in owners:
        raise ApiError(403, "OWNER_REQUIRED", "The account owner must own this workspace")
    row = db.get(ProviderConnection, account_id)
    if row and (
        row.workspace_id != workspace_id
        or row.owner_id != owner_id
        or row.provider_id != provider_id
    ):
        raise ApiError(
            409, "PROVIDER_ACCOUNT_CONFLICT", "This account belongs to another connection"
        )
    if row is None:
        row = ProviderConnection(
            id=account_id, workspace_id=workspace_id, owner_id=owner_id, provider_id=provider_id
        )
        db.add(row)
    row.label = "Claude"
    row.model, row.state, row.verified_at = model, "CONNECTED", datetime.now(UTC)
