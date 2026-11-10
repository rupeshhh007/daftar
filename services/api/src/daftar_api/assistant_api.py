"""Private workspace assistant chats, backed by a durable inference queue."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter
from pydantic import Field, StringConstraints, field_serializer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.errors import ApiError
from daftar_api.github_api import project_access
from daftar_api.models import (
    AssistantConversation,
    AssistantMessage,
    BuildWorkerPresence,
    Workspace,
)
from daftar_api.provider_accounts import policy_for, validate_connection
from daftar_api.schemas import ApiModel
from daftar_api.team_access import require_member
from daftar_api.team_api import CurrentUser, DbSession

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/assistant", tags=["assistant"])
ACTIVE = {"QUEUED", "RUNNING"}


class AssistantStatus(ApiModel):
    configured: bool
    worker_online: bool
    provider: str = "chatgpt_plan"
    model: str | None = None


class AssistantConversationCreate(ApiModel):
    project_id: uuid.UUID | None = None
    idempotency_key: str = Field(min_length=8, max_length=100)


class AssistantConversationResponse(ApiModel):
    id: uuid.UUID
    project_id: uuid.UUID | None
    title: str
    created_at: datetime
    updated_at: datetime

    @field_serializer("created_at", "updated_at")
    def utc_date(self, value: datetime) -> str:
        return value.astimezone(UTC).isoformat()


class AssistantConversations(ApiModel):
    items: list[AssistantConversationResponse]


class AssistantMessageCreate(ApiModel):
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8000)]
    idempotency_key: str = Field(min_length=8, max_length=100)


class AssistantMessageResponse(ApiModel):
    id: uuid.UUID
    seq: int
    role: str
    state: str
    body: str
    mission_draft: str | None
    error_code: str | None
    created_at: datetime

    @field_serializer("created_at")
    def utc_date(self, value: datetime) -> str:
        return value.astimezone(UTC).isoformat()


class AssistantConversationDetail(AssistantConversationResponse):
    model: str
    messages: list[AssistantMessageResponse]


def chat_policy(db: Session, workspace_id: uuid.UUID) -> dict[str, str]:
    settings = get_settings()
    if not settings.team_builds_enabled or settings.planning_workspace_id != workspace_id:
        raise ApiError(
            409, "ASSISTANT_SETUP_REQUIRED", "Connect a ChatGPT account for this workspace"
        )
    selected = policy_for(db, workspace_id, "MANAGER")
    if selected["provider_id"] not in {"chatgpt_plan", "codex_chatgpt_plan"}:
        raise ApiError(
            409, "ASSISTANT_SETUP_REQUIRED", "Choose ChatGPT for the workspace assistant"
        )
    policy = {**selected, "provider_id": "chatgpt_plan"}
    validate_connection(db, workspace_id, policy)
    return policy


def conversation_access(
    db: Session,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    lock: bool = False,
) -> AssistantConversation:
    require_member(db, workspace_id, user_id)
    query = select(AssistantConversation).where(
        AssistantConversation.id == conversation_id,
        AssistantConversation.workspace_id == workspace_id,
        AssistantConversation.user_id == user_id,
    )
    row = db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise ApiError(404, "ASSISTANT_CHAT_NOT_FOUND", "Chat was not found")
    return row


def detail(db: Session, row: AssistantConversation) -> AssistantConversationDetail:
    messages = db.scalars(
        select(AssistantMessage)
        .where(AssistantMessage.conversation_id == row.id)
        .order_by(AssistantMessage.seq)
    ).all()
    return AssistantConversationDetail(
        **AssistantConversationResponse.model_validate(row).model_dump(),
        model=row.provider_policy["model"],
        messages=[AssistantMessageResponse.model_validate(m) for m in messages],
    )


@router.get("/status", response_model=AssistantStatus)
def status(workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> AssistantStatus:
    require_member(db, workspace_id, identity.user_id)
    try:
        policy = chat_policy(db, workspace_id)
    except ApiError as error:
        if error.status_code not in {409, 404}:
            raise
        return AssistantStatus(configured=False, worker_online=False)
    presence = db.get(BuildWorkerPresence, workspace_id)
    return AssistantStatus(
        configured=True,
        model=policy["model"],
        worker_online=bool(
            presence
            and presence.assistant_last_seen
            and presence.assistant_last_seen > datetime.now(UTC) - timedelta(seconds=20)
        ),
    )


@router.get("/conversations", response_model=AssistantConversations)
def list_chats(
    workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> AssistantConversations:
    require_member(db, workspace_id, identity.user_id)
    rows = db.scalars(
        select(AssistantConversation)
        .where(
            AssistantConversation.workspace_id == workspace_id,
            AssistantConversation.user_id == identity.user_id,
        )
        .order_by(AssistantConversation.updated_at.desc(), AssistantConversation.id.desc())
        .limit(100)
    )
    return AssistantConversations(
        items=[AssistantConversationResponse.model_validate(row) for row in rows]
    )


@router.post("/conversations", response_model=AssistantConversationDetail)
def create_chat(
    workspace_id: uuid.UUID,
    payload: AssistantConversationCreate,
    identity: CurrentUser,
    db: DbSession,
) -> AssistantConversationDetail:
    require_member(db, workspace_id, identity.user_id)
    db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
    require_member(db, workspace_id, identity.user_id)
    prior = db.scalar(
        select(AssistantConversation).where(
            AssistantConversation.workspace_id == workspace_id,
            AssistantConversation.user_id == identity.user_id,
            AssistantConversation.idempotency_key == payload.idempotency_key,
        )
    )
    if prior:
        if prior.project_id != payload.project_id:
            raise ApiError(
                409, "ASSISTANT_REQUEST_CONFLICT", "This request belongs to another project"
            )
        return detail(db, prior)
    if payload.project_id:
        project = project_access(db, payload.project_id, identity.user_id)
        if project.workspace_id != workspace_id:
            raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")
    recent = (
        db.scalar(
            select(func.count())
            .select_from(AssistantConversation)
            .where(
                AssistantConversation.workspace_id == workspace_id,
                AssistantConversation.user_id == identity.user_id,
                AssistantConversation.created_at > datetime.now(UTC) - timedelta(hours=1),
            )
        )
        or 0
    )
    if recent >= 30:
        raise ApiError(
            429, "ASSISTANT_RATE_LIMIT", "Too many new chats. Try again later", retry_after=60
        )
    row = AssistantConversation(
        workspace_id=workspace_id,
        user_id=identity.user_id,
        project_id=payload.project_id,
        provider_policy=chat_policy(db, workspace_id),
        idempotency_key=payload.idempotency_key,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return detail(db, row)


@router.get("/conversations/{conversation_id}", response_model=AssistantConversationDetail)
def get_chat(
    workspace_id: uuid.UUID, conversation_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> AssistantConversationDetail:
    return detail(db, conversation_access(db, workspace_id, conversation_id, identity.user_id))


@router.post(
    "/conversations/{conversation_id}/messages", response_model=AssistantConversationDetail
)
def send(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    payload: AssistantMessageCreate,
    identity: CurrentUser,
    db: DbSession,
) -> AssistantConversationDetail:
    require_member(db, workspace_id, identity.user_id)
    db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
    row = conversation_access(db, workspace_id, conversation_id, identity.user_id, lock=True)
    messages = db.scalars(
        select(AssistantMessage)
        .where(AssistantMessage.conversation_id == row.id)
        .order_by(AssistantMessage.seq)
    ).all()
    prior = next((m for m in messages if m.idempotency_key == payload.idempotency_key), None)
    if prior:
        if prior.body != payload.content:
            raise ApiError(
                409, "ASSISTANT_REQUEST_CONFLICT", "This request belongs to another message"
            )
        return detail(db, row)
    if any(m.state in ACTIVE for m in messages):
        raise ApiError(409, "ASSISTANT_REPLY_ACTIVE", "Wait for the current response or stop it")
    if len(messages) >= 100 or sum(len(m.body) for m in messages) + len(payload.content) > 48000:
        raise ApiError(409, "ASSISTANT_CONTEXT_LIMIT", "This chat is full. Start a new chat")
    availability = status(workspace_id, identity, db)
    if not availability.configured or not availability.worker_online:
        raise ApiError(503, "ASSISTANT_OFFLINE", "The workspace assistant is offline")
    validate_connection(db, workspace_id, row.provider_policy)
    recent = (
        db.scalar(
            select(func.count())
            .select_from(AssistantMessage)
            .join(AssistantConversation)
            .where(
                AssistantConversation.workspace_id == workspace_id,
                AssistantConversation.user_id == identity.user_id,
                AssistantMessage.role == "user",
                AssistantMessage.created_at > datetime.now(UTC) - timedelta(hours=1),
            )
        )
        or 0
    )
    queued = (
        db.scalar(
            select(func.count())
            .select_from(AssistantMessage)
            .join(AssistantConversation)
            .where(
                AssistantConversation.workspace_id == workspace_id,
                AssistantMessage.state.in_(ACTIVE),
            )
        )
        or 0
    )
    if recent >= 30 or queued >= 4:
        raise ApiError(
            429,
            "ASSISTANT_RATE_LIMIT",
            "Assistant request limit reached. Try again later",
            retry_after=60,
        )
    seq = messages[-1].seq + 1 if messages else 1
    db.add_all(
        [
            AssistantMessage(
                conversation_id=row.id,
                seq=seq,
                role="user",
                state="COMPLETED",
                body=payload.content,
                idempotency_key=payload.idempotency_key,
            ),
            AssistantMessage(conversation_id=row.id, seq=seq + 1, role="assistant", state="QUEUED"),
        ]
    )
    if not messages:
        row.title = " ".join(payload.content.split())[:100]
    row.updated_at = datetime.now(UTC)
    db.commit()
    return detail(db, row)


@router.post(
    "/conversations/{conversation_id}/messages/{message_id}/cancel",
    response_model=AssistantConversationDetail,
)
def cancel(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    identity: CurrentUser,
    db: DbSession,
) -> AssistantConversationDetail:
    row = conversation_access(db, workspace_id, conversation_id, identity.user_id, lock=True)
    message = db.scalar(
        select(AssistantMessage)
        .where(AssistantMessage.id == message_id, AssistantMessage.conversation_id == row.id)
        .with_for_update()
    )
    if message is None:
        raise ApiError(404, "ASSISTANT_MESSAGE_NOT_FOUND", "Message was not found")
    if message.state in ACTIVE:
        message.state, message.lease_token, message.lease_until = "CANCELLED", None, None
    db.commit()
    return detail(db, row)
