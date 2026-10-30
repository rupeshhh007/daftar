"""Review decisions must carry actionable evidence, never a contradictory approval."""

import hashlib
import uuid

import pytest
from daftar_api.errors import ApiError
from daftar_api.models import Plan, PlanTask, TeamBuild, TeamVerification
from daftar_api.review_evidence import validate_review_evidence
from daftar_api.review_schemas import ReviewAssessment
from pydantic import ValidationError


@pytest.mark.parametrize(
    "payload",
    [
        {
            "verdict": "PASS",
            "findings": [
                {
                    "path": "a.ts",
                    "problem": "Concrete broken behavior",
                    "requested_change": "Repair the documented behavior",
                }
            ],
            "remaining_requirements": [],
        },
        {
            "verdict": "PASS",
            "findings": [],
            "remaining_requirements": ["Human approval is still missing"],
        },
        {"verdict": "REQUEST_CHANGES", "findings": [], "remaining_requirements": []},
        {"verdict": "NEEDS_INPUT", "findings": [], "remaining_requirements": []},
    ],
)
def test_unsupported_review_verdicts_are_rejected(payload: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        ReviewAssessment.model_validate({"summary": "Explicit review summary", **payload})


def test_unchanged_source_references_require_a_real_pinned_read_digest() -> None:
    task_id = uuid.uuid4()
    plan = Plan(tasks=[PlanTask(id=task_id, acceptance_criteria=["Inspect the package scripts"])])
    inspection = {
        "path": "package.json",
        "content": "{}",
        "commit": "a" * 40,
        "sha256": hashlib.sha256(b"{}").hexdigest(),
    }
    build = TeamBuild(base_commit="a" * 40, changes=[], source_inspections=[inspection])
    check = TeamVerification(checks=[{"label": "build", "exit_code": 0}])
    report = ReviewAssessment.model_validate(
        {
            "verdict": "PASS",
            "summary": "Package scripts are supported by actual read evidence",
            "findings": [],
            "remaining_requirements": [],
            "criteria": [
                {
                    "task_id": task_id,
                    "index": 0,
                    "status": "SUPPORTED",
                    "evidence": "Read the actual pinned package file and passing build output",
                    "files": ["package.json"],
                    "checks": ["build"],
                }
            ],
        }
    )
    validate_review_evidence(report, plan, build, check)
    build.source_inspections = [{**inspection, "sha256": "incorrect"}]
    with pytest.raises(ApiError):
        validate_review_evidence(report, plan, build, check)
