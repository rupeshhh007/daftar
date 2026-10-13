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
