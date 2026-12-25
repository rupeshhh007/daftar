from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from daftar_api.browser_checks import BrowserProbe
from daftar_api.schemas import ApiModel


def safe_build_path(path: str) -> str:
    parts = path.split("/")
    if (
        not path
        or len(path) > 500
        or path.startswith("/")
        or "\\" in path
        or any(p in {"", ".", ".."} for p in parts)
        or any(ord(c) < 32 or ord(c) == 127 for c in path)
        or any(
            p.lower()
            in {
                ".git",
                ".ssh",
                ".aws",
                ".azure",
                ".gcloud",
                "node_modules",
                ".next",
                "dist",
                "build",
                ".vercel",
            }
            for p in parts
        )
        or any(p.lower().startswith(".env") for p in parts)
        or parts[-1].lower()
        in {
            ".npmrc",
            ".netrc",
            "credentials",
            "credentials.json",
            "auth.json",
            "service-account.json",
            "service_account.json",
            "id_rsa",
            "id_ed25519",
        }
        or parts[-1].lower().endswith((".pem", ".key", ".p12", ".pfx"))
        or path.startswith(".github/workflows/")
    ):
        raise ValueError("Choose a source file inside the repository")
    return path


class TeamBuildCreate(ApiModel):
    plan_id: uuid.UUID
    idempotency_key: str = Field(min_length=8, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    provider_id: Literal[
        "chatgpt_plan", "codex_chatgpt_plan", "gemini_subscription", "claude_subscription"
    ] = "chatgpt_plan"


class BuildFileSelection(ApiModel):
    paths: list[str] = Field(min_length=1, max_length=10)

    @field_validator("paths")
    @classmethod
    def valid_paths(cls, paths: list[str]) -> list[str]:
        if len(set(paths)) != len(paths):
            raise ValueError("Choose each file only once")
        return [safe_build_path(path) for path in paths]


class GeneratedFile(ApiModel):
    path: str
    content: str | None = Field(max_length=150_000)

    _valid_path = field_validator("path")(safe_build_path)


class CriterionProposal(ApiModel):
    index: int = Field(ge=0)
    status: Literal["PROPOSED", "NOT_ADDRESSED"]
    files: list[str] = Field(max_length=10)
    note: str = Field(min_length=1, max_length=1000)
    blocker: Literal["CODE", "HUMAN", "EXTERNAL", "EVIDENCE"] | None = None
    browser_checks: list[BrowserProbe] = Field(default_factory=list, max_length=4)


class TaskProposal(ApiModel):
    task_id: uuid.UUID
    criteria: list[CriterionProposal] = Field(max_length=100)


class GeneratedChanges(ApiModel):
    summary: str = Field(min_length=1, max_length=3000)
    files: list[GeneratedFile] = Field(min_length=1, max_length=10)
    task_results: list[TaskProposal] = Field(default_factory=list, max_length=100)


class BuildChange(ApiModel):
    path: str
    before: str | None
    after: str | None


class ReviewAction(ApiModel):
    run_id: uuid.UUID
    title: str
    action: Literal["plan", "criteria", "publication", "input"]
    build_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    criterion: int | None = None
    remaining: int = 0


class TeamBuildResponse(ApiModel):
    previous_build_id: uuid.UUID | None = None
    last_reviewed_build_id: uuid.UUID | None = None
    id: uuid.UUID
    project_id: uuid.UUID
    plan_id: uuid.UUID
    state: Literal["QUEUED", "GENERATING", "REVIEW", "FAILED", "CANCELLED", "INTERRUPTED"]
    repository_name: str
    base_commit: str | None
    summary: str | None
    changes: list[BuildChange]
    patch: str
    error_code: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime
    tests: Literal["not_run", "not_configured", "passed", "failed"] = "not_run"
    published: Literal[False] = False
    provider_id: str | None = None
    model: str | None = None


class TeamBuildSummary(ApiModel):
    id: uuid.UUID
    project_id: uuid.UUID
    plan_id: uuid.UUID
    state: Literal["QUEUED", "GENERATING", "REVIEW", "FAILED", "CANCELLED", "INTERRUPTED"]
    created_at: datetime


class TeamBuildList(ApiModel):
    items: list[TeamBuildSummary]


class TeamBuildCapability(ApiModel):
    configured: bool
    worker_online: bool
    model: str | None
    execution_available: Literal[False] = False
    provider_id: str | None = None


class CriterionReviewRequest(ApiModel):
    verified: bool
    evidence: str = Field(min_length=10, max_length=2000)
    expected_revision: int = Field(ge=0)

    @field_validator("evidence")
    @classmethod
    def trim_evidence(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 10:
            raise ValueError("Describe what you verified or why you reopened this criterion")
        return value


class CriterionProgress(ApiModel):
    agent_review_id: uuid.UUID | None = None
    index: int
    status: Literal["UNASSESSED", "PROPOSED", "NOT_ADDRESSED", "REVIEWED", "VERIFIED"]
    files: list[str] = Field(default_factory=list)
    note: str | None = None
    blocker: Literal["CODE", "HUMAN", "EXTERNAL", "EVIDENCE"] | None = None
    evidence: str | None = None
    reviewed_by: uuid.UUID | None = None
    reviewed_at: datetime | None = None
    revision: int = 0


class TaskProgress(ApiModel):
    task_id: uuid.UUID
    criteria: list[CriterionProgress]


class PlanTaskProgress(ApiModel):
    plan_id: uuid.UUID
    build_id: uuid.UUID | None
    build_state: str | None
    tasks: list[TaskProgress]
