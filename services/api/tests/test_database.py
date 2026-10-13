from __future__ import annotations

import pytest
from daftar_api.domain import AgentRole
from daftar_api.models import LOCAL_WORKSPACE_ID, Agent, Project, Workspace
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

EXPECTED_TABLES = {
    "workspaces",
    "projects",
    "agents",
    "runs",
    "plans",
    "plan_tasks",
    "approvals",
    "run_events",
    "jobs",
}


def test_baseline_migration_created_nine_domain_tables(database_engine) -> None:  # type: ignore[no-untyped-def]
    inspector = inspect(database_engine)
    assert set(inspector.get_table_names()) >= EXPECTED_TABLES

    index_names = {index["name"] for index in inspector.get_indexes("run_events")}
    assert "ix_run_events_replay" in index_names
    unique_names = {constraint["name"] for constraint in inspector.get_unique_constraints("runs")}
    assert "uq_runs_project_idempotency" in unique_names
    assert "title" in {column["name"] for column in inspector.get_columns("runs")}

    approval_unique_names = {
        constraint["name"] for constraint in inspector.get_unique_constraints("approvals")
    }
    assert "uq_approvals_run_decision_idempotency" in approval_unique_names
    assert "decision_idempotency_key" in {
        column["name"] for column in inspector.get_columns("approvals")
    }

    job_columns = {column["name"] for column in inspector.get_columns("jobs")}
    assert {"lease_owner", "lease_token", "max_attempts"} <= job_columns
    job_indexes = {index["name"] for index in inspector.get_indexes("jobs")}
    assert "ix_jobs_expired_lease" in job_indexes
    job_checks = {constraint["name"] for constraint in inspector.get_check_constraints("jobs")}
    assert {
        "ck_jobs_attempts_within_limit",
        "ck_jobs_lease_consistent",
        "ck_jobs_max_attempts_positive",
    } <= job_checks


def test_local_workspace_is_seeded(db_session: Session) -> None:
    workspace = db_session.scalar(select(Workspace).where(Workspace.id == LOCAL_WORKSPACE_ID))
    assert workspace is not None
    assert workspace.name == "Local Workspace"


def test_agent_role_is_unique_per_project(db_session: Session) -> None:
    project = Project(workspace_id=LOCAL_WORKSPACE_ID, name="Constraint Test")
    project.agents.append(
        Agent(role=AgentRole.MANAGER.value, display_name="Manager", persona_version="v1")
    )
    db_session.add(project)
    db_session.flush()

    with pytest.raises(IntegrityError), db_session.begin_nested():
        db_session.add(
            Agent(
                project_id=project.id,
                role=AgentRole.MANAGER.value,
                display_name="Duplicate Manager",
                persona_version="v1",
            )
        )
        db_session.flush()
