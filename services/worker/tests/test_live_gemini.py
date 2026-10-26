from __future__ import annotations

import os

import pytest
from daftar_api.config import Settings
from daftar_worker.provider import GeminiPlanningProvider


@pytest.mark.live_gemini
def test_live_gemini_structured_manager_smoke() -> None:
    if os.getenv("DAFTAR_RUN_LIVE_GEMINI") != "1":
        pytest.skip("NOT RUN: set DAFTAR_RUN_LIVE_GEMINI=1 for the billable live smoke test")
    settings = Settings()
    if not settings.gemini_api_key:
        pytest.skip("NOT RUN: GEMINI_API_KEY is not configured")
    result = GeminiPlanningProvider(settings).create_manager_outline(
        "Plan a tiny local bookmark API with tests.",
        prior_plan=None,
        revision_feedback=None,
    )
    assert result.value.goals
    assert result.value.components
