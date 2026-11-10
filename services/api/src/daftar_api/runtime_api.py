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
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from daftar_api.build_context import approved_build_context
from daftar_api.chat_runtime import chat_runtime, create_message_pair
from daftar_api.codex_runtime import append_coding_event, coding_runtime
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal, get_db
from daftar_api.domain import (
    CodingEventType,
    CodingSessionState,
    ExecutionRequestState,
    RuntimeAccountState,
    ToolApprovalState,
)
from daftar_api.errors import ApiError
from daftar_api.execution_service import (
    capability_set_fingerprint,
    confirm_execution_request,
    create_execution_request,
    lock_execution_slot,
)
from daftar_api.executors import executor_registry
from daftar_api.models import (
    ChatConversation,
    CodingEvent,
    CodingSession,
    ExecutionRequest,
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
    ExecutionConfirmation,
    ExecutionConfirmationResponse,
    ExecutionEvidenceResponse,
    ExecutionRecommendationCreate,
    ExecutionRequestResponse,
    ExecutorCapabilityResponse,
    ExecutorListResponse,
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
from daftar_api.team_access import require_local_runtime

router = APIRouter(
    prefix="/api/v1/runtime",
    tags=["subscription-runtime"],
    dependencies=[Depends(require_local_runtime)],
)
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


def _codex_authenticated(db: Session) -> bool:
    account = db.scalar(select(RuntimeAccount).where(RuntimeAccount.active.is_(True)))
    return bool(
        account
        and account.state == RuntimeAccountState.CONNECTED.value
        and REQUIRED_SCOPE in account.scopes
    )


def _execution_request_response(item: ExecutionRequest) -> ExecutionRequestResponse:
    return ExecutionRequestResponse.model_validate(item)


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


@router.get("/executors", response_model=ExecutorListResponse)
async def list_executors(db: DbSession, _session: ReadSession) -> ExecutorListResponse:
    capabilities = await executor_registry.list(codex_authenticated=_codex_authenticated(db))
    return ExecutorListResponse(
        items=[
            ExecutorCapabilityResponse.model_validate(item, from_attributes=True)
            for item in capabilities
        ]
    )


@router.get("/executors/{provider_id}", response_model=ExecutorCapabilityResponse)
async def get_executor(
    provider_id: str, db: DbSession, _session: ReadSession
) -> ExecutorCapabilityResponse:
    capability = await executor_registry.get(
        provider_id, codex_authenticated=_codex_authenticated(db)
    )
    return ExecutorCapabilityResponse.model_validate(capability, from_attributes=True)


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


@router.post("/execution-recommendations", response_model=ExecutionRequestResponse, status_code=201)
async def recommend_execution(
    payload: ExecutionRecommendationCreate, db: DbSession, _session: WriteSession
) -> ExecutionRequestResponse:
    repository = db.get(RepositoryRegistration, payload.repository_id)
    if repository is None:
        raise ApiError(404, "REPOSITORY_NOT_FOUND", "Repository was not found")
    executor_capabilities = await executor_registry.list(
        codex_authenticated=_codex_authenticated(db)
    )
    with db.begin_nested():
        request = create_execution_request(
            db,
            repository=repository,
            task=payload.task,
            mode=payload.mode,
            preferred_provider=payload.preferred_provider,
            capabilities=executor_capabilities,
        )
    db.commit()
    return _execution_request_response(request)


@router.get("/execution-requests/{request_id}", response_model=ExecutionRequestResponse)
def get_execution_request(
    request_id: uuid.UUID, db: DbSession, _session: ReadSession
) -> ExecutionRequestResponse:
    request = db.get(ExecutionRequest, request_id)
    if request is None:
        raise ApiError(404, "EXECUTION_REQUEST_NOT_FOUND", "Execution request was not found")
    return _execution_request_response(request)


@router.post("/execution-requests/{request_id}/cancel", response_model=ExecutionRequestResponse)
def cancel_execution_request(
    request_id: uuid.UUID, db: DbSession, _session: WriteSession
) -> ExecutionRequestResponse:
    db.rollback()
    with db.begin():
        request = db.scalar(
            select(ExecutionRequest).where(ExecutionRequest.id == request_id).with_for_update()
        )
        if request is None:
            raise ApiError(404, "EXECUTION_REQUEST_NOT_FOUND", "Execution request was not found")
        if request.state == ExecutionRequestState.CONFIRMED.value:
            raise ApiError(
                409,
                "EXECUTION_ALREADY_CONFIRMED",
                "Cancel the created coding session instead",
            )
        request.state = ExecutionRequestState.CANCELLED.value
    return _execution_request_response(request)


@router.post(
    "/execution-requests/{request_id}/confirm",
    response_model=ExecutionConfirmationResponse,
    status_code=202,
)
async def confirm_execution(
    request_id: uuid.UUID,
    payload: ExecutionConfirmation,
    db: DbSession,
    _session: WriteSession,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=200)],
) -> ExecutionConfirmationResponse:
    authenticated = _codex_authenticated(db)
    current_capabilities = await executor_registry.list(codex_authenticated=authenticated)
    provider = next(
        (item for item in current_capabilities if item.provider_id == payload.provider_id), None
    )
    if provider is None:
        raise ApiError(404, "EXECUTOR_NOT_FOUND", "Executor was not found")
    if provider.provider_id != "codex":
        raise ApiError(
            409,
            "PROVIDER_UNAVAILABLE",
            "Antigravity launch is disabled until authentication and safety are verifiable",
        )
    if payload.max_duration_seconds > get_settings().runtime_session_duration_seconds:
        raise ApiError(
            409,
            "EXECUTION_LIMIT_EXCEEDS_POLICY",
            "Requested duration exceeds the configured runtime limit",
        )
    db.rollback()
    with db.begin():
        request, coding_session, replay = confirm_execution_request(
            db,
            request_id=request_id,
            provider=provider,
            model=payload.model,
            max_duration_seconds=payload.max_duration_seconds,
            supplied_fingerprint=payload.capability_fingerprint,
            current_fingerprint=capability_set_fingerprint(current_capabilities),
            idempotency_key=idempotency_key,
        )
        session_id = coding_session.id
    if not replay:
        coding_runtime.launch(session_id)
    return ExecutionConfirmationResponse(
        request=_execution_request_response(request),
        session=CodingSessionResponse.model_validate(coding_session),
        idempotent_replay=replay,
    )


@router.post(
    "/coding-sessions/{session_id}/handoff-recommendations",
    response_model=ExecutionRequestResponse,
    status_code=201,
)
async def recommend_handoff(
    session_id: uuid.UUID,
    db: DbSession,
    _session: WriteSession,
) -> ExecutionRequestResponse:
    source = db.get(CodingSession, session_id)
    if source is None:
        raise ApiError(404, "CODING_SESSION_NOT_FOUND", "Coding session was not found")
    if source.state not in {
        CodingSessionState.COMPLETED.value,
        CodingSessionState.FAILED.value,
        CodingSessionState.CANCELLED.value,
    }:
        raise ApiError(409, "HANDOFF_SOURCE_ACTIVE", "Stop the source session before a handoff")
    executor_capabilities = await executor_registry.list(
        codex_authenticated=_codex_authenticated(db)
    )
    alternatives = [
        item for item in executor_capabilities if item.provider_id != source.provider_id
    ]
    db.rollback()
    with db.begin():
        repository = db.get(RepositoryRegistration, source.repository_id)
        assert repository is not None
        request = create_execution_request(
            db,
            repository=repository,
            task=source.task,
            mode=source.mode,
            preferred_provider=None,
            capabilities=alternatives,
            fingerprint_capabilities=executor_capabilities,
            parent_session_id=source.id,
        )
    return _execution_request_response(request)


@router.post("/coding-sessions", response_model=CodingSessionResponse, status_code=202)
async def create_coding_session(
    payload: CodingSessionCreate, db: DbSession, _session: WriteSession
) -> CodingSession:
    if shutil.which(get_settings().runtime_codex_binary) is None:
        raise ApiError(503, "CODEX_BINARY_UNAVAILABLE", "Install the official Codex CLI")
    with db.begin():
        repository = lock_execution_slot(db, payload.repository_id, mode=payload.mode)
        source_run_id = None
        task = payload.task
        if payload.source_plan_id is not None:
            source_run_id, task = approved_build_context(db, payload.source_plan_id, task)
        coding_session = CodingSession(
            repository_id=repository.id,
            source_run_id=source_run_id,
            source_plan_id=payload.source_plan_id,
            task=task,
            model=payload.model,
            mode=payload.mode,
            provider_id="codex",
            max_duration_seconds=get_settings().runtime_session_duration_seconds,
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


@router.get("/coding-sessions/{session_id}/evidence", response_model=ExecutionEvidenceResponse)
def get_execution_evidence(
    session_id: uuid.UUID, db: DbSession, _session: ReadSession
) -> ExecutionEvidenceResponse:
    coding_session = db.get(CodingSession, session_id)
    if coding_session is None:
        raise ApiError(404, "CODING_SESSION_NOT_FOUND", "Coding session was not found")
    events = db.scalars(
        select(CodingEvent).where(CodingEvent.session_id == session_id).order_by(CodingEvent.seq)
    ).all()
    commands = sum(item.event_type == CodingEventType.COMMAND_COMPLETED.value for item in events)
    tests = sum(item.event_type == CodingEventType.TEST_COMPLETED.value for item in events)
    approvals = sum(item.event_type == CodingEventType.APPROVAL_RESOLVED.value for item in events)
    errors = [
        str(item.payload.get("error_code"))
        for item in events
        if item.event_type == CodingEventType.SESSION_FAILED.value
        and item.payload.get("error_code")
    ]
    terminal = coding_session.state in {
        CodingSessionState.COMPLETED.value,
        CodingSessionState.FAILED.value,
        CodingSessionState.CANCELLED.value,
    }
    checks = ["session_terminal" if terminal else "session_active"]
    if coding_session.diff_stat is not None:
        checks.append("git_evidence_retained")
    if tests:
        checks.append("test_events_observed")
    return ExecutionEvidenceResponse(
        session_id=coding_session.id,
        provider_id=coding_session.provider_id,
        terminal_state=CodingSessionState(coding_session.state),
        changed_files_manifest=coding_session.diff_stat,
        diff_text=coding_session.diff_text,
        final_message=coding_session.final_message,
        commands_observed=commands,
        tests_observed=tests,
        approvals_observed=approvals,
        provider_errors=errors,
        deterministic_checks=checks,
        evidence_complete=terminal and coding_session.diff_stat is not None,
    )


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
