from __future__ import annotations

import json
import logging
import random
import signal
import threading
import uuid
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager
from datetime import timedelta
from types import FrameType
from typing import Any, cast

from daftar_api.config import Settings
from daftar_api.domain import AgentRole
from daftar_api.errors import ApiError
from daftar_api.job_queue import (
    LeaseLostError,
    claim_next_job,
    fail_job,
    release_job_for_retry,
    renew_job_lease,
)
from daftar_api.models import Project, ProjectRepository
from daftar_api.planning import PlanningArtifact
from daftar_api.planning_service import (
    begin_planning,
    close_orphaned_agent_activity,
    latest_plan_context,
    persist_planning_result,
    record_agent_started,
    record_agent_stopped,
)
from daftar_api.provider_accounts import validate_connection
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.types import Command
from psycopg import Connection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import ConnectionPool
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as DatabaseTimeoutError
from sqlalchemy.orm import Session, sessionmaker

from daftar_worker.graph import ActivityObserver, PlanningState, build_planning_graph
from daftar_worker.provider import PlanningProvider, ProviderError
from daftar_worker.provider_factory import RolePlanningProvider

logger = logging.getLogger(__name__)


def checkpoint_database_url(database_url: str) -> str:
    return database_url.replace("postgresql+psycopg://", "postgresql://", 1)


@contextmanager
def planning_checkpointer(database_url: str) -> Iterator[PostgresSaver]:
    # Replace a stale connection before the next checkpoint operation, including after a restart
    # while the worker was idle. Each planner uses at most one checkpoint connection.
    with ConnectionPool[Connection[DictRow]](
        checkpoint_database_url(database_url),
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
        min_size=0,
        max_size=1,
        timeout=5,
        num_workers=1,
        check=ConnectionPool.check_connection,
        open=False,
    ) as pool:
        yield PostgresSaver(pool)


class LeaseHeartbeat(AbstractContextManager["LeaseHeartbeat"]):
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        job_id: uuid.UUID,
        worker_id: str,
        lease_token: uuid.UUID,
        lease_seconds: float,
    ) -> None:
        self._session_factory = session_factory
        self._job_id = job_id
        self._worker_id = worker_id
        self._lease_token = lease_token
        self._lease_seconds = lease_seconds
        self._stop = threading.Event()
        self._lost = threading.Event()
        self._thread = threading.Thread(
            target=self._run, name="daftar-lease-heartbeat", daemon=True
        )

    @property
    def lost(self) -> bool:
        return self._lost.is_set()

    def _run(self) -> None:
        interval = max(1.0, self._lease_seconds / 3)
        while not self._stop.wait(interval):
            try:
                with self._session_factory() as db, db.begin():
                    renew_job_lease(
                        db,
                        self._job_id,
                        self._worker_id,
                        self._lease_token,
                        lease_duration=timedelta(seconds=self._lease_seconds),
                    )
            except Exception:
                logger.warning("Planning lease renewal failed; result will be discarded")
                self._lost.set()
                return

    def __enter__(self) -> LeaseHeartbeat:
        self._thread.start()
        return self

    def __exit__(self, *args: object) -> None:
        self._stop.set()
        self._thread.join(timeout=5)


class DatabaseActivityObserver(ActivityObserver):
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        job_id: uuid.UUID,
        worker_id: str,
        lease_token: uuid.UUID,
    ) -> None:
        self._session_factory = session_factory
        self._job_id = job_id
        self._worker_id = worker_id
        self._lease_token = lease_token

    def started(self, role: AgentRole, activity: str) -> None:
        with self._session_factory() as db, db.begin():
            record_agent_started(
                db, self._job_id, self._worker_id, self._lease_token, role, activity
            )

    def stopped(self, role: AgentRole, activity: str, *, failed: bool) -> None:
        with self._session_factory() as db, db.begin():
            record_agent_stopped(
                db,
                self._job_id,
                self._worker_id,
                self._lease_token,
                role,
                activity,
                failed=failed,
            )


class PlanningWorker:
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        provider: PlanningProvider | None,
        checkpointer: PostgresSaver,
        settings: Settings,
        *,
        worker_id: str | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._provider = provider
        self._checkpointer = checkpointer
        self._settings = settings
        self.worker_id = worker_id or f"worker-{uuid.uuid4()}"
        self.stop_requested = threading.Event()

    def request_stop(self) -> None:
        self.stop_requested.set()

    def _claim(self) -> tuple[uuid.UUID, uuid.UUID, int] | None:
        with self._session_factory() as db, db.begin():
            job = claim_next_job(
                db,
                self.worker_id,
                lease_duration=timedelta(seconds=self._settings.worker_lease_seconds),
                workspace_id=None
                if self._settings.planning_provider == "workspace"
                else self._settings.planning_workspace_id,
                require_chatgpt_policies=self._settings.planning_provider == "workspace",
            )
            if job is None:
                return None
            assert job.lease_token is not None
            return job.id, job.lease_token, job.attempts

    def run_once(self) -> bool:
        claimed = self._claim()
        if claimed is None:
            return False
        job_id, lease_token, attempt = claimed
        try:
            self._execute(job_id, lease_token)
        except LeaseLostError:
            logger.warning("Planning lease was lost; authoritative result was discarded")
        except ProviderError as exc:
            self._handle_provider_error(job_id, lease_token, attempt, exc)
        except ApiError as exc:
            if exc.code not in {"RUN_NOT_PLANNING", "RUN_NOT_PLANNABLE"}:
                logger.exception("Planning job failed with domain error %s", exc.code)
            self._safe_fail(job_id, lease_token, exc.code, exc.message)
        except Exception:
            # Unexpected process/database faults leave the running lease intact. Expiry recovery
            # is safer than guessing whether partial external work occurred.
            logger.exception(
                "Unexpected planning worker failure; lease expiry will recover the job"
            )
        return True

    def _execute(self, job_id: uuid.UUID, lease_token: uuid.UUID) -> None:
        with self._session_factory() as db, db.begin():
            run = begin_planning(db, job_id, self.worker_id, lease_token)
            close_orphaned_agent_activity(db, job_id, self.worker_id, lease_token)
            version, prior_plan, revision_feedback = latest_plan_context(db, run.id)
            run_id = run.id
            mission = run.request_text
            project = db.get(Project, run.project_id)
            repository = db.get(ProjectRepository, run.project_id)
            policies = run.provider_policies
            workspace_id = project.workspace_id if project else None
            project_context = json.dumps(
                {
                    "project_name": project.name if project else None,
                    "repository": repository.full_name if repository else None,
                    "default_branch": repository.default_branch if repository else None,
                    "source_inspected": False,
                }
            )

        observer = DatabaseActivityObserver(
            self._session_factory, job_id, self.worker_id, lease_token
        )

        def authorize_role(role: str) -> None:
            assert policies is not None and workspace_id is not None
            with self._session_factory() as db:
                validate_connection(db, workspace_id, policies[role])

        if self._settings.planning_provider == "workspace":
            if (
                not policies
                or workspace_id is None
                or any(
                    policies.get(role, {}).get("provider_id") != "chatgpt_plan"
                    for role in ("MANAGER", "PRODUCT_MANAGER")
                )
            ):
                raise ApiError(409, "AGENT_SETUP_REQUIRED", "Choose hosted planning accounts")
            scoped_settings = self._settings.model_copy(
                update={"planning_workspace_id": workspace_id}
            )
        else:
            scoped_settings = self._settings
        provider = (
            RolePlanningProvider(scoped_settings, policies, authorize_role)
            if policies
            else self._provider
        )
        if provider is None:
            raise ApiError(409, "AGENT_SETUP_REQUIRED", "Choose planning accounts for this mission")
        graph = build_planning_graph(provider, self._checkpointer, observer=observer)
        provider.start_run()
        config: RunnableConfig = {"configurable": {"thread_id": str(run_id)}}
        snapshot = graph.get_state(config)

        with LeaseHeartbeat(
            self._session_factory,
            job_id,
            self.worker_id,
            lease_token,
            self._settings.worker_lease_seconds,
        ) as heartbeat:
            checkpoint_version = snapshot.values.get("plan_version") if snapshot.values else None
            has_ready_artifact = (
                snapshot.next == ("approval_interrupt",)
                and checkpoint_version == version
                and snapshot.values.get("artifact") is not None
            )
            if not has_ready_artifact:
                if snapshot.next == ("approval_interrupt",) and checkpoint_version == version - 1:
                    resume_command: Command[Any] = Command(
                        resume={
                            "decision": "request_changes",
                            "feedback": revision_feedback,
                        }
                    )
                    graph.invoke(resume_command, config)
                elif snapshot.values and checkpoint_version == version and snapshot.next:
                    # Continue from the last durable node after a process crash. Completed model
                    # nodes are not called again; LangGraph schedules only the pending node(s).
                    graph.invoke(None, config)
                elif not snapshot.values:
                    initial: PlanningState = {
                        "run_id": str(run_id),
                        "mission": mission,
                        "project_context": project_context,
                        "plan_version": version,
                        "prior_plan": (
                            prior_plan.model_dump(mode="json") if prior_plan is not None else None
                        ),
                        "revision_feedback": revision_feedback,
                    }
                    graph.invoke(initial, config)
                else:
                    raise ProviderError(
                        "CHECKPOINT_RECONCILIATION_FAILED",
                        "Planning checkpoint does not match the domain plan history",
                        transient=False,
                    )
            if heartbeat.lost:
                raise LeaseLostError()
            snapshot = graph.get_state(config)
            artifact = PlanningArtifact.model_validate(snapshot.values.get("artifact"))
            artifact_version = int(snapshot.values.get("plan_version", 0))
            if snapshot.next != ("approval_interrupt",) or artifact_version != version:
                raise ProviderError(
                    "CHECKPOINT_INCOMPLETE",
                    "Planning graph did not reach its approval checkpoint",
                    transient=True,
                )
            if self.stop_requested.is_set():
                self._release(job_id, lease_token, "Worker shutting down", attempt_delay=0.0)
                return

            with self._session_factory() as db, db.begin():
                persist_planning_result(
                    db, job_id, self.worker_id, lease_token, artifact, artifact_version
                )

    def _handle_provider_error(
        self,
        job_id: uuid.UUID,
        lease_token: uuid.UUID,
        attempt: int,
        error: ProviderError,
    ) -> None:
        if error.transient:
            delay = min(30.0, 2 ** max(0, attempt - 1)) + random.uniform(0, 0.5)
            self._release(job_id, lease_token, error.code, attempt_delay=delay)
        else:
            self._safe_fail(job_id, lease_token, error.code, str(error))

    def _release(
        self,
        job_id: uuid.UUID,
        lease_token: uuid.UUID,
        reason: str,
        *,
        attempt_delay: float,
    ) -> None:
        try:
            with self._session_factory() as db, db.begin():
                release_job_for_retry(
                    db,
                    job_id,
                    self.worker_id,
                    lease_token,
                    reason,
                    retry_delay=timedelta(seconds=attempt_delay),
                )
        except LeaseLostError:
            logger.warning("Could not release planning job because its lease was lost")

    def _safe_fail(
        self, job_id: uuid.UUID, lease_token: uuid.UUID, error_code: str, message: str
    ) -> None:
        try:
            with self._session_factory() as db, db.begin():
                fail_job(
                    db,
                    job_id,
                    self.worker_id,
                    lease_token,
                    message,
                    error_code,
                )
        except LeaseLostError:
            logger.warning("Could not fail planning job because its lease was lost")

    def run_forever(self) -> None:
        while not self.stop_requested.is_set():
            try:
                worked = self.run_once()
            except (OperationalError, DatabaseTimeoutError):
                logger.warning("Planning queue database unavailable; retrying")
                self.stop_requested.wait(max(5.0, self._settings.worker_poll_seconds))
                continue
            if not worked:
                self.stop_requested.wait(self._settings.worker_poll_seconds)


def install_signal_handlers(worker: PlanningWorker) -> None:
    def request_stop(_signal: int, _frame: FrameType | None) -> None:
        logger.info("Shutdown requested; current result will be fenced before release or commit")
        worker.request_stop()

    signal.signal(signal.SIGINT, request_stop)
    signal.signal(signal.SIGTERM, request_stop)


def typed_session_factory(value: object) -> sessionmaker[Session]:
    return cast(sessionmaker[Session], value)
