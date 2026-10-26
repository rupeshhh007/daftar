from __future__ import annotations

import uuid

from daftar_api.domain import JobState, RunState
from daftar_api.job_queue import claim_next_job
from daftar_api.models import Job
from daftar_api.planning import (
    ArchitectureComponent,
    ManagerOutline,
    PlanningArtifact,
    PlanningMilestone,
    ProductPlan,
)
from daftar_api.planning_service import begin_planning, persist_planning_result
from fastapi.testclient import TestClient
from sqlalchemy import func, select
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


def test_approve_is_idempotent_and_does_not_claim_implementation(
    client: TestClient, db_session: Session
) -> None:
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
