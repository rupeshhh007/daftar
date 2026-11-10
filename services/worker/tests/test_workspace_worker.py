from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from daftar_api.config import Settings
from daftar_api.db import SessionLocal
from daftar_api.models import Agent, Job, Project, Run, Workspace
from daftar_worker.provider import DeterministicPlanningProvider
from daftar_worker.worker import PlanningWorker, typed_session_factory
from langgraph.checkpoint.postgres import PostgresSaver
from sqlalchemy import delete
from test_worker import create_job, manager_fixture, plan_fixture


def test_hosted_worker_routes_two_workspaces_and_leaves_legacy_jobs_untouched(
    committed_project_id: uuid.UUID,
    checkpointer: PostgresSaver,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    legacy_run, legacy_job = create_job(committed_project_id)
    other_workspace, other_project = uuid.uuid4(), uuid.uuid4()
    with SessionLocal() as db, db.begin():
        db.add(Workspace(id=other_workspace, name="Hosted routing fixture"))
        db.flush()
        project = Project(id=other_project, workspace_id=other_workspace, name="Second workspace")
        project.agents = [
            Agent(role=role, display_name=role, enabled=True)
            for role in ("MANAGER", "PRODUCT_MANAGER")
        ]
        db.add(project)
    routed: list[uuid.UUID] = []
    authorized: list[uuid.UUID] = []

    def authorize(workspace: uuid.UUID, policy: dict[str, str]) -> None:
        assert policy["account_id"] == str(workspace)
        authorized.append(workspace)

    def provider(settings: Settings, policies: dict[str, dict[str, str]], callback: Any) -> Any:
        assert settings.planning_workspace_id is not None
        assert settings.planning_account_id is None
        assert policies["MANAGER"]["account_id"] == str(settings.planning_workspace_id)
        for role in ("MANAGER", "PRODUCT_MANAGER"):
            callback(role)
        routed.append(settings.planning_workspace_id)
        return DeterministicPlanningProvider(manager_fixture(), plan_fixture())

    monkeypatch.setattr(
        "daftar_worker.worker.validate_connection", lambda _db, wid, p: authorize(wid, p)
    )
    monkeypatch.setattr("daftar_worker.worker.RolePlanningProvider", provider)
    try:
        run_ids = []
        for project_id in (committed_project_id, other_project):
            run_id, _ = create_job(project_id)
            run_ids.append(run_id)
            with SessionLocal() as db, db.begin():
                current_project = db.get(Project, project_id)
                run = db.get(Run, run_id)
                assert current_project and run
                policy = {
                    "provider_id": "chatgpt_plan",
                    "account_id": str(current_project.workspace_id),
                    "model": "fixture-model",
                }
                run.provider_policies = {role: policy for role in ("MANAGER", "PRODUCT_MANAGER")}
        with SessionLocal() as db, db.begin():
            job = db.get(Job, legacy_job)
            assert job is not None
            job.state, job.attempts, job.max_attempts = "RUNNING", 1, 1
            job.lease_owner, job.lease_token = "legacy-fixture", uuid.uuid4()
            job.lease_until = datetime.now(UTC) - timedelta(minutes=1)
        settings = Settings(
            _env_file=None,
            planning_provider="workspace",
            planning_workspace_id=other_workspace,
            runtime_credential_backend="encrypted_database",
            runtime_provider_token_key="fixture-not-used",
            worker_lease_seconds=30,
        )
        worker = PlanningWorker(typed_session_factory(SessionLocal), None, checkpointer, settings)
        assert worker.run_once() and worker.run_once()
        assert not worker.run_once()
        assert len(set(routed)) == 2
        assert authorized == [wid for wid in routed for _ in range(2)]
        with SessionLocal() as db:
            for run_id in run_ids:
                run = db.get(Run, run_id)
                assert run is not None and run.state == "AWAITING_APPROVAL"
            legacy = db.get(Run, legacy_run)
            job = db.get(Job, legacy_job)
            assert legacy is not None and legacy.state == "QUEUED"
            assert job is not None and job.state == "RUNNING" and job.attempts == 1
    finally:
        with SessionLocal() as db, db.begin():
            db.execute(delete(Project).where(Project.id == other_project))
            db.execute(delete(Workspace).where(Workspace.id == other_workspace))
