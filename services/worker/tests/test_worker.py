from __future__ import annotations

import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier

import pytest
from daftar_api.config import Settings
from daftar_api.db import SessionLocal
from daftar_api.db import engine as app_engine
from daftar_api.domain import ApprovalDecision, EventType, JobState, RunState
from daftar_api.errors import ApiError
from daftar_api.job_queue import LeaseLostError, claim_next_job
from daftar_api.missions import cancel_mission, create_mission
from daftar_api.models import Approval, Job, Plan, Run, RunEvent
from daftar_api.planning import (
    ArchitectureComponent,
    ManagerOutline,
    PlanningArtifact,
    PlanningMilestone,
    ProductPlan,
)
from daftar_api.planning_service import decide_approval, persist_planning_result
from daftar_api.schemas import ApprovalDecisionRequest, RunCreate
from daftar_worker.checkpoints import finalize_terminal_checkpoint
from daftar_worker.graph import PlanningState, build_planning_graph
from daftar_worker.provider import DeterministicPlanningProvider
from daftar_worker.worker import PlanningWorker, planning_checkpointer, typed_session_factory
from langgraph.checkpoint.postgres import PostgresSaver
from psycopg_pool import ConnectionPool
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session


def manager_fixture() -> ManagerOutline:
    return ManagerOutline(
        problem_statement="Students need a durable habit tracker.",
        goals=["Track daily habits"],
        scope=["Habit creation", "Daily completion"],
        assumptions=["A local database is available"],
        constraints=["No automatic deployment"],
        architecture_overview="Use an API backed by PostgreSQL.",
        components=[
            ArchitectureComponent(name="API", responsibility="Validate and persist habits")
        ],
        dependencies=["PostgreSQL"],
        technical_risks=["Offline conflict resolution"],
        proposed_milestones=[PlanningMilestone(name="MVP", outcome="Habits are trackable")],
        open_questions=[],
    )


def plan_fixture(*, revised: bool = False) -> ProductPlan:
    criterion = "Keyboard navigation is verified" if revised else "Habits survive restart"
    return ProductPlan.model_validate(
        {
            "summary": "Build an accessible tracker." if revised else "Build the tracker MVP.",
            "functional_requirements": ["Users can create habits"],
            "nonfunctional_requirements": ["Meet WCAG AA"] if revised else ["Persist data"],
            "assumptions": [],
            "open_questions": [],
            "tasks": [
                {
                    "ordinal": 1,
                    "title": "Implement habit storage",
                    "description": "Persist habits and completion state.",
                    "assignee_role": "ENGINEER",
                    "acceptance_criteria": [criterion],
                    "dependencies": [],
                    "priority": "must",
                }
            ],
        }
    )


def create_job(project_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    with Session(app_engine) as db, db.begin():
        run, _ = create_mission(
            db,
            project_id,
            RunCreate(request_text="Build a student habit tracker"),
            f"worker-{uuid.uuid4()}",
        )
        job = db.scalar(select(Job).where(Job.run_id == run.id))
        assert job is not None
        return run.id, job.id


def worker_settings() -> Settings:
    return Settings(
        GEMINI_API_KEY="test-only",
        worker_lease_seconds=30,
        worker_poll_seconds=0.1,
    )


class LeaseObservingProvider(DeterministicPlanningProvider):
    def __init__(self, job_id: uuid.UUID) -> None:
        super().__init__(manager_fixture(), plan_fixture())
        self.job_id = job_id
        self.before: datetime | None = None
        self.after: datetime | None = None

    def create_manager_outline(self, *args, **kwargs):  # type: ignore[no-untyped-def]
        with Session(app_engine) as db:
            job = db.get(Job, self.job_id)
            assert job is not None
            self.before = job.lease_until
        time.sleep(2.4)
        with Session(app_engine) as db:
            job = db.get(Job, self.job_id)
            assert job is not None
            self.after = job.lease_until
        return super().create_manager_outline(*args, **kwargs)


def test_worker_persists_plan_approval_and_truthful_events(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, job_id = create_job(committed_project_id)
    provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        provider,
        checkpointer,
        worker_settings(),
        worker_id="integration-worker",
    )

    assert worker.run_once() is True

    with Session(app_engine) as db:
        run = db.get(Run, run_id)
        job = db.get(Job, job_id)
        plans = list(db.scalars(select(Plan).where(Plan.run_id == run_id)).all())
        approval = db.scalar(select(Approval).where(Approval.run_id == run_id))
        events = list(
            db.scalars(select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.run_seq))
        )
        assert run is not None and run.state == RunState.AWAITING_APPROVAL.value
        assert job is not None and job.state == JobState.SUCCEEDED.value
        assert len(plans) == 1 and plans[0].version == 1
        assert approval is not None and approval.state == "PENDING"
        event_types = [event.event_type for event in events]
        assert event_types.count(EventType.AGENT_STARTED.value) == 2
        assert event_types.count(EventType.AGENT_STOPPED.value) == 2
        assert event_types[-2:] == [
            EventType.PLAN_PROPOSED.value,
            EventType.APPROVAL_REQUESTED.value,
        ]
        assert [event.run_seq for event in events] == list(range(1, len(events) + 1))
    assert provider.manager_inputs[0][0].startswith("Build a student habit tracker\n")
    assert '"source_inspected": false' in provider.manager_inputs[0][0]
    assert '"project_name": "Worker Test ' in provider.manager_inputs[0][0]
    assert provider.product_inputs[0][0] == provider.manager_inputs[0][0]
    assert provider.product_inputs[0][1] == manager_fixture()


def test_planner_recovers_after_a_queue_database_outage(
    committed_project_id: uuid.UUID,
    checkpointer: PostgresSaver,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    run_id, job_id = create_job(committed_project_id)
    provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    worker = PlanningWorker(
        typed_session_factory(SessionLocal), provider, checkpointer, worker_settings()
    )
    run_once = worker.run_once
    waits: list[float] = []

    def recoverable_iteration() -> bool:
        if not waits:
            raise OperationalError(None, None, OSError("private connection detail"))
        worked = run_once()
        worker.request_stop()
        return worked

    monkeypatch.setattr(worker, "run_once", recoverable_iteration)
    monkeypatch.setattr(worker.stop_requested, "wait", waits.append)
    worker.run_forever()

    assert waits == [5.0]
    assert "retrying" in caplog.text and "private connection detail" not in caplog.text
    assert len(provider.manager_inputs) == 1
    with Session(app_engine) as db:
        run = db.get(Run, run_id)
        job = db.get(Job, job_id)
        assert run is not None and run.state == RunState.AWAITING_APPROVAL.value
        assert job is not None and job.state == JobState.SUCCEEDED.value and job.attempts == 1


def test_planner_reconnects_after_its_idle_checkpoint_connection_is_closed(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_job(committed_project_id)
    settings = worker_settings()
    provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    with planning_checkpointer(settings.database_url) as checkpointer:
        assert isinstance(checkpointer.conn, ConnectionPool)
        with checkpointer.conn.connection() as connection:
            checkpoint_pid = connection.info.backend_pid
        with Session(app_engine) as db:
            assert db.scalar(select(func.pg_terminate_backend(checkpoint_pid))) is True
        worker = PlanningWorker(
            typed_session_factory(SessionLocal), provider, checkpointer, settings
        )
        assert worker.run_once()

    with Session(app_engine) as db:
        run = db.get(Run, run_id)
        job = db.get(Job, job_id)
        assert run is not None and run.state == RunState.AWAITING_APPROVAL.value
        assert job is not None and job.state == JobState.SUCCEEDED.value and job.attempts == 1
    assert len(provider.manager_inputs) == 1


def test_long_provider_call_renews_the_job_lease(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    _run_id, job_id = create_job(committed_project_id)
    provider = LeaseObservingProvider(job_id)
    settings = worker_settings().model_copy(update={"worker_lease_seconds": 6.0})
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        provider,
        checkpointer,
        settings,
        worker_id="heartbeat-worker",
    )
    assert worker.run_once() is True
    assert provider.before is not None and provider.after is not None
    assert provider.after > provider.before


def test_shutdown_request_releases_a_recoverable_job(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, job_id = create_job(committed_project_id)
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        DeterministicPlanningProvider(manager_fixture(), plan_fixture()),
        checkpointer,
        worker_settings(),
        worker_id="shutdown-worker",
    )
    worker.request_stop()
    assert worker.run_once() is True
    with Session(app_engine) as db:
        run = db.get(Run, run_id)
        job = db.get(Job, job_id)
        assert run is not None and run.state == RunState.QUEUED.value
        assert job is not None and job.state == JobState.QUEUED.value
        assert job.lease_token is None


def test_checkpointed_artifact_is_reused_without_duplicate_model_calls(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, _job_id = create_job(committed_project_id)
    provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    graph = build_planning_graph(provider, checkpointer)
    initial: PlanningState = {
        "run_id": str(run_id),
        "mission": "Build a student habit tracker",
        "plan_version": 1,
        "prior_plan": None,
        "revision_feedback": None,
    }
    graph.invoke(initial, {"configurable": {"thread_id": str(run_id)}})
    assert len(provider.manager_inputs) == len(provider.product_inputs) == 1

    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        provider,
        checkpointer,
        worker_settings(),
        worker_id="recovery-worker",
    )
    assert worker.run_once() is True
    assert len(provider.manager_inputs) == len(provider.product_inputs) == 1
    with Session(app_engine) as db:
        assert db.scalar(select(func.count()).select_from(Plan).where(Plan.run_id == run_id)) == 1


def test_worker_resumes_an_intermediate_manager_checkpoint(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, _job_id = create_job(committed_project_id)
    provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    graph = build_planning_graph(provider, checkpointer)
    initial: PlanningState = {
        "run_id": str(run_id),
        "mission": "Build a student habit tracker",
        "plan_version": 1,
        "prior_plan": None,
        "revision_feedback": None,
    }
    graph.invoke(
        initial,
        {"configurable": {"thread_id": str(run_id)}},
        interrupt_after=["manager_outline"],
    )
    assert len(provider.manager_inputs) == 1
    assert provider.product_inputs == []

    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        provider,
        checkpointer,
        worker_settings(),
        worker_id="intermediate-recovery-worker",
    )
    assert worker.run_once() is True
    assert len(provider.manager_inputs) == 1
    assert len(provider.product_inputs) == 1
    with Session(app_engine) as db:
        plan = db.scalar(select(Plan).where(Plan.run_id == run_id))
        run = db.get(Run, run_id)
        assert plan is not None and plan.version == 1
        assert run is not None and run.state == RunState.AWAITING_APPROVAL.value


def test_request_changes_resumes_thread_and_creates_version_two(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, _job_id = create_job(committed_project_id)
    first_provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture())
    first_worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        first_provider,
        checkpointer,
        worker_settings(),
        worker_id="revision-worker-v1",
    )
    assert first_worker.run_once() is True
    feedback = "Add accessibility and explicit keyboard testing."
    with Session(app_engine) as db, db.begin():
        approval = db.scalar(
            select(Approval).where(Approval.run_id == run_id, Approval.state == "PENDING")
        )
        assert approval is not None
        decide_approval(
            db,
            approval.id,
            ApprovalDecisionRequest(
                decision=ApprovalDecision.REQUEST_CHANGES,
                expected_plan_version=1,
                feedback=feedback,
            ),
            "revision-decision",
            worker_settings(),
        )

    revision_provider = DeterministicPlanningProvider(manager_fixture(), plan_fixture(revised=True))
    revision_worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        revision_provider,
        checkpointer,
        worker_settings(),
        worker_id="revision-worker-v2",
    )
    assert revision_worker.run_once() is True

    assert revision_provider.manager_inputs[0][1] == plan_fixture()
    assert revision_provider.manager_inputs[0][2] == feedback
    with Session(app_engine) as db:
        plans = list(
            db.scalars(select(Plan).where(Plan.run_id == run_id).order_by(Plan.version)).all()
        )
        pending = db.scalar(
            select(Approval).where(Approval.run_id == run_id, Approval.state == "PENDING")
        )
        run = db.get(Run, run_id)
        assert [plan.version for plan in plans] == [1, 2]
        assert plans[0].summary == "Build the tracker MVP."
        assert plans[1].summary == "Build an accessible tracker."
        assert pending is not None and pending.plan_id == plans[1].id
        assert run is not None and run.state == RunState.AWAITING_APPROVAL.value


def test_concurrent_competing_approval_decisions_have_one_winner(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, _job_id = create_job(committed_project_id)
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        DeterministicPlanningProvider(manager_fixture(), plan_fixture()),
        checkpointer,
        worker_settings(),
        worker_id="decision-race-worker",
    )
    assert worker.run_once() is True
    with Session(app_engine) as db:
        approval_id = db.scalar(select(Approval.id).where(Approval.run_id == run_id))
        assert approval_id is not None
    barrier = Barrier(2)

    def decide(decision: ApprovalDecision) -> str:
        barrier.wait()
        try:
            with Session(app_engine) as db, db.begin():
                decide_approval(
                    db,
                    approval_id,
                    ApprovalDecisionRequest(decision=decision, expected_plan_version=1),
                    f"race-{decision.value}",
                    worker_settings(),
                )
            return decision.value
        except ApiError as exc:
            return exc.code

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(decide, [ApprovalDecision.APPROVE, ApprovalDecision.REJECT]))

    assert results.count("APPROVAL_ALREADY_RESOLVED") == 1
    assert len(set(results) & {"approve", "reject"}) == 1
    with Session(app_engine) as db:
        resolved_count = db.scalar(
            select(func.count())
            .select_from(RunEvent)
            .where(
                RunEvent.run_id == run_id,
                RunEvent.event_type == EventType.APPROVAL_RESOLVED.value,
            )
        )
        assert resolved_count == 1


def test_approved_plan_finalizes_the_graph_interrupt(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, _job_id = create_job(committed_project_id)
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        DeterministicPlanningProvider(manager_fixture(), plan_fixture()),
        checkpointer,
        worker_settings(),
        worker_id="terminal-checkpoint-worker",
    )
    assert worker.run_once() is True
    with Session(app_engine) as db, db.begin():
        approval = db.scalar(select(Approval).where(Approval.run_id == run_id))
        assert approval is not None
        decide_approval(
            db,
            approval.id,
            ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE, expected_plan_version=1),
            "terminal-checkpoint-decision",
            worker_settings(),
        )

    assert finalize_terminal_checkpoint(run_id, ApprovalDecision.APPROVE, 1, worker_settings())
    graph = build_planning_graph(
        DeterministicPlanningProvider(manager_fixture(), plan_fixture()), checkpointer
    )
    snapshot = graph.get_state({"configurable": {"thread_id": str(run_id)}})
    assert snapshot.next == ()


def test_stale_worker_cannot_persist_a_plan(
    committed_project_id: uuid.UUID,
) -> None:
    run_id, job_id = create_job(committed_project_id)
    with Session(app_engine) as db, db.begin():
        first = claim_next_job(db, "old-worker", lease_duration=timedelta(seconds=1))
        assert first is not None and first.lease_token is not None
        old_token = first.lease_token
    with Session(app_engine) as db, db.begin():
        job = db.get(Job, job_id)
        assert job is not None and job.lease_until is not None
        replacement = claim_next_job(
            db,
            "new-worker",
            now=job.lease_until + timedelta(seconds=1),
            lease_duration=timedelta(seconds=30),
        )
        assert replacement is not None
    artifact = {
        "manager": manager_fixture().model_dump(mode="json"),
        "product_plan": plan_fixture().model_dump(mode="json"),
    }
    with Session(app_engine) as db, db.begin():
        try:
            persist_planning_result(
                db,
                job_id,
                "old-worker",
                old_token,
                PlanningArtifact.model_validate(artifact),
                1,
            )
        except LeaseLostError:
            pass
        else:
            raise AssertionError("stale worker unexpectedly persisted a plan")
    with Session(app_engine) as db:
        assert db.scalar(select(func.count()).select_from(Plan).where(Plan.run_id == run_id)) == 0


class CancellingProvider(DeterministicPlanningProvider):
    def __init__(self, run_id: uuid.UUID) -> None:
        super().__init__(manager_fixture(), plan_fixture())
        self.run_id = run_id

    def create_product_plan(self, *args, **kwargs):  # type: ignore[no-untyped-def]
        with Session(app_engine) as db, db.begin():
            cancel_mission(db, self.run_id)
        return super().create_product_plan(*args, **kwargs)


def test_cancellation_during_model_execution_discards_late_output(
    committed_project_id: uuid.UUID, checkpointer: PostgresSaver
) -> None:
    run_id, job_id = create_job(committed_project_id)
    worker = PlanningWorker(
        typed_session_factory(SessionLocal),
        CancellingProvider(run_id),
        checkpointer,
        worker_settings(),
        worker_id="cancel-race-worker",
    )
    assert worker.run_once() is True
    with Session(app_engine) as db:
        run = db.get(Run, run_id)
        job = db.get(Job, job_id)
        assert run is not None and run.state == RunState.CANCELLED.value
        assert job is not None and job.state == JobState.CANCELLED.value
        assert db.scalar(select(func.count()).select_from(Plan).where(Plan.run_id == run_id)) == 0
