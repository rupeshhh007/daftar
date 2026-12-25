from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from daftar_api import github_provider as github
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import (
    BuildAgentReview,
    BuildPublication,
    Plan,
    ProjectRepository,
    TaskCriterionReview,
    TeamBuild,
    TeamVerification,
)
from daftar_worker.publication_worker import PublicationWorker
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_verification import verification_team as verification_team


@pytest.fixture
def publishing(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> tuple[Any, ...]:
    team = verification_team
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert build
        check = TeamVerification(
            build_id=build.id,
            requested_by=build.requested_by,
            state="PASSED",
            phase="Checks passed",
            idempotency_key="publication-check-fixture",
            patch_digest=hashlib.sha256(build.patch.encode()).hexdigest(),
            source_transfer_consented_at=datetime.now(UTC),
            checks=[{"label": "build", "command": ["fixture"], "exit_code": 0}],
        )
        db.add(check)
        plan = db.get(Plan, build.plan_id)
        assert plan is not None
        for task in plan.tasks:
            for index in range(len(task.acceptance_criteria)):
                db.add(
                    TaskCriterionReview(
                        build_id=build.id,
                        task_id=task.id,
                        criterion_index=index,
                        verified=True,
                        evidence="Explicit verified test evidence",
                        reviewed_by=build.requested_by,
                        revision=1,
                    )
                )
        db.flush()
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
        db.flush()
        payload = {
            "patch_digest": check.patch_digest,
            "verification_id": str(check.id),
            "publish_approved": True,
        }
        base = build.base_commit
    original = github.request
    state: dict[str, Any] = {
        "writes": [],
        "refs": [],
        "prs": [],
        "writable": True,
        "moved": False,
        "ambiguous": False,
        "unlink": False,
    }
    commit_sha = "c" * 40

    def read(path: str, token: str, params: dict[str, str | int] | None = None) -> Any:
        if path.endswith("/git/commits/" + str(base)):
            return {"tree": {"sha": "d" * 40}}
        if "/git/trees/" in path:
            blob = hashlib.sha1(b"blob 3\0old").hexdigest()
            return {
                "truncated": False,
                "tree": [
                    {"path": "src", "type": "tree", "sha": "e" * 40},
                    {"path": "src/index.ts", "type": "blob", "mode": "100755", "sha": blob},
                ],
            }
        if "/git/matching-refs/" in path:
            return state["refs"]
        if path.endswith("/pulls"):
            return state["prs"]
        value = original(path, token, params)
        if path == "/user/installations":
            for item in value["installations"]:
                item["permissions"] = {
                    "contents": "write" if state["writable"] else "read",
                    "pull_requests": "write",
                }
        if "/branches/" in path and state["moved"]:
            value = {"commit": {"sha": "f" * 40}}
        return value

    def write(path: str, token: str, body: dict[str, Any]) -> Any:
        assert token in {"server-access-token", "new-access-token"}
        state["writes"].append((path, body))
        if path.endswith("/git/trees"):
            assert body["tree"] == [
                {"path": "src/index.ts", "mode": "100755", "type": "blob", "content": "new"}
            ]
            if state["unlink"]:
                with SessionLocal() as db, db.begin():
                    link = db.get(ProjectRepository, uuid.UUID(team[4]))
                    assert link
                    db.delete(link)
            return {"sha": "e" * 40}
        if path.endswith("/git/commits"):
            assert body["parents"] == [base] and body["author"] == body["committer"]
            return {"sha": commit_sha}
        if path.endswith("/git/refs"):
            assert body["ref"].startswith("refs/heads/daftar/mission-")
            state["refs"] = [{"ref": body["ref"], "object": {"sha": body["sha"]}}]
            return state["refs"][0]
        if path.endswith("/pulls"):
            assert body["draft"] is True and body["maintainer_can_modify"] is False
            result = {
                "number": 23,
                "head": {"ref": body["head"], "sha": commit_sha},
                "base": {"ref": body["base"]},
            }
            state["prs"].append(result)
            if state["ambiguous"]:
                raise ApiError(502, "GITHUB_WRITE_UNCERTAIN", "Explicit ambiguous fixture")
            return result
        raise AssertionError(path)

    monkeypatch.setattr(github, "request", read)
    monkeypatch.setattr(github, "write", write)
    payload["approval_digest"] = (
        team[0]
        .get(f"/api/v1/team-builds/{team[7]['id']}/publication")
        .json()["preview"]["approval_digest"]
    )
    return (*team, payload, state)


def url(team: tuple[Any, ...]) -> str:
    return f"/api/v1/team-builds/{team[7]['id']}/publication"


def queue(team: tuple[Any, ...]) -> dict[str, Any]:
    result = team[0].post(url(team), json=team[9])
    assert result.status_code == 200, result.text
    return dict(result.json())


def test_publication_requires_exact_patch_consent_owner_checks_and_permissions(
    publishing: tuple[Any, ...],
) -> None:
    team = publishing
    assert team[0].post(url(team), json={**team[9], "publish_approved": False}).status_code == 422
    assert team[1].post(url(team), json=team[9]).status_code == 403
    assert team[2].get(url(team)).status_code == 404
    assert team[0].post(url(team), json={**team[9], "patch_digest": "0" * 64}).status_code == 409
    team[10]["writable"] = False
    value = team[0].get(url(team)).json()
    assert value["preview"] and not value["writable"] and "write access" in value["reason"]
    assert team[0].post(url(team), json=team[9]).status_code == 409
    assert team[10]["writes"] == []


def test_creates_one_draft_pr_preserves_modes_and_retains_exact_evidence(
    publishing: tuple[Any, ...],
) -> None:
    team = publishing
    first = queue(team)
    assert queue(team)["id"] == first["id"]
    assert PublicationWorker(uuid.UUID(team[3])).run_once()
    result = team[1].get(url(team)).json()["latest"]
    assert result["state"] == "PUBLISHED"
    roster = team[1].get(f"/api/v1/projects/{team[4]}/agents").json()["agents"]
    engineer = next(agent for agent in roster if agent["role"] == "ENGINEER")
    assert engineer["status"] == "IDLE"
    assert engineer["activity"] == "Draft PR created; human review pending"
    assert result["pr_url"] == "https://github.com/octocat/hackathon/pull/23"
    assert "2/2 criteria verified" in result["body"]
    assert "src/index.ts ` — 0 pending, 0 agent-reviewed, 1 owner-verified" in result["body"]
    assert "Explicit verified test evidence" not in result["body"]
    assert team[9]["patch_digest"] in result["body"]
    assert len(team[10]["writes"]) == 4
    assert not PublicationWorker(uuid.UUID(team[3])).run_once()
    assert queue(team)["id"] == first["id"]


def test_ambiguous_pr_creation_is_reconciled_without_duplicate_writes(
    publishing: tuple[Any, ...],
) -> None:
    team = publishing
    team[10]["ambiguous"] = True
    queue(team)
    worker = PublicationWorker(uuid.UUID(team[3]))
    assert worker.run_once()
    assert team[0].get(url(team)).json()["latest"]["state"] == "NEEDS_INPUT"
    assert not worker.run_once()
    assert team[0].post(url(team) + "/resume", json=team[9]).status_code == 200
    assert worker.run_once()
    assert team[0].get(url(team)).json()["latest"]["state"] == "PUBLISHED"
    assert len(team[10]["writes"]) == 4


@pytest.mark.parametrize("condition", ["moved", "revoked", "mutated", "unlink"])
def test_stops_on_base_access_or_immutable_input_changes(
    publishing: tuple[Any, ...], condition: str
) -> None:
    team = publishing
    queue(team)
    if condition == "moved":
        team[10]["moved"] = True
    elif condition == "revoked":
        team[5]["selected"] = False
    elif condition == "mutated":
        with SessionLocal() as db, db.begin():
            build = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
            assert build
            build.patch += "tampered"
    else:
        team[10]["unlink"] = True
    assert PublicationWorker(uuid.UUID(team[3])).run_once()
    result = team[0].get(url(team)).json()["latest"]
    assert result["state"] == "NEEDS_INPUT" and result["pr_url"] is None
    assert len(team[10]["writes"]) == (1 if condition == "unlink" else 0)


def test_expired_lease_requires_explicit_resume(publishing: tuple[Any, ...]) -> None:
    team = publishing
    publication = queue(team)
    with SessionLocal() as db, db.begin():
        row = db.get(BuildPublication, uuid.UUID(publication["id"]))
        assert row
        row.state, row.lease_token = "RUNNING", uuid.uuid4()
        row.lease_until = datetime.now(UTC) - timedelta(seconds=1)
    assert not PublicationWorker(uuid.UUID(team[3])).run_once()
    assert team[0].get(url(team)).json()["latest"]["state"] == "NEEDS_INPUT"
    assert team[10]["writes"] == []


def test_owner_can_stop_queued_publication_without_repository_writes(
    publishing: tuple[Any, ...],
) -> None:
    team = publishing
    queue(team)
    assert team[1].post(url(team) + "/stop").status_code == 403
    stopped = team[0].post(url(team) + "/stop")
    assert stopped.status_code == 200 and stopped.json()["state"] == "NEEDS_INPUT"
    assert not PublicationWorker(uuid.UUID(team[3])).run_once()
    assert team[10]["writes"] == []


def test_stale_publication_description_cannot_be_approved(publishing: tuple[Any, ...]) -> None:
    team = publishing
    with SessionLocal() as db, db.begin():
        review = db.scalar(
            select(BuildAgentReview).where(BuildAgentReview.build_id == uuid.UUID(team[7]["id"]))
        )
        assert review and review.assessment
        review.assessment = {**review.assessment, "summary": "Changed final review report fixture"}
    response = team[0].post(url(team), json=team[9])
    assert response.status_code == 409 and team[10]["writes"] == []


def test_publication_keeps_lease_and_worker_presence_alive_during_provider_calls(
    publishing: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    import threading

    from daftar_worker import publication_worker

    team = publishing
    queue(team)
    monkeypatch.setattr(publication_worker, "HEARTBEAT_SECONDS", 0.01)
    seen = threading.Event()
    original = github.write

    def write(path: str, token: str, body: dict[str, Any]) -> Any:
        assert seen.wait(2), "The publisher must heartbeat while a provider operation is pending"
        return original(path, token, body)

    monkeypatch.setattr(github, "write", write)
    assert PublicationWorker(uuid.UUID(team[3]), presence=seen.set).run_once()
    assert team[0].get(url(team)).json()["latest"]["state"] == "PUBLISHED"


def test_publication_requires_review_and_stops_if_a_review_is_reopened(
    publishing: tuple[Any, ...],
) -> None:
    from sqlalchemy import select

    team = publishing
    with SessionLocal() as db, db.begin():
        review = db.scalar(
            select(TaskCriterionReview)
            .where(TaskCriterionReview.build_id == uuid.UUID(team[7]["id"]))
            .order_by(TaskCriterionReview.task_id, TaskCriterionReview.criterion_index)
        )
        assert review
        key = (review.build_id, review.task_id, review.criterion_index)
        review.verified = False
    status = team[0].get(url(team)).json()
    assert status["preview"] is not None
    assert not status["writable"] and "Review all task criteria" in status["reason"]
    response = team[0].post(url(team), json=team[9])
    assert response.status_code == 409
    assert "1 pending. Start with task 1, criterion 1." in status["reason"]
    assert "src/index.ts ` — 1 pending" in status["preview"]["body"]
    assert not team[10]["writes"]
    with SessionLocal() as db, db.begin():
        review = db.get(TaskCriterionReview, key)
        assert review
        review.verified = True
    team[9]["approval_digest"] = team[0].get(url(team)).json()["preview"]["approval_digest"]
    queue(team)
    with SessionLocal() as db, db.begin():
        review = db.get(TaskCriterionReview, key)
        assert review
        review.verified = False
    assert PublicationWorker(uuid.UUID(team[3])).run_once()
    result = team[0].get(url(team)).json()["latest"]
    assert result["state"] == "NEEDS_INPUT" and not team[10]["writes"]
    assert team[0].post(url(team) + "/resume", json=team[9]).status_code == 409
    assert not team[10]["writes"]


def test_agent_supported_acceptance_enables_final_owner_pr_decision(
    publishing: tuple[Any, ...],
) -> None:
    from sqlalchemy import delete, select

    team = publishing
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert build
        db.execute(delete(TaskCriterionReview).where(TaskCriterionReview.build_id == build.id))
        review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.build_id == build.id))
        assert review and review.assessment
        review.assessment = {
            **review.assessment,
            "criteria": [
                {
                    "task_id": task["task_id"],
                    "index": item["index"],
                    "status": "SUPPORTED",
                    "evidence": "Inspected implementation against the passing build evidence",
                    "files": ["src/index.ts"],
                    "checks": ["build"],
                }
                for task in build.task_results
                for item in task["criteria"]
            ],
        }
    status = team[0].get(url(team)).json()
    assert status["writable"] is True
    assert "src/index.ts ` — 0 pending, 2 agent-reviewed" in status["preview"]["body"]
    assert "Agent review: 2/2" in status["preview"]["body"]
    assert "Human acceptance: 0/2" in status["preview"]["body"]
    assert not team[10]["writes"]
    team[9]["approval_digest"] = status["preview"]["approval_digest"]
    queue(team)
    assert PublicationWorker(uuid.UUID(team[3])).run_once()
    assert team[0].get(url(team)).json()["latest"]["state"] == "PUBLISHED"


def test_review_guide_prioritizes_unmapped_files(publishing: tuple[Any, ...]) -> None:
    from daftar_api.publication_service import review_guide
    from daftar_api.task_progress import task_progress

    with SessionLocal() as db:
        build = db.get(TeamBuild, uuid.UUID(publishing[7]["id"]))
        assert build
        plan = db.get(Plan, build.plan_id)
        assert plan
        progress = task_progress(db, plan)
        build.changes = [*build.changes, {"path": "z`notes.md"}]
        guide = review_guide(build, progress)
        assert guide.splitlines()[1] == "- `` z`notes.md `` — No linked criterion. Check scope."
        assert "src/index.ts" in guide.splitlines()[2]
