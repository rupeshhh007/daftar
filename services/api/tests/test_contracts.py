from __future__ import annotations

import json
from pathlib import Path

import pytest
from daftar_api.main import app
from daftar_api.runtime_schemas import ExecutionRequestResponse, ExecutorListResponse
from daftar_api.schemas import (
    ApprovalDecisionRequest,
    ApprovalResponse,
    EventEnvelope,
    EventPayload,
    PlanHistoryResponse,
    ProjectCreate,
    RunCreate,
    RunListResponse,
    RunResponse,
)
from pydantic import BaseModel, ValidationError

FIXTURES = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "fixtures"


@pytest.mark.parametrize(
    ("filename", "model"),
    [
        ("project-create.json", ProjectCreate),
        ("run-create.json", RunCreate),
        ("approval-request-changes.json", ApprovalDecisionRequest),
        ("event-agent-started.json", EventEnvelope),
        ("event-run-queued.json", EventEnvelope),
        ("run-list.json", RunListResponse),
        ("plan-history.json", PlanHistoryResponse),
        ("approval-response.json", ApprovalResponse),
        ("executor-list.json", ExecutorListResponse),
        ("execution-request.json", ExecutionRequestResponse),
    ],
)
def test_representative_fixture_matches_contract(filename: str, model: type[BaseModel]) -> None:
    payload = json.loads((FIXTURES / filename).read_text(encoding="utf-8"))
    model.model_validate(payload)


def test_revision_decision_requires_feedback() -> None:
    with pytest.raises(ValidationError):
        ApprovalDecisionRequest.model_validate(
            {"decision": "request_changes", "expected_plan_version": 1}
        )


def test_openapi_contains_working_and_frozen_routes() -> None:
    schema = app.openapi()

    assert schema["paths"]["/api/v1/projects"]["post"]["responses"]["201"]
    validation_schema = schema["paths"]["/api/v1/projects/{project_id}"]["get"]["responses"]["422"][
        "content"
    ]["application/json"]["schema"]
    assert validation_schema["$ref"].endswith("/ErrorEnvelope")
    create_run_operation = schema["paths"]["/api/v1/projects/{project_id}/runs"]["post"]
    assert create_run_operation["responses"]["201"]
    assert create_run_operation["responses"]["200"]
    assert "501" not in create_run_operation["responses"]
    assert schema["paths"]["/api/v1/projects/{project_id}/runs"]["get"]["responses"]["200"]
    assert "EventEnvelope" in schema["components"]["schemas"]
    assert "ApprovalDecisionRequest" in schema["components"]["schemas"]
    event_content = schema["paths"]["/api/v1/runs/{run_id}/events"]["get"]["responses"]["200"][
        "content"
    ]
    assert set(event_content) == {"text/event-stream"}
    event_parameters = schema["paths"]["/api/v1/runs/{run_id}/events"]["get"]["parameters"]
    assert {(parameter["name"], parameter["in"]) for parameter in event_parameters} >= {
        ("Last-Event-ID", "header"),
        ("after_seq", "query"),
    }
    assert schema["paths"]["/api/v1/runs/{run_id}/plans"]["get"]["responses"]["200"]
    assert "501" not in schema["paths"]["/api/v1/runs/{run_id}/plans"]["get"]["responses"]
    decision = schema["paths"]["/api/v1/approvals/{approval_id}/decisions"]["post"]
    assert decision["responses"]["200"]
    assert "501" not in decision["responses"]


def test_run_title_is_part_of_persisted_response_contract() -> None:
    assert "title" in RunResponse.model_fields


def test_status_change_payload_declares_both_states() -> None:
    payload = EventPayload.model_validate(
        {"previous_status": "IDLE", "status": "ACTIVE", "activity": "outlining"}
    )
    assert payload.previous_status == "IDLE"
    assert payload.status == "ACTIVE"
