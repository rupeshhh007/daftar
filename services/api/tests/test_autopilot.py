from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from daftar_api.db import SessionLocal
from daftar_api.models import (
    BuildAgentReview,
    BuildTaskExecution,
    BuildWorkerPresence,
    GitHubConnection,
    MissionAutopilot,
    Plan,
    ProjectRepository,
    RunEvent,
    TeamBuild,
    TeamVerification,
)
from daftar_worker.autopilot_worker import AutopilotCoordinator
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_verification import verification_team as verification_team


@pytest.mark.parametrize("missing", ["project_repository", "workspace_connection"])
def test_autopilot_readiness_requires_a_repository_and_workspace_connection(
    verification_team: tuple[Any, ...], missing: str
) -> None:
    owner, _, _, workspace_id, project_id, _, plan_id = verification_team[:7]
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(workspace_id))
        assert presence is not None
        presence.autopilot_last_seen = datetime.now(UTC)
    path = f"/api/v1/plans/{plan_id}/autopilot"
    ready = owner.get(path)
    assert ready.status_code == 200 and ready.json()["configured"] is True
    with SessionLocal() as db, db.begin():
        binding: ProjectRepository | GitHubConnection | None
        if missing == "project_repository":
            binding = db.get(ProjectRepository, uuid.UUID(project_id))
        else:
            binding = db.get(GitHubConnection, uuid.UUID(workspace_id))
        assert binding is not None
        db.delete(binding)
    blocked = owner.get(path)
    assert blocked.status_code == 200
    assert blocked.json()["configured"] is False and blocked.json()["worker_online"] is True
    assert blocked.json()["setup_blocker"] == "repository"
    launch = owner.post(
        path,
        json={"idempotency_key": "unlinked-repository", "source_transfer_approved": True},
    )
    assert launch.status_code == 409
    assert launch.json()["error"]["code"] == "REPOSITORY_NOT_LINKED"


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


def test_legacy_patch_without_read_evidence_requires_fresh_generation(
    verification_team: tuple[Any, ...],
) -> None:
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(verification_team[7]["id"]))
        assert parent
        parent.source_inspections = []
    result = start(verification_team)
    assert result["attempts"][0]["build_state"] == "QUEUED"


def test_cancelling_mission_fences_its_engineering_specialists(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    with SessionLocal() as db, db.begin():
        previous = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert previous
        previous.source_inspections = []
    run = start(team)
    build_id = uuid.UUID(run["attempts"][0]["build_id"])
    with SessionLocal() as db, db.begin():
        plan = db.get(Plan, uuid.UUID(team[6]))
        assert plan
        execution = BuildTaskExecution(
            build_id=build_id,
            task_id=plan.tasks[0].id,
            ordinal=1,
            title="Explicit queued specialist fixture",
            state="SELECTING",
            lease_token=uuid.uuid4(),
            lease_until=datetime.now(UTC),
        )
        db.add(execution)
        db.flush()
        execution_id = execution.id
    response = team[0].post(f"/api/v1/plans/{team[6]}/autopilot/{run['id']}/cancel")
    assert response.status_code == 200 and response.json()["state"] == "CANCELLED"
    with SessionLocal() as db:
        retained = db.get(BuildTaskExecution, execution_id)
        assert retained and retained.state == "CANCELLED"
        assert retained.lease_token is None and retained.lease_until is None


def test_failed_review_can_retry_without_rebuilding_or_rechecking(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    coordinator.tick()
    complete_check(build_id)
    with SessionLocal() as db, db.begin():
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build_id))
        assert review
        review.state, review.assessment = "FAILED", None
    coordinator.tick()
    url = f"/api/v1/plans/{team[6]}/autopilot/{run['id']}/retry-review"
    assert team[1].post(url).status_code == 403
    result = team[0].post(url)
    assert result.status_code == 200, result.text
    assert result.json()["state"] == "CHECKING"
    assert len(result.json()["attempts"]) == 1
    assert result.json()["attempts"][0]["verification_state"] == "PASSED"
    assert result.json()["attempts"][0]["review"]["state"] == "QUEUED"
    assert team[0].post(url).json() == result.json()
    with SessionLocal() as db, db.begin():
        from daftar_api.models import MissionAutopilot

        row = db.get(MissionAutopilot, uuid.UUID(run["id"]))
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build_id))
        assert row and review
        row.state = "NEEDS_INPUT"
        review.state = "COMPLETED"
        review.assessment = {
            "verdict": "PASS",
            "summary": "Explicit completed review fixture",
            "criteria": [],
            "findings": [],
            "remaining_requirements": [],
        }
    reconciled = team[0].post(url)
    assert reconciled.status_code == 200
    assert reconciled.json()["attempts"][0]["review"]["state"] == "COMPLETED"


def test_owner_can_request_fresh_input_review_but_cannot_discard_code_findings(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    coordinator.tick()
    complete_check(build_id)
    with SessionLocal() as db, db.begin():
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build_id))
        assert review
        review.state = "COMPLETED"
        review.assessment = {
            "verdict": "NEEDS_INPUT",
            "summary": "The review needs an exact command record",
            "criteria": [],
            "findings": [],
            "remaining_requirements": ["Provide the retained command and patch identity"],
        }
    coordinator.tick()
    url = f"/api/v1/plans/{team[6]}/autopilot/{run['id']}/retry-review"
    assert team[1].post(url).status_code == 403
    response = team[0].post(url)
    assert response.status_code == 200, response.text
    attempt = response.json()["attempts"][0]
    assert attempt["review"]["state"] == "QUEUED"
    assert attempt["verification_state"] == "PASSED"
    assert len(response.json()["attempts"]) == 1
    with SessionLocal() as db:
        # Inspect the approved plan's own event stream, independent of fixture internals.
        plan = db.get(Plan, uuid.UUID(team[6]))
        assert plan
        audit = db.scalars(select(RunEvent).where(RunEvent.run_id == plan.run_id)).all()
        assert any(
            "Previous verdict: NEEDS_INPUT" in str(event.payload.get("message")) for event in audit
        )
    with SessionLocal() as db, db.begin():
        from daftar_api.models import MissionAutopilot

        row = db.get(MissionAutopilot, uuid.UUID(run["id"]))
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build_id))
        assert row and review
        row.state = "NEEDS_INPUT"
        review.state = "COMPLETED"
        review.assessment = {
            "verdict": "REQUEST_CHANGES",
            "summary": "Fix the implementation",
            "criteria": [],
            "findings": [
                {
                    "path": "src/index.ts",
                    "problem": "Invalid inputs are accepted by the changed function",
                    "requested_change": "Validate the input before applying changes",
                }
            ],
            "remaining_requirements": [],
        }
    assert team[0].post(url).status_code == 409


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
                    {
                        **criterion,
                        "status": "NOT_ADDRESSED" if uncovered else "PROPOSED",
                        "blocker": "CODE" if uncovered else None,
                    }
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
        if not failed and not uncertain:
            build = db.get(TeamBuild, uuid.UUID(build_id))
            assert build
            db.add(
                BuildAgentReview(
                    build_id=build.id,
                    verification_id=check.id,
                    patch_digest=check.patch_digest,
                    provider_policy=build.provider_policy or {},
                    state="COMPLETED",
                    assessment={
                        "verdict": "PASS",
                        "summary": "Explicit independent review fixture",
                        "findings": [],
                        "remaining_requirements": [],
                    },
                )
            )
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


@pytest.mark.parametrize("failed", [False, True, "browser"])
def test_repairs_are_bounded_and_keep_the_parent_patch(
    verification_team: tuple[Any, ...], failed: bool | str
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id, uncovered=True)
    coordinator.tick()
    complete_check(build_id, failed=bool(failed))
    if failed == "browser":
        with SessionLocal() as db, db.begin():
            check = db.scalar(
                select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
            )
            assert check
            check.error_code = "BROWSER_INTERACTION_FAILED"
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
    complete_check(second, failed=bool(failed))
    if failed == "browser":
        with SessionLocal() as db, db.begin():
            check = db.scalar(
                select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(second))
            )
            assert check
            check.error_code = "BROWSER_INTERACTION_FAILED"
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


def test_reviewer_uses_its_consented_snapshot_instead_of_the_engineering_provider(
    verification_team: tuple[Any, ...],
) -> None:
    from daftar_api.models import AgentProviderAssignment
    from daftar_api.provider_accounts import default_policy
    from test_provider_accounts import connection

    team = verification_team
    owner_id = uuid.UUID(team[0].get("/api/v1/auth/session").json()["user"]["id"])
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence
        presence.autopilot_last_seen = presence.execution_last_seen = datetime.now(UTC)
        db.add(
            AgentProviderAssignment(
                workspace_id=uuid.UUID(team[3]),
                role="ENGINEER",
                updated_by=owner_id,
                provider_policy={**default_policy(), "provider_id": "codex_chatgpt_plan"},
                revision=1,
            )
        )
    url = f"/api/v1/plans/{team[6]}/autopilot"
    body = {
        "idempotency_key": "independent-reviewer-fixture",
        "source_transfer_approved": True,
        "provider_id": "codex_chatgpt_plan",
        "reviewer_provider_id": "chatgpt_plan",
    }
    assert (
        team[0].post(url, json={**body, "reviewer_provider_id": "claude_subscription"}).status_code
        == 409
    )
    response = team[0].post(url, json=body)
    assert response.status_code == 200, response.text
    run = response.json()
    account = connection(team)
    assigned = team[0].put(
        f"/api/v1/workspaces/{team[3]}/agent-providers/REVIEWER",
        json={
            "account_id": str(account),
            "provider_id": "claude_subscription",
            "model": "fixture-model",
            "expected_revision": 0,
        },
    )
    assert assigned.status_code == 200, assigned.text
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    coordinator.tick()
    build_id = uuid.UUID(run["attempts"][0]["build_id"])
    with SessionLocal() as db, db.begin():
        check = db.scalar(select(TeamVerification).where(TeamVerification.build_id == build_id))
        assert check
        check.state = "PASSED"
    coordinator.tick()
    with SessionLocal() as db:
        row = db.get(MissionAutopilot, uuid.UUID(run["id"]))
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build_id))
        assert row and row.provider_policy and row.reviewer_policy and review
        assert row.provider_policy["provider_id"] == "codex_chatgpt_plan"
        assert (
            row.reviewer_policy["provider_id"]
            == review.provider_policy["provider_id"]
            == "chatgpt_plan"
        )


def test_failed_generation_can_resume_an_older_patch_without_regenerating(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    parent_id = uuid.UUID(team[7]["id"])
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence
        presence.autopilot_last_seen = presence.execution_last_seen = datetime.now(UTC)
        parent = db.get(TeamBuild, parent_id)
        assert parent
        failed = TeamBuild(
            project_id=parent.project_id,
            plan_id=parent.plan_id,
            requested_by=parent.requested_by,
            idempotency_key="failed-recovery-fixture",
            repository_id=parent.repository_id,
            repository_name=parent.repository_name,
            state="FAILED",
            error_code="CODEX_RESPONSE_FAILED",
        )
        db.add(failed)
        db.flush()
        failed_id = failed.id
        original_patch = parent.patch
    status = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()
    assert status["retained_build"]["id"] == str(parent_id)
    url = f"/api/v1/team-builds/{parent_id}/resume"
    payload = {"idempotency_key": "resume-fixture", "source_transfer_approved": True}
    assert team[1].post(url, json=payload).status_code == 403
    assert team[2].post(url, json=payload).status_code == 404
    assert team[0].post(url, json={"idempotency_key": "missing-consent"}).status_code == 422
    response = team[0].post(url, json=payload)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["attempts"][0]["build_state"] == "REVIEW"
    assert team[0].post(url, json=payload).json()["id"] == result["id"]
    assert team[0].post(url, json={**payload, "max_attempts": 3}).status_code == 409
    with SessionLocal() as db:
        resumed = db.get(TeamBuild, uuid.UUID(result["attempts"][0]["build_id"]))
        saved_failure = db.get(TeamBuild, failed_id)
        assert resumed and resumed.parent_build_id == parent_id and resumed.patch == original_patch
        assert saved_failure and saved_failure.state == "FAILED"
        assert saved_failure.error_code == "CODEX_RESPONSE_FAILED"
    AutopilotCoordinator(uuid.UUID(team[3])).tick()
    current = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert current["state"] == "CHECKING" and len(current["attempts"]) == 1


@pytest.mark.parametrize("invalid", ["repository", "state", "source", "reopened"])
def test_resume_rejects_unusable_or_reopened_retained_patches(
    verification_team: tuple[Any, ...],
    invalid: str,
) -> None:
    from daftar_api.models import TaskCriterionReview

    team = verification_team
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence
        presence.autopilot_last_seen = presence.execution_last_seen = datetime.now(UTC)
        parent = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert parent
        if invalid == "repository":
            parent.repository_id += 1
        elif invalid == "state":
            parent.state = "FAILED"
        elif invalid == "source":
            parent.source_inspections = []
        else:
            db.add(
                TaskCriterionReview(
                    build_id=parent.id,
                    task_id=uuid.UUID(parent.task_results[0]["task_id"]),
                    criterion_index=0,
                    verified=False,
                    evidence="Reopened fixture criterion",
                    reviewed_by=parent.requested_by,
                )
            )
    result = team[0].post(
        f"/api/v1/team-builds/{team[7]['id']}/resume",
        json={
            "idempotency_key": "invalid-resume-fixture",
            "source_transfer_approved": True,
        },
    )
    assert result.status_code == 409, result.text
    with SessionLocal() as db:
        assert (
            db.scalar(
                select(MissionAutopilot.id).where(MissionAutopilot.plan_id == uuid.UUID(team[6]))
            )
            is None
        )


def test_autopilot_checks_remain_on_consented_backend(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    from daftar_api.config import get_settings

    team = verification_team
    monkeypatch.setenv("DAFTAR_EXECUTION_BACKEND", "local_docker")
    get_settings.cache_clear()
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence is not None
        presence.execution_backend = "local_docker"
        presence.autopilot_last_seen = presence.execution_last_seen = datetime.now(UTC)
    url = f"/api/v1/plans/{team[6]}/autopilot"
    payload = {"idempotency_key": "local-auto-fixture", "source_transfer_approved": True}
    assert team[0].post(url, json=payload).status_code == 409
    result = team[0].post(url, json={**payload, "execution_backend": "local_docker"})
    assert result.status_code == 200, result.text
    run = result.json()
    assert run["execution_backend"] == "local_docker"
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    AutopilotCoordinator(uuid.UUID(team[3])).tick()
    with SessionLocal() as db:
        check = db.scalar(
            select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
        )
        assert check and check.execution_backend == "local_docker"
    get_settings.cache_clear()


@pytest.mark.parametrize("blocker", ["HUMAN", "EXTERNAL", "EVIDENCE", None])
def test_autopilot_does_not_replay_unresolved_decisions_or_unknown_blockers(
    verification_team: tuple[Any, ...], blocker: str | None
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id, uncovered=True)
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build
        build.task_results = [
            {
                **task,
                "criteria": [{**criterion, "blocker": blocker} for criterion in task["criteria"]],
            }
            for task in build.task_results
        ]
    coordinator.tick()
    complete_check(build_id)
    coordinator.tick()
    result = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert result["state"] == "NEEDS_INPUT"
    assert len(result["attempts"]) == 1
    assert "unaddressed" in result["phase"]


def test_failed_check_can_be_repaired_even_with_human_blockers(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id, uncovered=True)
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build
        build.task_results = [
            {
                **task,
                "criteria": [{**criterion, "blocker": "HUMAN"} for criterion in task["criteria"]],
            }
            for task in build.task_results
        ]
    coordinator.tick()
    complete_check(build_id, failed=True)
    coordinator.tick()
    result = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert result["state"] == "BUILDING" and len(result["attempts"]) == 2


def test_autopilot_never_treats_missing_legacy_task_coverage_as_complete(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build
        build.task_results = []
    coordinator.tick()
    complete_check(build_id)
    coordinator.tick()
    result = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert result["state"] == "NEEDS_INPUT"
    assert "coverage is incomplete" in result["phase"]
    assert len(result["attempts"]) == 1


def test_task_progress_exposes_blocker_and_keeps_unverified(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    run = start(team)
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id, uncovered=True)
    progress = team[0].get(f"/api/v1/plans/{team[6]}/task-progress")
    assert progress.status_code == 200
    criteria = [criterion for task in progress.json()["tasks"] for criterion in task["criteria"]]
    assert criteria and all(item["blocker"] == "CODE" for item in criteria)
    assert all(item["status"] == "NOT_ADDRESSED" for item in criteria)


def test_independent_reviewer_queues_once_and_hands_findings_back_to_engineer(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    import threading
    from types import SimpleNamespace

    from daftar_api.review_schemas import ReviewAssessment
    from daftar_worker import review_worker as module
    from daftar_worker.team_build_worker import TeamBuildWorker
    from sqlalchemy import delete

    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator.tick()
    complete_check(build_id)
    with SessionLocal() as db, db.begin():
        db.execute(delete(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id)))
        check = db.scalar(
            select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
        )
        assert check
        check.checks = [
            {
                "label": "build",
                "exit_code": 0,
                "command": ["npm", "run", "build"],
                "log": "Explicit passing fixture",
            }
        ]
        expected_digest, check_id = check.patch_digest, str(check.id)
    coordinator.tick()
    coordinator.tick()
    with SessionLocal() as db:
        reviews = db.scalars(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id))
        ).all()
        assert len(reviews) == 1 and reviews[0].state == "QUEUED"
        stored_build = db.get(TeamBuild, uuid.UUID(build_id))
        assert stored_build
        review_tasks = stored_build.task_results

    from daftar_api.models import TaskCriterionReview

    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert build
        db.add(
            TaskCriterionReview(
                build_id=build.id,
                task_id=uuid.UUID(review_tasks[0]["task_id"]),
                criterion_index=0,
                verified=True,
                evidence="Owner observation from this exact fixture patch",
                reviewed_by=build.requested_by,
                revision=1,
            )
        )

    review_calls = []

    class Provider:
        def start_run(self) -> None:
            pass

        def _generate(self, prompt: str, schema: Any) -> Any:
            assert "independent reviewer" in prompt and "EVIDENCE_JSON" in prompt
            import json

            supplied, _ = json.JSONDecoder().raw_decode(prompt.split("\nEVIDENCE_JSON:\n", 1)[1])
            review_calls.append(prompt)
            assert supplied["source_inspections"] == [{"path": "src/index.ts", "fixture": True}]
            assert (
                supplied["owner_reviews"][0]["evidence"]
                == "Owner observation from this exact fixture patch"
            )
            assert supplied["owner_reviews"][0]["task_id"] == review_tasks[0]["task_id"]
            assert supplied["verification_record"]["id"] == check_id
            assert supplied["verification_record"]["build_id"] == build_id
            assert supplied["verification_record"]["patch_sha256"] == expected_digest
            assert supplied["verification_record"]["state"] == "PASSED"
            assert supplied["checks"][0]["command"] == ["npm", "run", "build"]
            assert schema is ReviewAssessment
            return SimpleNamespace(
                value=ReviewAssessment(
                    criteria=[
                        {
                            "task_id": task["task_id"],
                            "index": criterion["index"],
                            "status": "UNSUPPORTED",
                            "evidence": "The invalid input behavior still needs repair",
                            "files": [],
                            "checks": [],
                        }
                        for task in review_tasks
                        for criterion in task["criteria"]
                    ],
                    verdict="REQUEST_CHANGES",
                    summary="The changed function still needs error handling",
                    findings=[
                        {
                            "path": "missing.ts" if len(review_calls) == 1 else "src/index.ts",
                            "problem": "The function does not handle invalid input",
                            "requested_change": "Validate input and return the documented error",
                        }
                    ],
                    remaining_requirements=[],
                )
            )

    monkeypatch.setattr(module, "subscription_provider", lambda *args, **kwargs: Provider())
    assert module.ReviewWorker(threading.Event()).run_once()
    assert len(review_calls) == 2
    coordinator.tick()
    result = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert len(result["attempts"]) == 2
    assert result["attempts"][0]["review"]["assessment"]["verdict"] == "REQUEST_CHANGES"
    _, feedback = TeamBuildWorker.continuation(uuid.UUID(result["attempts"][1]["build_id"]))
    assert "Validate input" in feedback


def test_cancelling_mission_cancels_queued_independent_review(
    verification_team: tuple[Any, ...],
) -> None:
    from sqlalchemy import delete

    team = verification_team
    run = start(team)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator.tick()
    complete_check(build_id)
    with SessionLocal() as db, db.begin():
        db.execute(delete(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id)))
    coordinator.tick()
    response = team[0].post(f"/api/v1/plans/{team[6]}/autopilot/{run['id']}/cancel")
    assert response.status_code == 200
    with SessionLocal() as db:
        review = db.scalar(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id))
        )
        assert review and review.state == "CANCELLED" and review.lease_token is None


def test_review_evidence_ticks_only_current_patch_and_owner_can_reopen(
    verification_team: tuple[Any, ...],
) -> None:

    team = verification_team
    run = start(team)
    build_id = run["attempts"][0]["build_id"]
    ready(team, build_id)
    coordinator = AutopilotCoordinator(uuid.UUID(team[3]))
    coordinator.tick()
    complete_check(build_id)
    with SessionLocal() as db, db.begin():
        check = db.scalar(
            select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
        )
        review = db.scalar(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id))
        )
        build = db.get(TeamBuild, uuid.UUID(build_id))
        assert check and review and build and review.assessment
        check.checks = [{"label": "build", "exit_code": 0, "command": ["fixture"]}]
        review.assessment = {
            **review.assessment,
            "criteria": [
                {
                    "task_id": task["task_id"],
                    "index": criterion["index"],
                    "status": "SUPPORTED",
                    "evidence": "Inspected changed implementation with a passing build",
                    "files": ["src/index.ts"],
                    "checks": ["build"],
                }
                for task in build.task_results
                for criterion in task["criteria"]
            ],
        }
    url = f"/api/v1/plans/{team[6]}/task-progress"
    criteria = [c for t in team[0].get(url).json()["tasks"] for c in t["criteria"]]
    assert criteria and all(c["status"] == "REVIEWED" and c["agent_review_id"] for c in criteria)
    with SessionLocal() as db, db.begin():
        review = db.scalar(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id))
        )
        assert review and review.assessment
        valid_assessment = review.assessment
        review.assessment = {
            **valid_assessment,
            "criteria": [{**c, "checks": ["never-ran"]} for c in valid_assessment["criteria"]],
        }
    assert all(
        c["status"] != "REVIEWED" for t in team[0].get(url).json()["tasks"] for c in t["criteria"]
    )
    with SessionLocal() as db, db.begin():
        review = db.scalar(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(build_id))
        )
        assert review
        review.assessment = valid_assessment
    task = team[0].get(url).json()["tasks"][0]
    reopened = team[0].post(
        f"/api/v1/team-builds/{build_id}/tasks/{task['task_id']}/criteria/0",
        json={
            "verified": False,
            "expected_revision": 0,
            "evidence": "Owner found a missing behavior during review",
        },
    )
    assert reopened.status_code == 200
    assert reopened.json()["tasks"][0]["criteria"][0]["status"] != "REVIEWED"
    coordinator.tick()
    current = team[0].get(f"/api/v1/plans/{team[6]}/autopilot").json()["latest"]
    assert current["state"] == "NEEDS_INPUT"
    assert "Owner reopened" in current["phase"]
    with SessionLocal() as db, db.begin():
        check = db.scalar(
            select(TeamVerification).where(TeamVerification.build_id == uuid.UUID(build_id))
        )
        assert check
        check.state = "FAILED"
    assert all(
        c["status"] != "REVIEWED" for t in team[0].get(url).json()["tasks"] for c in t["criteria"]
    )


def test_reopened_criteria_trigger_repair_with_owner_feedback(
    verification_team: tuple[Any, ...],
) -> None:
    from daftar_api.models import TaskCriterionReview
    from daftar_worker.team_build_worker import TeamBuildWorker

    team = verification_team
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert parent
        task_id = uuid.UUID(parent.task_results[0]["task_id"])
        db.add(
            TaskCriterionReview(
                build_id=parent.id,
                task_id=task_id,
                criterion_index=0,
                verified=False,
                evidence="Owner found a missing input validation path",
                reviewed_by=parent.requested_by,
                revision=1,
            )
        )
    run = start(team)
    child_id = uuid.UUID(run["attempts"][0]["build_id"])
    with SessionLocal() as db:
        child = db.get(TeamBuild, child_id)
        assert (
            child and child.state == "QUEUED" and child.parent_build_id == uuid.UUID(team[7]["id"])
        )
    _, feedback = TeamBuildWorker.continuation(child_id)
    assert "Owner found a missing input validation path" in feedback


def test_new_attempt_regenerates_when_parent_never_received_required_installed_guides(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    with SessionLocal() as db, db.begin():
        parent = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert parent
        parent.source_inspections = [
            {
                "path": "AGENTS.md",
                "content": "Read node_modules/next/dist/docs/ before editing.",
                "commit": parent.base_commit,
            }
        ]
    run = start(team)
    with SessionLocal() as db:
        child = db.get(TeamBuild, uuid.UUID(run["attempts"][0]["build_id"]))
        assert child and child.state == "QUEUED"
        assert child.parent_build_id == uuid.UUID(team[7]["id"])
        assert not child.source_inspections
