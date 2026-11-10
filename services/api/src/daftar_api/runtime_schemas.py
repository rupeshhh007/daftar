from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from daftar_api.domain import (
    ChatMessageRole,
    ChatMessageState,
    CodingEventType,
    CodingSessionState,
    ExecutionRequestState,
    RuntimeAccountState,
    ToolApprovalState,
)

NonBlankText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50_000)
]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]


class RuntimeModel(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)


class LocalSessionResponse(RuntimeModel):
    csrf_token: str
    expires_at: datetime


class CapabilityItem(RuntimeModel):
    name: Literal["chat", "plan", "build", "review", "team"]
    available: bool
    reason: str | None = None


class RuntimeCapabilitiesResponse(RuntimeModel):
    provider: Literal["chatgpt_plan"] = "chatgpt_plan"
    separately_billed_api_enabled: Literal[False] = False
    automatic_provider_fallback: Literal[False] = False
    max_simultaneous_coding_agents: int
    max_simultaneous_chat_generations: int
    chat_subscriber_queue_size: int
    codex_version: str | None
    max_corrective_retries: int
    usage_remaining: None = None
    usage_display: Literal["Unavailable"] = "Unavailable"
    capabilities: list[CapabilityItem]


class ExecutorCapabilityResponse(RuntimeModel):
    provider_id: Literal["codex", "antigravity"]
    display_name: str
    enabled: bool
    installed: bool
    authenticated: bool | None
    available: bool
    read_only_supported: bool
    workspace_write_supported: bool
    streaming_events_supported: bool
    human_approvals_supported: bool
    network_control_supported: bool | None
    cancellation_supported: bool
    known_version: str | None
    availability_reason: str | None
    usage_information: str


class ExecutorListResponse(RuntimeModel):
    items: list[ExecutorCapabilityResponse]


class ExecutionRecommendationCreate(RuntimeModel):
    repository_id: uuid.UUID
    task: NonBlankText
    mode: Literal["read_only", "workspace_write"] = "workspace_write"
    preferred_provider: Literal["codex", "antigravity"] | None = None


class ProviderRecommendation(RuntimeModel):
    provider_id: Literal["codex", "antigravity"]
    compatible: bool
    reason: str
    limitations: list[str]
    repository_authorization_required: bool
    usage_information: str


class ExecutionRequestResponse(RuntimeModel):
    id: uuid.UUID
    repository_id: uuid.UUID
    task: str
    mode: Literal["read_only", "workspace_write"]
    preferred_provider: str | None
    recommended_provider: str | None
    recommendation: list[ProviderRecommendation]
    capability_fingerprint: str
    state: ExecutionRequestState
    confirmed_provider: str | None
    confirmed_model: str | None
    confirmed_configuration: dict[str, Any] | None
    confirmed_at: datetime | None
    coding_session_id: uuid.UUID | None
    parent_session_id: uuid.UUID | None
    created_at: datetime


class ExecutionConfirmation(RuntimeModel):
    provider_id: Literal["codex", "antigravity"]
    model: ShortText
    capability_fingerprint: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    allow_network_tools: Literal[False] = False
    max_duration_seconds: int = Field(ge=60, le=14_400)


class RuntimeAccountResponse(RuntimeModel):
    id: uuid.UUID
    email: str | None
    display_name: str | None
    state: RuntimeAccountState
    scopes: list[str]
    active: bool
    expires_at: datetime


class ConnectionStatusResponse(RuntimeModel):
    connected: bool
    authorized: bool
    plan_usage_authorized: bool
    reauthentication_required: bool
    active_account: RuntimeAccountResponse | None


class AuthStartRequest(RuntimeModel):
    account_id: uuid.UUID | None = None
    open_system_browser: bool = True


class AuthStartResponse(RuntimeModel):
    attempt_id: uuid.UUID
    browser_opened: bool
    expires_at: datetime


class AuthCallbackResponse(RuntimeModel):
    status: Literal["connected"]
    account_id: uuid.UUID


class ModelChoice(RuntimeModel):
    slug: str
    display_name: str


class ModelListResponse(RuntimeModel):
    items: list[ModelChoice]


class ConversationCreate(RuntimeModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    model: ShortText


class ConversationRename(RuntimeModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ChatMessageResponse(RuntimeModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    seq: int = Field(ge=1)
    role: ChatMessageRole
    state: ChatMessageState
    content: str
    error_code: str | None
    created_at: datetime
    completed_at: datetime | None


class ConversationResponse(RuntimeModel):
    id: uuid.UUID
    title: str
    model: str
    created_at: datetime
    updated_at: datetime


class ConversationDetailResponse(ConversationResponse):
    messages: list[ChatMessageResponse]


class ConversationListResponse(RuntimeModel):
    items: list[ConversationResponse]


class ChatSendRequest(RuntimeModel):
    content: NonBlankText


class ChatAcceptedResponse(RuntimeModel):
    user_message_id: uuid.UUID
    assistant_message_id: uuid.UUID
    stream_url: str
    idempotent_replay: bool


class RepositoryCreate(RuntimeModel):
    path: NonBlankText


class RepositoryResponse(RuntimeModel):
    id: uuid.UUID
    canonical_path: str
    display_name: str
    current_branch: str | None
    dirty: bool
    write_approved: bool
    created_at: datetime


class RepositoryListResponse(RuntimeModel):
    items: list[RepositoryResponse]


class CodingSessionCreate(RuntimeModel):
    repository_id: uuid.UUID
    task: NonBlankText
    model: ShortText
    mode: Literal["read_only", "workspace_write"] = "workspace_write"
    source_plan_id: uuid.UUID | None = None


class CodingSessionResponse(RuntimeModel):
    id: uuid.UUID
    repository_id: uuid.UUID
    source_run_id: uuid.UUID | None = None
    source_plan_id: uuid.UUID | None = None
    task: str
    model: str
    provider_id: str
    provider_version: str | None
    mode: Literal["read_only", "workspace_write"]
    state: CodingSessionState
    next_seq: int
    thread_id: str | None
    workspace_path: str | None
    final_message: str | None
    diff_text: str | None
    diff_stat: str | None
    error_code: str | None
    inference_turns: int
    retry_count: int
    max_duration_seconds: int
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None


class ExecutionConfirmationResponse(RuntimeModel):
    request: ExecutionRequestResponse
    session: CodingSessionResponse
    idempotent_replay: bool


class ExecutionEvidenceResponse(RuntimeModel):
    session_id: uuid.UUID
    provider_id: str
    terminal_state: CodingSessionState
    changed_files_manifest: str | None
    diff_text: str | None
    final_message: str | None
    commands_observed: int
    tests_observed: int
    approvals_observed: int
    provider_errors: list[str]
    deterministic_checks: list[str]
    human_review_status: Literal["pending"] = "pending"
    evidence_complete: bool


class CodingEventResponse(RuntimeModel):
    id: uuid.UUID
    session_id: uuid.UUID
    seq: int = Field(ge=1)
    type: CodingEventType
    payload: dict[str, Any]
    occurred_at: datetime


class ToolApprovalResponse(RuntimeModel):
    id: uuid.UUID
    session_id: uuid.UUID
    request_method: str
    reason: str | None
    command: list[str] | None
    cwd: str | None
    state: ToolApprovalState
    decided_by: str | None
    created_at: datetime
    decided_at: datetime | None


class ToolApprovalDecision(RuntimeModel):
    decision: Literal["approve", "deny"]


class UsageRecordResponse(RuntimeModel):
    id: uuid.UUID
    session_id: uuid.UUID
    provider: str
    model: str
    operation: str
    status: str
    inference_turns: int
    retry_count: int
    input_tokens: int | None
    output_tokens: int | None
    separately_billed: bool
    started_at: datetime
    ended_at: datetime | None


class UsageListResponse(RuntimeModel):
    items: list[UsageRecordResponse]
    allowance_remaining: None = None
    allowance_display: Literal["Unavailable"] = "Unavailable"
