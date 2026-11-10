from __future__ import annotations

import pytest
from daftar_api.planning import ManagerExecutionPolicy, PlanningArtifact, approved_execution_policy
from pydantic import ValidationError
from test_worker import manager_fixture, plan_fixture


def test_manager_resource_limits_reject_inflated_or_unbounded_teams() -> None:
    for tasks, parallel in [(0, 1), (9, 2), (2, 0), (2, 3)]:
        with pytest.raises(ValidationError):
            ManagerExecutionPolicy(
                max_engineering_tasks=tasks,
                max_parallel_engineers=parallel,
                rationale="Fixture allocation",
            )
    manager = manager_fixture().model_copy(
        update={
            "execution_policy": ManagerExecutionPolicy(
                max_engineering_tasks=1,
                max_parallel_engineers=1,
                rationale="A single coherent change needs one engineer.",
            )
        }
    )
    plan = plan_fixture()
    extra = plan.tasks[0].model_copy(update={"ordinal": len(plan.tasks) + 1})
    with pytest.raises(ValidationError, match="agent budget"):
        PlanningArtifact(
            manager=manager, product_plan=plan.model_copy(update={"tasks": [*plan.tasks, extra]})
        )
    assert approved_execution_policy({}) is None
    assert (
        approved_execution_policy({"manager": manager.model_dump(mode="json")})
        == manager.execution_policy
    )
