from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import AsyncGenerator, Callable
from time import monotonic
from typing import Any

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.db import SessionLocal
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.models import Run, RunEvent
from daftar_api.schemas import EventEnvelope, EventPayload
from daftar_api.team_access import stream_access_allowed

SessionFactory = Callable[[], Session]


def append_run_event(
    db: Session,
    run_id: uuid.UUID,
    event_type: EventType,
    payload: EventPayload | dict[str, Any],
    *,
    agent_id: uuid.UUID | None = None,
) -> RunEvent:
    """Append an event after locking the run that owns its sequence counter."""
    run = db.scalar(select(Run).where(Run.id == run_id).with_for_update())
    if run is None:
        raise ApiError(404, "RUN_NOT_FOUND", "Mission was not found")

    event_payload = (
        payload.model_dump(mode="json", exclude_none=True)
        if isinstance(payload, EventPayload)
        else EventPayload.model_validate(payload).model_dump(mode="json", exclude_none=True)
    )
    event = RunEvent(
        run_id=run.id,
        run_seq=run.next_seq,
        event_type=event_type.value,
        agent_id=agent_id,
        payload=event_payload,
    )
    run.next_seq += 1
    db.add(event)
    db.flush()
    return event


def list_run_events(
    db: Session,
    run_id: uuid.UUID,
    after_seq: int = 0,
    *,
    limit: int | None = None,
) -> list[RunEvent]:
    if limit is not None and limit < 1:
        raise ValueError("limit must be positive")
    statement = (
        select(RunEvent)
        .where(RunEvent.run_id == run_id, RunEvent.run_seq > after_seq)
        .order_by(RunEvent.run_seq)
    )
    if limit is not None:
        statement = statement.limit(limit)
    return list(db.scalars(statement).all())


def _load_event_batch(
    session_factory: SessionFactory,
    run_id: uuid.UUID,
    after_seq: int,
    limit: int,
    request: Request,
) -> list[RunEvent] | None:
    with session_factory() as db:
        if not stream_access_allowed(db, request, run_id):
            return None
        return list_run_events(db, run_id, after_seq, limit=limit)


def event_envelope(event: RunEvent) -> EventEnvelope:
    return EventEnvelope(
        event_id=event.id,
        run_id=event.run_id,
        run_seq=event.run_seq,
        type=EventType(event.event_type),
        agent_id=event.agent_id,
        occurred_at=event.occurred_at,
        payload=EventPayload.model_validate(event.payload),
    )


def format_sse_event(event: RunEvent) -> str:
    envelope = event_envelope(event)
    data = json.dumps(envelope.model_dump(mode="json"), separators=(",", ":"))
    return f"id: {event.run_seq}\nevent: {event.event_type}\ndata: {data}\n\n"


async def stream_run_events(
    request: Request,
    run_id: uuid.UUID,
    after_seq: int,
    *,
    session_factory: SessionFactory = SessionLocal,
    poll_interval_seconds: float = 0.5,
    heartbeat_seconds: float = 15.0,
    replay_batch_size: int = 100,
) -> AsyncGenerator[str, None]:
    """Replay committed events after the cursor, then poll for new committed events."""
    if replay_batch_size < 1:
        raise ValueError("replay_batch_size must be positive")
    cursor = after_seq
    last_message_at = monotonic()

    while not await request.is_disconnected():
        events = await asyncio.to_thread(
            _load_event_batch,
            session_factory,
            run_id,
            cursor,
            replay_batch_size,
            request,
        )

        if events is None:
            return

        if events:
            for event in events:
                if await request.is_disconnected():
                    return
                yield format_sse_event(event)
                cursor = event.run_seq
                last_message_at = monotonic()
            continue

        if monotonic() - last_message_at >= heartbeat_seconds:
            yield ": heartbeat\n\n"
            last_message_at = monotonic()

        await asyncio.sleep(poll_interval_seconds)
