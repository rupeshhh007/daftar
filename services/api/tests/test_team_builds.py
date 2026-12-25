from __future__ import annotations

import subprocess
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from daftar_api import github_provider as github
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import BuildWorkerPresence, Plan, PlanTask, Run, RunEvent, TeamBuild
from daftar_api.planning import ProviderUsage
from daftar_api.task_progress import validate_task_results
from daftar_api.team_build_schemas import (
    BuildFileSelection,
    GeneratedChanges,
    TaskProposal,
    safe_build_path,
)
from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
from daftar_worker.provider import GeneratedArtifact
from daftar_worker.subscription_cli import SubscriptionCLIProvider
from daftar_worker.team_build_worker import TeamBuildWorker, check_source_credentials, patch_for
from sqlalchemy import select
from test_github import SHA, authorize, bind
from test_github import github_team as github_team
from test_team import team_clients as team_clients


@pytest.fixture
def build_team(github_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch) -> tuple[Any, ...]:
    owner, member, outsider, wid, pid, state = github_team
    for key, value in {
        "DAFTAR_TEAM_BUILDS_ENABLED": "true",
        "DAFTAR_PLANNING_PROVIDER": "chatgpt",
        "DAFTAR_PLANNING_ACCOUNT_ID": str(uuid.uuid4()),
        "DAFTAR_PLANNING_WORKSPACE_ID": wid,
        "DAFTAR_PLANNING_MODEL": "test-catalog-model",
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    authorize(owner, wid, pid)
    bind(owner, pid)
    response = owner.post(
        f"/api/v1/projects/{pid}/runs",
        headers={"Idempotency-Key": "build-fixture-mission"},
        json={"request_text": "Fix this source file"},
    )
    run_id = uuid.UUID(response.json()["run"]["id"])
    with SessionLocal() as db, db.begin():
        run = db.get(Run, run_id)
        assert run is not None
        run.state = "PLAN_APPROVED"
        plan = Plan(
            run_id=run_id, version=1, summary="Explicit approved-plan fixture", structured_spec={}
        )
        db.add(plan)
        db.flush()
        plan_id = str(plan.id)
        db.add(BuildWorkerPresence(workspace_id=uuid.UUID(wid), last_seen=datetime.now(UTC)))
    original = github.request

    def request(path: str, token: str, params: dict[str, str | int] | None = None) -> Any:
        if "/git/trees/" in path:
            assert path.endswith(SHA)
            return {
                "truncated": False,
                "tree": [
                    {"path": "src/index.ts", "type": "blob", "mode": "100644", "size": 30},
                    {"path": "image.png", "type": "blob", "mode": "100644", "size": 200_000},
                ],
            }
        return original(path, token, params)

    monkeypatch.setattr(github, "request", request)

    def generate(self: ChatGPTPlanningProvider, _prompt: str, schema: Any) -> Any:
        state.setdefault("model_calls", []).append(schema.__name__)
        value: BuildFileSelection | GeneratedChanges
        if schema is BuildFileSelection:
            value = BuildFileSelection(paths=["src/index.ts"])
        else:
            with SessionLocal() as db:
                active = db.scalar(select(TeamBuild).where(TeamBuild.state == "GENERATING"))
                assert active and active.source_inspections
                inspection = active.source_inspections[0]
                assert inspection["path"] == "src/index.ts"
                assert inspection["commit"] == SHA
                assert inspection["content"] == "<script>alert('escaped')</script>"
                assert inspection["supplied_content"] == inspection["content"]
                read_at = datetime.fromisoformat(inspection["read_before_generation_at"])
                assert read_at <= datetime.now(UTC)
            value = GeneratedChanges(
                summary="Actual proposed source changes; tests not run.",
                files=[{"path": "src/index.ts", "content": "export const corrected = true;\n"}],
            )
        return GeneratedArtifact(value=value, usage=ProviderUsage())

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    return owner, member, outsider, wid, pid, state, plan_id


def start(team: tuple[Any, ...], key: str = "build-request-1") -> dict[str, Any]:
    owner, _, _, _, pid, _, plan = team
    response = owner.post(
        f"/api/v1/projects/{pid}/builds", json={"plan_id": plan, "idempotency_key": key}
    )
    assert response.status_code == 200, response.text
    return dict(response.json())


def test_real_persisted_changes_pinned_source_and_tenant_controls(
    build_team: tuple[Any, ...],
) -> None:
    owner, member, outsider, _, pid, state, plan = build_team
    created = start(build_team)
    assert start(build_team)["id"] == created["id"]
    assert (
        member.post(
            f"/api/v1/projects/{pid}/builds",
            json={"plan_id": plan, "idempotency_key": "member-request"},
        ).status_code
        == 403
    )
    assert outsider.get(f"/api/v1/team-builds/{created['id']}").status_code == 404
    assert TeamBuildWorker().run_once() is True
    result = member.get(f"/api/v1/team-builds/{created['id']}").json()
    assert result["state"] == "REVIEW" and result["base_commit"] == SHA
    assert result["changes"][0]["before"] == "<script>alert('escaped')</script>"
    assert result["changes"][0]["after"] == "export const corrected = true;\n"
    assert result["tests"] == "not_run" and result["published"] is False
    assert "source_inspections" not in result
    assert "diff --git" in result["patch"]
    assert "patch" not in owner.get(f"/api/v1/projects/{pid}/builds").json()["items"][0]
    assert state["model_calls"] == ["BuildFileSelection", "GeneratedChanges"]
    with SessionLocal() as db:
        plan_row = db.get(Plan, uuid.UUID(plan))
        assert plan_row is not None
        events = db.scalars(
            select(RunEvent).where(
                RunEvent.run_id == plan_row.run_id, RunEvent.event_type.like("build.%")
            )
        ).all()
        assert events and all(event.payload["build_id"] == created["id"] for event in events)
    assert owner.get(f"/api/v1/team-builds/{created['id']}/patch").status_code == 200
    assert not any(path for path, _ in state["calls"] if "/git/refs" in path or "/pulls" in path)


def test_unapproved_plan_and_offline_worker_cannot_start(build_team: tuple[Any, ...]) -> None:
    owner, _, _, wid, pid, _, plan = build_team
    with SessionLocal() as db, db.begin():
        row = db.get(BuildWorkerPresence, uuid.UUID(wid))
        assert row is not None
        row.last_seen = datetime.now(UTC) - timedelta(minutes=1)
    payload = {"plan_id": plan, "idempotency_key": "offline-request"}
    assert owner.post(f"/api/v1/projects/{pid}/builds", json=payload).status_code == 503
    with SessionLocal() as db, db.begin():
        row = db.get(BuildWorkerPresence, uuid.UUID(wid))
        assert row is not None
        row.last_seen = datetime.now(UTC)
        plan_row = db.get(Plan, uuid.UUID(plan))
        assert plan_row is not None
        run = db.get(Run, plan_row.run_id)
        assert run is not None
        run.state = "AWAITING_APPROVAL"
    assert (
        owner.post(f"/api/v1/projects/{pid}/builds", json=payload).json()["error"]["code"]
        == "PLAN_NOT_APPROVED"
    )


@pytest.mark.parametrize("setting", ["PROVIDER", "ACCOUNT_ID", "MODEL"])
def test_queued_build_retains_its_approved_provider_when_defaults_change(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    setting: str,
) -> None:
    build = start(build_team)
    values = {
        "PROVIDER": "claude_subscription",
        "ACCOUNT_ID": str(uuid.uuid4()),
        "MODEL": "other-model",
    }
    monkeypatch.setenv("DAFTAR_PLANNING_" + setting, values[setting])
    get_settings.cache_clear()
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build['id']}").json()
    assert result["state"] == "REVIEW"
    assert result["provider_id"] == "chatgpt_plan"
    assert result["model"] == "test-catalog-model"
    assert build_team[5]["model_calls"] == ["BuildFileSelection", "GeneratedChanges"]


@pytest.mark.parametrize("revoke_between_calls", [False, True])
def test_claude_source_generation_requires_matching_destination_consent(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    revoke_between_calls: bool,
) -> None:
    monkeypatch.setenv("DAFTAR_PLANNING_PROVIDER", "claude_subscription")
    monkeypatch.setenv("DAFTAR_RUNTIME_DATA_DIR", str(tmp_path))
    get_settings.cache_clear()
    settings = get_settings()
    directory = (
        tmp_path
        / "subscription-profiles"
        / "claude_subscription"
        / str(settings.planning_account_id)
    )
    directory.mkdir(parents=True, mode=0o700)
    from daftar_api.provider_accounts import register_native_account

    with SessionLocal() as db, db.begin():
        assert settings.planning_account_id and settings.planning_model
        register_native_account(
            db,
            uuid.UUID(build_team[3]),
            settings.planning_account_id,
            "claude_subscription",
            settings.planning_model,
        )
    model_calls: list[str] = []

    def execute(self: SubscriptionCLIProvider, prompt: str, schema: Any) -> Any:
        model_calls.append(schema.__name__)
        if revoke_between_calls and schema is BuildFileSelection:
            from daftar_api.models import ProviderConnection

            with SessionLocal() as db, db.begin():
                connection = db.get(ProviderConnection, settings.planning_account_id)
                assert connection is not None
                connection.state = "DISCONNECTED"
        value = (
            BuildFileSelection(paths=["src/index.ts"])
            if schema is BuildFileSelection
            else GeneratedChanges(
                summary="Explicit Claude provider fixture; no real inference",
                files=[{"path": "src/index.ts", "content": "fixture"}],
            )
        )
        return GeneratedArtifact(value=value, usage=ProviderUsage())

    monkeypatch.setattr(SubscriptionCLIProvider, "_execute", execute)
    owner, _, _, _, pid, _, plan = build_team
    body = {"plan_id": plan, "idempotency_key": "provider-consent-fixture"}
    denied = owner.post(f"/api/v1/projects/{pid}/builds", json=body)
    assert denied.status_code == 409 and denied.json()["error"]["code"] == "BUILD_PROVIDER_CHANGED"
    assert model_calls == []
    body["provider_id"] = "claude_subscription"
    created = owner.post(f"/api/v1/projects/{pid}/builds", json=body)
    assert created.status_code == 200
    assert TeamBuildWorker().run_once()
    result = owner.get(f"/api/v1/team-builds/{created.json()['id']}").json()
    if revoke_between_calls:
        assert result["state"] == "FAILED" and result["error_code"] == "PROVIDER_DISCONNECTED"
        assert model_calls == ["BuildFileSelection"]
        assert result["changes"] == []
        return
    assert result["state"] == "REVIEW" and result["provider_id"] == "claude_subscription"
    assert result["model"] == settings.planning_model
    assert model_calls == ["BuildFileSelection", "GeneratedChanges"]


def test_office_engineer_uses_durable_work_and_live_lease(build_team: tuple[Any, ...]) -> None:
    owner, member, outsider, _, pid, _, _ = build_team
    build = start(build_team)

    def engineer() -> dict[str, Any]:
        response = member.get(f"/api/v1/projects/{pid}/agents")
        assert response.status_code == 200
        return next(a for a in response.json()["agents"] if a["role"] == "ENGINEER")

    assert engineer()["status"] == "IDLE"
    assert engineer()["activity"] == "Patch queued"
    assert engineer()["enabled"] is True
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(build["id"]))
        assert row is not None
        row.state = "GENERATING"
        row.lease_until = datetime.now(UTC) + timedelta(minutes=1)
    active = engineer()
    assert active["status"] == "ACTIVE" and active["active_run_id"] is not None
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(build["id"]))
        assert row is not None
        row.lease_until = datetime.now(UTC) - timedelta(seconds=1)
    assert engineer()["status"] == "ERROR"
    assert engineer()["active_run_id"] is None
    assert owner.post(f"/api/v1/team-builds/{build['id']}/cancel").status_code == 200
    assert engineer()["status"] == "IDLE"
    assert outsider.get(f"/api/v1/projects/{pid}/agents").status_code == 404


def test_office_prioritizes_live_work_over_newer_unleased_attempts(
    build_team: tuple[Any, ...],
) -> None:
    build = start(build_team)
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(build["id"]))
        assert row is not None
        row.state = "GENERATING"
        row.lease_until = datetime.now(UTC) + timedelta(minutes=1)
        db.add(
            TeamBuild(
                project_id=row.project_id,
                plan_id=row.plan_id,
                requested_by=row.requested_by,
                idempotency_key="newer-unleased-office-fixture",
                state="GENERATING",
                repository_id=row.repository_id,
                repository_name=row.repository_name,
                updated_at=datetime.now(UTC) + timedelta(seconds=1),
            )
        )
    url = f"/api/v1/projects/{build_team[4]}/agents"
    agents = build_team[0].get(url).json()["agents"]
    assert next(a for a in agents if a["role"] == "ENGINEER")["status"] == "ACTIVE"
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(build["id"]))
        assert row is not None
        row.state = "REVIEW"
    agents = build_team[0].get(url).json()["agents"]
    assert next(a for a in agents if a["role"] == "ENGINEER")["status"] == "ERROR"


def test_cancelled_attempt_never_claims_or_stores_changes(build_team: tuple[Any, ...]) -> None:
    owner, _, _, _, _, state, _ = build_team
    created = start(build_team)
    assert owner.post(f"/api/v1/team-builds/{created['id']}/cancel").json()["state"] == "CANCELLED"
    assert TeamBuildWorker().run_once() is False
    assert "model_calls" not in state
    assert owner.get(f"/api/v1/team-builds/{created['id']}").json()["changes"] == []


def test_cancel_during_generation_fences_result(
    build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, _, _, _, _, _, _ = build_team
    created = start(build_team)
    original = ChatGPTPlanningProvider._generate

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        if schema is GeneratedChanges:
            owner.post(f"/api/v1/team-builds/{created['id']}/cancel")
        return original(self, prompt, schema)

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    assert TeamBuildWorker().run_once() is True
    result = owner.get(f"/api/v1/team-builds/{created['id']}").json()
    assert result["state"] == "CANCELLED" and result["changes"] == []


def test_expired_generation_is_interrupted_without_model_replay(
    build_team: tuple[Any, ...],
) -> None:
    owner, _, _, _, _, state, _ = build_team
    created = start(build_team)
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(created["id"]))
        assert row is not None
        row.state = "GENERATING"
        row.lease_token = uuid.uuid4()
        row.lease_until = datetime.now(UTC) - timedelta(seconds=1)
    assert TeamBuildWorker().run_once() is False
    assert owner.get(f"/api/v1/team-builds/{created['id']}").json()["state"] == "INTERRUPTED"
    assert "model_calls" not in state


def test_revoked_repository_access_blocks_generation(build_team: tuple[Any, ...]) -> None:
    owner, _, _, _, _, state, _ = build_team
    created = start(build_team)
    state["selected"] = False
    assert TeamBuildWorker().run_once() is True
    assert owner.get(f"/api/v1/team-builds/{created['id']}").json()["state"] == "FAILED"
    assert "model_calls" not in state


def test_concurrent_duplicate_launches_create_one_attempt(build_team: tuple[Any, ...]) -> None:
    with ThreadPoolExecutor(max_workers=2) as executor:
        rows = list(executor.map(lambda _: start(build_team, "concurrent-build"), range(2)))
    assert rows[0]["id"] == rows[1]["id"]


def test_model_cannot_overwrite_existing_unread_source(
    build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = build_team[0]
    created = start(build_team)
    original = ChatGPTPlanningProvider._generate

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        if schema is GeneratedChanges:
            return GeneratedArtifact(
                value=GeneratedChanges.model_validate(
                    {
                        "summary": "Unread binary must stay untouched",
                        "files": [{"path": "image.png", "content": "replacement"}],
                    }
                ),
                usage=ProviderUsage(),
            )
        return original(self, prompt, schema)

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    assert TeamBuildWorker().run_once() is True
    result = owner.get(f"/api/v1/team-builds/{created['id']}").json()
    assert result["state"] == "FAILED" and result["error_code"] == "BUILD_UNREAD_SOURCE"
    assert result["changes"] == []


@pytest.mark.parametrize(
    "text", ["-----BEGIN PRIVATE KEY-----", "sk-" + "a" * 40, "ghp_" + "a" * 36]
)
def test_credential_like_source_is_not_sent_or_retained(text: str) -> None:
    with pytest.raises(ApiError) as error:
        check_source_credentials(text)
    assert error.value.code == "BUILD_CREDENTIAL_CONTENT"
    assert text not in str(error.value)


@pytest.mark.parametrize(
    "path",
    [
        "../outside",
        "/absolute",
        ".env",
        ".git/config",
        "src/../../bad",
        "src\\bad",
        ".github/workflows/publish.yml",
        "node_modules/index.js",
    ],
)
def test_generated_paths_cannot_access_secrets_or_escape(path: str) -> None:
    with pytest.raises(ValueError):
        safe_build_path(path)


def test_patch_round_trips_updates_additions_and_deletions(tmp_path: Path) -> None:
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    (tmp_path / "source.ts").write_text("old value")
    (tmp_path / "remove.ts").write_text("remove\n")
    changes: list[dict[str, str | None]] = [
        {"path": "source.ts", "before": "old value", "after": "new value\n"},
        {"path": "new file.ts", "before": None, "after": "new file\n"},
        {"path": "remove.ts", "before": "remove\n", "after": None},
    ]
    patch = patch_for(changes)
    subprocess.run(["git", "apply", "-"], input=patch, text=True, cwd=tmp_path, check=True)
    assert (tmp_path / "source.ts").read_text() == "new value\n"
    assert (tmp_path / "new file.ts").read_text() == "new file\n"
    assert not (tmp_path / "remove.ts").exists()


def task_fixture(team: tuple[Any, ...]) -> uuid.UUID:
    with SessionLocal() as db, db.begin():
        task = PlanTask(
            plan_id=uuid.UUID(team[6]),
            ordinal=1,
            title="Fix layout",
            description="Keep history readable",
            assignee_role="ENGINEER",
            acceptance_criteria=["History stays readable", "Browser regression is checked"],
        )
        db.add(task)
        db.flush()
        return task.id


def ready_task_build(team: tuple[Any, ...], task_id: uuid.UUID) -> dict[str, Any]:
    created = start(team)
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(created["id"]))
        assert build is not None
        build.state = "REVIEW"
        build.base_commit = SHA
        build.patch = "Explicit patch fixture"
        build.changes = [{"path": "src/index.ts", "before": "old", "after": "new"}]
        build.task_results = [
            {
                "task_id": str(task_id),
                "criteria": [
                    {
                        "index": 0,
                        "status": "PROPOSED",
                        "files": ["src/index.ts"],
                        "note": "Layout source changed",
                    },
                    {
                        "index": 1,
                        "status": "NOT_ADDRESSED",
                        "files": [],
                        "note": "Browser checks have not run",
                    },
                ],
            }
        ]
    return created


def test_task_ticks_require_recorded_owner_review_and_survive_refresh(
    build_team: tuple[Any, ...],
) -> None:
    owner, member, outsider, _, _, _, plan = build_team
    task_id = task_fixture(build_team)
    build = ready_task_build(build_team, task_id)
    url = f"/api/v1/plans/{plan}/task-progress"
    criterion_url = f"/api/v1/team-builds/{build['id']}/tasks/{task_id}/criteria/0"
    progress = member.get(url).json()
    assert [row["status"] for row in progress["tasks"][0]["criteria"]] == [
        "PROPOSED",
        "NOT_ADDRESSED",
    ]
    assert outsider.get(url).status_code == 404
    payload = {
        "verified": True,
        "evidence": "Reviewed the changed layout against the criterion",
        "expected_revision": 0,
    }
    assert member.post(criterion_url, json=payload).status_code == 403
    assert outsider.post(criterion_url, json=payload).status_code == 404
    saved = owner.post(criterion_url, json=payload)
    assert saved.status_code == 200, saved.text
    criterion = saved.json()["tasks"][0]["criteria"][0]
    assert criterion["status"] == "VERIFIED" and criterion["revision"] == 1
    assert criterion["evidence"] == payload["evidence"]
    assert owner.post(criterion_url, json=payload).json() == saved.json()
    assert member.get(url).json() == saved.json()
    assert owner.get(f"/api/v1/team-builds/{build['id']}").json()["tests"] == "not_run"
    assert owner.post(criterion_url, json={**payload, "verified": False}).status_code == 409
    reopened = owner.post(
        criterion_url,
        json={
            **payload,
            "verified": False,
            "expected_revision": 1,
            "evidence": "Reopened after a remaining layout issue",
        },
    )
    assert reopened.json()["tasks"][0]["criteria"][0]["status"] == "PROPOSED"
    with SessionLocal() as db:
        stored_plan = db.get(Plan, uuid.UUID(plan))
        assert stored_plan is not None
        events = list(
            db.scalars(
                select(RunEvent).where(
                    RunEvent.event_type == "task.updated", RunEvent.run_id == stored_plan.run_id
                )
            )
        )
        assert len(events) == 2
        assert events[0].payload["task_id"] == str(task_id)


def test_new_attempt_cannot_inherit_old_ticks_or_accept_stale_review(
    build_team: tuple[Any, ...],
) -> None:
    owner, _, _, _, _pid, _, plan = build_team
    task = task_fixture(build_team)
    build = ready_task_build(build_team, task)
    url = f"/api/v1/team-builds/{build['id']}/tasks/{task}/criteria/0"
    payload = {
        "verified": True,
        "evidence": "Reviewed this exact original patch",
        "expected_revision": 0,
    }
    assert owner.post(url, json=payload).status_code == 200
    newer = start(build_team, "second-task-attempt")
    progress = owner.get(f"/api/v1/plans/{plan}/task-progress").json()
    assert progress["build_id"] == newer["id"]
    assert all(row["status"] == "UNASSESSED" for row in progress["tasks"][0]["criteria"])
    assert owner.post(url, json=payload).status_code == 409
    assert (
        owner.post(
            f"/api/v1/team-builds/{newer['id']}/tasks/{task}/criteria/0", json=payload
        ).status_code
        == 409
    )


def test_reviews_reject_missing_evidence_unknown_tasks_and_criteria(
    build_team: tuple[Any, ...],
) -> None:
    owner = build_team[0]
    task = task_fixture(build_team)
    build = ready_task_build(build_team, task)
    prefix = f"/api/v1/team-builds/{build['id']}/tasks"
    payload = {
        "verified": True,
        "evidence": "Inspected the expected code changes",
        "expected_revision": 0,
    }
    assert (
        owner.post(f"{prefix}/{task}/criteria/0", json={**payload, "evidence": "   "}).status_code
        == 422
    )
    assert owner.post(f"{prefix}/{uuid.uuid4()}/criteria/0", json=payload).status_code == 404
    assert owner.post(f"{prefix}/{task}/criteria/5", json=payload).status_code == 422


@pytest.mark.parametrize(
    "kind",
    [
        "missing_task",
        "missing_criterion",
        "duplicate_criterion",
        "invented_file",
        "no_file",
        "unaddressed_with_file",
    ],
)
def test_generated_task_coverage_rejects_omissions_and_invented_evidence(
    kind: str, build_team: tuple[Any, ...]
) -> None:
    task = task_fixture(build_team)
    rows = [
        {"index": 0, "status": "PROPOSED", "files": ["src/index.ts"], "note": "Changed layout"},
        {"index": 1, "status": "NOT_ADDRESSED", "files": [], "note": "Not executed"},
    ]
    if kind == "missing_criterion":
        rows.pop()
    if kind == "duplicate_criterion":
        rows[1]["index"] = 0
    if kind == "invented_file":
        rows[0]["files"] = ["not-changed.ts"]
    if kind == "no_file":
        rows[0]["files"] = []
    if kind == "unaddressed_with_file":
        rows[1]["files"] = ["src/index.ts"]
    results = (
        []
        if kind == "missing_task"
        else [TaskProposal.model_validate({"task_id": task, "criteria": rows})]
    )
    with SessionLocal() as db:
        plan = db.get(Plan, uuid.UUID(build_team[6]))
        assert plan is not None
        with pytest.raises(ApiError):
            validate_task_results(plan, results, {"src/index.ts"})


def test_worker_retains_explicit_task_coverage_without_automatic_ticks(
    build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    task_id = task_fixture(build_team)
    original = ChatGPTPlanningProvider._generate

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        artifact = original(self, prompt, schema)
        if schema is GeneratedChanges:
            assert str(task_id) in prompt and "NOT_ADDRESSED" in prompt
            artifact.value.task_results = [
                TaskProposal.model_validate(
                    {
                        "task_id": task_id,
                        "criteria": [
                            {
                                "index": 0,
                                "status": "PROPOSED",
                                "files": ["src/index.ts"],
                                "note": "Proposed source correction",
                            },
                            {
                                "index": 1,
                                "status": "NOT_ADDRESSED",
                                "files": [],
                                "note": "No browser was available",
                            },
                        ],
                    }
                )
            ]
        return artifact

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    created = start(build_team)
    assert TeamBuildWorker().run_once()
    owner = build_team[0]
    assert owner.get(f"/api/v1/team-builds/{created['id']}").json()["state"] == "REVIEW"
    result = owner.get(f"/api/v1/plans/{build_team[6]}/task-progress").json()
    assert [row["status"] for row in result["tasks"][0]["criteria"]] == [
        "PROPOSED",
        "NOT_ADDRESSED",
    ]


def test_conflicting_concurrent_reviews_cannot_overwrite_each_other(
    build_team: tuple[Any, ...],
) -> None:
    owner = build_team[0]
    task = task_fixture(build_team)
    build = ready_task_build(build_team, task)
    url = f"/api/v1/team-builds/{build['id']}/tasks/{task}/criteria/0"

    def decide(index: int) -> int:
        return int(
            owner.post(
                url,
                json={
                    "verified": True,
                    "evidence": f"Review evidence from reviewer session {index}",
                    "expected_revision": 0,
                },
            ).status_code
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(decide, [1, 2])) == [200, 409]


def test_workspace_source_worker_uses_role_accounts_without_an_operator_default(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from cryptography.fernet import Fernet
    from daftar_api.models import AgentProviderAssignment, ProviderConnection, WorkspaceMember

    settings = get_settings()
    account, model = settings.planning_account_id, settings.planning_model
    assert account is not None and model is not None
    wid = uuid.UUID(build_team[3])
    with SessionLocal() as db, db.begin():
        owner = db.scalar(
            select(WorkspaceMember.user_id).where(
                WorkspaceMember.workspace_id == wid, WorkspaceMember.role == "owner"
            )
        )
        assert owner is not None
        db.add(
            ProviderConnection(
                id=account,
                workspace_id=wid,
                owner_id=owner,
                provider_id="chatgpt_plan",
                model=model,
                label="Hosted fixture",
                verified_at=datetime.now(UTC),
            )
        )
        db.add(
            AgentProviderAssignment(
                workspace_id=wid,
                role="ENGINEER",
                revision=1,
                provider_policy={
                    "provider_id": "chatgpt_plan",
                    "account_id": str(account),
                    "model": model,
                },
                updated_by=owner,
            )
        )
    monkeypatch.setenv("DAFTAR_PLANNING_PROVIDER", "workspace")
    monkeypatch.delenv("DAFTAR_PLANNING_ACCOUNT_ID")
    monkeypatch.delenv("DAFTAR_PLANNING_MODEL")
    monkeypatch.setenv("DAFTAR_RUNTIME_CREDENTIAL_BACKEND", "encrypted_database")
    monkeypatch.setenv("DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY", Fernet.generate_key().decode())
    get_settings.cache_clear()
    build = start(build_team)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{build['id']}").json()
    assert result["state"] == "REVIEW" and result["provider_id"] == "chatgpt_plan"
    assert result["model"] == model


def test_installed_guides_are_supplied_and_retained_before_combined_generation(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from daftar_worker import framework_guides

    guide = {
        "path": "node_modules/next/dist/docs/explicit-fixture.md",
        "content": "Explicit installed-package reference fixture",
        "kind": "installed_dependency",
        "commit": SHA,
    }
    monkeypatch.setattr(framework_guides, "inspect_framework_guides", lambda *_: [guide])
    original = ChatGPTPlanningProvider._generate

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        if schema is GeneratedChanges:
            assert guide["content"] in prompt
            with SessionLocal() as db:
                active = db.scalar(select(TeamBuild).where(TeamBuild.state == "GENERATING"))
                assert active and guide in active.source_inspections
        return original(self, prompt, schema)

    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    created = start(build_team)
    assert TeamBuildWorker().run_once()
    result = build_team[0].get(f"/api/v1/team-builds/{created['id']}").json()
    assert result["state"] == "REVIEW", result["error_message"]
    assert [change["path"] for change in result["changes"]] == ["src/index.ts"]


def test_review_inbox_and_history(build_team: tuple[Any, ...]) -> None:
    owner, member, outsider, _, project_id, _, _ = build_team
    task = task_fixture(build_team)
    first = ready_task_build(build_team, task)["id"]
    url = f"/api/v1/projects/{project_id}/needs-me"
    assert outsider.get(url).status_code == 404
    assert member.get(url).json() == []
    (action,) = owner.get(url).json()
    assert action["remaining"] == 2 and action["criterion"] == 0
    assert action["task_id"] == str(task) and action["build_id"] == first
    for index in range(2):
        response = owner.post(
            f"/api/v1/team-builds/{first}/tasks/{task}/criteria/{index}",
            json={"expected_revision": 0, "verified": True, "evidence": "Observed in test"},
        )
        assert response.status_code == 200
    assert owner.get(url).json() == []
    second = start(build_team, "second-build")["id"]
    assert owner.get(url).json() == []
    with SessionLocal() as db, db.begin():
        row = db.get(TeamBuild, uuid.UUID(second))
        assert row
        row.state = "REVIEW"
    path = f"/api/v1/team-builds/{second}"
    history = owner.get(path).json()
    assert history["last_reviewed_build_id"] == history["previous_build_id"] == first
    assert member.get(path).json()["last_reviewed_build_id"] is None
    assert owner.get(url).json()[0]["remaining"] == 2
