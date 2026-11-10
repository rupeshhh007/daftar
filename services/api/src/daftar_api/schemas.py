from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from daftar_api.domain import (
    AgentRole,
    AgentStatus,
    ApprovalDecision,
    ApprovalState,
    EventType,
    RunState,
)

NonBlankShort = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
NonBlankText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)
]


class ApiModel(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)


class ErrorDetail(ApiModel):
    code: str
    message: str
    request_id: str


class ErrorEnvelope(ApiModel):
    error: ErrorDetail


class HealthResponse(ApiModel):
    status: Literal["ok"]
    database: Literal["reachable"]
    version: str


class ProjectCreate(ApiModel):
    name: NonBlankShort
    description: Annotated[
        str | None, StringConstraints(strip_whitespace=True, max_length=5_000)
    ] = None


class ProjectResponse(ApiModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime


class AgentResponse(ApiModel):
    id: uuid.UUID
    project_id: uuid.UUID
    role: AgentRole
    display_name: str
    persona_version: str
    enabled: bool
    status: AgentStatus
    active_run_id: uuid.UUID | None = None
    activity: str | None = None
    provider_id: str | None = None
    model: str | None = None
    last_event: EventEnvelope | None = None
    created_at: datetime


class AgentRosterResponse(ApiModel):
    project_id: uuid.UUID
    agents: list[AgentResponse]


class ProjectDetailResponse(ApiModel):
    project: ProjectResponse
    agents: list[AgentResponse]


class ProjectListResponse(ApiModel):
    items: list[ProjectResponse]


class RunCreate(ApiModel):
    request_text: NonBlankText
    title: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=200)] = None


class RunResponse(ApiModel):
    id: uuid.UUID
    project_id: uuid.UUID
    request_text: str
    title: str | None
    state: RunState
    next_seq: int
    error_code: str | None
    created_at: datetime
    updated_at: datetime


class PlanTaskResponse(ApiModel):
    id: uuid.UUID
    plan_id: uuid.UUID
    ordinal: int = Field(ge=1)
    title: str
    description: str
    assignee_role: AgentRole
    acceptance_criteria: list[str]


class PlanResponse(ApiModel):
    id: uuid.UUID
    run_id: uuid.UUID
    version: int = Field(ge=1)
    summary: str
    structured_spec: dict[str, Any]
    tasks: list[PlanTaskResponse]
    created_at: datetime


class PlanHistoryResponse(ApiModel):
    run_id: uuid.UUID
    current_version: int | None
    items: list[PlanResponse]


class ApprovalResponse(ApiModel):
    id: uuid.UUID
    run_id: uuid.UUID
    plan_id: uuid.UUID
    state: ApprovalState
    decision: ApprovalDecision | None
    feedback: str | None
    decided_at: datetime | None
    decided_by_user_id: uuid.UUID | None = None
    created_at: datetime

    @field_validator("decided_at", "created_at")
    @classmethod
    def normalize_timestamp(cls, value: datetime | None) -> datetime | None:
        return value.astimezone(UTC) if value is not None else None


class ApprovalDecisionRequest(ApiModel):
    decision: ApprovalDecision
    expected_plan_version: int = Field(ge=1)
    feedback: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=10_000)] = (
        None
    )

    @model_validator(mode="after")
    def require_revision_feedback(self) -> ApprovalDecisionRequest:
        if self.decision == ApprovalDecision.REQUEST_CHANGES and not self.feedback:
            raise ValueError("feedback is required when requesting changes")
        return self


class EventPayload(ApiModel):
    role: AgentRole | None = None
    activity: str | None = None
    provider_id: str | None = None
    model: str | None = None
    previous_status: AgentStatus | None = None
    status: AgentStatus | None = None
    previous_state: RunState | None = None
    state: RunState | None = None
    plan_id: uuid.UUID | None = None
    verification_id: uuid.UUID | None = None
    autopilot_id: uuid.UUID | None = None
    build_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    criterion_index: int | None = Field(default=None, ge=0)
    verified: bool | None = None
    plan_version: int | None = Field(default=None, ge=1)
    approval_id: uuid.UUID | None = None
    decision: ApprovalDecision | None = None
    error_code: str | None = None
    message: str | None = None


class EventEnvelope(ApiModel):
    schema_version: Literal["1"] = "1"
    event_id: uuid.UUID
    run_id: uuid.UUID
    run_seq: int = Field(ge=1)
    type: EventType
    agent_id: uuid.UUID | None
    occurred_at: datetime
    payload: EventPayload


class RunSnapshotResponse(ApiModel):
    run: RunResponse
    current_plan: PlanResponse | None
    pending_approval: ApprovalResponse | None


class RunListResponse(ApiModel):
    project_id: uuid.UUID
    items: list[RunResponse]


class ContractNotImplementedResponse(ErrorEnvelope):
    """The stable error returned by Phase B endpoints during Phase A."""
