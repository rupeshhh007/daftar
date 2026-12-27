from __future__ import annotations

import hashlib
import logging
import signal
import threading
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from daftar_api import github_provider as github
from daftar_api.build_context import approved_build_context
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.github_api import linked_repository
from daftar_api.models import (
    BuildWorkerPresence,
    Plan,
    Project,
    ProjectRepository,
    TeamBuild,
    TeamVerification,
    VerificationArtifact,
)
from daftar_api.team_access import require_member
from daftar_api.verification_service import configured, verification_event
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from daftar_worker.browser_verification import (
    BROWSER_INSTALL,
    audit_source,
    browser_command,
    proposed_browser_checks,
    validate_interactions,
    validate_report,
)
from daftar_worker.docker_executor import DockerCommandTimeout, DockerExecutor
from daftar_worker.execution_provider import (
    SourceBundle,
    archive_sources,
    download_archive,
    node_commands,
)
from daftar_worker.execution_provider import VercelExecutor as VercelExecutor
from daftar_worker.team_build_worker import patch_for

logger = logging.getLogger(__name__)


class VerificationWorker:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.workspace_id = self.settings.planning_workspace_id
        if self.workspace_id is None or not configured(self.workspace_id):
            raise RuntimeError("Configure isolated execution for one authorized workspace")
        self.executor: DockerExecutor | VercelExecutor
        if self.settings.execution_backend == "local_docker":
            self.executor = DockerExecutor()
        else:
            assert (
                self.settings.execution_vercel_token
                and self.settings.execution_vercel_team_id
                and self.settings.execution_vercel_project_id
            )
            self.executor = VercelExecutor(
                self.settings.execution_vercel_token.get_secret_value(),
                self.settings.execution_vercel_team_id,
                self.settings.execution_vercel_project_id,
            )
        self.stop = threading.Event()
        self.coordinator_enabled = False

    def presence(self) -> None:
        now = datetime.now(UTC)
        with SessionLocal() as db, db.begin():
            statement = insert(BuildWorkerPresence).values(
                workspace_id=self.workspace_id,
                last_seen=datetime(1970, 1, 1, tzinfo=UTC),
                execution_last_seen=now,
                execution_backend=self.settings.execution_backend,
            )
            db.execute(
                statement.on_conflict_do_update(
                    index_elements=[BuildWorkerPresence.workspace_id],
                    set_={
                        "execution_last_seen": now,
                        "execution_backend": self.settings.execution_backend,
                        **({"autopilot_last_seen": now} if self.coordinator_enabled else {}),
                    },
                )
            )

    def recover(self) -> None:
        sessions = []
        with SessionLocal() as db, db.begin():
            expired = db.scalars(
                select(TeamVerification)
                .join(TeamBuild)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id,
                    TeamVerification.state == "RUNNING",
                    TeamVerification.execution_backend == self.settings.execution_backend,
                    TeamVerification.lease_until < datetime.now(UTC),
                )
                .with_for_update(of=TeamVerification, skip_locked=True)
            ).all()
            for attempt in expired:
                attempt.state = "INTERRUPTED"
                attempt.phase = "Worker interrupted"
                attempt.error_code = "EXECUTION_WORKER_INTERRUPTED"
                attempt.error_message = (
                    "The worker disconnected. Commands will not replay automatically."
                )
                attempt.lease_token = None
                attempt.lease_until = None
                if attempt.sandbox_id:
                    sessions.append(attempt.sandbox_id)
                elif self.settings.execution_backend == "local_docker":
                    sessions.append("local_" + attempt.id.hex)
                verification_event(
                    db,
                    attempt,
                    EventType.VERIFICATION_FAILED,
                    "Isolated verification interrupted; no command replayed.",
                )
        for session in sessions:
            try:
                self.executor.stop(session)
            except ApiError:
                logger.warning(
                    "Interrupted sandbox cleanup unavailable; "
                    "bounded provider expiry remains active"
                )

    def claim(self) -> tuple[uuid.UUID, uuid.UUID] | None:
        with SessionLocal() as db, db.begin():
            attempt = db.scalar(
                select(TeamVerification)
                .join(TeamBuild)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id,
                    TeamVerification.state == "QUEUED",
                    TeamVerification.execution_backend == self.settings.execution_backend,
                )
                .order_by(TeamVerification.created_at)
                .with_for_update(of=TeamVerification, skip_locked=True)
                .limit(1)
            )
            if attempt is None:
                return None
            attempt.state = "RUNNING"
            attempt.phase = "Preparing pinned source"
            attempt.lease_token = uuid.uuid4()
            attempt.lease_until = datetime.now(UTC) + timedelta(seconds=30)
            verification_event(
                db,
                attempt,
                EventType.VERIFICATION_STARTED,
                "Preparing the pinned source and approved patch for isolated checks.",
            )
            return attempt.id, attempt.lease_token

    def update(self, identity: uuid.UUID, lease: uuid.UUID, **values: Any) -> None:
        with SessionLocal() as db, db.begin():
            row = db.scalar(
                select(TeamVerification).where(TeamVerification.id == identity).with_for_update()
            )
            if row is None or row.state != "RUNNING" or row.lease_token != lease:
                raise ApiError(409, "EXECUTION_CANCELLED", "Verification is no longer active")
            build = db.get(TeamBuild, row.build_id)
            assert build is not None
            project = db.get(Project, build.project_id)
            assert project is not None
            require_member(db, project.workspace_id, row.requested_by, owner=True)
            link = db.get(ProjectRepository, project.id)
            if link is None or link.repository_id != build.repository_id:
                raise ApiError(
                    409, "EXECUTION_ACCESS_CHANGED", "Repository access changed during verification"
                )
            for key, value in values.items():
                setattr(row, key, value)

    def authorize(self, identity: uuid.UUID) -> tuple[str, str, str, list[dict[str, Any]]]:
        assert self.workspace_id is not None
        token = github.workspace_token(self.workspace_id)
        with SessionLocal() as db:
            attempt = db.get(TeamVerification, identity)
            assert attempt is not None
            build = db.get(TeamBuild, attempt.build_id)
            assert build is not None
            project = db.get(Project, build.project_id)
            assert project is not None
            require_member(db, project.workspace_id, attempt.requested_by, owner=True)
            approved_build_context(db, build.plan_id, "Verify this immutable patch")
            link, prefix = linked_repository(db, project, token)
            if (
                link.repository_id != build.repository_id
                or not build.base_commit
                or hashlib.sha256(build.patch.encode()).hexdigest() != attempt.patch_digest
                or patch_for(build.changes) != build.patch
            ):
                raise ApiError(
                    409,
                    "EXECUTION_CONTEXT_CHANGED",
                    "Repository or patch changed before verification",
                )
            sha, changes = build.base_commit, list(build.changes)
        return token, prefix, sha, changes

    def source(self, identity: uuid.UUID) -> SourceBundle:
        token, prefix, sha, changes = self.authorize(identity)
        return archive_sources(download_archive(prefix, sha, token), changes)

    def run_once(self) -> bool:
        self.presence()
        self.recover()
        claimed = self.claim()
        if claimed is None:
            return False
        identity, lease = claimed
        cancelled = threading.Event()
        finished = threading.Event()
        session_id: str | None = None
        active_check: dict[str, Any] | None = None
        checks: list[dict[str, Any]] = []

        def heartbeat() -> None:
            while not finished.wait(5):
                try:
                    self.presence()
                    if self.stop.is_set():
                        cancelled.set()
                        return
                    self.update(
                        identity, lease, lease_until=datetime.now(UTC) + timedelta(seconds=30)
                    )
                except Exception:
                    cancelled.set()
                    return

        thread = threading.Thread(target=heartbeat, daemon=True)
        thread.start()
        try:
            bundle = self.source(identity)
            files = bundle.files
            if cancelled.is_set() or self.stop.is_set():
                raise ApiError(409, "EXECUTION_CANCELLED", "Execution was cancelled")
            install, commands = node_commands(files)
            preview = browser_command(files)
            with SessionLocal() as db:
                build = db.scalar(
                    select(TeamBuild).join(TeamVerification).where(TeamVerification.id == identity)
                )
                assert build
                plan = db.get(Plan, build.plan_id)
                assert plan
                probes = proposed_browser_checks(build.task_results)
                allowed = {
                    (task.id, index)
                    for task in plan.tasks
                    for index in range(len(task.acceptance_criteria))
                }
                if any((p.task_id, p.criterion_index) not in allowed for p in probes):
                    raise ApiError(
                        422, "BUILD_TASK_COVERAGE", "Browser probes require approved tasks"
                    )
            if probes and not preview:
                raise ApiError(
                    422,
                    "BROWSER_RUNTIME_UNSUPPORTED",
                    "This project's preview command is not supported for browser interactions",
                )
            setup = [("dependencies", install)]
            if preview:
                setup.append(("browser runtime", BROWSER_INSTALL))
                commands.append(("browser", ["node", "/tmp/daftar-browser/audit.mjs"]))
            checks = [
                {
                    "label": label,
                    "command": command,
                    "command_id": None,
                    "exit_code": None,
                    "log": "",
                }
                for label, command in [*setup, *commands]
            ]
            self.update(identity, lease, checks=checks, phase="Creating isolated sandbox")
            session_id = self.executor.create(identity)
            self.update(identity, lease, sandbox_id=session_id)
            manifests = {
                path: content
                for path, content in files.items()
                if path.split("/")[-1]
                in {"package.json", "package-lock.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"}
            }
            self.executor.upload(session_id, manifests)
            for index, check in enumerate(checks):
                active_check = check
                if cancelled.is_set() or self.stop.is_set():
                    raise ApiError(409, "EXECUTION_CANCELLED", "Execution was cancelled")
                if index == 0:
                    self.executor.network(session_id, dependencies=True)
                elif index == len(setup):
                    self.executor.network(session_id, dependencies=False)
                    self.authorize(identity)
                    self.update(identity, lease, phase="Uploading patched source")
                    self.executor.upload(
                        session_id, files, executable_paths=bundle.executable_paths
                    )
                if check["label"] == "browser" and preview:
                    self.executor.upload(
                        session_id,
                        {"audit.mjs": audit_source(preview, probes)},
                        cwd="/tmp/daftar-browser",
                    )
                self.update(identity, lease, phase="Running " + str(check["label"]))
                command_id = self.executor.launch(session_id, check["command"])
                check["command_id"] = command_id
                self.update(identity, lease, checks=checks)
                check["exit_code"] = self.executor.wait(session_id, command_id, cancelled.is_set)
                check["log"] = self.executor.logs(session_id, command_id)
                self.update(identity, lease, checks=checks)
                if check["label"] == "browser":
                    try:
                        report = validate_report(
                            self.executor.read_file(session_id, "report.json", limit=12000)
                        )
                        artifacts = []
                        for viewport in report:
                            data = self.executor.read_file(
                                session_id, f"screens/{viewport['label']}.jpg"
                            )
                            if not data.startswith(b"\xff\xd8\xff"):
                                raise ApiError(
                                    502, "BROWSER_IMAGE_INVALID", "Browser screenshot is not a JPEG"
                                )
                            artifacts.append(
                                VerificationArtifact(
                                    verification_id=identity,
                                    label=str(viewport["label"]),
                                    width=int(viewport["width"]),
                                    height=int(viewport["height"]),
                                    data=data,
                                )
                            )
                        check["viewports"] = [
                            {
                                key: row[key]
                                for key in ("label", "status", "overflow", "error_count")
                            }
                            for row in report
                        ]
                        self.update(identity, lease, artifacts=artifacts, checks=checks)
                    except ApiError:
                        if check["exit_code"] == 0:
                            raise
                        check["log"] += (
                            "\nScreenshots could not be retained for this failed browser check."
                        )
                        self.update(identity, lease, checks=checks)
                        raise ApiError(
                            502,
                            "BROWSER_CAPTURE_FAILED",
                            "The browser could not capture viewport evidence. Inspect its output",
                        ) from None
                    if probes:
                        check["browser_results"] = validate_interactions(
                            self.executor.read_file(session_id, "interactions.json", limit=64000),
                            probes,
                        )
                        self.update(identity, lease, checks=checks)
                        if any(r["status"] != "PASSED" for r in check["browser_results"]):
                            raise ApiError(
                                422,
                                "BROWSER_INTERACTION_FAILED",
                                "Browser interactions did not pass. Inspect the retained results",
                            )
                    if check["exit_code"] == 0 and any(
                        row["overflow"] or row["error_count"] or not 200 <= int(row["status"]) < 400
                        for row in report
                    ):
                        raise ApiError(
                            422, "BROWSER_VIEWPORT_FAILED", "Browser viewport checks failed"
                        )
                if check["exit_code"] != 0:
                    raise ApiError(
                        422,
                        "EXECUTION_CHECK_FAILED",
                        "The " + str(check["label"]) + " check failed. Inspect its retained output",
                    )
            with SessionLocal() as db, db.begin():
                row = db.scalar(
                    select(TeamVerification)
                    .where(TeamVerification.id == identity)
                    .with_for_update()
                )
                if (
                    row
                    and row.state == "RUNNING"
                    and row.lease_token == lease
                    and not cancelled.is_set()
                ):
                    build = db.get(TeamBuild, row.build_id)
                    assert build is not None
                    project = db.get(Project, build.project_id)
                    assert project is not None
                    require_member(db, project.workspace_id, row.requested_by, owner=True)
                    row.state = "PASSED"
                    row.phase = "Configured checks passed"
                    row.lease_token = None
                    row.lease_until = None
                    verification_event(
                        db,
                        row,
                        EventType.VERIFICATION_COMPLETED,
                        "Configured isolated checks passed. Browser acceptance and "
                        "publication remain separate decisions.",
                    )
        except Exception as exc:
            code = exc.code if isinstance(exc, ApiError) else "EXECUTION_FAILED"
            message = (
                str(exc)
                if isinstance(exc, ApiError)
                else "Verification failed. No code was published."
            )
            logger.warning("Verification ended with %s", code)
            with SessionLocal() as db, db.begin():
                row = db.scalar(
                    select(TeamVerification)
                    .where(TeamVerification.id == identity)
                    .with_for_update()
                )
                if row and row.state == "RUNNING" and row.lease_token == lease:
                    if isinstance(exc, DockerCommandTimeout) and active_check is not None:
                        active_check["log"] = exc.command_log
                        row.checks = checks
                    row.state = "INTERRUPTED" if cancelled.is_set() else "FAILED"
                    row.phase = "Stopped"
                    row.error_code = code
                    row.error_message = message[:500]
                    row.lease_token = None
                    row.lease_until = None
                    verification_event(db, row, EventType.VERIFICATION_FAILED, message[:500])
        finally:
            if session_id:
                try:
                    self.executor.stop(session_id)
                except ApiError:
                    logger.warning(
                        "Sandbox stop was unavailable; its fixed ten-minute expiry remains active"
                    )
            finished.set()
            thread.join(timeout=6)
        return True


def main() -> None:
    from daftar_worker.autopilot_worker import AutopilotCoordinator
    from daftar_worker.publication_worker import PublicationWorker

    worker = VerificationWorker()
    assert worker.workspace_id is not None
    coordinator = AutopilotCoordinator(worker.workspace_id)
    publisher = PublicationWorker(worker.workspace_id, presence=worker.presence)
    worker.coordinator_enabled = True
    signal.signal(signal.SIGTERM, lambda *_: worker.stop.set())
    signal.signal(signal.SIGINT, lambda *_: worker.stop.set())
    logging.basicConfig(level=logging.INFO)
    while not worker.stop.is_set():
        try:
            coordinator.tick()
            if publisher.run_once():
                continue
            if not worker.run_once():
                worker.stop.wait(2)
        except Exception:
            logger.error("Execution queue unavailable; retrying without replaying commands")
            worker.stop.wait(5)
