from __future__ import annotations

import asyncio
import json
import shutil
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from daftar_api.chat_runtime import chat_runtime, create_message_pair
from daftar_api.codex_runtime import append_coding_event, coding_runtime
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal, get_db
from daftar_api.domain import (
    CodingEventType,
    CodingSessionState,
    RuntimeAccountState,
    ToolApprovalState,
)
from daftar_api.errors import ApiError
from daftar_api.models import (
    ChatConversation,
    CodingEvent,
    CodingSession,
    RepositoryRegistration,
    RuntimeAccount,
    ToolApproval,
    UsageRecord,
)
from daftar_api.oauth import REQUIRED_SCOPE, oauth_manager
from daftar_api.repositories import register_repository
from daftar_api.runtime_schemas import (
    AuthCallbackResponse,
    AuthStartRequest,
    AuthStartResponse,
    CapabilityItem,
    ChatAcceptedResponse,
    ChatSendRequest,
    CodingEventResponse,
    CodingSessionCreate,
    CodingSessionResponse,
    ConnectionStatusResponse,
    ConversationCreate,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationRename,
    ConversationResponse,
    LocalSessionResponse,
    ModelChoice,
    ModelListResponse,
    RepositoryCreate,
    RepositoryListResponse,
    RepositoryResponse,
    RuntimeAccountResponse,
    RuntimeCapabilitiesResponse,
    ToolApprovalDecision,
    ToolApprovalResponse,
    UsageListResponse,
    UsageRecordResponse,
)
from daftar_api.runtime_security import (
    RUNTIME_COOKIE,
    LocalSession,
    local_sessions,
    require_runtime_read_session,
    require_runtime_session,
    require_trusted_origin,
)

router = APIRouter(prefix="/api/v1/runtime", tags=["subscription-runtime"])
DbSession = Annotated[Session, Depends(get_db)]
WriteSession = Annotated[LocalSession, Depends(require_runtime_session)]
ReadSession = Annotated[LocalSession, Depends(require_runtime_read_session)]


def _account_response(account: RuntimeAccount) -> RuntimeAccountResponse:
    return RuntimeAccountResponse.model_validate(account)


def _repository_response(repository: RepositoryRegistration) -> RepositoryResponse:
    return RepositoryResponse.model_validate(
        {
            "id": repository.id,
            "canonical_path": repository.canonical_path,
            "display_name": repository.display_name,
            "current_branch": repository.current_branch,
            "dirty": repository.dirty,
            "write_approved": repository.write_approved_at is not None,
            "created_at": repository.created_at,
        }
    )


@router.post("/session", response_model=LocalSessionResponse)
def create_local_session(request: Request, response: Response) -> LocalSessionResponse:
    require_trusted_origin(request)
    raw_token, session = local_sessions.create()
    response.set_cookie(
        RUNTIME_COOKIE,
        raw_token,
        httponly=True,
        secure=get_settings().runtime_cookie_secure,
        samesite="strict",
        max_age=get_settings().runtime_session_ttl_seconds,
        path="/api/v1/runtime",
    )
    return LocalSessionResponse(csrf_token=session.csrf_token, expires_at=session.expires_at)


@router.get("/capabilities", response_model=RuntimeCapabilitiesResponse)
async def capabilities(_session: ReadSession) -> RuntimeCapabilitiesResponse:
    settings = get_settings()
    codex_version = await coding_runtime.binary_version()
    codex_available = codex_version is not None
    return RuntimeCapabilitiesResponse(
        max_simultaneous_coding_agents=settings.runtime_max_coding_agents,
        max_simultaneous_chat_generations=settings.runtime_max_chat_generations,
        chat_subscriber_queue_size=settings.runtime_chat_subscriber_queue_size,
        codex_version=codex_version,
        max_corrective_retries=settings.runtime_max_corrective_retries,
        capabilities=[
            CapabilityItem(name="chat", available=True),
            CapabilityItem(name="plan", available=True, reason="Existing mission planning API"),
            CapabilityItem(
                name="build",
                available=codex_available,
                reason=None if codex_available else "Official Codex CLI is not installed",
            ),
            CapabilityItem(
                name="review", available=False, reason="Not implemented in Milestone 1C"
            ),
            CapabilityItem(
                name="team", available=False, reason="Multi-agent execution is disabled"
            ),
        ],
    )


@router.get("/connection", response_model=ConnectionStatusResponse)
def connection_status(db: DbSession, _session: ReadSession) -> ConnectionStatusResponse:
    account = db.scalar(select(RuntimeAccount).where(RuntimeAccount.active.is_(True)))
    connected = account is not None and account.state == RuntimeAccountState.CONNECTED.value
    return ConnectionStatusResponse(
        connected=connected,
        authorized=connected,
        plan_usage_authorized=bool(account and REQUIRED_SCOPE in account.scopes and connected),
        reauthentication_required=bool(
            account and account.state == RuntimeAccountState.REAUTH_REQUIRED.value
        ),
        active_account=_account_response(account) if account else None,
    )


@router.post("/auth/start", response_model=AuthStartResponse)
async def auth_start(
    payload: AuthStartRequest, db: DbSession, _session: WriteSession
) -> AuthStartResponse:
    attempt, opened = await oauth_manager.start(db, payload.account_id, payload.open_system_browser)
    return AuthStartResponse(
        attempt_id=attempt.id, browser_opened=opened, expires_at=attempt.expires_at
    )


@router.get("/auth/callback", response_model=AuthCallbackResponse)
async def auth_callback(
    state: Annotated[str, Query(min_length=20, max_length=500)],
    code: Annotated[str | None, Query(max_length=4000)] = None,
    client_id: Annotated[str | None, Query(max_length=500)] = None,
    error: Annotated[str | None, Query(max_length=200)] = None,
) -> AuthCallbackResponse:
    with SessionLocal() as db, db.begin():
        account = await oauth_manager.complete(
            db, state=state, code=code, issued_client_id=client_id, error=error
        )
        account_id = account.id
    return AuthCallbackResponse(status="connected", account_id=account_id)


@router.post("/auth/{account_id}/disconnect")
async def auth_disconnect(
    account_id: uuid.UUID, db: DbSession, _session: WriteSession
) -> dict[str, bool]:
    account = db.get(RuntimeAccount, account_id)
    if account is None:
        raise ApiError(404, "RUNTIME_ACCOUNT_NOT_FOUND", "Runtime account was not found")
    revoked = await oauth_manager.disconnect(db, account)
    db.commit()
    return {"disconnected": True, "remote_revocation_confirmed": revoked}


@router.get("/models", response_model=ModelListResponse)
async def list_models(db: DbSession, _session: ReadSession) -> ModelListResponse:
    models = await chat_runtime.models(db)
    db.commit()
    return ModelListResponse(items=[ModelChoice.model_validate(item) for item in models])


@router.post("/conversations", response_model=ConversationResponse, status_code=201)
def create_conversation(
    payload: ConversationCreate, db: DbSession, _session: WriteSession
) -> ChatConversation:
    conversation = ChatConversation(title=payload.title, model=payload.model)
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


@router.get("/conversations", response_model=ConversationListResponse)
def list_conversations(db: DbSession, _session: ReadSession) -> ConversationListResponse:
    conversations = db.scalars(
        select(ChatConversation).order_by(ChatConversation.updated_at.desc(), ChatConversation.id)
    ).all()
    return ConversationListResponse(
        items=[ConversationResponse.model_validate(item) for item in conversations]
    )


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: uuid.UUID, db: DbSession, _session: ReadSession
) -> ConversationDetailResponse:
    conversation = db.scalar(
        select(ChatConversation)
        .where(ChatConversation.id == conversation_id)
        .options(selectinload(ChatConversation.messages))
    )
    if conversation is None:
        raise ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found")
    return ConversationDetailResponse.model_validate(conversation)


@router.patch("/conversations/{conversation_id}", response_model=ConversationResponse)
def rename_conversation(
    conversation_id: uuid.UUID,
    payload: ConversationRename,
    db: DbSession,
    _session: WriteSession,
) -> ChatConversation:
    conversation = db.get(ChatConversation, conversation_id)
    if conversation is None:
        raise ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found")
    conversation.title = payload.title
    db.commit()
    db.refresh(conversation)
    return conversation


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: uuid.UUID, db: DbSession, _session: WriteSession
) -> Response:
    conversation = db.scalar(
        select(ChatConversation)
        .where(ChatConversation.id == conversation_id)
        .options(selectinload(ChatConversation.messages))
    )
    if conversation is None:
        raise ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation was not found")
    if any(message.state in {"PENDING", "STREAMING"} for message in conversation.messages):
        raise ApiError(409, "CHAT_GENERATION_ACTIVE", "Cancel active generation before deleting")
    db.delete(conversation)
    db.commit()
    return Response(status_code=204)


@router.post("/conversations/{conversation_id}/messages", response_model=ChatAcceptedResponse)
def send_chat_message(
    conversation_id: uuid.UUID,
    payload: ChatSendRequest,
    db: DbSession,
    _session: WriteSession,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=200)],
) -> ChatAcceptedResponse:
    with db.begin():
        user, assistant, created = create_message_pair(
            db, conversation_id, payload.content, idempotency_key
        )
    return ChatAcceptedResponse(
        user_message_id=user.id,
        assistant_message_id=assistant.id,
        stream_url=f"/api/v1/runtime/chat/messages/{assistant.id}/stream",
        idempotent_replay=not created,
    )


def _sse(data: dict[str, Any], event: str, event_id: str | None = None) -> str:
    prefix = f"id: {event_id}\n" if event_id else ""
    return f"{prefix}event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


@router.get("/chat/messages/{message_id}/stream", response_class=StreamingResponse)
async def stream_chat_message(message_id: uuid.UUID, _session: ReadSession) -> StreamingResponse:
    async def generate() -> AsyncIterator[str]:
        async for event in chat_runtime.subscribe(message_id):
            yield _sse(event, str(event["type"]))

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/chat/messages/{message_id}/cancel", status_code=202)
async def cancel_chat_message(message_id: uuid.UUID, _session: WriteSession) -> dict[str, bool]:
    await chat_runtime.cancel(message_id)
    return {"cancellation_requested": True}


@router.post("/repositories", response_model=RepositoryResponse, status_code=201)
def create_repository(
    payload: RepositoryCreate, db: DbSession, _session: WriteSession
) -> RepositoryResponse:
    try:
        with db.begin():
            repository = register_repository(db, payload.path)
    except IntegrityError as exc:
        raise ApiError(
            409, "REPOSITORY_ALREADY_REGISTERED", "Repository is already registered"
        ) from exc
    return _repository_response(repository)


@router.get("/repositories", response_model=RepositoryListResponse)
def list_repositories(db: DbSession, _session: ReadSession) -> RepositoryListResponse:
    items = db.scalars(
        select(RepositoryRegistration).order_by(RepositoryRegistration.created_at)
    ).all()
    return RepositoryListResponse(items=[_repository_response(item) for item in items])


@router.delete("/repositories/{repository_id}", status_code=204)
def remove_repository(repository_id: uuid.UUID, db: DbSession, _session: WriteSession) -> Response:
    repository = db.get(RepositoryRegistration, repository_id)
    if repository is None:
        raise ApiError(404, "REPOSITORY_NOT_FOUND", "Repository was not found")
    try:
        db.delete(repository)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(409, "REPOSITORY_IN_USE", "Repository has coding session history") from exc
    return Response(status_code=204)


@router.post("/coding-sessions", response_model=CodingSessionResponse, status_code=202)
async def create_coding_session(
    payload: CodingSessionCreate, db: DbSession, _session: WriteSession
) -> CodingSession:
    if shutil.which(get_settings().runtime_codex_binary) is None:
        raise ApiError(503, "CODEX_BINARY_UNAVAILABLE", "Install the official Codex CLI")
    with db.begin():
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('daftar-coding-runtime'))"))
        active_count = db.scalar(
            select(CodingSession.id)
            .where(CodingSession.state.in_(["CREATED", "RUNNING", "WAITING_FOR_APPROVAL"]))
            .limit(1)
        )
        if active_count is not None:
            raise ApiError(
                409, "CODING_CONCURRENCY_LIMIT", "Only one coding session may run at a time"
            )
        repository = db.get(RepositoryRegistration, payload.repository_id)
        if repository is None:
            raise ApiError(404, "REPOSITORY_NOT_FOUND", "Repository was not found")
        if payload.mode == "workspace_write" and repository.write_approved_at is None:
            raise ApiError(
                403,
                "REPOSITORY_WRITE_NOT_APPROVED",
                "Run the local approve-repository command before enabling writes",
            )
        coding_session = CodingSession(
            repository_id=repository.id,
            task=payload.task,
            model=payload.model,
            mode=payload.mode,
            state=CodingSessionState.CREATED.value,
        )
        db.add(coding_session)
        db.flush()
        session_id = coding_session.id
    coding_runtime.launch(session_id)
    return coding_session


@router.get("/coding-sessions/{session_id}", response_model=CodingSessionResponse)
def get_coding_session(
    session_id: uuid.UUID, db: DbSession, _session: ReadSession
) -> CodingSession:
    coding_session = db.get(CodingSession, session_id)
    if coding_session is None:
        raise ApiError(404, "CODING_SESSION_NOT_FOUND", "Coding session was not found")
    return coding_session


def _load_coding_events(session_id: uuid.UUID, after_seq: int) -> list[CodingEventResponse]:
    with SessionLocal() as db:
        if db.get(CodingSession, session_id) is None:
            raise ApiError(404, "CODING_SESSION_NOT_FOUND", "Coding session was not found")
        events = db.scalars(
            select(CodingEvent)
            .where(CodingEvent.session_id == session_id, CodingEvent.seq > after_seq)
            .order_by(CodingEvent.seq)
            .limit(100)
        ).all()
        return [
            CodingEventResponse.model_validate(
                {
                    "id": item.id,
                    "session_id": item.session_id,
                    "seq": item.seq,
                    "type": item.event_type,
                    "payload": item.payload,
                    "occurred_at": item.occurred_at,
                }
            )
            for item in events
        ]


@router.get("/coding-sessions/{session_id}/events", response_class=StreamingResponse)
async def coding_events(
    session_id: uuid.UUID,
    request: Request,
    _session: ReadSession,
    last_event_id: Annotated[int | None, Header(alias="Last-Event-ID", ge=0)] = None,
    after_seq: Annotated[int | None, Query(ge=0)] = None,
) -> StreamingResponse:
    cursor = last_event_id if last_event_id is not None else (after_seq or 0)
    await asyncio.to_thread(_load_coding_events, session_id, cursor)

    async def generate() -> AsyncIterator[str]:
        nonlocal cursor
        idle = 0
        while not await request.is_disconnected():
            events = await asyncio.to_thread(_load_coding_events, session_id, cursor)
            if events:
                idle = 0
                for event in events:
                    cursor = event.seq
                    yield _sse(event.model_dump(mode="json"), event.type.value, str(event.seq))
            else:
                await asyncio.sleep(0.5)
                idle += 1
                if idle >= 30:
                    idle = 0
                    yield ": heartbeat\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/coding-sessions/{session_id}/approvals", response_model=list[ToolApprovalResponse])
def list_tool_approvals(
    session_id: uuid.UUID, db: DbSession, _session: ReadSession
) -> list[ToolApprovalResponse]:
    if db.get(CodingSession, session_id) is None:
        raise ApiError(404, "CODING_SESSION_NOT_FOUND", "Coding session was not found")
    approvals = db.scalars(
        select(ToolApproval)
        .where(ToolApproval.session_id == session_id)
        .order_by(ToolApproval.created_at)
    ).all()
    return [ToolApprovalResponse.model_validate(item) for item in approvals]


@router.post("/tool-approvals/{approval_id}/decision", response_model=ToolApprovalResponse)
async def decide_tool_approval(
    approval_id: uuid.UUID,
    payload: ToolApprovalDecision,
    db: DbSession,
    _session: WriteSession,
) -> ToolApproval:
    db.rollback()
    expected = (
        ToolApprovalState.APPROVED.value
        if payload.decision == "approve"
        else ToolApprovalState.DENIED.value
    )
    should_release = False
    session_id: uuid.UUID | None = None
    with db.begin():
        approval = db.scalar(
            select(ToolApproval).where(ToolApproval.id == approval_id).with_for_update()
        )
        if approval is None:
            raise ApiError(404, "TOOL_APPROVAL_NOT_FOUND", "Tool approval was not found")
        session_id = approval.session_id
        if approval.state == ToolApprovalState.PENDING.value:
            approval.state = expected
            approval.decided_by = "local_operator"
            approval.decided_at = datetime.now(UTC)
            coding_session = db.get(CodingSession, approval.session_id)
            if (
                coding_session is None
                or coding_session.state != CodingSessionState.WAITING_FOR_APPROVAL.value
            ):
                raise ApiError(409, "APPROVAL_NOT_ACTIVE", "Approval is no longer active")
            coding_session.state = CodingSessionState.RUNNING.value
            append_coding_event(
                db,
                approval.session_id,
                CodingEventType.APPROVAL_RESOLVED,
                {"approval_id": str(approval.id), "decision": payload.decision},
            )
            should_release = True
        elif approval.decided_by and approval.decided_by.startswith("system:"):
            raise ApiError(409, "APPROVAL_NOT_ACTIVE", "Approval is no longer active")
        elif approval.state != expected:
            raise ApiError(
                409, "APPROVAL_ALREADY_RESOLVED", "Approval already has another decision"
            )
    if should_release:
        try:
            await coding_runtime.release_approval(approval_id, payload.decision == "approve")
        except ApiError:
            assert session_id is not None
            await coding_runtime.cancel(session_id)
            raise
    return approval


@router.post("/coding-sessions/{session_id}/cancel", status_code=202)
async def cancel_coding_session(session_id: uuid.UUID, _session: WriteSession) -> dict[str, bool]:
    await coding_runtime.cancel(session_id)
    return {"cancellation_requested": True}


@router.post("/coding-sessions/stop-all", status_code=202)
async def stop_all_coding_sessions(_session: WriteSession) -> dict[str, bool]:
    await coding_runtime.stop_all()
    return {"stop_requested": True}


@router.get("/usage", response_model=UsageListResponse)
def usage_records(db: DbSession, _session: ReadSession) -> UsageListResponse:
    records = db.scalars(
        select(UsageRecord).order_by(UsageRecord.created_at.desc()).limit(500)
    ).all()
    return UsageListResponse(items=[UsageRecordResponse.model_validate(item) for item in records])
