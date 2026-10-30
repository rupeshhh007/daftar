from __future__ import annotations

import json

import httpx
import pytest
from daftar_api.errors import ApiError
from daftar_worker.browser_verification import audit_source, browser_command, validate_report
from daftar_worker.execution_provider import VercelExecutor


def test_browser_runtime_only_selects_supported_local_preview_commands() -> None:
    command = browser_command(
        {
            "package.json": json.dumps(
                {
                    "dependencies": {"next": "fixture"},
                    "scripts": {"start": "next start"},
                }
            ).encode()
        }
    )
    assert command and command[-1] == "3000" and "127.0.0.1" in command
    script = audit_source(command)
    assert b"__START_COMMAND__" not in script
    assert b"External services blocked" in script
    assert b"al2023.tar.br" in script and b"setupLambdaEnvironment" in script
    assert b'animations: "disabled"' in script and b"timeout: 45000" in script
    assert browser_command({"package.json": b'{"scripts":{"start":"custom-server"}}'}) is None


def test_browser_report_rejects_missing_or_unbounded_viewports() -> None:
    rows = [
        {"label": label, "width": width, "height": 2000}
        for label, width in [("Mobile", 390), ("Tablet", 768), ("Desktop", 1440)]
    ]
    assert len(validate_report(json.dumps(rows).encode())) == 3
    for broken in [
        rows[:2],
        [{**row, "height": 20001} for row in rows],
        [{**row, "label": "unknown"} for row in rows],
    ]:
        with pytest.raises(ApiError):
            validate_report(json.dumps(broken).encode())


def test_binary_artifact_download_is_bounded_and_credentials_stay_in_transport() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.vercel.com"
        assert request.headers["Authorization"] == "Bearer fixture-token"
        assert json.loads(request.content)["path"] == "screens/Mobile.jpg"
        return httpx.Response(200, content=b"fixture-image-data")

    executor = VercelExecutor(
        "fixture-token", "team_fixture", "prj_fixture", transport=httpx.MockTransport(handler)
    )
    assert executor.read_file("sbx_fixture", "screens/Mobile.jpg") == b"fixture-image-data"
    with pytest.raises(ApiError):
        executor.read_file("sbx_fixture", "screens/Mobile.jpg", limit=2)
