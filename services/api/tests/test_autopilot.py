from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from daftar_api.db import SessionLocal
from daftar_api.models import BuildWorkerPresence, TeamBuild, TeamVerification
from daftar_worker.autopilot_worker import AutopilotCoordinator
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_verification import verification_team as verification_team


def test_source_continuation_keeps_original_base_and_previous_changes(
    verification_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from daftar_api import github_provider as github
    from daftar_api.planning import ProviderUsage
    from daftar_api.team_build_schemas import BuildFileSelection, GeneratedChanges
    from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
    from daftar_worker.provider import GeneratedArtifact
    from daftar_worker.team_build_worker import TeamBuildWorker, patch_for

    team = verification_team
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert parent
        parent.changes = [
            *parent.changes,
            {"path": "notes.md", "before": None, "after": "Keep previous work"},
        ]
        parent.patch = patch_for(parent.changes)
        coverage = parent.task_results
        base_commit = parent.base_commit
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    coordinator.tick()
    complete_check(run["attempts"][0]["build_id"], failed=True)
    coordinator.tick()
    repair = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]["attempts"][-1]
    original = github.request

    def request(path: str, token: str, params: dict[str, str | int] | None = None) -> Any:
        assert "/branches/" not in path, "A repair must stay on its parent's pinned commit"
        return original(path, token, params)

    def generate(self: ChatGPTPlanningProvider, prompt: str, schema: Any) -> Any:
        assert "PREVIOUS_ATTEMPT_EVIDENCE_JSON" in prompt
        if schema is GeneratedChanges:
            assert "Make routine product and technical choices" in prompt
            assert "A provisional agent choice is not human approval" in prompt
        value: BuildFileSelection | GeneratedChanges
        if schema is BuildFileSelection:
            value = BuildFileSelection(paths=["src/index.ts"])
        else:
            assert "Keep previous work" in prompt and '"new"' in prompt
            value = GeneratedChanges(
                summary="Fixture repair",
                files=[{"path": "src/index.ts", "content": "fixed"}],
                task_results=coverage,
            )
        return GeneratedArtifact(value=value, usage=ProviderUsage())

    monkeypatch.setattr(github, "request", request)
    monkeypatch.setattr(TeamBuildWorker, "read_file", staticmethod(lambda *_: "old"))
    monkeypatch.setattr(ChatGPTPlanningProvider, "_generate", generate)
    assert TeamBuildWorker().run_once()
    with SessionLocal() as db:
        child = db.get(TeamBuild, uuid.UUID(repair["build_id"]))
        assert child and child.state == "REVIEW", child.error_message if child else "missing"
        assert child.base_commit == base_commit
        assert child.changes == [
            {"path": "src/index.ts", "before": "old", "after": "fixed"},
            {"path": "notes.md", "before": None, "after": "Keep previous work"},
        ]


def start(team: tuple[Any, ...], budget: int = 2) -> dict[str, Any]:
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence is not None
        presence.autopilot_last_seen = presence.execution_last_seen = datetime.now(UTC)
    result = team[0].post(
        f"/api/v1/plans/{team[6]}/autopilot",
        json={
            "idempotency_key": "autopilot-fixture",
            "source_transfer_approved": True,
            "max_attempts": budget,
        },
    )
    assert result.status_code == 200, result.text
    return dict(result.json())


def ready(team: tuple[Any, ...], build_id: str, *, uncovered: bool = False) -> None:
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        child = db.get(TeamBuild, uuid.UUID(build_id))
        assert parent and child
        child.state, child.base_commit, child.patch = "REVIEW", parent.base_commit, parent.patch
        child.changes = parent.changes
        child.task_results = [
            {
                **task,
                "criteria": [
                    {**criterion, "status": "NOT_ADDRESSED" if uncovered else "PROPOSED"}
                    for criterion in task["criteria"]
                ],
            }
            for task in parent.task_results
        ]


def complete_check(build_id: str, *, failed: bool = False, uncertain: bool = False) -> None:
    with SessionLocal() as db, db.begin():
        check = db.scalar(
            select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
        )
        assert check
        check.state = "FAILED" if failed or uncertain else "PASSED"
        check.error_code = (
            "EXECUTION_CONNECTION_LOST"
            if uncertain
            else "EXECUTION_CHECK_FAILED"
            if failed
            else None
        )


def test_autopilot_is_scoped_consented_idempotent_and_advances_without_duplicate_jobs(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    owner, member, outsider = team[:3]
    url = f"/api/v1/plans/{team[6]}/autopilot"
    payload = {
        "idempotency_key": "autopilot-fixture",
        "source_transfer_approved": True,
        "max_attempts": 2,
    }
    assert owner.post(url, json={"idempotency_key": "missing-consent"}).status_code == 422
    assert member.post(url, json=payload).status_code == 403
    assert outsider.get(url).status_code == 404
    run = start(team)
    assert owner.post(url, json=payload).json()["id"] == run["id"]
    assert owner.post(url, json={**payload, "idempotency_key": "second-fixture"}).status_code == 409
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator.tick()
    coordinator.tick()
    with SessionLocal() as db:
        assert (
            len(
                db.scalars(
                    select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
                ).all()
            )
            == 1
        )
    complete_check(build_id)
    coordinator.tick()
    result = owner.get(url).json()["latest"]
    assert result["state"] == "REVIEW" and len(result["attempts"]) == 1
    progress = owner.get(f"/api/v1/plans/{team[6]}/task-progress").json()
    assert all(c["status"] != "VERIFIED" for t in progress["tasks"] for c in t["criteria"])


@pytest.mark.parametrize("failed", [False, True])
def test_repairs_are_bounded_and_keep_the_parent_patch(
    verification_team: tuple[Any, ...], failed: bool
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id, uncovered=True)
    coordinator.tick()
    complete_check(build_id, failed=failed)
    coordinator.tick()
    coordinator.tick()
    result = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert len(result["attempts"]) == 2
    second = result["attempts"][1]["build_id"]
    with SessionLocal() as db:
        build = db.get(TeamBuild, uuid.UUID(second))
        assert build and str(build.parent_build_id) == build_id
    ready(team, second, uncovered=True)
    coordinator.tick()
    complete_check(second, failed=failed)
    coordinator.tick()
    final = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert final["state"] == "NEEDS_INPUT" and len(final["attempts"]) == 2


def test_uncertain_command_outcomes_are_not_retried_and_cancel_fences_children(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator.tick()
    complete_check(build_id, uncertain=True)
    coordinator.tick()
    url = f"/api/v1/plans/{team[6]}/autopilot"
    result = team[0].get(url).json()["latest"]
    assert result["state"] == "NEEDS_INPUT" and len(result["attempts"]) == 1
    next_run = (
        team[0]
        .post(url, json={"idempotency_key": "cancel-fixture", "source_transfer_approved": True})
        .json()
    )
    cancel = f"{url}/{next_run['id']}/cancel"
    coordinator.tick()
    assert team[1].post(cancel).status_code == 403
    assert team[0].post(cancel).json()["state"] == "CANCELLED"
    assert team[0].post(cancel).json()["state"] == "CANCELLED"
    with SessionLocal() as db:
        build = db.get(TeamBuild, uuid.UUID(next_run["attempts"][0]["build_id"]))
        assert build and build.state == "REVIEW"
        check = db.scalar(select(TeamVerification).where(TeamVerification.build_id == build.id))
        assert check and check.state == "CANCELLED" and check.lease_token is None
    coordinator.tick()
    assert team[0].get(url).json()["latest"]["state"] == "CANCELLED"


def test_rechecking_an_existing_patch_retains_its_original_provider_identity(
    verification_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from daftar_api.config import get_settings
    from daftar_api.models import MissionAutopilot

    original = {
        "provider_id": "chatgpt_plan",
        "account_id": str(uuid.uuid4()),
        "model": "original-model",
    }
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(verification_team[7]["id"]))
        assert parent is not None
        parent.provider_policy = original
    monkeypatch.setenv("DAFTAR_PLANNING_MODEL", "future-repair-model")
    get_settings.cache_clear()
    run = start(verification_team)
    with SessionLocal() as db:
        retained = db.get(TeamBuild, uuid.UUID(run["attempts"][0]["build_id"]))
        autopilot = db.get(MissionAutopilot, uuid.UUID(run["id"]))
        assert retained and retained.provider_policy == original
        assert autopilot and autopilot.provider_policy is not None
        assert autopilot.provider_policy["model"] == "future-repair-model"
