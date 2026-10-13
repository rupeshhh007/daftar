from __future__ import annotations

import uuid

from fastapi.testclient import TestClient


def test_health_reports_database_readiness(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "reachable", "version": "0.1.0"}
    assert uuid.UUID(response.headers["X-Request-ID"])


def test_project_lifecycle_seeds_truthful_agent_roster(client: TestClient) -> None:
    create_response = client.post(
        "/api/v1/projects",
        json={"name": "  Habit Tracker  ", "description": "  Accessible daily habits  "},
    )

    assert create_response.status_code == 201
    project = create_response.json()
    assert project["name"] == "Habit Tracker"
    assert project["description"] == "Accessible daily habits"

    list_response = client.get("/api/v1/projects")
    assert list_response.status_code == 200
    listed_projects = {item["id"]: item for item in list_response.json()["items"]}
    assert listed_projects[project["id"]] == project

    detail_response = client.get(f"/api/v1/projects/{project['id']}")
    assert detail_response.status_code == 200
    assert detail_response.json()["project"] == project

    roster_response = client.get(f"/api/v1/projects/{project['id']}/agents")
    assert roster_response.status_code == 200
    roster = {agent["role"]: agent for agent in roster_response.json()["agents"]}
    assert set(roster) == {"MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"}
    assert roster["MANAGER"]["status"] == "IDLE"
    assert roster["PRODUCT_MANAGER"]["enabled"] is True
    assert roster["ENGINEER"]["status"] == "NOT_ACTIVATED"
    assert roster["REVIEWER"]["enabled"] is False
    assert all(agent["active_run_id"] is None for agent in roster.values())
    assert all(agent["last_event"] is None for agent in roster.values())


def test_project_not_found_uses_standard_error(client: TestClient) -> None:
    request_id = "integration-request-123"
    response = client.get(f"/api/v1/projects/{uuid.uuid4()}", headers={"X-Request-ID": request_id})

    assert response.status_code == 404
    assert response.headers["X-Request-ID"] == request_id
    assert response.json() == {
        "error": {
            "code": "PROJECT_NOT_FOUND",
            "message": "Project was not found",
            "request_id": request_id,
        }
    }


def test_validation_error_does_not_leak_internal_details(client: TestClient) -> None:
    response = client.post("/api/v1/projects", json={"name": "   ", "unexpected": True})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["error"]["message"] == "Request validation failed"


def test_framework_http_errors_use_standard_error(client: TestClient) -> None:
    response = client.delete("/api/v1/projects")

    assert response.status_code == 405
    assert response.json()["error"]["code"] == "HTTP_ERROR"
    assert response.json()["error"]["request_id"] == response.headers["X-Request-ID"]


def test_unimplemented_planning_endpoint_remains_explicit(client: TestClient) -> None:
    response = client.post(
        f"/api/v1/approvals/{uuid.uuid4()}/decisions",
        headers={"Idempotency-Key": "approval-1"},
        json={"decision": "approve", "expected_plan_version": 1},
    )

    assert response.status_code == 501
    assert response.json()["error"]["code"] == "PHASE_B_NOT_IMPLEMENTED"
