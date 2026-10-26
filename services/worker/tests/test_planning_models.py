from __future__ import annotations

import pytest
from daftar_api.planning import ProductPlan
from pydantic import ValidationError


def base_plan() -> dict[str, object]:
    return {
        "summary": "Build the smallest reliable release.",
        "functional_requirements": ["Users can create habits"],
        "nonfunctional_requirements": ["Persist data durably"],
        "assumptions": [],
        "open_questions": [],
        "tasks": [
            {
                "ordinal": 1,
                "title": "Implement storage",
                "description": "Create the durable habit data model.",
                "assignee_role": "ENGINEER",
                "acceptance_criteria": ["Habits survive restart"],
                "dependencies": [],
                "priority": "must",
            }
        ],
    }


def test_plan_rejects_forward_dependency() -> None:
    payload = base_plan()
    tasks = payload["tasks"]
    assert isinstance(tasks, list)
    assert isinstance(tasks[0], dict)
    tasks[0]["dependencies"] = [2]
    with pytest.raises(ValidationError, match="earlier task ordinals"):
        ProductPlan.model_validate(payload)


def test_plan_rejects_unknown_assignee() -> None:
    payload = base_plan()
    tasks = payload["tasks"]
    assert isinstance(tasks, list)
    assert isinstance(tasks[0], dict)
    tasks[0]["assignee_role"] = "INTERN"
    with pytest.raises(ValidationError):
        ProductPlan.model_validate(payload)
