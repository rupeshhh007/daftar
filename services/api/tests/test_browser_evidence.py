from __future__ import annotations

import json
from typing import Any

import pytest
from daftar_worker import verification_worker as module
from daftar_worker.execution_provider import SourceBundle
from daftar_worker.verification_worker import VerificationWorker
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_verification import launch
from test_verification import verification_team as verification_team


@pytest.mark.parametrize("overflow", [True, False])
def test_browser_evidence_is_private_and_runtime_installs_before_source_upload(
    verification_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    overflow: bool,
) -> None:
    team = verification_team
    state = team[8]
    files = {
        "package.json": (
            b'{"dependencies":{"next":"fixture"},'
            b'"scripts":{"start":"next start","build":"fixture-build"}}'
        ),
        "package-lock.json": b"{}",
        "src/index.ts": b"new",
    }
    monkeypatch.setattr(VerificationWorker, "source", lambda *_: SourceBundle(files, set()))

    class BrowserExecutor(module.VercelExecutor):
        def upload(
            self,
            session: str,
            files: dict[str, bytes],
            *,
            executable_paths: set[str] | None = None,
            cwd: str = "/vercel",
        ) -> None:
            state["calls"].append(("upload", set(files), cwd))

        def read_file(self, session: str, path: str, *, limit: int = 2_000_000) -> bytes:
            if path == "report.json":
                return json.dumps(
                    [
                        {
                            "label": label,
                            "width": width,
                            "status": 200,
                            "overflow": overflow and label == "Mobile",
                            "errors": [],
                            "height": 1800,
                        }
                        for label, width in [("Mobile", 390), ("Tablet", 768), ("Desktop", 1440)]
                    ]
                ).encode()
            return b"\xff\xd8\xffexplicit-jpeg-fixture"

    monkeypatch.setattr(module, "VercelExecutor", BrowserExecutor)
    attempt = launch(team)
    assert VerificationWorker().run_once()
    result = team[1].get(f"/api/v1/team-verifications/{attempt['id']}").json()
    assert result["state"] == ("FAILED" if overflow else "PASSED")
    assert len(result["artifacts"]) == 3
    if overflow:
        assert result["error_code"] == "BROWSER_VIEWPORT_FAILED"
    assert "data" not in result["artifacts"][0]
    browser_install = next(
        i
        for i, call in enumerate(state["calls"])
        if call[0] == "command" and "playwright-core@1.64.1" in call[1]
    )
    source_upload = next(
        i
        for i, call in enumerate(state["calls"])
        if call[0] == "upload" and "src/index.ts" in call[1]
    )
    assert browser_install < source_upload
    assert ("network", False) in state["calls"][browser_install:source_upload]
    url = f"/api/v1/team-verifications/{attempt['id']}/artifacts/{result['artifacts'][0]['id']}"
    assert team[2].get(url).status_code == 404
    image = team[1].get(url)
    assert image.status_code == 200 and image.headers["content-type"] == "image/jpeg"
    assert image.headers["cache-control"] == "no-store"


def test_browser_runtime_failure_does_not_trigger_a_source_repair(
    verification_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    from daftar_api.errors import ApiError

    team = verification_team
    state = team[8]
    files = {
        "package.json": (
            b'{"dependencies":{"vite":"fixture"},'
            b'"scripts":{"preview":"vite preview","build":"fixture-build"}}'
        ),
        "package-lock.json": b"{}",
        "src/index.ts": b"new",
    }
    monkeypatch.setattr(VerificationWorker, "source", lambda *_: SourceBundle(files, set()))

    class FailedBrowser(module.VercelExecutor):
        def upload(
            self,
            session: str,
            files: dict[str, bytes],
            *,
            executable_paths: set[str] | None = None,
            cwd: str = "/vercel",
        ) -> None:
            pass

        def wait(self, session: str, command: str, cancelled: Any) -> int:
            commands = [call[1] for call in state["calls"] if call[0] == "command"]
            return int(commands[-1] == ["node", "/tmp/daftar-browser/audit.mjs"])

        def read_file(self, session: str, path: str, *, limit: int = 2_000_000) -> bytes:
            raise ApiError(502, "BROWSER_ARTIFACT_UNAVAILABLE", "Explicit failed browser fixture")

    monkeypatch.setattr(module, "VercelExecutor", FailedBrowser)
    attempt = launch(team)
    assert VerificationWorker().run_once()
    result = team[0].get(f"/api/v1/team-verifications/{attempt['id']}").json()
    assert result["state"] == "FAILED" and result["error_code"] == "BROWSER_CAPTURE_FAILED"
    assert state["calls"][-1] == ("stop", "sbx_fixture")
