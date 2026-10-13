from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import cast

import pytest
from daftar_api.db import engine as app_engine
from daftar_api.domain import EventType, RunState
from daftar_api.errors import ApiError
from daftar_api.missions import cancel_mission, create_mission, transition_run
from daftar_api.models import Job, Run, RunEvent
from daftar_api.schemas import RunCreate
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session


def create_project(client: TestClient) -> str:
    response = client.post(
        "/api/v1/projects",
        json={"name": f"Mission Project {uuid.uuid4()}"},
    )
    assert response.status_code == 201
    return cast(str, response.json()["id"])


def test_create_retry_discovery_and_snapshot_are_persisted(
    client: TestClient, db_session: Session
) -> None:
    project_id = create_project(client)
    payload = {"request_text": "Build a reliable planner", "title": "Reliable Planner"}

    created = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers={"Idempotency-Key": "mission-create-1"},
        json=payload,
    )
    retried = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers={"Idempotency-Key": "mission-create-1"},
        json=payload,
    )

    assert created.status_code == 201
    assert retried.status_code == 200
    assert retried.json() == created.json()
    run = created.json()["run"]
    assert run["state"] == "QUEUED"
    assert run["next_seq"] == 3
    assert created.json()["current_plan"] is None
    assert created.json()["pending_approval"] is None

    list_response = client.get(f"/api/v1/projects/{project_id}/runs")
    snapshot_response = client.get(f"/api/v1/runs/{run['id']}")
    assert list_response.status_code == 200
    assert [item["id"] for item in list_response.json()["items"]] == [run["id"]]
    assert snapshot_response.json() == created.json()

    run_id = uuid.UUID(run["id"])
    assert db_session.scalar(select(func.count()).select_from(Job).where(Job.run_id == run_id)) == 1
    events = list(
        db_session.scalars(
            select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.run_seq)
        ).all()
    )
    assert [(event.run_seq, event.event_type) for event in events] == [
        (1, "run.created"),
        (2, "run.queued"),
    ]


def test_idempotency_key_reuse_with_different_content_conflicts(client: TestClient) -> None:
    project_id = create_project(client)
    headers = {"Idempotency-Key": "mission-conflict-1"}
    first = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers=headers,
        json={"request_text": "First request"},
    )
    conflict = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers=headers,
        json={"request_text": "Different request"},
    )

    assert first.status_code == 201
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_create_mission_requires_an_existing_project(client: TestClient) -> None:
    response = client.post(
        f"/api/v1/projects/{uuid.uuid4()}/runs",
        headers={"Idempotency-Key": "missing-project"},
        json={"request_text": "Cannot be queued"},
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "PROJECT_NOT_FOUND"


def test_cancellation_is_idempotent_and_appends_one_event(
    client: TestClient, db_session: Session
) -> None:
    project_id = create_project(client)
    created = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers={"Idempotency-Key": "cancel-idempotent"},
        json={"request_text": "Cancel me"},
    )
    run_id = created.json()["run"]["id"]

    first = client.post(f"/api/v1/runs/{run_id}/cancel")
    second = client.post(f"/api/v1/runs/{run_id}/cancel")

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert first.json()["run"]["state"] == "CANCELLED"
    events = list(
        db_session.scalars(
            select(RunEvent).where(RunEvent.run_id == uuid.UUID(run_id)).order_by(RunEvent.run_seq)
        ).all()
    )
    assert [event.event_type for event in events].count("run.cancelled") == 1
    assert [event.run_seq for event in events] == [1, 2, 3]


def test_invalid_terminal_cancellation_returns_conflict(
    client: TestClient, db_session: Session
) -> None:
    project_id = create_project(client)
    created = client.post(
        f"/api/v1/projects/{project_id}/runs",
        headers={"Idempotency-Key": "failed-cancel"},
        json={"request_text": "Fail before cancellation"},
    )
    run_id = uuid.UUID(created.json()["run"]["id"])
    with db_session.begin_nested():
        run = db_session.get(Run, run_id)
        assert run is not None
        transition_run(
            db_session,
            run,
            RunState.FAILED,
            EventType.RUN_FAILED,
            error_code="TEST_FAILURE",
        )

    response = client.post(f"/api/v1/runs/{run_id}/cancel")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_RUN_TRANSITION"


def test_mission_creation_rolls_back_all_side_effects(
    committed_project_id: uuid.UUID,
) -> None:
    idempotency_key = f"rollback-{uuid.uuid4()}"
    with Session(app_engine) as session:
        transaction = session.begin()
        run, _created = create_mission(
            session,
            committed_project_id,
            RunCreate(request_text="This transaction will roll back"),
            idempotency_key,
        )
        run_id = run.id
        transaction.rollback()

    with Session(app_engine) as session:
        assert (
            session.scalar(
                select(func.count()).select_from(Run).where(Run.idempotency_key == idempotency_key)
            )
            == 0
        )
        assert (
            session.scalar(select(func.count()).select_from(Job).where(Job.run_id == run_id)) == 0
        )
        assert (
            session.scalar(
                select(func.count()).select_from(RunEvent).where(RunEvent.run_id == run_id)
            )
            == 0
        )


def test_concurrent_identical_creates_have_one_set_of_side_effects(
    committed_project_id: uuid.UUID,
) -> None:
    key = f"concurrent-create-{uuid.uuid4()}"
    payload = RunCreate(request_text="Exactly once mission", title="Exactly once")

    def create_once() -> tuple[uuid.UUID, bool]:
        with Session(app_engine) as session, session.begin():
            run, created = create_mission(session, committed_project_id, payload, key)
            return run.id, created

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _index: create_once(), range(2)))

    assert len({run_id for run_id, _created in results}) == 1
    assert sorted(created for _run_id, created in results) == [False, True]
    run_id = results[0][0]
    with Session(app_engine) as session:
        assert (
            session.scalar(select(func.count()).select_from(Job).where(Job.run_id == run_id)) == 1
        )
        assert (
            session.scalar(
                select(func.count()).select_from(RunEvent).where(RunEvent.run_id == run_id)
            )
            == 2
        )


def test_concurrent_cancellation_appends_once(committed_project_id: uuid.UUID) -> None:
    with Session(app_engine) as session, session.begin():
        run, _created = create_mission(
            session,
            committed_project_id,
            RunCreate(request_text="Cancel concurrently"),
            f"cancel-race-{uuid.uuid4()}",
        )
        run_id = run.id

    def cancel_once() -> bool:
        with Session(app_engine) as session, session.begin():
            _run, changed = cancel_mission(session, run_id)
            return changed

    with ThreadPoolExecutor(max_workers=2) as executor:
        changed = list(executor.map(lambda _index: cancel_once(), range(2)))

    assert sorted(changed) == [False, True]
    with Session(app_engine) as session:
        persisted_run = session.get(Run, run_id)
        assert persisted_run is not None and persisted_run.state == RunState.CANCELLED.value
        assert (
            session.scalar(
                select(func.count())
                .select_from(RunEvent)
                .where(
                    RunEvent.run_id == run_id,
                    RunEvent.event_type == EventType.RUN_CANCELLED.value,
                )
            )
            == 1
        )


def test_transition_guard_rejects_invalid_state_change(committed_project_id: uuid.UUID) -> None:
    with Session(app_engine) as session, session.begin():
        run, _created = create_mission(
            session,
            committed_project_id,
            RunCreate(request_text="Guard transition"),
            f"transition-{uuid.uuid4()}",
        )
        with pytest.raises(ApiError, match="cannot transition"):
            transition_run(session, run, RunState.PLAN_APPROVED)
