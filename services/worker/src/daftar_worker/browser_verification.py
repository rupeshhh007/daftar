from __future__ import annotations

import json
from pathlib import Path

from daftar_api.errors import ApiError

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


def audit_source(command: list[str]) -> bytes:
    return (
        Path(__file__)
        .with_name("browser_audit.mjs")
        .read_text()
        .replace("__START_COMMAND__", json.dumps(command))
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
                row["width"] != VIEWPORTS[row["label"]]
                or type(row["height"]) is not int
                or not 1 <= row["height"] <= 20000
            ):
                raise ValueError
        return [
            {"label": row["label"], "width": row["width"], "height": row["height"]} for row in rows
        ]
    except (ValueError, KeyError, TypeError):
        raise ApiError(
            502, "BROWSER_REPORT_INVALID", "The browser did not return a supported viewport report"
        ) from None
