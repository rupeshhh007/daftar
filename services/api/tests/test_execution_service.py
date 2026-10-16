from __future__ import annotations

import threading
import uuid
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path

from daftar_api.errors import ApiError
from daftar_api.execution_service import (
    capability_set_fingerprint,
    confirm_execution_request,
    create_execution_request,
)
from daftar_api.executors import ExecutorCapabilities
from daftar_api.models import CodingSession, ExecutionRequest, RepositoryRegistration
from sqlalchemy import delete, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session


def codex_capability(*, version: str = "codex 1") -> ExecutorCapabilities:
    return ExecutorCapabilities(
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
        known_version=version,
        availability_reason=None,
        usage_information="Unavailable",
    )


def test_recommendation_does_not_launch_and_confirmation_is_idempotent(
    database_engine: Engine, tmp_path: Path
) -> None:
    repository_id = uuid.uuid4()
    request_id: uuid.UUID
    capability = codex_capability()
    fingerprint = capability_set_fingerprint([capability])
    with Session(database_engine) as db, db.begin():
        repository = RepositoryRegistration(
            id=repository_id,
            canonical_path=str(tmp_path),
            display_name="sample",
            current_branch="main",
            dirty=False,
            write_approved_at=datetime.now(UTC),
        )
        db.add(repository)
        db.flush()
        request = create_execution_request(
            db,
            repository=repository,
            task="Implement a transaction",
            mode="workspace_write",
            preferred_provider=None,
            capabilities=[capability],
        )
        request_id = request.id
        assert db.scalar(select(CodingSession.id)) is None

    try:
        with Session(database_engine) as db, db.begin():
            request, session, replay = confirm_execution_request(
                db,
                request_id=request_id,
                provider=capability,
                model="gpt-test",
                max_duration_seconds=600,
                supplied_fingerprint=fingerprint,
                current_fingerprint=fingerprint,
                idempotency_key="confirm-once",
            )
            session_id = session.id
            assert request.coding_session_id == session.id
            assert replay is False

        with Session(database_engine) as db, db.begin():
            _request, replayed, replay = confirm_execution_request(
                db,
                request_id=request_id,
                provider=capability,
                model="gpt-test",
                max_duration_seconds=600,
                supplied_fingerprint=fingerprint,
                current_fingerprint=fingerprint,
                idempotency_key="confirm-once",
            )
            assert replay is True
            assert replayed.id == session_id
            assert db.scalars(select(CodingSession)).all() == [replayed]
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(ExecutionRequest).where(ExecutionRequest.id == request_id))
            db.execute(delete(CodingSession).where(CodingSession.repository_id == repository_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )


def test_stale_capability_confirmation_is_rejected(database_engine: Engine, tmp_path: Path) -> None:
    repository_id = uuid.uuid4()
    old = codex_capability(version="old")
    new = codex_capability(version="new")
    with Session(database_engine) as db, db.begin():
        repository = RepositoryRegistration(
            id=repository_id,
            canonical_path=str(tmp_path),
            display_name="sample",
            current_branch="main",
            dirty=False,
        )
        db.add(repository)
        db.flush()
        request = create_execution_request(
            db,
            repository=repository,
            task="Inspect",
            mode="read_only",
            preferred_provider=None,
            capabilities=[old],
        )
        request_id = request.id

    try:
        with Session(database_engine) as db, db.begin():
            try:
                confirm_execution_request(
                    db,
                    request_id=request_id,
                    provider=new,
                    model="gpt-test",
                    max_duration_seconds=600,
                    supplied_fingerprint=capability_set_fingerprint([old]),
                    current_fingerprint=capability_set_fingerprint([new]),
                    idempotency_key="stale",
                )
            except ApiError as exc:
                assert exc.code == "STALE_CONFIRMATION"
            else:
                raise AssertionError("expected stale confirmation rejection")
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(ExecutionRequest).where(ExecutionRequest.id == request_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )


def test_simultaneous_confirmations_create_one_session(
    database_engine: Engine, tmp_path: Path
) -> None:
    repository_id = uuid.uuid4()
    capability = codex_capability()
    fingerprint = capability_set_fingerprint([capability])
    with Session(database_engine) as db, db.begin():
        repository = RepositoryRegistration(
            id=repository_id,
            canonical_path=str(tmp_path),
            display_name="sample",
            current_branch="main",
            dirty=False,
        )
        db.add(repository)
        db.flush()
        request_id = create_execution_request(
            db,
            repository=repository,
            task="Concurrent analysis",
            mode="read_only",
            preferred_provider=None,
            capabilities=[capability],
        ).id

    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def confirm(key: str) -> None:
        try:
            with Session(database_engine) as db, db.begin():
                barrier.wait(timeout=5)
                confirm_execution_request(
                    db,
                    request_id=request_id,
                    provider=capability,
                    model="gpt-test",
                    max_duration_seconds=600,
                    supplied_fingerprint=fingerprint,
                    current_fingerprint=fingerprint,
                    idempotency_key=key,
                )
            outcomes.append("created")
        except ApiError as exc:
            outcomes.append(exc.code)

    threads = [threading.Thread(target=confirm, args=(f"client-{index}",)) for index in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)

    try:
        assert sorted(outcomes) == ["CONFIRMATION_ALREADY_USED", "created"]
        with Session(database_engine) as db:
            sessions = db.scalars(
                select(CodingSession).where(CodingSession.repository_id == repository_id)
            ).all()
            assert len(sessions) == 1
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(ExecutionRequest).where(ExecutionRequest.id == request_id))
            db.execute(delete(CodingSession).where(CodingSession.repository_id == repository_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )


def test_active_codex_session_blocks_other_provider_on_same_repository(
    database_engine: Engine, tmp_path: Path
) -> None:
    repository_id = uuid.uuid4()
    codex = codex_capability()
    antigravity = replace(
        codex,
        provider_id="antigravity",
        display_name="Google Antigravity",
        human_approvals_supported=False,
        network_control_supported=None,
    )
    capabilities = [codex, antigravity]
    fingerprint = capability_set_fingerprint(capabilities)
    with Session(database_engine) as db, db.begin():
        repository = RepositoryRegistration(
            id=repository_id,
            canonical_path=str(tmp_path),
            display_name="sample",
            current_branch="main",
            dirty=False,
        )
        db.add(repository)
        db.flush()
        first = create_execution_request(
            db,
            repository=repository,
            task="First analysis",
            mode="read_only",
            preferred_provider="codex",
            capabilities=capabilities,
        )
        second = create_execution_request(
            db,
            repository=repository,
            task="Second analysis",
            mode="read_only",
            preferred_provider="antigravity",
            capabilities=capabilities,
        )
        first_id, second_id = first.id, second.id

    try:
        with Session(database_engine) as db, db.begin():
            confirm_execution_request(
                db,
                request_id=first_id,
                provider=codex,
                model="gpt-test",
                max_duration_seconds=600,
                supplied_fingerprint=fingerprint,
                current_fingerprint=fingerprint,
                idempotency_key="codex-first",
            )
        with Session(database_engine) as db, db.begin():
            try:
                confirm_execution_request(
                    db,
                    request_id=second_id,
                    provider=antigravity,
                    model="gemini-test",
                    max_duration_seconds=600,
                    supplied_fingerprint=fingerprint,
                    current_fingerprint=fingerprint,
                    idempotency_key="antigravity-second",
                )
            except ApiError as exc:
                assert exc.code == "CODING_CONCURRENCY_LIMIT"
            else:
                raise AssertionError("expected shared repository lock")
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(
                delete(ExecutionRequest).where(ExecutionRequest.repository_id == repository_id)
            )
            db.execute(delete(CodingSession).where(CodingSession.repository_id == repository_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )
