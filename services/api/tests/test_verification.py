from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.models import BuildWorkerPresence, TeamBuild, TeamVerification
from daftar_worker import verification_worker as module
from daftar_worker.execution_provider import SourceBundle
from daftar_worker.team_build_worker import patch_for
from daftar_worker.verification_worker import VerificationWorker
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_team_builds import ready_task_build, task_fixture


@pytest.fixture
def verification_team(
    build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> tuple[Any, ...]:
    for name, value in {
        "DAFTAR_TEAM_EXECUTION_ENABLED": "true",
        "DAFTAR_EXECUTION_VERCEL_TOKEN": "fixture-vercel-token",
        "DAFTAR_EXECUTION_VERCEL_TEAM_ID": "team_fixture",
        "DAFTAR_EXECUTION_VERCEL_PROJECT_ID": "prj_fixture",
    }.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()
    task = task_fixture(build_team)
    build = ready_task_build(build_team, task)
    with SessionLocal() as db, db.begin():
        stored = db.get(TeamBuild, uuid.UUID(build["id"]))
        assert stored is not None
        stored.patch = patch_for(stored.changes)
        stored.source_inspections = [{"path": "src/index.ts", "fixture": True}]
    state: dict[str, Any] = {"calls": [], "failure": False, "cancel": False}
    files = {
        "package.json": json.dumps(
            {"scripts": {"test": "fixture-test", "build": "fixture-build"}}
        ).encode(),
        "package-lock.json": b"{}",
        "src/index.ts": b"new",
    }
    monkeypatch.setattr(VerificationWorker, "source", lambda *_: SourceBundle(files, set()))

    class Executor:
        def __init__(self, *_: Any) -> None:
            pass

        def create(self, identity: uuid.UUID) -> str:
            state["calls"].append(("create", str(identity)))
            return "sbx_fixture"

        def upload(
            self, session: str, files: dict[str, bytes], *, executable_paths: set[str] | None = None
        ) -> None:
            state["calls"].append(("upload", set(files)))

        def network(self, session: str, *, dependencies: bool) -> None:
            state["calls"].append(("network", dependencies))

        def launch(self, session: str, command: list[str]) -> str:
            state["calls"].append(("command", command))
            return "cmd_fixture"

        def wait(self, session: str, command: str, cancelled: Any) -> int:
            if state.get("timeout"):
                from daftar_worker.docker_executor import DockerCommandTimeout

                raise DockerCommandTimeout(b"Dependency fixture timeout. bearer fixture-private")
            if state.get("revoke"):
                build_team[5]["selected"] = False
            if state["cancel"]:
                build_team[0].post(f"/api/v1/team-verifications/{state['attempt']}/cancel")
            return 1 if state["failure"] else 0

        def logs(self, *_: Any) -> str:
            return "Explicit provider fixture output"

        def stop(self, session: str) -> None:
            state["calls"].append(("stop", session))

    monkeypatch.setattr(module, "VercelExecutor", Executor)
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(build_team[3]))
        assert presence is not None
        presence.execution_last_seen = datetime.now(UTC)
    return (*build_team, build, state)


def launch(team: tuple[Any, ...]) -> dict[str, Any]:
    response = team[0].post(
        f"/api/v1/team-builds/{team[7]['id']}/verification",
        json={"idempotency_key": "verification-fixture", "source_transfer_approved": True},
    )
    assert response.status_code == 200, response.text
    result = dict(response.json())
    team[8]["attempt"] = result["id"]
    return result


@pytest.mark.parametrize("probe_passes", [True, False])
def test_browser_interactions_retain_criterion_bound_evidence_and_gate_success(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch, probe_passes: bool
) -> None:
    from daftar_worker.browser_verification import proposed_browser_checks

    team = verification_team
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, uuid.UUID(team[7]["id"]))
        assert build
        proposals = json.loads(json.dumps(build.task_results))
        proposals[0]["criteria"][0]["browser_checks"] = [
            {
                "route": "/",
                "selector": "#contact a",
                "role": "link",
                "name": "Email",
                "viewport": "Mobile",
                "theme": "dark",
                "kind": "keyboard",
            }
        ]
        build.task_results = proposals
        probes = proposed_browser_checks(proposals)

    class BrowserExecutor(module.VercelExecutor):
        def upload(self, *args: Any, **kwargs: Any) -> None:
            kwargs.pop("cwd", None)
            super().upload(*args, **kwargs)

        def read_file(self, session_id: str, path: str, *, limit: int = 2_000_000) -> bytes:
            if path == "report.json":
                return json.dumps(
                    [
                        {
                            "label": label,
                            "width": width,
                            "status": 200,
                            "overflow": False,
                            "errors": [],
                            "height": 900,
                        }
                        for label, width in [("Mobile", 390), ("Tablet", 768), ("Desktop", 1440)]
                    ]
                ).encode()
            if path == "interactions.json":
                return json.dumps(
                    [
                        {
                            **probes[0].model_dump(mode="json"),
                            "status": "PASSED" if probe_passes else "FAILED",
                            "detail": "Tab and Shift+Tab reached the named element"
                            if probe_passes
                            else "Element, accessible name or keyboard traversal did not match",
                            "forward_tabs": 4 if probe_passes else 0,
                            "reverse_tabs": 1 if probe_passes else 0,
                        }
                    ]
                ).encode()
            return b"\xff\xd8\xff fixture jpeg"

    monkeypatch.setattr(module, "VercelExecutor", BrowserExecutor)
    monkeypatch.setattr(module, "browser_command", lambda *_: ["npm", "run", "preview"])
    created = launch(team)
    assert VerificationWorker().run_once()
    result = team[0].get(f"/api/v1/team-verifications/{created['id']}").json()
    assert result["state"] == ("PASSED" if probe_passes else "FAILED")
    browser = next(check for check in result["checks"] if check["label"] == "browser")
    # Even if an executor reports exit 0, a failed interaction cannot pass the
    # attempt. Keep the actual command exit code rather than inventing one.
    assert browser["viewports"][0] == {
        "label": "Mobile",
        "status": 200,
        "overflow": False,
        "error_count": 0,
    }
    assert browser["exit_code"] == 0
    if not probe_passes:
        assert result["error_code"] == "BROWSER_INTERACTION_FAILED"
    assert browser["browser_results"][0]["task_id"] == str(probes[0].task_id)
    assert browser["browser_results"][0]["forward_tabs"] == (4 if probe_passes else 0)


def test_office_verification_reports_real_phase_and_expired_workers(
    verification_team: tuple[Any, ...],
) -> None:
    team = verification_team
    attempt = launch(team)

    def verifier() -> dict[str, Any]:
        response = team[1].get(f"/api/v1/projects/{team[4]}/agents")
        assert response.status_code == 200
        return next(a for a in response.json()["agents"] if a["role"] == "REVIEWER")

    assert verifier()["status"] == "IDLE"
    assert verifier()["display_name"] == "Verification"
    roster = team[1].get(f"/api/v1/projects/{team[4]}/agents").json()["agents"]
    engineer = next(item for item in roster if item["role"] == "ENGINEER")
    assert engineer["status"] == "IDLE"
    assert engineer["activity"] == "Patch handed to verification"
    with SessionLocal() as db, db.begin():
        row = db.get(TeamVerification, uuid.UUID(attempt["id"]))
        assert row is not None
        row.state = "RUNNING"
        row.phase = "Running lint"
        row.lease_until = datetime.now(UTC) + timedelta(minutes=1)
    assert verifier()["status"] == "ACTIVE"
    assert verifier()["activity"] == "Running lint"
    with SessionLocal() as db, db.begin():
        row = db.get(TeamVerification, uuid.UUID(attempt["id"]))
        assert row is not None
        row.lease_until = datetime.now(UTC) - timedelta(seconds=1)
    assert verifier()["status"] == "ERROR"
    with SessionLocal() as db, db.begin():
        row = db.get(TeamVerification, uuid.UUID(attempt["id"]))
        assert row is not None
        row.state = "PASSED"
    assert verifier()["status"] == "IDLE"
    assert verifier()["activity"] == "Configured checks passed; human review pending"


def test_verification_is_consented_scoped_idempotent_and_retains_command_evidence(
    verification_team: tuple[Any, ...],
) -> None:
    owner, member, outsider = verification_team[:3]
    build, state = verification_team[7:]
    url = f"/api/v1/team-builds/{build['id']}/verification"
    assert owner.post(url, json={"idempotency_key": "no-consent-fixture"}).status_code == 422
    assert (
        member.post(
            url, json={"idempotency_key": "member-fixture", "source_transfer_approved": True}
        ).status_code
        == 403
    )
    created = launch(verification_team)
    assert launch(verification_team)["id"] == created["id"]
    assert outsider.get(url).status_code == 404
    assert VerificationWorker().run_once()
    result = member.get(url).json()["latest"]
    assert result["state"] == "PASSED"
    assert owner.get(f"/api/v1/team-builds/{build['id']}").json()["tests"] == "passed"
    assert [item["label"] for item in result["checks"]] == ["dependencies", "test", "build"]
    assert all(item["exit_code"] == 0 and item["log"] for item in result["checks"])
    assert state["calls"][-1] == ("stop", "sbx_fixture")
    uploads = [value for kind, value in state["calls"] if kind == "upload"]
    assert "src/index.ts" not in uploads[0] and "src/index.ts" in uploads[1]
    network_closed = state["calls"].index(("network", False))
    source_upload = state["calls"].index(("upload", uploads[1]))
    assert network_closed < source_upload
    assert (
        owner.get(f"/api/v1/team-verifications/{created['id']}").json()["patch_digest"]
        == created["patch_digest"]
    )
    assert outsider.get(f"/api/v1/team-verifications/{created['id']}").status_code == 404
    progress = owner.get(f"/api/v1/plans/{verification_team[6]}/task-progress").json()
    assert all(
        item["status"] != "VERIFIED" for task in progress["tasks"] for item in task["criteria"]
    )


def test_failed_command_stops_remaining_checks_and_releases_sandbox(
    verification_team: tuple[Any, ...],
) -> None:
    launch(verification_team)
    verification_team[8]["failure"] = True
    assert VerificationWorker().run_once()
    result = (
        verification_team[0]
        .get(f"/api/v1/team-builds/{verification_team[7]['id']}/verification")
        .json()["latest"]
    )
    assert result["state"] == "FAILED" and result["checks"][0]["exit_code"] == 1
    assert result["checks"][1]["exit_code"] is None
    assert verification_team[8]["calls"][-1][0] == "stop"


def test_command_timeout_retains_diagnostics_without_claiming_check_completion(
    verification_team: tuple[Any, ...],
) -> None:
    created = launch(verification_team)
    verification_team[8]["timeout"] = True
    assert VerificationWorker().run_once()
    result = verification_team[0].get(f"/api/v1/team-verifications/{created['id']}").json()
    assert result["state"] == "FAILED" and result["error_code"] == "EXECUTION_COMMAND_TIMEOUT"
    assert result["checks"][0]["exit_code"] is None
    assert result["checks"][0]["log"] == "Dependency fixture timeout. bearer [REDACTED]"
    assert result["checks"][1]["exit_code"] is None
    assert verification_team[8]["calls"][-1] == ("stop", "sbx_fixture")


def test_cancel_fences_inflight_results_and_stops_the_sandbox(
    verification_team: tuple[Any, ...],
) -> None:
    created = launch(verification_team)
    verification_team[8]["cancel"] = True
    assert VerificationWorker().run_once()
    result = verification_team[0].get(f"/api/v1/team-verifications/{created['id']}").json()
    assert result["state"] == "CANCELLED"
    assert verification_team[8]["calls"][-1] == ("stop", "sbx_fixture")


def test_expired_execution_is_interrupted_and_never_replays_commands(
    verification_team: tuple[Any, ...],
) -> None:
    created = launch(verification_team)
    with SessionLocal() as db, db.begin():
        row = db.get(TeamVerification, uuid.UUID(created["id"]))
        assert row is not None
        row.state = "RUNNING"
        row.sandbox_id = "sbx_interrupted"
        row.lease_token = uuid.uuid4()
        row.lease_until = datetime.now(UTC) - timedelta(minutes=1)
    assert VerificationWorker().run_once() is False
    result = verification_team[0].get(f"/api/v1/team-verifications/{created['id']}").json()
    assert result["state"] == "INTERRUPTED"
    assert verification_team[8]["calls"] == [("stop", "sbx_interrupted")]


def test_revoked_github_access_blocks_full_source_upload(
    verification_team: tuple[Any, ...],
) -> None:
    created = launch(verification_team)
    verification_team[8]["revoke"] = True
    assert VerificationWorker().run_once()
    result = verification_team[0].get(f"/api/v1/team-verifications/{created['id']}").json()
    assert result["state"] == "FAILED"
    uploads = [value for kind, value in verification_team[8]["calls"] if kind == "upload"]
    assert len(uploads) == 1 and "src/index.ts" not in uploads[0]
    assert verification_team[8]["calls"][-1] == ("stop", "sbx_fixture")


def test_execution_destination_is_bound_to_consent(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    team = verification_team
    url = f"/api/v1/team-builds/{team[7]['id']}/verification"
    monkeypatch.setenv("DAFTAR_EXECUTION_BACKEND", "local_docker")
    get_settings.cache_clear()
    assert team[0].get(url).json()["worker_online"] is False
    payload = {"idempotency_key": "destination-fixture", "source_transfer_approved": True}
    response = team[0].post(url, json=payload)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EXECUTION_BACKEND_CHANGED"
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence is not None
        presence.execution_backend = "local_docker"
    response = team[0].post(url, json={**payload, "execution_backend": "local_docker"})
    assert response.status_code == 200, response.text
    assert response.json()["execution_backend"] == "local_docker"
    assert team[0].post(url, json=payload).status_code == 409
    get_settings.cache_clear()


def test_worker_does_not_claim_attempt_for_another_backend(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    team = verification_team
    launch(team)
    monkeypatch.setenv("DAFTAR_EXECUTION_BACKEND", "local_docker")
    get_settings.cache_clear()
    worker = VerificationWorker()
    assert worker.claim() is None
    get_settings.cache_clear()
