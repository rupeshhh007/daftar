from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from daftar_api.db import engine as app_engine
from daftar_api.domain import EventType, JobState, RunState
from daftar_api.job_queue import (
    LeaseLostError,
    claim_next_job,
    complete_job,
    lock_owned_job,
    planning_queue_status,
    release_job_for_retry,
    renew_job_lease,
)
from daftar_api.missions import cancel_mission, create_mission, transition_run
from daftar_api.models import LOCAL_WORKSPACE_ID, Job, Run, RunEvent
from daftar_api.schemas import RunCreate
from sqlalchemy import func, select
from sqlalchemy.orm import Session


def create_queued_job(
    project_id: uuid.UUID, *, max_attempts: int = 3
) -> tuple[uuid.UUID, uuid.UUID]:
    with Session(app_engine) as session, session.begin():
        run, _created = create_mission(
            session,
            project_id,
            RunCreate(request_text="Queue test mission"),
            f"queue-{uuid.uuid4()}",
        )
        job = session.scalar(select(Job).where(Job.run_id == run.id))
        assert job is not None
        job.max_attempts = max_attempts
        return run.id, job.id


def test_planning_queue_status_distinguishes_runnable_jobs_and_leases(
    committed_project_id: uuid.UUID,
) -> None:
    now = datetime.now(UTC)
    ready, delayed, leased, expired, completed = [
        create_queued_job(committed_project_id)[1] for _ in range(5)
    ]
    with Session(app_engine) as db, db.begin():
        ready_job = db.get(Job, ready)
        delayed_job = db.get(Job, delayed)
        completed_job = db.get(Job, completed)
        assert ready_job and delayed_job and completed_job
        ready_job.available_at = now - timedelta(seconds=30)
        delayed_job.available_at = now + timedelta(seconds=30)
        completed_job.state = JobState.SUCCEEDED.value
        for job_id, lease_until in [(leased, now + timedelta(seconds=1)), (expired, now)]:
            job = db.get(Job, job_id)
            assert job is not None
            job.state = JobState.RUNNING.value
            job.lease_owner = "fixture-worker"
            job.lease_token = uuid.uuid4()
            job.lease_until = lease_until
        db.flush()
        assert planning_queue_status(db, now=now) == {
            "ready_jobs": 1,
            "delayed_jobs": 1,
            "leased_jobs": 1,
            "expired_leases": 1,
            "oldest_ready_seconds": 30,
        }
        expired_job = db.get(Job, expired, populate_existing=True)
        assert expired_job is not None
        assert expired_job.state == JobState.RUNNING.value and expired_job.lease_until == now


@pytest.mark.parametrize("require_chatgpt_policies", [False, True])
def test_concurrent_workers_cannot_claim_the_same_lease(
    committed_project_id: uuid.UUID,
    require_chatgpt_policies: bool,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    if require_chatgpt_policies:
        with Session(app_engine) as db, db.begin():
            run = db.get(Run, run_id)
            assert run is not None
            run.provider_policies = {
                role: {"provider_id": "chatgpt_plan"} for role in ("MANAGER", "PRODUCT_MANAGER")
            }

    def claim(worker_id: str) -> tuple[uuid.UUID, uuid.UUID] | None:
        with Session(app_engine) as session, session.begin():
            job = claim_next_job(
                session, worker_id, require_chatgpt_policies=require_chatgpt_policies
            )
            if job is None:
                return None
            assert job.lease_token is not None
            return job.id, job.lease_token

    with ThreadPoolExecutor(max_workers=2) as executor:
        claims = list(executor.map(claim, ["worker-a", "worker-b"]))

    successful = [claim_result for claim_result in claims if claim_result is not None]
    assert len(successful) == 1
    assert successful[0][0] == job_id

    with Session(app_engine) as session:
        job = session.get(Job, job_id)
        assert job is not None
        assert job.state == JobState.RUNNING.value
        assert job.attempts == 1


def test_scoped_worker_cannot_claim_or_terminalize_other_workspace_jobs(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id, max_attempts=1)
    unrelated_workspace = uuid.uuid4()
    now = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        assert claim_next_job(session, "wrong", workspace_id=unrelated_workspace) is None
        job = session.get(Job, job_id)
        assert job is not None and job.attempts == 0
        claimed = claim_next_job(
            session,
            "owner",
            workspace_id=LOCAL_WORKSPACE_ID,
            now=now,
            lease_duration=timedelta(seconds=1),
        )
        assert claimed is not None and claimed.id == job_id
    with Session(app_engine) as session, session.begin():
        assert (
            claim_next_job(
                session,
                "wrong",
                workspace_id=unrelated_workspace,
                now=now + timedelta(seconds=2),
            )
            is None
        )
        run = session.get(Run, run_id)
        job = session.get(Job, job_id)
        assert run is not None and run.state == RunState.QUEUED.value
        assert job is not None and job.state == JobState.RUNNING.value


def test_expired_lease_is_reclaimed_and_stale_owner_is_fenced(
    committed_project_id: uuid.UUID,
) -> None:
    _run_id, job_id = create_queued_job(committed_project_id)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        first = claim_next_job(
            session,
            "worker-old",
            now=claimed_at,
            lease_duration=timedelta(seconds=1),
        )
        assert first is not None and first.lease_token is not None
        first_token = first.lease_token

    reclaimed_at = claimed_at + timedelta(seconds=2)
    with Session(app_engine) as session, session.begin():
        second = claim_next_job(
            session,
            "worker-new",
            now=reclaimed_at,
            lease_duration=timedelta(seconds=10),
        )
        assert second is not None and second.lease_token is not None
        second_token = second.lease_token
        assert second.id == job_id
        assert second_token != first_token
        assert second.attempts == 2

    with Session(app_engine) as session, session.begin(), pytest.raises(LeaseLostError):
        complete_job(session, job_id, "worker-old", first_token, now=reclaimed_at)

    with Session(app_engine) as session, session.begin():
        renewed = renew_job_lease(
            session,
            job_id,
            "worker-new",
            second_token,
            now=reclaimed_at,
            lease_duration=timedelta(seconds=20),
        )
        assert renewed.lease_until == reclaimed_at + timedelta(seconds=20)
        completed = complete_job(
            session,
            job_id,
            "worker-new",
            second_token,
            now=reclaimed_at + timedelta(seconds=1),
        )
        assert completed.state == JobState.SUCCEEDED.value
        assert completed.lease_token is None


def test_expired_planning_lease_is_reclaimed_once_and_stale_owner_is_fenced(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        first = claim_next_job(
            session,
            "planning-worker-old",
            now=claimed_at,
            lease_duration=timedelta(seconds=1),
        )
        assert first is not None and first.lease_token is not None
        first_token = first.lease_token
        run = session.get(Run, run_id)
        assert run is not None
        transition_run(session, run, RunState.PLANNING)

    reclaim_time = claimed_at + timedelta(seconds=2)

    def reclaim(worker_id: str) -> tuple[str, uuid.UUID] | None:
        with Session(app_engine) as session, session.begin():
            claimed = claim_next_job(
                session,
                worker_id,
                now=reclaim_time,
                lease_duration=timedelta(seconds=10),
            )
            if claimed is None:
                return None
            assert claimed.lease_token is not None
            return claimed.lease_owner or "", claimed.lease_token

    with ThreadPoolExecutor(max_workers=2) as executor:
        claims = list(executor.map(reclaim, ["planning-worker-new-a", "planning-worker-new-b"]))

    successful = [claim for claim in claims if claim is not None]
    assert len(successful) == 1
    new_owner, new_token = successful[0]
    assert new_owner in {"planning-worker-new-a", "planning-worker-new-b"}
    assert new_token != first_token

    with Session(app_engine) as session, session.begin(), pytest.raises(LeaseLostError):
        complete_job(session, job_id, "planning-worker-old", first_token, now=reclaim_time)

    with Session(app_engine) as session:
        run = session.get(Run, run_id)
        job = session.get(Job, job_id)
        assert run is not None and run.state == RunState.PLANNING.value
        assert job is not None and job.state == JobState.RUNNING.value
        assert job.attempts == 2
        assert job.lease_owner == new_owner
        assert job.lease_token == new_token


def test_expired_final_attempt_fails_job_and_run_transactionally(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id, max_attempts=1)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(
            session,
            "single-attempt-worker",
            now=claimed_at,
            lease_duration=timedelta(seconds=1),
        )
        assert claimed is not None

    with Session(app_engine) as session, session.begin():
        assert (
            claim_next_job(
                session,
                "recovery-worker",
                now=claimed_at + timedelta(seconds=2),
            )
            is None
        )

    with Session(app_engine) as session:
        job = session.get(Job, job_id)
        run = session.get(Run, run_id)
        assert job is not None and job.state == JobState.FAILED.value
        assert job.lease_token is None
        assert run is not None and run.state == RunState.FAILED.value
        assert run.error_code == "JOB_RETRIES_EXHAUSTED"
        assert (
            session.scalar(
                select(func.count())
                .select_from(RunEvent)
                .where(
                    RunEvent.run_id == run_id,
                    RunEvent.event_type == EventType.RUN_FAILED.value,
                )
            )
            == 1
        )


def test_expired_job_does_not_resurrect_a_terminal_run(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(
            session,
            "terminal-worker",
            now=claimed_at,
            lease_duration=timedelta(seconds=1),
        )
        assert claimed is not None and claimed.lease_token is not None
        run = session.get(Run, run_id)
        assert run is not None
        transition_run(session, run, RunState.FAILED, EventType.RUN_FAILED)

    after_expiry = claimed_at + timedelta(seconds=2)
    with Session(app_engine) as session, session.begin():
        assert claim_next_job(session, "replacement-worker", now=after_expiry) is None

    with Session(app_engine) as session:
        run = session.get(Run, run_id)
        job = session.get(Job, job_id)
        assert run is not None and run.state == RunState.FAILED.value
        assert job is not None and job.state == JobState.RUNNING.value
        assert job.lease_owner == "terminal-worker"


def test_cancellation_invalidates_an_active_worker_lease(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(session, "cancelled-worker")
        assert claimed is not None and claimed.lease_token is not None
        lease_token = claimed.lease_token

    with Session(app_engine) as session, session.begin():
        run, changed = cancel_mission(session, run_id)
        assert changed is True
        assert run.state == RunState.CANCELLED.value

    with Session(app_engine) as session, session.begin(), pytest.raises(LeaseLostError):
        lock_owned_job(session, job_id, "cancelled-worker", lease_token)

    with Session(app_engine) as session:
        job = session.get(Job, job_id)
        assert job is not None and job.state == JobState.CANCELLED.value
        assert job.lease_token is None


def test_worker_can_release_for_bounded_delayed_retry(
    committed_project_id: uuid.UUID,
) -> None:
    _run_id, job_id = create_queued_job(committed_project_id, max_attempts=2)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(session, "retry-worker", now=claimed_at)
        assert claimed is not None and claimed.lease_token is not None
        lease_token = claimed.lease_token

    available_at = claimed_at + timedelta(seconds=10)
    with Session(app_engine) as session, session.begin():
        released = release_job_for_retry(
            session,
            job_id,
            "retry-worker",
            lease_token,
            "temporary failure",
            retry_delay=timedelta(seconds=10),
            now=claimed_at,
        )
        assert released.state == JobState.QUEUED.value
        assert released.available_at == available_at
        assert released.last_error == "temporary failure"
        assert released.lease_token is None

    with Session(app_engine) as session, session.begin():
        assert claim_next_job(session, "too-early", now=available_at - timedelta(seconds=1)) is None
        reclaimed = claim_next_job(session, "retry-worker", now=available_at)
        assert reclaimed is not None
        assert reclaimed.id == job_id
        assert reclaimed.attempts == 2

    with Session(app_engine) as session, pytest.raises(ValueError, match="cannot be negative"):
        release_job_for_retry(
            session,
            job_id,
            "retry-worker",
            uuid.uuid4(),
            "invalid delay",
            retry_delay=timedelta(seconds=-1),
        )


def test_graceful_planning_retry_returns_run_to_queue_transactionally(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    claimed_at = datetime.now(UTC)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(session, "graceful-retry-worker", now=claimed_at)
        assert claimed is not None and claimed.lease_token is not None
        lease_token = claimed.lease_token
        run = session.get(Run, run_id)
        assert run is not None
        transition_run(session, run, RunState.PLANNING)

    retry_at = claimed_at + timedelta(seconds=5)
    with Session(app_engine) as session, session.begin():
        released = release_job_for_retry(
            session,
            job_id,
            "graceful-retry-worker",
            lease_token,
            "provider temporarily unavailable",
            retry_delay=timedelta(seconds=5),
            now=claimed_at,
        )
        assert released.state == JobState.QUEUED.value
        run = session.get(Run, run_id)
        assert run is not None and run.state == RunState.QUEUED.value

    with Session(app_engine) as session, session.begin():
        reclaimed = claim_next_job(session, "graceful-replacement", now=retry_at)
        assert reclaimed is not None and reclaimed.id == job_id
        assert reclaimed.attempts == 2

    with Session(app_engine) as session:
        events = list(
            session.scalars(
                select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.run_seq)
            ).all()
        )
        assert [(event.run_seq, event.event_type) for event in events] == [
            (1, EventType.RUN_CREATED.value),
            (2, EventType.RUN_QUEUED.value),
            (3, EventType.RUN_STATE_CHANGED.value),
            (4, EventType.RUN_QUEUED.value),
        ]


def test_completion_and_cancellation_are_linearizable(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_queued_job(committed_project_id)
    with Session(app_engine) as session, session.begin():
        claimed = claim_next_job(session, "race-worker")
        assert claimed is not None and claimed.lease_token is not None
        lease_token = claimed.lease_token

    barrier = Barrier(2)

    def finish() -> str:
        barrier.wait()
        try:
            with Session(app_engine) as session, session.begin():
                complete_job(session, job_id, "race-worker", lease_token)
            return "completed"
        except LeaseLostError:
            return "lease-lost"

    def cancel() -> bool:
        barrier.wait()
        with Session(app_engine) as session, session.begin():
            _run, changed = cancel_mission(session, run_id)
            return changed

    with ThreadPoolExecutor(max_workers=2) as executor:
        completion_result = executor.submit(finish)
        cancellation_result = executor.submit(cancel)

    assert cancellation_result.result() is True
    assert completion_result.result() in {"completed", "lease-lost"}
    with Session(app_engine) as session:
        run = session.get(Run, run_id)
        job = session.get(Job, job_id)
        assert run is not None and run.state == RunState.CANCELLED.value
        assert job is not None
        expected_job_state = (
            JobState.SUCCEEDED.value
            if completion_result.result() == "completed"
            else JobState.CANCELLED.value
        )
        assert job.state == expected_job_state
        assert job.lease_token is None
