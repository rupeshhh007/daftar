from __future__ import annotations

from enum import StrEnum


class AgentRole(StrEnum):
    MANAGER = "MANAGER"
    PRODUCT_MANAGER = "PRODUCT_MANAGER"
    ENGINEER = "ENGINEER"
    REVIEWER = "REVIEWER"


class AgentStatus(StrEnum):
    IDLE = "IDLE"
    NOT_ACTIVATED = "NOT_ACTIVATED"
    ACTIVE = "ACTIVE"
    WAITING_FOR_APPROVAL = "WAITING_FOR_APPROVAL"
    ERROR = "ERROR"


class RunState(StrEnum):
    CREATED = "CREATED"
    QUEUED = "QUEUED"
    PLANNING = "PLANNING"
    AWAITING_APPROVAL = "AWAITING_APPROVAL"
    PLAN_APPROVED = "PLAN_APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"


class ApprovalState(StrEnum):
    PENDING = "PENDING"
    RESOLVED = "RESOLVED"


class ApprovalDecision(StrEnum):
    APPROVE = "approve"
    REQUEST_CHANGES = "request_changes"
    REJECT = "reject"


class JobKind(StrEnum):
    PLAN_RUN = "PLAN_RUN"


class JobState(StrEnum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class EventType(StrEnum):
    RUN_CREATED = "run.created"
    RUN_QUEUED = "run.queued"
    RUN_STATE_CHANGED = "run.state_changed"
    AGENT_STARTED = "agent.started"
    AGENT_STATUS_CHANGED = "agent.status_changed"
    AGENT_STOPPED = "agent.stopped"
    PLAN_PROPOSED = "plan.proposed"
    APPROVAL_REQUESTED = "approval.requested"
    APPROVAL_RESOLVED = "approval.resolved"
    RUN_FAILED = "run.failed"
    RUN_CANCELLED = "run.cancelled"
    BUILD_QUEUED = "build.queued"
    BUILD_STARTED = "build.started"
    BUILD_READY = "build.ready"
    BUILD_FAILED = "build.failed"
    BUILD_CANCELLED = "build.cancelled"
    TASK_UPDATED = "task.updated"
    VERIFICATION_QUEUED = "verification.queued"
    VERIFICATION_STARTED = "verification.started"
    VERIFICATION_COMPLETED = "verification.completed"
    VERIFICATION_FAILED = "verification.failed"
    VERIFICATION_CANCELLED = "verification.cancelled"
    AUTOPILOT_UPDATED = "autopilot.updated"
    PUBLICATION_UPDATED = "publication.updated"


class RuntimeAccountState(StrEnum):
    CONNECTED = "CONNECTED"
    REAUTH_REQUIRED = "REAUTH_REQUIRED"
    DISCONNECTED = "DISCONNECTED"


class ChatMessageRole(StrEnum):
    USER = "USER"
    ASSISTANT = "ASSISTANT"


class ChatMessageState(StrEnum):
    PENDING = "PENDING"
    STREAMING = "STREAMING"
    COMPLETED = "COMPLETED"
    INTERRUPTED = "INTERRUPTED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class CodingSessionState(StrEnum):
    CREATED = "CREATED"
    RUNNING = "RUNNING"
    WAITING_FOR_APPROVAL = "WAITING_FOR_APPROVAL"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class ExecutionRequestState(StrEnum):
    AWAITING_CONFIRMATION = "AWAITING_CONFIRMATION"
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"


class ToolApprovalState(StrEnum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    DENIED = "DENIED"


class CodingEventType(StrEnum):
    SESSION_STARTED = "coding.session_started"
    FILE_INSPECTED = "coding.file_inspected"
    EDIT_PROPOSED = "coding.edit_proposed"
    EDIT_APPLIED = "coding.edit_applied"
    COMMAND_STARTED = "coding.command_started"
    COMMAND_COMPLETED = "coding.command_completed"
    TEST_STARTED = "coding.test_started"
    TEST_COMPLETED = "coding.test_completed"
    APPROVAL_REQUIRED = "coding.approval_required"
    APPROVAL_RESOLVED = "coding.approval_resolved"
    AGENT_MESSAGE_DELTA = "coding.agent_message_delta"
    SESSION_FAILED = "coding.session_failed"
    SESSION_FINISHED = "coding.session_finished"
    SESSION_CANCELLED = "coding.session_cancelled"
