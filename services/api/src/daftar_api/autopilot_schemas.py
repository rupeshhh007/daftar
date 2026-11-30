from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from daftar_api.review_schemas import ReviewResponse
from daftar_api.schemas import ApiModel
from daftar_api.task_execution import BuildTaskResponse
from daftar_api.team_build_schemas import TeamBuildSummary

AutopilotSetupBlocker = Literal["repository", "generation", "verification"]


class AutopilotCreate(ApiModel):
    reviewer_provider_id: str | None = Field(default=None, max_length=40)
    parallel_tasks: bool = False
    idempotency_key: str = Field(min_length=8, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    source_transfer_approved: Literal[True]
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    max_attempts: int = Field(default=2, ge=1, le=3)
    provider_id: Literal[
        "chatgpt_plan", "codex_chatgpt_plan", "gemini_subscription", "claude_subscription"
    ] = "chatgpt_plan"


class AutopilotAttempt(ApiModel):
    tasks: list[BuildTaskResponse] = Field(default_factory=list)
    review: ReviewResponse | None = None
    build_id: uuid.UUID
    iteration: int
    build_state: str
    verification_id: uuid.UUID | None
    verification_state: str | None


class AutopilotResponse(ApiModel):
    parallel_tasks: bool = False
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    id: uuid.UUID
    plan_id: uuid.UUID
    state: Literal["BUILDING", "CHECKING", "REVIEW", "NEEDS_INPUT", "CANCELLED", "FAILED"]
    phase: str
    max_attempts: int
    created_at: datetime
    attempts: list[AutopilotAttempt]


class MissionResources(ApiModel):
    engineering_tasks: int
    max_parallel_engineers: int
    allocation_source: Literal["manager", "legacy"]
    rationale: str | None = None


class AutopilotStatus(ApiModel):
    reviewer_provider_id: str | None = None
    retained_build: TeamBuildSummary | None = None
    resources: MissionResources | None = None
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    configured: bool
    setup_blocker: AutopilotSetupBlocker | None = None
    worker_online: bool
    latest: AutopilotResponse | None
    provider_id: str | None = None
