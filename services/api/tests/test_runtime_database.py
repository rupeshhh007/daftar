from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from pathlib import Path

import pytest
from daftar_api.chat_runtime import ChatRuntime, create_message_pair
from daftar_api.codex_runtime import (
    CodingRuntime,
    append_coding_event,
    recover_interrupted_runtime,
)
from daftar_api.domain import (
    ChatMessageState,
    CodingEventType,
    CodingSessionState,
    ToolApprovalState,
)
from daftar_api.errors import ApiError
from daftar_api.execution_service import capability_set_fingerprint
from daftar_api.executors import ExecutorCapabilities
from daftar_api.models import (
    ChatConversation,
    ChatMessage,
    CodingEvent,
    CodingSession,
    RepositoryRegistration,
    ToolApproval,
)
from fastapi.testclient import TestClient
from sqlalchemy import delete, inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session


def test_chat_message_idempotency_and_conflict(db_session: Session) -> None:
    conversation = ChatConversation(title="Architecture", model="gpt-test")
    db_session.add(conversation)
    db_session.flush()

    first_user, first_assistant, created = create_message_pair(
        db_session, conversation.id, "Compare queues", "request-1"
    )
    replay_user, replay_assistant, replay_created = create_message_pair(
        db_session, conversation.id, "Compare queues", "request-1"
    )
    assert created is True
    assert replay_created is False
    assert replay_user.id == first_user.id
    assert replay_assistant.id == first_assistant.id
    assert [first_user.seq, first_assistant.seq] == [1, 2]

    try:
        create_message_pair(db_session, conversation.id, "Different", "request-1")
    except ApiError as exc:
        assert exc.code == "IDEMPOTENCY_KEY_REUSED"
    else:
        raise AssertionError("expected idempotency conflict")


def test_chat_rejects_a_second_active_generation(db_session: Session) -> None:
    conversation = ChatConversation(title="Architecture", model="gpt-test")
    db_session.add(conversation)
    db_session.flush()
    create_message_pair(db_session, conversation.id, "First", "request-1")

    try:
        create_message_pair(db_session, conversation.id, "Second", "request-2")
    except ApiError as exc:
        assert exc.code == "CHAT_GENERATION_ACTIVE"
    else:
        raise AssertionError("expected active-generation conflict")


def test_pending_chat_can_be_cancelled_before_stream_subscription(
    database_engine: Engine,
) -> None:
    conversation_id = uuid.uuid4()
    with Session(database_engine) as db, db.begin():
        conversation = ChatConversation(id=conversation_id, title="Navigation", model="gpt-test")
        db.add(conversation)
        db.flush()
        _user, assistant, _created = create_message_pair(
            db, conversation.id, "Do not strand this", "request-before-stream"
        )
        assistant_id = assistant.id

    runtime = ChatRuntime()
    asyncio.run(runtime.cancel(assistant_id))

    async def replay() -> list[dict[str, object]]:
        return [event async for event in runtime.subscribe(assistant_id)]

    events = asyncio.run(replay())
    assert [event["type"] for event in events] == ["chat.snapshot", "chat.cancelled"]

    try:
        with Session(database_engine) as db, db.begin():
            cancelled = db.get(ChatMessage, assistant_id)
            assert cancelled is not None
            assert cancelled.state == ChatMessageState.CANCELLED.value
            assert cancelled.error_code == "USER_CANCELLED"
            assert cancelled.completed_at is not None
            _user, next_assistant, created = create_message_pair(
                db, conversation_id, "A new turn", "request-after-cancel"
            )
            assert created is True
            assert next_assistant.state == ChatMessageState.PENDING.value
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(ChatConversation).where(ChatConversation.id == conversation_id))


def test_coding_event_sequence_is_owned_by_session(db_session: Session, tmp_path: Path) -> None:
    repository = RepositoryRegistration(
        canonical_path=str(tmp_path),
        display_name="sample",
        current_branch="main",
        dirty=False,
    )
    db_session.add(repository)
    db_session.flush()
    coding_session = CodingSession(
        repository_id=repository.id,
        task="Inspect",
        model="gpt-test",
        mode="read_only",
    )
    db_session.add(coding_session)
    db_session.flush()

    first = append_coding_event(
        db_session, coding_session.id, CodingEventType.SESSION_STARTED, {"real": True}
    )
    second = append_coding_event(
        db_session, coding_session.id, CodingEventType.FILE_INSPECTED, {"path": "README.md"}
    )
    assert [first.seq, second.seq] == [1, 2]
    assert coding_session.next_seq == 3


def test_chat_crud_contract_uses_local_session(client: TestClient) -> None:
    origin = "http://localhost:5173"
    session = client.post("/api/v1/runtime/session", headers={"Origin": origin})
    csrf = session.json()["csrf_token"]
    headers = {"Origin": origin, "X-Daftar-CSRF": csrf}
    created = client.post(
        "/api/v1/runtime/conversations",
        headers=headers,
        json={"title": "Normal chat", "model": "gpt-test"},
    )
    assert created.status_code == 201
    conversation_id = created.json()["id"]

    accepted = client.post(
        f"/api/v1/runtime/conversations/{conversation_id}/messages",
        headers={**headers, "Idempotency-Key": "message-1"},
        json={"content": "Explain indexes"},
    )
    replay = client.post(
        f"/api/v1/runtime/conversations/{conversation_id}/messages",
        headers={**headers, "Idempotency-Key": "message-1"},
        json={"content": "Explain indexes"},
    )
    assert accepted.status_code == 200
    assert replay.status_code == 200
    assert accepted.json()["assistant_message_id"] == replay.json()["assistant_message_id"]
    assert replay.json()["idempotent_replay"] is True

    detail = client.get(
        f"/api/v1/runtime/conversations/{conversation_id}", headers={"Origin": origin}
    )
    assert detail.status_code == 200
    assert [message["role"] for message in detail.json()["messages"]] == ["USER", "ASSISTANT"]
    assert [message["seq"] for message in detail.json()["messages"]] == [1, 2]


def test_execution_recommendation_requires_explicit_idempotent_confirmation(
    db_session: Session,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    capability = ExecutorCapabilities(
        provider_id="codex",
        display_name="Codex",
        enabled=True,
        installed=True,
        authenticated=True,
        available=True,
        read_only_supported=True,
        workspace_write_supported=True,
        streaming_events_supported=True,
        human_approvals_supported=True,
        network_control_supported=True,
        cancellation_supported=True,
        known_version="codex-test",
        availability_reason=None,
        usage_information="Unavailable",
    )

    async def capabilities(*, codex_authenticated: bool):  # type: ignore[no-untyped-def]
        assert codex_authenticated is True
        return [capability]

    launched: list[uuid.UUID] = []
    monkeypatch.setattr("daftar_api.runtime_api._codex_authenticated", lambda _db: True)
    monkeypatch.setattr("daftar_api.runtime_api.executor_registry.list", capabilities)
    monkeypatch.setattr("daftar_api.runtime_api.coding_runtime.launch", launched.append)
    repository = RepositoryRegistration(
        canonical_path=str(tmp_path),
        display_name="sample",
        current_branch="main",
        dirty=False,
        write_approved_at=datetime.now(UTC),
    )
    db_session.add(repository)
    db_session.flush()

    origin = "http://localhost:5173"
    local_session = client.post("/api/v1/runtime/session", headers={"Origin": origin})
    headers = {
        "Origin": origin,
        "X-Daftar-CSRF": local_session.json()["csrf_token"],
    }
    recommended = client.post(
        "/api/v1/runtime/execution-recommendations",
        headers=headers,
        json={
            "repository_id": str(repository.id),
            "task": "Implement a safe endpoint",
            "mode": "workspace_write",
        },
    )
    assert recommended.status_code == 201
    assert recommended.json()["state"] == "AWAITING_CONFIRMATION"
    assert launched == []

    confirmation = {
        "provider_id": "codex",
        "model": "gpt-test",
        "capability_fingerprint": capability_set_fingerprint([capability]),
        "allow_network_tools": False,
        "max_duration_seconds": 600,
    }
    oversized = client.post(
        f"/api/v1/runtime/execution-requests/{recommended.json()['id']}/confirm",
        headers={**headers, "Idempotency-Key": "confirm-too-long"},
        json={**confirmation, "max_duration_seconds": 7201},
    )
    assert oversized.status_code == 409
    assert oversized.json()["error"]["code"] == "EXECUTION_LIMIT_EXCEEDS_POLICY"
    assert launched == []
    confirmed = client.post(
        f"/api/v1/runtime/execution-requests/{recommended.json()['id']}/confirm",
        headers={**headers, "Idempotency-Key": "confirm-safe-endpoint"},
        json=confirmation,
    )
    replay = client.post(
        f"/api/v1/runtime/execution-requests/{recommended.json()['id']}/confirm",
        headers={**headers, "Idempotency-Key": "confirm-safe-endpoint"},
        json=confirmation,
    )
    assert confirmed.status_code == 202
    assert replay.status_code == 202
    assert replay.json()["idempotent_replay"] is True
    assert confirmed.json()["session"]["id"] == replay.json()["session"]["id"]
    assert launched == [uuid.UUID(confirmed.json()["session"]["id"])]

    handoff = client.post(
        "/api/v1/runtime/execution-recommendations",
        headers=headers,
        json={
            "repository_id": str(repository.id),
            "task": "A request that should be cancelled",
            "mode": "read_only",
        },
    )
    cancelled = client.post(
        f"/api/v1/runtime/execution-requests/{handoff.json()['id']}/cancel", headers=headers
    )
    cancelled_again = client.post(
        f"/api/v1/runtime/execution-requests/{handoff.json()['id']}/cancel", headers=headers
    )
    assert cancelled.status_code == 200
    assert cancelled_again.status_code == 200
    assert cancelled.json()["state"] == "CANCELLED"


def test_no_runtime_model_contains_provider_token_columns(db_session: Session) -> None:
    table = inspect(db_session.connection()).get_columns("runtime_accounts")
    column_names = {str(column["name"]) for column in table}
    assert {"access_token", "refresh_token", "id_token"}.isdisjoint(column_names)


def test_tool_approval_is_committed_before_release(
    db_session: Session,
    client: TestClient,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    repository = RepositoryRegistration(
        canonical_path=str(tmp_path),
        display_name="sample",
        current_branch="main",
        dirty=False,
    )
    db_session.add(repository)
    db_session.flush()
    coding_session = CodingSession(
        repository_id=repository.id,
        task="Inspect",
        model="gpt-test",
        mode="read_only",
        state="WAITING_FOR_APPROVAL",
    )
    db_session.add(coding_session)
    db_session.flush()
    approval = ToolApproval(
        session_id=coding_session.id,
        request_id="17",
        request_method="item/commandExecution/requestApproval",
        state=ToolApprovalState.PENDING.value,
    )
    db_session.add(approval)
    db_session.flush()

    async def assert_committed(approval_id, approve):  # type: ignore[no-untyped-def]
        assert approve is True
        db_session.expire_all()
        persisted = db_session.get(ToolApproval, approval_id)
        assert persisted is not None
        assert persisted.state == ToolApprovalState.APPROVED.value
        assert persisted.decided_by == "local_operator"
        assert persisted.decided_at is not None

    monkeypatch.setattr("daftar_api.runtime_api.coding_runtime.release_approval", assert_committed)
    origin = "http://localhost:5173"
    local_session = client.post("/api/v1/runtime/session", headers={"Origin": origin})
    response = client.post(
        f"/api/v1/runtime/tool-approvals/{approval.id}/decision",
        headers={
            "Origin": origin,
            "X-Daftar-CSRF": local_session.json()["csrf_token"],
        },
        json={"decision": "approve"},
    )
    assert response.status_code == 200
    assert response.json()["state"] == "APPROVED"


def test_cancelled_queued_session_cannot_start(database_engine: Engine, tmp_path: Path) -> None:
    repository_id = uuid.uuid4()
    session_id = uuid.uuid4()
    with Session(database_engine) as db, db.begin():
        db.add(
            RepositoryRegistration(
                id=repository_id,
                canonical_path=str(tmp_path),
                display_name="sample",
                current_branch="main",
                dirty=False,
            )
        )
        db.add(
            CodingSession(
                id=session_id,
                repository_id=repository_id,
                task="Inspect",
                model="gpt-test",
                mode="read_only",
            )
        )

    class UnexpectedOAuth:
        async def access_token(self, _db):  # type: ignore[no-untyped-def]
            raise AssertionError("cancelled work must not request a provider token")

    runtime = CodingRuntime(UnexpectedOAuth())  # type: ignore[arg-type]
    try:
        runtime._mark_cancelled(session_id)
        asyncio.run(runtime._run(session_id))
        with Session(database_engine) as db:
            coding_session = db.get(CodingSession, session_id)
            assert coding_session is not None
            assert coding_session.state == "CANCELLED"
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(CodingSession).where(CodingSession.id == session_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )


def test_cancellation_atomically_denies_pending_approval_and_replays_once(
    database_engine: Engine, client: TestClient, tmp_path: Path
) -> None:
    repository_id = uuid.uuid4()
    session_id = uuid.uuid4()
    approval_id = uuid.uuid4()
    with Session(database_engine) as db, db.begin():
        db.add(
            RepositoryRegistration(
                id=repository_id,
                canonical_path=str(tmp_path),
                display_name="sample",
                current_branch="main",
                dirty=False,
            )
        )
        db.add(
            CodingSession(
                id=session_id,
                repository_id=repository_id,
                task="Inspect",
                model="gpt-test",
                mode="read_only",
                state=CodingSessionState.WAITING_FOR_APPROVAL.value,
            )
        )
        db.add(
            ToolApproval(
                id=approval_id,
                session_id=session_id,
                request_id="cancelled-approval",
                request_method="item/commandExecution/requestApproval",
                state=ToolApprovalState.PENDING.value,
            )
        )

    runtime = CodingRuntime()
    asyncio.run(runtime.cancel(session_id))
    asyncio.run(runtime.cancel(session_id))
    recover_interrupted_runtime()

    try:
        with Session(database_engine) as db:
            coding_session = db.get(CodingSession, session_id)
            approval = db.get(ToolApproval, approval_id)
            events = db.scalars(
                select(CodingEvent)
                .where(CodingEvent.session_id == session_id)
                .order_by(CodingEvent.seq)
            ).all()
            assert coding_session is not None
            assert coding_session.state == CodingSessionState.CANCELLED.value
            assert approval is not None
            assert approval.state == ToolApprovalState.DENIED.value
            assert approval.decided_by == "system:cancellation"
            assert approval.decided_at is not None
            assert [event.event_type for event in events] == [
                CodingEventType.APPROVAL_RESOLVED.value,
                CodingEventType.SESSION_CANCELLED.value,
            ]
            assert [event.seq for event in events] == [1, 2]

        origin = "http://localhost:5173"
        local_session = client.post("/api/v1/runtime/session", headers={"Origin": origin})
        late = client.post(
            f"/api/v1/runtime/tool-approvals/{approval_id}/decision",
            headers={
                "Origin": origin,
                "X-Daftar-CSRF": local_session.json()["csrf_token"],
            },
            json={"decision": "approve"},
        )
        assert late.status_code == 409
        assert late.json()["error"]["code"] == "APPROVAL_NOT_ACTIVE"
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(CodingSession).where(CodingSession.id == session_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )


def test_restart_recovery_denies_pending_approval_before_failure_event(
    database_engine: Engine, tmp_path: Path
) -> None:
    repository_id = uuid.uuid4()
    session_id = uuid.uuid4()
    approval_id = uuid.uuid4()
    with Session(database_engine) as db, db.begin():
        db.add(
            RepositoryRegistration(
                id=repository_id,
                canonical_path=str(tmp_path),
                display_name="sample",
                current_branch="main",
                dirty=False,
            )
        )
        db.add(
            CodingSession(
                id=session_id,
                repository_id=repository_id,
                task="Inspect",
                model="gpt-test",
                mode="read_only",
                state=CodingSessionState.WAITING_FOR_APPROVAL.value,
            )
        )
        db.add(
            ToolApproval(
                id=approval_id,
                session_id=session_id,
                request_id="restart-approval",
                request_method="item/fileChange/requestApproval",
                state=ToolApprovalState.PENDING.value,
            )
        )

    recover_interrupted_runtime()

    try:
        with Session(database_engine) as db:
            coding_session = db.get(CodingSession, session_id)
            approval = db.get(ToolApproval, approval_id)
            events = db.scalars(
                select(CodingEvent)
                .where(CodingEvent.session_id == session_id)
                .order_by(CodingEvent.seq)
            ).all()
            assert coding_session is not None
            assert coding_session.state == CodingSessionState.FAILED.value
            assert coding_session.error_code == "API_PROCESS_RESTARTED"
            assert approval is not None
            assert approval.state == ToolApprovalState.DENIED.value
            assert approval.decided_by == "system:restart_recovery"
            assert [event.event_type for event in events] == [
                CodingEventType.APPROVAL_RESOLVED.value,
                CodingEventType.SESSION_FAILED.value,
            ]
            assert [event.seq for event in events] == [1, 2]
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(CodingSession).where(CodingSession.id == session_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )
