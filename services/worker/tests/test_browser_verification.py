from __future__ import annotations

import json
import uuid

import httpx
import pytest
from daftar_api.browser_checks import BrowserProbeRequest
from daftar_api.errors import ApiError
from daftar_worker.browser_verification import (
    audit_source,
    browser_command,
    proposed_browser_checks,
    validate_interactions,
    validate_report,
)
from daftar_worker.execution_provider import VercelExecutor


def test_interaction_evidence_is_bound_to_the_proposed_task_route_and_keyboard_actions() -> None:
    task = uuid.uuid4()
    requests = proposed_browser_checks(
        [
            {
                "task_id": str(task),
                "criteria": [
                    {
                        "index": 0,
                        "status": "PROPOSED",
                        "files": ["app/page.tsx"],
                        "note": "Contact link has a keyboard focus indicator",
                        "browser_checks": [
                            {
                                "route": "/",
                                "selector": "#contact a",
                                "role": "link",
                                "name": "Email",
                                "viewport": "Mobile",
                                "theme": "dark",
                                "kind": "keyboard",
                            }
                        ],
                    }
                ],
            }
        ]
    )
    assert len(requests) == 1 and requests[0].task_id == task
    result = {
        **requests[0].model_dump(mode="json"),
        "status": "PASSED",
        "detail": "Tab and Shift+Tab reached the named element",
        "forward_tabs": 4,
        "reverse_tabs": 1,
        "focus_outline": "rgb(0, 0, 0) solid 3px",
        "focus_shadow": "none",
    }
    assert validate_interactions(json.dumps([result]).encode(), requests)[0]["forward_tabs"] == 4
    updates: list[dict[str, object]] = [
        {"task_id": str(uuid.uuid4())},
        {"route": "/other"},
        {"name": "Different"},
        {"forward_tabs": 0},
        {"reverse_tabs": 0},
        {"id": "fabricated"},
        {"detail": "Visible element and accessible name matched"},
    ]
    for update in updates:
        with pytest.raises(ApiError, match="evidence did not match"):
            validate_interactions(json.dumps([{**result, **update}]).encode(), requests)
    with pytest.raises(ApiError):
        validate_interactions(b"[]", requests)
    with pytest.raises(ApiError):
        validate_interactions(json.dumps([result, result]).encode(), requests)
    script = audit_source(["npm", "run", "preview"], requests)
    assert b"__BROWSER_CHECKS__" not in script and b"__INTERACTION_RUNNER__" not in script


@pytest.mark.parametrize(
    "route",
    ["https://example.com/", "//example.com", "/../private", "/%2fsecret", "/?token=x", "/#secret"],
)
def test_interaction_probes_cannot_navigate_external_or_credential_bearing_routes(
    route: str,
) -> None:
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        BrowserProbeRequest(
            id="probe",
            task_id=uuid.uuid4(),
            criterion_index=0,
            route=route,
            selector="a",
            role="link",
            name="Contact",
        )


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
        {
            "label": label,
            "width": width,
            "status": 200,
            "overflow": False,
            "errors": [],
            "height": 2000,
        }
        for label, width in [("Mobile", 390), ("Tablet", 768), ("Desktop", 1440)]
    ]
    assert len(validate_report(json.dumps(rows).encode())) == 3
    for broken in [
        rows[:2],
        [{**row, "status": "200"} for row in rows],
        [{**row, "overflow": 1} for row in rows],
        [{**row, "errors": "none"} for row in rows],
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
