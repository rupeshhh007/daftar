"""Declarative, read-only browser probes attached to proposed task evidence."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from daftar_api.schemas import ApiModel

MAX_BROWSER_PROBES = 16

BROWSER_PROBE_PROMPT = (
    " For browser-observable criteria, propose browser_checks using only actual supplied or "
    "changed markup. Each check has a local route (path only, no query or fragment), CSS selector, "
    "role (link/button/textbox/checkbox), exact expected accessible name, viewport "
    "(Mobile/Tablet/Desktop), theme (light/dark), and kind (visible/keyboard). Use keyboard to "
    "test real Tab and Shift+Tab reachability, not programmatic focus. These probes cannot click, "
    "submit, log in, run scripts or contact external services. Use at most 16 probes in the "
    "whole mission and no more than 4 per criterion; prefer a few relevant checks. Leave the "
    "list empty for non-browser work or unavailable/authenticated flows. Proposing a probe "
    "does not mean it ran or that the criterion is verified. CSS focus measurements do not "
    "prove contrast, unclipped rendering, or visual equivalence."
    " Never remove or weaken a probe to hide a defect. Correct an inaccurate locator or "
    "expected name only against actual source and the approved requirement."
)


class BrowserProbe(ApiModel):
    route: str = Field(
        default="/", max_length=240, pattern=r"^/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]*$"
    )
    selector: str = Field(min_length=1, max_length=300)
    role: Literal["link", "button", "textbox", "checkbox"]
    name: str = Field(min_length=1, max_length=200)
    viewport: Literal["Mobile", "Tablet", "Desktop"] = "Desktop"
    theme: Literal["light", "dark"] = "light"
    kind: Literal["visible", "keyboard"] = "visible"


class BrowserProbeRequest(BrowserProbe):
    id: str = Field(min_length=1, max_length=100)
    task_id: uuid.UUID
    criterion_index: int = Field(ge=0, le=99)


class BrowserProbeResult(BrowserProbeRequest):
    status: Literal["PASSED", "FAILED"]
    # Fixed runner outcomes; never retain raw page errors or arbitrary exception text here.
    detail: Literal[
        "Visible element and accessible name matched",
        "Tab and Shift+Tab reached the named element",
        "Element, accessible name or keyboard traversal did not match",
        "Browser interaction budget exhausted",
    ]
    forward_tabs: int = Field(default=0, ge=0, le=100)
    reverse_tabs: int = Field(default=0, ge=0, le=100)
    focus_outline: str = Field(default="", max_length=200)
    focus_shadow: str = Field(default="", max_length=300)
