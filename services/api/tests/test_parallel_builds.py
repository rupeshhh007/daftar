"""Real database orchestration with explicit source/provider fixtures; no model request."""

from __future__ import annotations

import json
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from typing import Any

import pytest
from daftar_api import github_provider as github
from daftar_api.db import SessionLocal
from daftar_api.models import BuildTaskExecution, Plan, PlanTask, TeamBuild
from daftar_api.task_execution import task_executions
from daftar_worker import parallel_builds as module
from daftar_worker.team_build_worker import TeamBuildWorker
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team


def test_manifest_enum_uses_exact_paths_and_respects_structured_output_limits() -> None:
    paths = ["app/page.tsx", "docs/notes with spaces.md"]
    schema = module.manifest_selection_schema(paths).model_json_schema()
    assert schema["properties"]["paths"]["items"]["enum"] == paths
    assert "enum" not in schema["properties"]["write_paths"]["items"]
    assert (
        module.manifest_selection_schema([f"file-{i}.ts" for i in range(1001)])
        is module.TaskFileSelection
    )
    assert (
        module.manifest_selection_schema([f"{'x' * 70}{i}.ts" for i in range(251)])
        is module.TaskFileSelection
    )


def prepare(
    team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    *,
    overlap: bool = False,
    broken: bool = False,
    hold: bool = False,
    missing_criterion: bool = False,
    max_parallel: int | None = None,
    invalid_selections: int = 0,
) -> tuple[str, dict[str, Any]]:
    task_ids = [uuid.uuid4() for _ in range(3)]
    state: dict[str, Any] = {
        "calls": [],
        "started": threading.Event(),
        "release": threading.Event(),
        "peak": 0,
    }
    barrier, inspected = threading.Barrier(2), threading.Barrier(2)
    with SessionLocal() as db, db.begin():
        plan = db.get(Plan, uuid.UUID(team[6]))
        assert plan
        plan.tasks = [
            PlanTask(
                id=identity,
                ordinal=i + 1,
                title=f"Explicit specialist fixture {i + 1}",
                description="Change only the assigned fixture module",
                assignee_role="ENGINEER",
                acceptance_criteria=[
                    "The assigned fixture module has the expected behavior",
                    "The assigned fixture contribution stays in its own file",
                ],
            )
            for i, identity in enumerate(task_ids)
        ]
        plan.structured_spec = {
            "product_plan": {
                "tasks": [
                    {"ordinal": i + 1, "dependencies": [1, 2] if i == 2 else []} for i in range(3)
                ]
            }
        }
        if max_parallel is not None:
            plan.structured_spec = {
                **plan.structured_spec,
                "manager": {
                    "execution_policy": {
                        "max_engineering_tasks": 3,
                        "max_parallel_engineers": max_parallel,
                        "rationale": "Keep this small fixture serial to limit simultaneous usage.",
                    }
                },
            }
    original = github.request

    def request(path: str, token: str, params: Any = None) -> Any:
        if "/git/trees/" in path:
            return {
                "truncated": False,
                "tree": [
                    {"path": p, "type": "blob", "mode": "100644", "size": 100}
                    for p in ["a.ts", "b.ts", "c.ts"]
                ],
            }
        return original(path, token, params)

    monkeypatch.setattr(github, "request", request)
    monkeypatch.setattr(TeamBuildWorker, "read_file", staticmethod(lambda *args: "old " + args[-1]))

    class Provider:
        def start_run(self) -> None:
            pass

        def _generate(self, prompt: str, schema: Any) -> Any:
            match = re.search(r"(?:ONLY task |ONLY assigned task )([0-9a-f-]{36})", prompt)
            assert match
            task_id = uuid.UUID(match[1])
            index = task_ids.index(task_id)
            state["calls"].append((index, schema.__name__))
            path = "a.ts" if overlap and index == 1 else ["a.ts", "b.ts", "c.ts"][index]
            if issubclass(schema, module.TaskFileSelection):
                assert schema.model_json_schema()["properties"]["paths"]["items"]["enum"] == [
                    "a.ts",
                    "b.ts",
                    "c.ts",
                ]
                if index == 0:
                    count = sum(call == (0, "TaskFileSelection") for call in state["calls"])
                    if count > 1:
                        assert "SELECTION CORRECTION" in prompt
                        assert '"unavailable_context": ["missing.ts"]' in prompt
                    if count <= invalid_selections:
                        return SimpleNamespace(
                            value=schema(paths=["missing.ts"], write_paths=[path])
                        )
                return SimpleNamespace(value=schema(paths=[path], write_paths=[path]))
            assert schema is module.TaskChanges
            assignment = json.loads(
                prompt.split("ASSIGNED_TASK_JSON:\n")[1].split("\nWRITE SCOPE:")[0]
            )
            assert assignment["task_id"] == str(task_id)
            assert [item["index"] for item in assignment["criteria"]] == [0, 1]
            if max_parallel == 1:
                with SessionLocal() as db:
                    state["peak"] = max(
                        state["peak"],
                        len(
                            db.scalars(
                                select(BuildTaskExecution).where(
                                    BuildTaskExecution.state == "RUNNING"
                                )
                            ).all()
                        ),
                    )
            if index < 2 and not overlap and max_parallel != 1:
                barrier.wait(timeout=5)
                if index == 0:
                    with SessionLocal() as db:
                        state["peak"] = len(
                            db.scalars(
                                select(BuildTaskExecution).where(
                                    BuildTaskExecution.state == "RUNNING"
                                )
                            ).all()
                        )
                inspected.wait(timeout=5)
            if hold:
                state["started"].set()
                assert state["release"].wait(timeout=10)
            if overlap and index == 1:
                assert '"a.ts": "new 1"' in prompt
            if index == 2:
                with SessionLocal() as db:
                    assert (
                        len(
                            db.scalars(
                                select(BuildTaskExecution).where(
                                    BuildTaskExecution.state == "PROPOSED"
                                )
                            ).all()
                        )
                        == 2
                    )
            changed = "outside.ts" if broken and index == 0 else path
            return SimpleNamespace(
                value=schema(
                    summary="Explicit fixture source proposal; checks have not run",
                    files=[{"path": changed, "content": f"new {index + 1}"}],
                    task_results=[
                        {
                            "task_id": task_id,
                            "criteria": [
                                {
                                    "index": criterion_index,
                                    "status": "PROPOSED",
                                    "files": [changed],
                                    "note": "Actual fixture file changed",
                                    "blocker": None,
                                }
                                for criterion_index in range(1 if missing_criterion else 2)
                            ],
                        }
                    ],
                )
            )

    monkeypatch.setattr(module, "subscription_provider", lambda *args, **kwargs: Provider())
    created = team[0].post(
        f"/api/v1/projects/{team[4]}/builds",
        json={
            "plan_id": team[6],
            "idempotency_key": "parallel-fixture",
        },
    )
    assert created.status_code == 200, created.text
    build_id = created.json()["id"]
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build
        build.parallel_tasks = True
    return build_id, state


def test_independent_specialists_overlap_then_handoff_to_dependent_task(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, state = prepare(build_team, monkeypatch)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    assert state["peak"] == 2
    assert len(result["changes"]) == 3
    tasks = build_team[1].get(f"/api/v1/team-builds/{build_id}/tasks").json()
    assert len(tasks) == 3 and all(t["state"] == "PROPOSED" and not t["active"] for t in tasks)
    assert tasks[2]["dependencies"] == [1, 2]
    assert build_team[2].get(f"/api/v1/team-builds/{build_id}/tasks").status_code == 404
    progress = build_team[0].get(f"/api/v1/plans/{build_team[6]}/task-progress").json()
    assert all(c["status"] == "PROPOSED" for t in progress["tasks"] for c in t["criteria"])


@pytest.mark.parametrize("invalid_selections", [1, 2])
def test_specialist_corrects_invalid_manifest_selection_once_then_fails_closed(
    build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch, invalid_selections: int
) -> None:
    build_id, state = prepare(build_team, monkeypatch, invalid_selections=invalid_selections)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert state["calls"].count((0, "TaskFileSelection")) == 2
    if invalid_selections == 1:
        assert result["state"] == "REVIEW", result["error_message"]
        with SessionLocal() as db:
            build = db.get(TeamBuild, uuid.UUID(build_id))
            assert build
            assert all(item["path"] != "missing.ts" for item in build.source_inspections)
    else:
        assert result["state"] == "FAILED" and result["error_code"] == "BUILD_UNREAD_SOURCE"
        assert not result["changes"] and result["tests"] == "not_run"
        assert all(schema != "TaskChanges" for _, schema in state["calls"])


def test_overlapping_file_ownership_serializes_and_preserves_prior_task_input(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, _ = prepare(build_team, monkeypatch, overlap=True)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    tasks = build_team[0].get(f"/api/v1/team-builds/{build_id}/tasks").json()
    assert tasks[1]["dependencies"] == [1]
    assert next(c for c in result["changes"] if c["path"] == "a.ts")["after"] == "new 2"


def test_write_scope_failure_retains_partial_proposals_and_blocks_dependents(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, state = prepare(build_team, monkeypatch, broken=True)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "FAILED" and result["error_code"] == "BUILD_WRITE_SCOPE"
    tasks = build_team[0].get(f"/api/v1/team-builds/{build_id}/tasks").json()
    assert tasks[0]["state"] == "FAILED" and tasks[2]["state"] == "BLOCKED"
    assert (2, "TaskChanges") not in state["calls"]
    assert not result["changes"] and result["tests"] == "not_run"


def test_incomplete_specialist_coverage_cannot_be_accepted(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, _ = prepare(build_team, monkeypatch, missing_criterion=True)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "FAILED" and result["error_code"] == "BUILD_TASK_COVERAGE"
    assert "requires criterion indices [0, 1]" in result["error_message"]
    assert result["changes"] == [] and result["tests"] == "not_run"


def test_rechecking_retained_patch_keeps_real_specialist_history_without_new_activity(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, _ = prepare(build_team, monkeypatch)
    assert TeamBuildWorker().run_once()
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(build_id))
        assert parent
        origin = task_executions(db, parent.id)
        retained = TeamBuild(
            project_id=parent.project_id,
            plan_id=parent.plan_id,
            requested_by=parent.requested_by,
            idempotency_key="retained-specialists-fixture",
            state="REVIEW",
            repository_id=parent.repository_id,
            repository_name=parent.repository_name,
            parent_build_id=parent.id,
            base_commit=parent.base_commit,
            patch=parent.patch,
            source_inspections=parent.source_inspections,
        )
        db.add(retained)
        db.flush()
        inherited = task_executions(db, retained.id)
        assert [task.id for task in inherited] == [task.id for task in origin]
        assert all(
            not task.active and task.summary.startswith("Retained proposal.")
            for task in inherited
            if task.summary
        )
        # A changed patch cannot inherit the earlier specialists' claims.
        retained.patch += "changed-fixture"
        assert task_executions(db, retained.id) == []


def test_cancel_fences_late_specialist_results(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, state = prepare(build_team, monkeypatch, hold=True)
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(TeamBuildWorker().run_once)
        try:
            assert state["started"].wait(timeout=8)
            stopped = build_team[0].post(f"/api/v1/team-builds/{build_id}/cancel")
            assert stopped.status_code == 200
        finally:
            state["release"].set()
        assert future.result(timeout=8)
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "CANCELLED" and result["changes"] == []
    tasks = build_team[0].get(f"/api/v1/team-builds/{build_id}/tasks").json()
    assert all(t["state"] == "CANCELLED" and not t["active"] for t in tasks)


def test_manager_serial_allocation_is_enforced_even_for_independent_tasks(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, state = prepare(build_team, monkeypatch, max_parallel=1)
    status = build_team[0].get(f"/api/v1/plans/{build_team[6]}/autopilot").json()
    assert status["resources"]["max_parallel_engineers"] == 1
    assert status["resources"]["engineering_tasks"] == 3
    assert status["resources"]["allocation_source"] == "manager"
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    assert state["peak"] == 1
    assert len(result["changes"]) == 3


def test_single_task_specialist_has_the_same_durable_handoff_as_larger_teams(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    build_id, state = prepare(build_team, monkeypatch, max_parallel=1)
    with SessionLocal() as db, db.begin():
        plan = db.get(Plan, uuid.UUID(build_team[6]))
        assert plan
        plan.tasks = plan.tasks[:1]
        plan.structured_spec = {
            **plan.structured_spec,
            "product_plan": {"tasks": [{"ordinal": 1, "dependencies": []}]},
        }
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    tasks = build_team[0].get(f"/api/v1/team-builds/{build_id}/tasks").json()
    assert len(tasks) == 1 and tasks[0]["state"] == "PROPOSED"
    assert state["peak"] == 1
    assert [schema for _, schema in state["calls"]] == ["TaskFileSelection", "TaskChanges"]


def test_specialists_receive_retained_guides_without_adding_dependencies_to_patch_base(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from daftar_worker import framework_guides
    from test_github import SHA

    build_id, _ = prepare(build_team, monkeypatch, max_parallel=1)
    guide = {
        "path": "node_modules/next/dist/docs/explicit-fixture.md",
        "content": "Explicit installed-package reference fixture",
        "kind": "installed_dependency",
        "commit": SHA,
    }
    monkeypatch.setattr(framework_guides, "inspect_framework_guides", lambda *_: [guide])
    original_factory = vars(module)["subscription_provider"]

    def factory(*args: Any, **kwargs: Any) -> Any:
        provider = original_factory(*args, **kwargs)
        original = provider._generate

        def generate(prompt: str, schema: Any) -> Any:
            if schema is module.TaskChanges:
                assert guide["content"] in prompt
                with SessionLocal() as db:
                    running = db.scalars(
                        select(BuildTaskExecution).where(
                            BuildTaskExecution.build_id == uuid.UUID(build_id),
                            BuildTaskExecution.state == "RUNNING",
                        )
                    ).all()
                    assert running and all(guide in task.source_inspections for task in running)
            return original(prompt, schema)

        monkeypatch.setattr(provider, "_generate", generate)
        return provider

    monkeypatch.setattr(module, "subscription_provider", factory)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build_id}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    assert {change["path"] for change in result["changes"]} == {"a.ts", "b.ts", "c.ts"}
    with SessionLocal() as db:
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build and guide in build.source_inspections
