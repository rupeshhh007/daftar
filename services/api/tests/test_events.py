from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator
from concurrent.futures import ThreadPoolExecutor
from typing import cast

import pytest
from daftar_api import api as api_module
from daftar_api.db import engine as app_engine
from daftar_api.domain import EventType
from daftar_api.events import append_run_event, list_run_events, stream_run_events
from daftar_api.missions import create_mission
from daftar_api.models import Run, RunEvent
from daftar_api.schemas import EventPayload, RunCreate
from fastapi import Request
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session


class ConnectedRequest:
    async def is_disconnected(self) -> bool:
        return False


def create_run(project_id: uuid.UUID) -> uuid.UUID:
    with Session(app_engine) as session, session.begin():
        run, _created = create_mission(
            session,
            project_id,
            RunCreate(request_text="Event test mission"),
            f"events-{uuid.uuid4()}",
        )
        return run.id


def test_concurrent_event_appends_have_contiguous_ordering(
    committed_project_id: uuid.UUID,
) -> None:
    run_id = create_run(committed_project_id)

    def append(index: int) -> int:
        with Session(app_engine) as session, session.begin():
            event = append_run_event(
                session,
                run_id,
                EventType.RUN_STATE_CHANGED,
                EventPayload(message=f"concurrent-{index}"),
            )
            return event.run_seq

    with ThreadPoolExecutor(max_workers=8) as executor:
        assigned = list(executor.map(append, range(16)))

    assert sorted(assigned) == list(range(3, 19))
    with Session(app_engine) as session:
        events = list_run_events(session, run_id)
        assert [event.run_seq for event in events] == list(range(1, 19))


def test_event_and_sequence_increment_roll_back_together(
    committed_project_id: uuid.UUID,
) -> None:
    run_id = create_run(committed_project_id)
    with Session(app_engine) as session:
        transaction = session.begin()
        appended = append_run_event(
            session,
            run_id,
            EventType.RUN_STATE_CHANGED,
            EventPayload(message="rolled back"),
        )
        assert appended.run_seq == 3
        transaction.rollback()

    with Session(app_engine) as session:
        run = session.get(Run, run_id)
        assert run is not None and run.next_seq == 3
        assert (
            session.scalar(
                select(func.count()).select_from(RunEvent).where(RunEvent.run_id == run_id)
            )
            == 2
        )


def test_ordered_replay_starts_strictly_after_cursor(
    committed_project_id: uuid.UUID,
) -> None:
    run_id = create_run(committed_project_id)
    with Session(app_engine) as session, session.begin():
        append_run_event(
            session,
            run_id,
            EventType.RUN_STATE_CHANGED,
            EventPayload(message="third"),
        )

    with Session(app_engine) as session:
        assert [event.run_seq for event in list_run_events(session, run_id, after_seq=1)] == [2, 3]
        assert [event.run_seq for event in list_run_events(session, run_id, after_seq=2)] == [3]
        assert [
            event.run_seq for event in list_run_events(session, run_id, after_seq=0, limit=2)
        ] == [1, 2]


def test_sse_reconnection_replays_persisted_events_after_last_id(
    committed_project_id: uuid.UUID,
) -> None:
    run_id = create_run(committed_project_id)

    async def first_message() -> str:
        stream = stream_run_events(
            cast(Request, ConnectedRequest()),
            run_id,
            after_seq=1,
            session_factory=lambda: Session(app_engine),
            poll_interval_seconds=0,
            heartbeat_seconds=60,
        )
        try:
            return await anext(stream)
        finally:
            await stream.aclose()

    message = asyncio.run(first_message())
    lines = message.strip().splitlines()
    assert lines[0] == "id: 2"
    assert lines[1] == "event: run.queued"
    envelope = json.loads(lines[2].removeprefix("data: "))
    assert envelope["run_seq"] == 2
    assert envelope["type"] == "run.queued"


def test_sse_emits_heartbeat_when_caught_up(committed_project_id: uuid.UUID) -> None:
    run_id = create_run(committed_project_id)

    async def heartbeat() -> str:
        stream = stream_run_events(
            cast(Request, ConnectedRequest()),
            run_id,
            after_seq=2,
            session_factory=lambda: Session(app_engine),
            poll_interval_seconds=0,
            heartbeat_seconds=0,
        )
        try:
            return await anext(stream)
        finally:
            await stream.aclose()

    assert asyncio.run(heartbeat()) == ": heartbeat\n\n"


def test_sse_reconnect_header_overrides_stale_query_cursor(
    client: TestClient,
    committed_project_id: uuid.UUID,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    run_id = create_run(committed_project_id)
    cursors: list[int] = []

    async def finite_stream(
        request: Request,
        streamed_run_id: uuid.UUID,
        after_seq: int,
    ) -> AsyncGenerator[str, None]:
        del request
        assert streamed_run_id == run_id
        cursors.append(after_seq)
        yield ": test-complete\n\n"

    monkeypatch.setattr(api_module, "stream_run_events", finite_stream)
    response = client.get(
        f"/api/v1/runs/{run_id}/events?after_seq=1",
        headers={"Last-Event-ID": "2"},
    )

    assert response.status_code == 200
    assert response.text == ": test-complete\n\n"
    assert cursors == [2]


def test_sse_unknown_run_returns_standard_not_found(client: TestClient) -> None:
    response = client.get(f"/api/v1/runs/{uuid.uuid4()}/events")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "RUN_NOT_FOUND"


@pytest.mark.parametrize(
    ("path_suffix", "headers"),
    [
        ("?after_seq=-1", {}),
        ("", {"Last-Event-ID": "-1"}),
    ],
)
def test_sse_rejects_negative_cursors(
    client: TestClient,
    path_suffix: str,
    headers: dict[str, str],
) -> None:
    response = client.get(f"/api/v1/runs/{uuid.uuid4()}/events{path_suffix}", headers=headers)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
