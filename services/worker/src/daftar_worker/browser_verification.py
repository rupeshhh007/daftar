from __future__ import annotations

import json
from pathlib import Path

from daftar_api.browser_checks import MAX_BROWSER_PROBES, BrowserProbeRequest, BrowserProbeResult
from daftar_api.errors import ApiError
from daftar_api.team_build_schemas import TaskProposal
from pydantic import ValidationError

BROWSER_INSTALL = [
    "npm",
    "install",
    "--prefix",
    "/tmp/daftar-browser",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "playwright-core@1.64.1",
    "@sparticuz/chromium@153.0.0",
]
VIEWPORTS = {"Mobile": 390, "Tablet": 768, "Desktop": 1440}


def browser_command(files: dict[str, bytes]) -> list[str] | None:
    package = json.loads(files["package.json"])
    dependencies = {**package.get("dependencies", {}), **package.get("devDependencies", {})}
    scripts = package.get("scripts", {})
    if "next" in dependencies and scripts.get("start") == "next start":
        return ["npm", "run", "start", "--", "--hostname", "127.0.0.1", "--port", "3000"]
    if "vite" in dependencies and scripts.get("preview") == "vite preview":
        return [
            "npm",
            "run",
            "preview",
            "--",
            "--host",
            "127.0.0.1",
            "--port",
            "3000",
            "--strictPort",
        ]
    return None


def proposed_browser_checks(task_results: list[dict[str, object]]) -> list[BrowserProbeRequest]:
    requests = []
    for raw in task_results:
        task = TaskProposal.model_validate(raw)
        for criterion in task.criteria:
            for index, probe in enumerate(criterion.browser_checks):
                requests.append(
                    BrowserProbeRequest(
                        **probe.model_dump(),
                        id=f"{task.task_id}:{criterion.index}:{index}",
                        task_id=task.task_id,
                        criterion_index=criterion.index,
                    )
                )
    if len(requests) > MAX_BROWSER_PROBES:
        raise ApiError(422, "BUILD_BROWSER_BUDGET", "The proposal exceeds 16 browser probes")
    return requests


def validate_interactions(
    raw: bytes, expected: list[BrowserProbeRequest]
) -> list[dict[str, object]]:
    try:
        values = json.loads(raw)
        if not isinstance(values, list) or len(values) != len(expected):
            raise ValueError
        results = [BrowserProbeResult.model_validate(value) for value in values]
        for actual, request in zip(results, expected, strict=True):
            if (
                BrowserProbeRequest.model_validate(
                    actual.model_dump(include=set(BrowserProbeRequest.model_fields))
                )
                != request
            ):
                raise ValueError
            if actual.status == "PASSED" and (
                actual.detail
                != (
                    "Tab and Shift+Tab reached the named element"
                    if request.kind == "keyboard"
                    else "Visible element and accessible name matched"
                )
                or (request.kind == "keyboard" and not actual.forward_tabs * actual.reverse_tabs)
            ):
                raise ValueError
        return [result.model_dump(mode="json") for result in results]
    except (ValueError, KeyError, TypeError, ValidationError):
        raise ApiError(
            502,
            "BROWSER_INTERACTIONS_INVALID",
            "Browser interaction evidence did not match the patch",
        ) from None


def audit_source(command: list[str], probes: list[BrowserProbeRequest] | None = None) -> bytes:
    return (
        Path(__file__)
        .with_name("browser_audit.mjs")
        .read_text()
        .replace(
            "__INTERACTION_RUNNER__",
            Path(__file__).with_name("browser_interactions.mjs").read_text(),
        )
        .replace("__START_COMMAND__", json.dumps(command))
        .replace(
            "__BROWSER_CHECKS__", json.dumps([p.model_dump(mode="json") for p in probes or []])
        )
        .encode()
    )


def validate_report(raw: bytes) -> list[dict[str, str | int]]:
    try:
        rows = json.loads(raw)
        if not isinstance(rows, list) or len(rows) != 3:
            raise ValueError
        if {row["label"] for row in rows} != set(VIEWPORTS):
            raise ValueError
        for row in rows:
            if (
                type(row["width"]) is not int
                or row["width"] != VIEWPORTS[row["label"]]
                or type(row["status"]) is not int
                or not 0 <= row["status"] <= 599
                or type(row["overflow"]) is not bool
                or not isinstance(row["errors"], list)
                or not all(isinstance(error, str) for error in row["errors"])
                or type(row["height"]) is not int
                or not 1 <= row["height"] <= 20000
            ):
                raise ValueError
        return [
            {
                "label": row["label"],
                "width": row["width"],
                "height": row["height"],
                "status": row["status"],
                "overflow": row["overflow"],
                "error_count": len(row["errors"]),
            }
            for row in rows
        ]
    except (ValueError, KeyError, TypeError):
        raise ApiError(
            502, "BROWSER_REPORT_INVALID", "The browser did not return a supported viewport report"
        ) from None
