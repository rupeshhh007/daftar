from __future__ import annotations

import os
import runpy
import uuid
from pathlib import Path

import httpx
import pytest
from daftar_worker.execution_provider import VercelExecutor


def test_setup_writes_server_credentials_atomically_without_echo(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(VercelExecutor, "assert_free_account", lambda _: None)
    configure = runpy.run_path("scripts/configure-execution.py")["configure"]
    target = tmp_path / ".env.team.local"
    target.write_text(f"DAFTAR_PLANNING_WORKSPACE_ID={uuid.uuid4()}\nUNRELATED_SETTING=preserved\n")
    configure(target, "fixture-only-server-token", "team_fixture", "prj_fixture")
    content = target.read_text()
    assert "UNRELATED_SETTING=preserved" in content
    assert "DAFTAR_EXECUTION_VERCEL_TOKEN=fixture-only-server-token" in content
    assert "DAFTAR_TEAM_EXECUTION_ENABLED=true" in content
    assert os.stat(target).st_mode & 0o777 == 0o600
    assert capsys.readouterr().out == ""
    with pytest.raises(ValueError):
        configure(target, "bad\nvalue", "team_fixture", "prj_fixture")
    assert target.read_text() == content


def test_diagnostics_never_save_or_echo_the_token(capsys: pytest.CaptureFixture[str]) -> None:
    diagnose = runpy.run_path("scripts/configure-execution.py")["diagnose"]

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer private-fixture-token"
        if request.url.path.startswith("/v9/projects/"):
            return httpx.Response(200, json={"id": "prj_fixture", "accountId": "team_fixture"})
        return httpx.Response(403, json={"error": {"message": "private-fixture-token"}})

    diagnose(
        "private-fixture-token",
        "team_fixture",
        "prj_fixture",
        transport=httpx.MockTransport(handler),
    )
    output = capsys.readouterr().out
    assert "private-fixture-token" not in output
    assert "Team inferred scope: HTTP 403" in output
    assert "selected project and team match: True" in output
