from __future__ import annotations

import uuid
from typing import Annotated, Literal

from pydantic import Field, model_validator

from daftar_api.schemas import ApiModel


class ReviewFinding(ApiModel):
    path: str = Field(min_length=1, max_length=500)
    problem: str = Field(min_length=10, max_length=2000)
    requested_change: str = Field(min_length=10, max_length=2000)


class ReviewCriterion(ApiModel):
    task_id: uuid.UUID
    index: int = Field(ge=0)
    status: Literal["SUPPORTED", "UNSUPPORTED"]
    evidence: str = Field(min_length=10, max_length=2000)
    files: list[str] = Field(max_length=10)
    checks: list[str] = Field(max_length=20)


class ReviewAssessment(ApiModel):
    criteria: list[ReviewCriterion] = Field(default_factory=list, max_length=3000)
    verdict: Literal["PASS", "REQUEST_CHANGES", "NEEDS_INPUT"]
    summary: str = Field(min_length=10, max_length=3000)
    findings: list[ReviewFinding] = Field(max_length=20)
    remaining_requirements: list[Annotated[str, Field(min_length=10, max_length=2000)]] = Field(
        max_length=100
    )

    @model_validator(mode="after")
    def consistent_verdict(self) -> ReviewAssessment:
        if self.verdict == "REQUEST_CHANGES" and not self.findings:
            raise ValueError("A change request needs concrete findings")
        if self.verdict == "PASS" and (self.findings or self.remaining_requirements):
            raise ValueError("Unresolved findings cannot pass review")
        if self.verdict == "NEEDS_INPUT" and not self.remaining_requirements:
            raise ValueError("Describe the missing input")
        return self


class ReviewResponse(ApiModel):
    id: uuid.UUID
    state: str
    assessment: ReviewAssessment | None
    error_message: str | None
