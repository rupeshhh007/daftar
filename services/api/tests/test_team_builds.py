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
from daftar_api.models import BuildWorkerPresence, Plan, Run, TeamBuild
from daftar_api.planning import ProviderUsage
from daftar_api.team_build_schemas import BuildFileSelection, GeneratedChanges, safe_build_path
from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
from daftar_worker.provider import GeneratedArtifact
from daftar_worker.team_build_worker import TeamBuildWorker, check_source_credentials, patch_for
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
    assert "diff --git" in result["patch"]
    assert "patch" not in owner.get(f"/api/v1/projects/{pid}/builds").json()["items"][0]
    assert state["model_calls"] == ["BuildFileSelection", "GeneratedChanges"]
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
