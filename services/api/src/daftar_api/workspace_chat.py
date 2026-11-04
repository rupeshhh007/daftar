"""Member-only shared chat. Messages are team data, never agent instructions."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Query, Response
from pydantic import StringConstraints
from sqlalchemy import case, select, tuple_
from sqlalchemy.dialects.postgresql import insert

from daftar_api.errors import ApiError
from daftar_api.models import AuthRateBucket, User, Workspace, WorkspaceMember, WorkspaceMessage
from daftar_api.schemas import ApiModel
from daftar_api.team_access import digest, require_member
from daftar_api.team_api import CurrentUser, DbSession

router = APIRouter(prefix="/api/v1", tags=["workspace-chat"])


class WorkspaceChatMessageRequest(ApiModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    idempotency_key: Annotated[str, StringConstraints(min_length=1, max_length=100)]


class WorkspaceChatMessageResponse(ApiModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    author_id: uuid.UUID
    author_email: str
    body: str
    created_at: datetime


class WorkspaceChatMessagePage(ApiModel):
    items: list[WorkspaceChatMessageResponse]
    older_than: uuid.UUID | None
    more_after: bool = False


def message_response(row: WorkspaceMessage, email: str) -> WorkspaceChatMessageResponse:
    return WorkspaceChatMessageResponse(
        id=row.id,
        workspace_id=row.workspace_id,
        author_id=row.author_id,
        author_email=email,
        body=row.body,
        created_at=row.created_at,
    )


@router.get("/workspaces/{workspace_id}/messages", response_model=WorkspaceChatMessagePage)
def messages(
    workspace_id: uuid.UUID,
    identity: CurrentUser,
    db: DbSession,
    response: Response,
    older_than: Annotated[uuid.UUID | None, Query()] = None,
    after: Annotated[uuid.UUID | None, Query()] = None,
) -> WorkspaceChatMessagePage:
    require_member(db, workspace_id, identity.user_id)
    if after and older_than:
        raise ApiError(422, "CHAT_CURSOR_INVALID", "Choose one message cursor")
    query = (
        select(WorkspaceMessage, User.email)
        .join(User, User.id == WorkspaceMessage.author_id)
        .where(WorkspaceMessage.workspace_id == workspace_id)
    )
    cursor_id = after or older_than
    if cursor_id:
        cursor = db.get(WorkspaceMessage, cursor_id)
        if cursor is None or cursor.workspace_id != workspace_id:
            raise ApiError(422, "CHAT_CURSOR_INVALID", "Message cursor is unavailable")
        position = tuple_(WorkspaceMessage.created_at, WorkspaceMessage.id)
        query = query.where(
            position > (cursor.created_at, cursor.id)
            if after
            else position < (cursor.created_at, cursor.id)
        )
    query = (
        query.order_by(WorkspaceMessage.created_at, WorkspaceMessage.id)
        if after
        else query.order_by(WorkspaceMessage.created_at.desc(), WorkspaceMessage.id.desc())
    )
    rows = db.execute(query.limit(51)).all()
    page = rows[:50]
    response.headers["Cache-Control"] = "no-store"
    return WorkspaceChatMessagePage(
        items=[message_response(row, email) for row, email in (page if after else reversed(page))],
        older_than=page[-1][0].id if not after and len(rows) > 50 else None,
        more_after=bool(after and len(rows) > 50),
    )


@router.post(
    "/workspaces/{workspace_id}/messages",
    response_model=WorkspaceChatMessageResponse,
    status_code=201,
)
def send_message(
    workspace_id: uuid.UUID,
    payload: WorkspaceChatMessageRequest,
    identity: CurrentUser,
    db: DbSession,
    response: Response,
) -> WorkspaceChatMessageResponse:
    require_member(db, workspace_id, identity.user_id)
    # Match membership writes so removal cannot race a new accepted message.
    db.scalar(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update())
    db.get(WorkspaceMember, (workspace_id, identity.user_id), populate_existing=True)
    require_member(db, workspace_id, identity.user_id)
    prior = db.scalar(
        select(WorkspaceMessage).where(
            WorkspaceMessage.workspace_id == workspace_id,
            WorkspaceMessage.author_id == identity.user_id,
            WorkspaceMessage.idempotency_key == payload.idempotency_key,
        )
    )
    response.headers["Cache-Control"] = "no-store"
    if prior:
        if prior.body != payload.body:
            raise ApiError(
                409, "CHAT_REQUEST_REUSED", "This message request already saved different text"
            )
        response.status_code = 200
        return message_response(prior, identity.email)
    now = datetime.now(UTC)
    bucket = insert(AuthRateBucket).values(
        key=digest(f"chat:{workspace_id}:{identity.user_id}"),
        attempts=1,
        expires_at=now + timedelta(minutes=1),
    )
    expired = AuthRateBucket.expires_at <= now
    count, expires = db.execute(
        bucket.on_conflict_do_update(
            index_elements=[AuthRateBucket.key],
            set_={
                "attempts": case((expired, 1), else_=AuthRateBucket.attempts + 1),
                "expires_at": case(
                    (expired, now + timedelta(minutes=1)), else_=AuthRateBucket.expires_at
                ),
            },
        ).returning(AuthRateBucket.attempts, AuthRateBucket.expires_at)
    ).one()
    if count > 60:
        raise ApiError(
            429,
            "CHAT_RATE_LIMITED",
            "Too many messages. Wait a moment.",
            retry_after=max(1, int((expires - now).total_seconds()) + 1),
        )
    row = WorkspaceMessage(
        workspace_id=workspace_id,
        author_id=identity.user_id,
        body=payload.body,
        idempotency_key=payload.idempotency_key,
    )
    db.add(row)
    db.commit()
    return message_response(row, identity.email)
