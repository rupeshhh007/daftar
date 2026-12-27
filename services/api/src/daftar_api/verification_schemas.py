from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from daftar_api.browser_checks import BrowserProbeResult
from daftar_api.schemas import ApiModel


class VerificationCreate(ApiModel):
    idempotency_key: str = Field(min_length=8, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    source_transfer_approved: Literal[True]
    execution_backend: Literal["vercel", "local_docker"] = "vercel"


class ViewportResult(ApiModel):
    label: Literal["Mobile", "Tablet", "Desktop"]
    status: int = Field(ge=0, le=599)
    overflow: bool
    error_count: int = Field(ge=0)


class VerificationCheck(ApiModel):
    viewports: list[ViewportResult] = Field(default_factory=list, max_length=3)
    label: str
    command: list[str]
    command_id: str | None = None
    exit_code: int | None = None
    log: str = ""
    browser_results: list[BrowserProbeResult] = Field(default_factory=list, max_length=16)


class VerificationArtifactSummary(ApiModel):
    id: uuid.UUID
    label: str
    width: int
    height: int


class VerificationResponse(ApiModel):
    id: uuid.UUID
    build_id: uuid.UUID
    state: Literal["QUEUED", "RUNNING", "PASSED", "FAILED", "CANCELLED", "INTERRUPTED"]
    phase: str
    patch_digest: str
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    checks: list[VerificationCheck]
    artifacts: list[VerificationArtifactSummary] = Field(default_factory=list)
    error_code: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime


class VerificationSummary(ApiModel):
    id: uuid.UUID
    state: str
    created_at: datetime


class VerificationStatus(ApiModel):
    execution_backend: Literal["vercel", "local_docker"] = "vercel"
    configured: bool
    worker_online: bool
    latest: VerificationResponse | None
    history: list[VerificationSummary] = Field(default_factory=list)
