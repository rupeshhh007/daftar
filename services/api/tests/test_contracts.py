from __future__ import annotations

import json
from pathlib import Path

import pytest
from daftar_api.main import app
from daftar_api.schemas import ApprovalDecisionRequest, EventEnvelope, ProjectCreate, RunCreate
from pydantic import BaseModel, ValidationError

FIXTURES = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "fixtures"


@pytest.mark.parametrize(
    ("filename", "model"),
    [
        ("project-create.json", ProjectCreate),
        ("run-create.json", RunCreate),
        ("approval-request-changes.json", ApprovalDecisionRequest),
        ("event-agent-started.json", EventEnvelope),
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
    phase_b_operation = schema["paths"]["/api/v1/projects/{project_id}/runs"]["post"]
    assert phase_b_operation["responses"]["501"]
    assert "EventEnvelope" in schema["components"]["schemas"]
    assert "ApprovalDecisionRequest" in schema["components"]["schemas"]
