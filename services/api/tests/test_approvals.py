from __future__ import annotations

import uuid

import pytest
from daftar_api.build_context import approved_build_context
from daftar_api.domain import JobState, RunState
from daftar_api.errors import ApiError
from daftar_api.job_queue import claim_next_job
from daftar_api.models import CodingSession, Job, RepositoryRegistration
from daftar_api.planning import (
    ArchitectureComponent,
    ManagerOutline,
    PlanningArtifact,
    PlanningMilestone,
    ProductPlan,
)
from daftar_api.planning_service import begin_planning, persist_planning_result
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session


def manager_fixture() -> ManagerOutline:
    return ManagerOutline(
        problem_statement="Build a durable approval workflow.",
        goals=["Keep humans in control"],
        scope=["Planning approvals"],
        architecture_overview="Use transactional PostgreSQL state.",
        components=[ArchitectureComponent(name="API", responsibility="Resolve decisions")],
        proposed_milestones=[PlanningMilestone(name="MVP", outcome="Plans can be approved")],
    )


def plan_fixture() -> ProductPlan:
    return ProductPlan.model_validate(
        {
            "summary": "Implement human approval.",
            "functional_requirements": ["Resolve a pending approval"],
            "tasks": [
                {
                    "ordinal": 1,
                    "title": "Implement approval",
                    "description": "Resolve decisions transactionally.",
                    "assignee_role": "ENGINEER",
                    "acceptance_criteria": ["Duplicate decisions are idempotent"],
                }
            ],
        }
    )


def proposed_run(client: TestClient, db: Session) -> tuple[str, str, str]:
    project = client.post("/api/v1/projects", json={"name": f"Approval {uuid.uuid4()}"}).json()
    created = client.post(
        f"/api/v1/projects/{project['id']}/runs",
        headers={"Idempotency-Key": f"run-{uuid.uuid4()}"},
        json={"request_text": "Build an approval workflow"},
    ).json()
    run_id = uuid.UUID(created["run"]["id"])
    with db.begin_nested():
        job = claim_next_job(db, "api-test-worker")
        assert job is not None and job.run_id == run_id and job.lease_token is not None
        begin_planning(db, job.id, "api-test-worker", job.lease_token)
        artifact = PlanningArtifact(
            manager=manager_fixture(),
            product_plan=plan_fixture(),
        )
        persist_planning_result(db, job.id, "api-test-worker", job.lease_token, artifact, 1)
    snapshot = client.get(f"/api/v1/runs/{run_id}").json()
    approval_id = snapshot["pending_approval"]["id"]
    return str(run_id), approval_id, project["id"]


@pytest.mark.parametrize("database_timezone", ["UTC", "Asia/Kolkata"])
def test_approve_is_idempotent_and_does_not_claim_implementation(
    client: TestClient, db_session: Session, database_timezone: str
) -> None:
    db_session.execute(
        text("SELECT set_config('TimeZone', :timezone, true)"), {"timezone": database_timezone}
    )
    run_id, approval_id, _project_id = proposed_run(client, db_session)
    payload = {"decision": "approve", "expected_plan_version": 1}
    first = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "approve-1"},
        json=payload,
    )
    replay = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "approve-1"},
        json=payload,
    )
    conflict = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "approve-1"},
        json={"decision": "reject", "expected_plan_version": 1},
    )

    assert first.status_code == replay.status_code == 200
    assert replay.json() == first.json()
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"
    snapshot = client.get(f"/api/v1/runs/{run_id}").json()
    assert snapshot["run"]["state"] == RunState.PLAN_APPROVED.value
    assert snapshot["pending_approval"] is None


def test_request_changes_enqueues_one_revision_and_history_is_immutable(
    client: TestClient, db_session: Session
) -> None:
    run_id, approval_id, _project_id = proposed_run(client, db_session)
    payload = {
        "decision": "request_changes",
        "expected_plan_version": 1,
        "feedback": "Add accessibility and explicit keyboard test criteria.",
    }
    first = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "revision-1"},
        json=payload,
    )
    replay = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "revision-1"},
        json=payload,
    )

    assert first.status_code == replay.status_code == 200
    run_uuid = uuid.UUID(run_id)
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Job)
            .where(Job.run_id == run_uuid, Job.state == JobState.QUEUED.value)
        )
        == 1
    )
    snapshot = client.get(f"/api/v1/runs/{run_id}").json()
    assert snapshot["run"]["state"] == RunState.QUEUED.value
    assert snapshot["pending_approval"] is None
    history = client.get(f"/api/v1/runs/{run_id}/plans")
    assert history.status_code == 200
    assert history.json()["current_version"] == 1
    assert [item["version"] for item in history.json()["items"]] == [1]


def test_reject_and_stale_version_conflicts(client: TestClient, db_session: Session) -> None:
    run_id, approval_id, _project_id = proposed_run(client, db_session)
    stale = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "stale"},
        json={"decision": "reject", "expected_plan_version": 2},
    )
    rejected = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "reject-1"},
        json={"decision": "reject", "expected_plan_version": 1},
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "STALE_PLAN_VERSION"
    assert rejected.status_code == 200
    assert client.get(f"/api/v1/runs/{run_id}").json()["run"]["state"] == "REJECTED"


def test_decision_after_cancellation_conflicts(client: TestClient, db_session: Session) -> None:
    run_id, approval_id, _project_id = proposed_run(client, db_session)
    assert client.post(f"/api/v1/runs/{run_id}/cancel").status_code == 200
    response = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "late-approval"},
        json={"decision": "approve", "expected_plan_version": 1},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "RUN_NOT_AWAITING_APPROVAL"


def test_build_handoff_rejects_unapproved_and_missing_plans(
    client: TestClient, db_session: Session
) -> None:
    run_id, _approval_id, _project_id = proposed_run(client, db_session)
    snapshot = client.get(f"/api/v1/runs/{run_id}").json()
    with pytest.raises(ApiError) as pending:
        approved_build_context(db_session, uuid.UUID(snapshot["current_plan"]["id"]), "Build")
    assert pending.value.code == "PLAN_NOT_APPROVED"
    with pytest.raises(ApiError) as missing:
        approved_build_context(db_session, uuid.uuid4(), "Build")
    assert missing.value.code == "PLAN_NOT_FOUND"


def test_explicit_build_launch_retains_the_server_approved_plan(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_id, approval_id, _project_id = proposed_run(client, db_session)
    decision = client.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "approve-for-build"},
        json={"decision": "approve", "expected_plan_version": 1},
    )
    assert decision.status_code == 200
    plan = client.get(f"/api/v1/runs/{run_id}").json()["current_plan"]
    repository = RepositoryRegistration(
        canonical_path=f"/tmp/build-handoff-{uuid.uuid4()}",
        display_name="hackathon",
        current_branch="main",
        dirty=False,
    )
    db_session.add(repository)
    db_session.flush()
    launched: list[uuid.UUID] = []
    monkeypatch.setattr("daftar_api.runtime_api.shutil.which", lambda _binary: "/bin/codex")
    monkeypatch.setattr("daftar_api.runtime_api.coding_runtime.launch", launched.append)
    origin = {"Origin": "http://localhost:5173"}
    csrf = client.post("/api/v1/runtime/session", headers=origin).json()["csrf_token"]
    response = client.post(
        "/api/v1/runtime/coding-sessions",
        headers={**origin, "X-Daftar-CSRF": csrf},
        json={
            "repository_id": str(repository.id),
            "source_plan_id": plan["id"],
            "task": "Inspect the approved scope",
            "model": "test-model",
            "mode": "read_only",
        },
    )
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["source_run_id"] == run_id
    assert body["source_plan_id"] == plan["id"]
    assert plan["tasks"][0]["acceptance_criteria"][0] in body["task"]
    assert "Inspect the approved scope" in body["task"]
    assert "permission to bypass" in body["task"]
    assert launched == [uuid.UUID(body["id"])]
    persisted = db_session.get(CodingSession, uuid.UUID(body["id"]))
    assert persisted is not None and persisted.source_plan_id == uuid.UUID(plan["id"])
    replay = client.get(f"/api/v1/runtime/coding-sessions/{body['id']}", headers=origin)
    assert replay.json()["task"] == body["task"]
