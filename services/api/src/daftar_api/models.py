from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from daftar_api.db import Base
from daftar_api.domain import (
    AgentRole,
    ApprovalDecision,
    ApprovalState,
    ChatMessageRole,
    ChatMessageState,
    CodingEventType,
    CodingSessionState,
    EventType,
    ExecutionRequestState,
    JobKind,
    JobState,
    RunState,
    RuntimeAccountState,
    ToolApprovalState,
)

LOCAL_WORKSPACE_ID = uuid.UUID("00000000-0000-0000-0000-000000000001")


def enum_values(enum_type: type[Any]) -> str:
    return ", ".join(f"'{item.value}'" for item in enum_type)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Workspace(TimestampMixin, Base):
    __tablename__ = "workspaces"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    projects: Mapped[list[Project]] = relationship(back_populates="workspace")


class User(TimestampMixin, Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)


class WorkspaceMember(TimestampMixin, Base):
    __tablename__ = "workspace_members"
    __table_args__ = (CheckConstraint("role IN ('owner', 'member')", name="role_valid"),)
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)


class UserSession(TimestampMixin, Base):
    __tablename__ = "user_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    csrf_token: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WorkspaceInvitation(TimestampMixin, Base):
    __tablename__ = "workspace_invitations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    invited_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AuthRateBucket(Base):
    __tablename__ = "auth_rate_buckets"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class SignInAttempt(TimestampMixin, Base):
    __tablename__ = "sign_in_attempts"
    __table_args__ = (CheckConstraint("provider IN ('email', 'github')", name="provider_valid"),)
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    provider: Mapped[str] = mapped_column(String(16), server_default="email", nullable=False)
    code_verifier: Mapped[str] = mapped_column(String(100), nullable=False)
    return_to: Mapped[str] = mapped_column(String(200), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Project(TimestampMixin, Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("ix_projects_workspace_created", "workspace_id", "created_at"),
        UniqueConstraint("id", "workspace_id", name="uq_projects_id_workspace"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    workspace: Mapped[Workspace] = relationship(back_populates="projects")
    agents: Mapped[list[Agent]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Agent.created_at"
    )
    runs: Mapped[list[Run]] = relationship(back_populates="project")


class ProjectParticipant(TimestampMixin, Base):
    __tablename__ = "project_participants"
    __table_args__ = (
        Index("ix_project_participants_workspace_user", "workspace_id", "user_id"),
        ForeignKeyConstraint(
            ["project_id", "workspace_id"],
            ["projects.id", "projects.workspace_id"],
            ondelete="CASCADE",
            name="fk_project_participants_project_workspace",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "user_id"],
            ["workspace_members.workspace_id", "workspace_members.user_id"],
            ondelete="CASCADE",
            name="fk_project_participants_workspace_member",
        ),
    )
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)


class GitHubConnection(TimestampMixin, Base):
    __tablename__ = "github_connections"
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True
    )
    connected_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    github_user_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    login: Mapped[str] = mapped_column(String(100), nullable=False)
    access_ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    refresh_ciphertext: Mapped[str | None] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    refresh_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class GitHubConnectAttempt(TimestampMixin, Base):
    __tablename__ = "github_connect_attempts"
    state_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    nonce_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    session_hash: Mapped[str] = mapped_column(
        ForeignKey("user_sessions.token_hash", ondelete="CASCADE"), nullable=False
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code_verifier: Mapped[str] = mapped_column(String(100), nullable=False)
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ProjectRepository(TimestampMixin, Base):
    __tablename__ = "project_repositories"
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True
    )
    installation_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    repository_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    full_name: Mapped[str] = mapped_column(String(240), nullable=False)
    default_branch: Mapped[str] = mapped_column(String(255), nullable=False)


class Agent(TimestampMixin, Base):
    __tablename__ = "agents"
    __table_args__ = (
        UniqueConstraint("project_id", "role", name="uq_agents_project_role"),
        CheckConstraint(f"role IN ({enum_values(AgentRole)})", name="role_valid"),
        Index("ix_agents_project_enabled", "project_id", "enabled"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    persona_version: Mapped[str] = mapped_column(String(32), nullable=False, default="v1")
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    project: Mapped[Project] = relationship(back_populates="agents")
    events: Mapped[list[RunEvent]] = relationship(back_populates="agent")


class Run(TimestampMixin, Base):
    __tablename__ = "runs"
    __table_args__ = (
        UniqueConstraint("project_id", "idempotency_key", name="uq_runs_project_idempotency"),
        CheckConstraint(f"state IN ({enum_values(RunState)})", name="state_valid"),
        CheckConstraint("next_seq >= 1", name="next_seq_positive"),
        Index("ix_runs_project_created", "project_id", "created_at"),
        Index("ix_runs_state", "state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    request_text: Mapped[str] = mapped_column(Text, nullable=False)
    provider_policies: Mapped[dict[str, dict[str, str]] | None] = mapped_column(
        JSONB, nullable=True
    )
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    state: Mapped[str] = mapped_column(String(32), nullable=False, default=RunState.CREATED.value)
    next_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    error_code: Mapped[str | None] = mapped_column(String(80), nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    project: Mapped[Project] = relationship(back_populates="runs")
    plans: Mapped[list[Plan]] = relationship(back_populates="run")
    approvals: Mapped[list[Approval]] = relationship(back_populates="run")
    events: Mapped[list[RunEvent]] = relationship(back_populates="run")
    jobs: Mapped[list[Job]] = relationship(back_populates="run")


class Plan(TimestampMixin, Base):
    __tablename__ = "plans"
    __table_args__ = (
        UniqueConstraint("run_id", "version", name="uq_plans_run_version"),
        CheckConstraint("version >= 1", name="version_positive"),
        Index("ix_plans_run_created", "run_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    structured_spec: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    run: Mapped[Run] = relationship(back_populates="plans")
    tasks: Mapped[list[PlanTask]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", order_by="PlanTask.ordinal"
    )
    approval: Mapped[Approval | None] = relationship(back_populates="plan", uselist=False)


class PlanTask(Base):
    __tablename__ = "plan_tasks"
    __table_args__ = (
        UniqueConstraint("plan_id", "ordinal", name="uq_plan_tasks_plan_ordinal"),
        CheckConstraint("ordinal >= 1", name="ordinal_positive"),
        CheckConstraint("assignment_revision >= 0", name="assignment_revision_nonnegative"),
        CheckConstraint(f"assignee_role IN ({enum_values(AgentRole)})", name="assignee_role_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    assignee_role: Mapped[str] = mapped_column(String(32), nullable=False)
    acceptance_criteria: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    assigned_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    assignment_revision: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    plan: Mapped[Plan] = relationship(back_populates="tasks")


class WorkspaceMessage(TimestampMixin, Base):
    __tablename__ = "workspace_messages"
    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "author_id", "idempotency_key", name="uq_workspace_message_request"
        ),
        CheckConstraint("length(body) BETWEEN 1 AND 4000", name="body_length"),
        Index("ix_workspace_messages_timeline", "workspace_id", "created_at", "id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    body: Mapped[str] = mapped_column(String(4000), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)


class TaskComment(TimestampMixin, Base):
    __tablename__ = "task_comments"
    __table_args__ = (
        UniqueConstraint("task_id", "author_id", "idempotency_key", name="uq_task_comment_request"),
        CheckConstraint("length(body) BETWEEN 1 AND 4000", name="body_length"),
        Index("ix_task_comments_task_created", "task_id", "created_at", "id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    task_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plan_tasks.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    body: Mapped[str] = mapped_column(String(4000), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)


class Approval(TimestampMixin, Base):
    __tablename__ = "approvals"
    __table_args__ = (
        UniqueConstraint("plan_id", name="uq_approvals_plan"),
        UniqueConstraint(
            "run_id", "decision_idempotency_key", name="uq_approvals_run_decision_idempotency"
        ),
        CheckConstraint(f"state IN ({enum_values(ApprovalState)})", name="state_valid"),
        CheckConstraint(
            f"decision IS NULL OR decision IN ({enum_values(ApprovalDecision)})",
            name="decision_valid",
        ),
        CheckConstraint(
            "(state = 'PENDING' AND decision IS NULL AND decided_at IS NULL AND "
            "decision_idempotency_key IS NULL) OR "
            "(state = 'RESOLVED' AND decision IS NOT NULL AND decided_at IS NOT NULL AND "
            "decision_idempotency_key IS NOT NULL)",
            name="resolution_consistent",
        ),
        Index("ix_approvals_run_state", "run_id", "state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plans.id", ondelete="CASCADE"), nullable=False
    )
    state: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ApprovalState.PENDING.value
    )
    decision: Mapped[str | None] = mapped_column(String(32), nullable=True)
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    decision_idempotency_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decided_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    run: Mapped[Run] = relationship(back_populates="approvals")
    plan: Mapped[Plan] = relationship(back_populates="approval")


class RunEvent(Base):
    __tablename__ = "run_events"
    __table_args__ = (
        UniqueConstraint("run_id", "run_seq", name="uq_run_events_run_seq"),
        CheckConstraint("run_seq >= 1", name="run_seq_positive"),
        CheckConstraint(f"event_type IN ({enum_values(EventType)})", name="event_type_valid"),
        Index("ix_run_events_replay", "run_id", "run_seq"),
        Index("ix_run_events_occurred", "occurred_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), nullable=False
    )
    run_seq: Mapped[int] = mapped_column(Integer, nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agents.id", ondelete="SET NULL"), nullable=True
    )
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    run: Mapped[Run] = relationship(back_populates="events")
    agent: Mapped[Agent | None] = relationship(back_populates="events")


class Job(TimestampMixin, Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(f"job_kind IN ({enum_values(JobKind)})", name="job_kind_valid"),
        CheckConstraint(f"state IN ({enum_values(JobState)})", name="state_valid"),
        CheckConstraint("attempts >= 0 AND attempts <= max_attempts", name="attempts_within_limit"),
        CheckConstraint("max_attempts >= 1", name="max_attempts_positive"),
        CheckConstraint(
            "(state = 'RUNNING' AND lease_until IS NOT NULL AND lease_owner IS NOT NULL "
            "AND lease_token IS NOT NULL) OR (state <> 'RUNNING' AND lease_until IS NULL "
            "AND lease_owner IS NULL AND lease_token IS NULL)",
            name="lease_consistent",
        ),
        Index("ix_jobs_claim", "state", "available_at"),
        Index("ix_jobs_expired_lease", "state", "lease_until"),
        Index(
            "uq_jobs_active_run_kind",
            "run_id",
            "job_kind",
            unique=True,
            postgresql_where=text("state IN ('QUEUED', 'RUNNING')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("runs.id", ondelete="CASCADE"), nullable=False
    )
    job_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    state: Mapped[str] = mapped_column(String(20), nullable=False, default=JobState.QUEUED.value)
    available_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    lease_owner: Mapped[str | None] = mapped_column(String(100), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    run: Mapped[Run] = relationship(back_populates="jobs")


class RuntimeAccount(TimestampMixin, Base):
    __tablename__ = "runtime_accounts"
    __table_args__ = (
        UniqueConstraint("issuer", "subject", "client_id", name="uq_runtime_account_identity"),
        CheckConstraint(f"state IN ({enum_values(RuntimeAccountState)})", name="state_valid"),
        Index("ix_runtime_accounts_active", "active"),
        Index(
            "uq_runtime_accounts_one_active",
            "active",
            unique=True,
            postgresql_where=text("active IS TRUE"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    issuer: Mapped[str] = mapped_column(String(240), nullable=False)
    subject: Mapped[str] = mapped_column(String(240), nullable=False)
    client_id: Mapped[str] = mapped_column(String(240), nullable=False)
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(240), nullable=True)
    state: Mapped[str] = mapped_column(
        String(32), nullable=False, default=RuntimeAccountState.CONNECTED.value
    )
    scopes: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ChatConversation(TimestampMixin, Base):
    __tablename__ = "chat_conversations"
    __table_args__ = (
        CheckConstraint("next_seq >= 1", name="next_seq_positive"),
        Index("ix_chat_conversations_updated", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    next_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ChatMessage.seq",
    )


class ChatMessage(TimestampMixin, Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        UniqueConstraint("conversation_id", "seq", name="uq_chat_messages_conversation_seq"),
        UniqueConstraint(
            "conversation_id", "idempotency_key", name="uq_chat_messages_conversation_idempotency"
        ),
        CheckConstraint(f"role IN ({enum_values(ChatMessageRole)})", name="role_valid"),
        CheckConstraint(f"state IN ({enum_values(ChatMessageState)})", name="state_valid"),
        CheckConstraint("seq >= 1", name="seq_positive"),
        Index("ix_chat_messages_conversation_created", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("chat_conversations.id", ondelete="CASCADE"), nullable=False
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    state: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    provider_response_id: Mapped[str | None] = mapped_column(String(240), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    conversation: Mapped[ChatConversation] = relationship(back_populates="messages")


class RepositoryRegistration(TimestampMixin, Base):
    __tablename__ = "repository_registrations"
    __table_args__ = (UniqueConstraint("canonical_path", name="uq_repository_canonical_path"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    canonical_path: Mapped[str] = mapped_column(Text, nullable=False)
    display_name: Mapped[str] = mapped_column(String(240), nullable=False)
    current_branch: Mapped[str | None] = mapped_column(String(240), nullable=True)
    dirty: Mapped[bool] = mapped_column(Boolean, nullable=False)
    write_approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    coding_sessions: Mapped[list[CodingSession]] = relationship(back_populates="repository")
    execution_requests: Mapped[list[ExecutionRequest]] = relationship(back_populates="repository")


class ExecutionRequest(TimestampMixin, Base):
    __tablename__ = "execution_requests"
    __table_args__ = (
        CheckConstraint(f"state IN ({enum_values(ExecutionRequestState)})", name="state_valid"),
        CheckConstraint("mode IN ('read_only', 'workspace_write')", name="mode_valid"),
        CheckConstraint(
            "(state IN ('AWAITING_CONFIRMATION', 'CANCELLED') AND "
            "confirmation_idempotency_key IS NULL AND confirmed_provider IS NULL AND "
            "confirmed_model IS NULL AND confirmed_configuration IS NULL AND "
            "confirmed_at IS NULL AND coding_session_id IS NULL) OR "
            "(state = 'CONFIRMED' AND confirmation_idempotency_key IS NOT NULL AND "
            "confirmed_provider IS NOT NULL AND confirmed_model IS NOT NULL AND "
            "confirmed_configuration IS NOT NULL AND confirmed_at IS NOT NULL AND "
            "coding_session_id IS NOT NULL)",
            name="confirmation_consistent",
        ),
        UniqueConstraint("coding_session_id", name="uq_execution_request_coding_session"),
        Index("ix_execution_requests_repository_created", "repository_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repository_registrations.id", ondelete="RESTRICT"), nullable=False
    )
    task: Mapped[str] = mapped_column(Text, nullable=False)
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    preferred_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    recommended_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    recommendation: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    capability_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    state: Mapped[str] = mapped_column(
        String(32), nullable=False, default=ExecutionRequestState.AWAITING_CONFIRMATION.value
    )
    confirmation_idempotency_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    confirmed_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    confirmed_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    confirmed_configuration: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    coding_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("coding_sessions.id", ondelete="RESTRICT", use_alter=True), nullable=True
    )
    parent_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("coding_sessions.id", ondelete="RESTRICT", use_alter=True), nullable=True
    )
    repository: Mapped[RepositoryRegistration] = relationship(back_populates="execution_requests")


class CodingSession(TimestampMixin, Base):
    __tablename__ = "coding_sessions"
    __table_args__ = (
        CheckConstraint(f"state IN ({enum_values(CodingSessionState)})", name="state_valid"),
        CheckConstraint("next_seq >= 1", name="next_seq_positive"),
        CheckConstraint("inference_turns >= 0", name="inference_turns_nonnegative"),
        CheckConstraint("retry_count >= 0", name="retry_count_nonnegative"),
        CheckConstraint(
            "max_duration_seconds >= 60 AND max_duration_seconds <= 14400",
            name="max_duration_seconds_valid",
        ),
        Index("ix_coding_sessions_repository_created", "repository_id", "created_at"),
        Index("ix_coding_sessions_state", "state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repository_registrations.id", ondelete="RESTRICT"), nullable=False
    )
    source_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("runs.id", ondelete="SET NULL"), nullable=True
    )
    source_plan_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("plans.id", ondelete="SET NULL"), nullable=True
    )
    task: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    provider_id: Mapped[str] = mapped_column(String(40), nullable=False, default="codex")
    provider_version: Mapped[str | None] = mapped_column(String(120), nullable=True)
    state: Mapped[str] = mapped_column(
        String(32), nullable=False, default=CodingSessionState.CREATED.value
    )
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    next_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    thread_id: Mapped[str | None] = mapped_column(String(240), nullable=True)
    turn_id: Mapped[str | None] = mapped_column(String(240), nullable=True)
    workspace_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    final_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    diff_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    diff_stat: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    inference_turns: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=7200)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    repository: Mapped[RepositoryRegistration] = relationship(back_populates="coding_sessions")
    events: Mapped[list[CodingEvent]] = relationship(
        back_populates="session", cascade="all, delete-orphan", order_by="CodingEvent.seq"
    )
    approvals: Mapped[list[ToolApproval]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )


class CodingEvent(Base):
    __tablename__ = "coding_events"
    __table_args__ = (
        UniqueConstraint("session_id", "seq", name="uq_coding_events_session_seq"),
        CheckConstraint("seq >= 1", name="seq_positive"),
        CheckConstraint(f"event_type IN ({enum_values(CodingEventType)})", name="event_type_valid"),
        Index("ix_coding_events_replay", "session_id", "seq"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("coding_sessions.id", ondelete="CASCADE"), nullable=False
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    session: Mapped[CodingSession] = relationship(back_populates="events")


class ToolApproval(TimestampMixin, Base):
    __tablename__ = "tool_approvals"
    __table_args__ = (
        UniqueConstraint("session_id", "request_id", name="uq_tool_approvals_session_request"),
        CheckConstraint(f"state IN ({enum_values(ToolApprovalState)})", name="state_valid"),
        CheckConstraint(
            "(state = 'PENDING' AND decided_by IS NULL AND decided_at IS NULL) OR "
            "(state IN ('APPROVED', 'DENIED') AND decided_by IS NOT NULL "
            "AND decided_at IS NOT NULL)",
            name="decision_consistent",
        ),
        Index("ix_tool_approvals_session_state", "session_id", "state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("coding_sessions.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[str] = mapped_column(String(240), nullable=False)
    request_method: Mapped[str] = mapped_column(String(120), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    command: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)
    cwd: Mapped[str | None] = mapped_column(Text, nullable=True)
    state: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ToolApprovalState.PENDING.value
    )
    decided_by: Mapped[str | None] = mapped_column(String(80), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    session: Mapped[CodingSession] = relationship(back_populates="approvals")


class UsageRecord(TimestampMixin, Base):
    __tablename__ = "usage_records"
    __table_args__ = (Index("ix_usage_records_session_created", "session_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    provider: Mapped[str] = mapped_column(String(80), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    operation: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    inference_turns: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    separately_billed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TeamBuild(TimestampMixin, Base):
    __tablename__ = "team_builds"
    __table_args__ = (
        UniqueConstraint("project_id", "idempotency_key", name="uq_team_build_request"),
        UniqueConstraint(
            "autopilot_id", "autopilot_iteration", name="uq_autopilot_build_iteration"
        ),
        CheckConstraint(
            "state IN ('QUEUED','GENERATING','REVIEW','FAILED','CANCELLED','INTERRUPTED')",
            name="state_valid",
        ),
        Index("ix_team_builds_queue", "state", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plans.id", ondelete="CASCADE"), nullable=False
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    parent_build_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("team_builds.id", ondelete="SET NULL"), nullable=True
    )
    autopilot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("mission_autopilots.id", ondelete="SET NULL", use_alter=True), nullable=True
    )
    autopilot_iteration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="QUEUED")
    parallel_tasks: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    provider_policy: Mapped[dict[str, str] | None] = mapped_column(JSONB, nullable=True)
    repository_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    repository_name: Mapped[str] = mapped_column(String(240), nullable=False)
    base_commit: Mapped[str | None] = mapped_column(String(40), nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    changes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    task_results: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    source_inspections: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    patch: Mapped[str] = mapped_column(Text, nullable=False, default="")
    error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ProviderCredentialBlob(TimestampMixin, Base):
    """External-vault semantics: encrypted writes may precede account metadata commit.

    There is intentionally no FK, like the existing OS credential store. Encrypted
    payloads bind their account ID; uncommitted/orphan records grant no account access.
    """

    __tablename__ = "provider_credential_blobs"
    account_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    ciphertext: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class BuildTaskExecution(TimestampMixin, Base):
    __tablename__ = "build_task_executions"
    __table_args__ = (
        UniqueConstraint("build_id", "task_id", name="uq_build_task_execution"),
        CheckConstraint(
            "state IN ('QUEUED','SELECTING','RUNNING','PROPOSED','FAILED','BLOCKED',"
            "'CANCELLED','INTERRUPTED')",
            name="state_valid",
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    build_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_builds.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plan_tasks.id", ondelete="CASCADE"), nullable=False
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="QUEUED")
    dependencies: Mapped[list[int]] = mapped_column(JSONB, nullable=False, default=list)
    read_paths: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    write_paths: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    changes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    task_results: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    source_inspections: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class BuildWorkerPresence(Base):
    __tablename__ = "build_worker_presence"
    __table_args__ = (
        CheckConstraint(
            "execution_backend IN ('vercel','local_docker')", name="execution_backend_valid"
        ),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True
    )
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    execution_backend: Mapped[str] = mapped_column(
        String(24), server_default="vercel", nullable=False
    )
    execution_last_seen: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    autopilot_last_seen: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    assistant_last_seen: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class ProviderConnection(TimestampMixin, Base):
    __tablename__ = "provider_connections"
    __table_args__ = (
        CheckConstraint(
            "provider_id IN ('gemini_subscription','claude_subscription','chatgpt_plan')",
            name="provider_valid",
        ),
        CheckConstraint("state IN ('CONNECTED','DISCONNECTED')", name="state_valid"),
        Index("ix_provider_connections_owner", "workspace_id", "owner_id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    provider_id: Mapped[str] = mapped_column(String(40), nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    model: Mapped[str] = mapped_column(String(200), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="CONNECTED")
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AgentProviderAssignment(TimestampMixin, Base):
    __tablename__ = "agent_provider_assignments"
    __table_args__ = (
        CheckConstraint(
            "role IN ('MANAGER','PRODUCT_MANAGER','ENGINEER','REVIEWER')", name="role_valid"
        ),
        CheckConstraint("revision >= 1", name="revision_valid"),
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[str] = mapped_column(String(32), primary_key=True)
    provider_policy: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False)
    updated_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False)


class MissionAutopilot(TimestampMixin, Base):
    __tablename__ = "mission_autopilots"
    __table_args__ = (
        UniqueConstraint("project_id", "idempotency_key", name="uq_mission_autopilot_request"),
        CheckConstraint("max_attempts BETWEEN 1 AND 3", name="attempt_budget"),
        CheckConstraint(
            "execution_backend IN ('vercel','local_docker')", name="execution_backend_valid"
        ),
        CheckConstraint(
            "state IN ('BUILDING','CHECKING','REVIEW','NEEDS_INPUT','CANCELLED','FAILED')",
            name="state_valid",
        ),
        Index(
            "uq_mission_autopilot_active_project",
            "project_id",
            unique=True,
            postgresql_where=text("state IN ('BUILDING','CHECKING')"),
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plans.id", ondelete="CASCADE"), nullable=False
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False)
    phase: Mapped[str] = mapped_column(String(500), nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False)
    parallel_tasks: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    execution_backend: Mapped[str] = mapped_column(
        String(24), server_default="vercel", nullable=False
    )
    provider_policy: Mapped[dict[str, str] | None] = mapped_column(JSONB, nullable=True)
    reviewer_policy: Mapped[dict[str, str] | None] = mapped_column(JSONB, nullable=True)
    consented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class TaskCriterionReview(Base):
    __tablename__ = "task_criterion_reviews"
    __table_args__ = (
        CheckConstraint("criterion_index >= 0", name="criterion_index_valid"),
        CheckConstraint("revision >= 1", name="revision_valid"),
    )
    build_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_builds.id", ondelete="CASCADE"), primary_key=True
    )
    task_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plan_tasks.id", ondelete="CASCADE"), primary_key=True
    )
    criterion_index: Mapped[int] = mapped_column(Integer, primary_key=True)
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False)
    evidence: Mapped[str] = mapped_column(Text, nullable=False)
    reviewed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class TeamVerification(TimestampMixin, Base):
    __tablename__ = "team_verifications"
    __table_args__ = (
        UniqueConstraint("build_id", "idempotency_key", name="uq_team_verification_request"),
        CheckConstraint(
            "state IN ('QUEUED','RUNNING','PASSED','FAILED','CANCELLED','INTERRUPTED')",
            name="state_valid",
        ),
        CheckConstraint(
            "execution_backend IN ('vercel','local_docker')", name="execution_backend_valid"
        ),
        Index("ix_team_verifications_queue", "state", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    build_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_builds.id", ondelete="CASCADE"), nullable=False
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="QUEUED")
    phase: Mapped[str] = mapped_column(String(100), nullable=False, default="Queued")
    patch_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    source_transfer_consented_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    execution_backend: Mapped[str] = mapped_column(
        String(24), server_default="vercel", nullable=False
    )
    sandbox_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    checks: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    artifacts: Mapped[list[VerificationArtifact]] = relationship(
        cascade="all, delete-orphan", lazy="selectin"
    )
    error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class VerificationArtifact(Base):
    __tablename__ = "verification_artifacts"
    __table_args__ = (
        UniqueConstraint("verification_id", "label", name="uq_verification_artifact_label"),
        CheckConstraint("octet_length(data) BETWEEN 1 AND 2000000", name="image_size"),
        CheckConstraint(
            "width BETWEEN 1 AND 2000 AND height BETWEEN 1 AND 20000", name="image_dimensions"
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    verification_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_verifications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(40), nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False, deferred=True)


class BuildPublication(TimestampMixin, Base):
    __tablename__ = "build_publications"
    __table_args__ = (
        UniqueConstraint("build_id", name="uq_build_publication"),
        CheckConstraint(
            "state IN ('QUEUED','RUNNING','PUBLISHED','NEEDS_INPUT')", name="state_valid"
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    build_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_builds.id", ondelete="CASCADE"), nullable=False
    )
    verification_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_verifications.id"), nullable=False
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    installation_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    github_user_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    patch_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    branch: Mapped[str] = mapped_column(String(100), nullable=False)
    base_branch: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="QUEUED")
    phase: Mapped[str] = mapped_column(String(500), nullable=False, default="Queued")
    commit_sha: Mapped[str | None] = mapped_column(String(40), nullable=True)
    pr_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class BuildAgentReview(TimestampMixin, Base):
    __tablename__ = "build_agent_reviews"
    __table_args__ = (
        UniqueConstraint("verification_id", name="uq_agent_review_verification"),
        CheckConstraint(
            "state IN ('QUEUED','RUNNING','COMPLETED','FAILED','CANCELLED','INTERRUPTED')",
            name="state_valid",
        ),
        Index("ix_build_agent_reviews_queue", "state", "created_at"),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    build_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("team_builds.id", ondelete="CASCADE"))
    verification_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("team_verifications.id", ondelete="CASCADE")
    )
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="QUEUED")
    patch_digest: Mapped[str] = mapped_column(String(64), nullable=False)
    provider_policy: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False)
    assessment: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ProviderImportAttempt(TimestampMixin, Base):
    __tablename__ = "provider_import_attempts"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    session_hash: Mapped[str] = mapped_column(
        ForeignKey("user_sessions.token_hash", ondelete="CASCADE")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("runtime_accounts.id", ondelete="SET NULL"), nullable=True
    )
    credential_digest: Mapped[str | None] = mapped_column(String(64), nullable=True)


class ProviderHostIdentity(TimestampMixin, Base):
    __tablename__ = "provider_host_identity"
    name: Mapped[str] = mapped_column(String(20), primary_key=True)
    host_id: Mapped[str] = mapped_column(String(80), nullable=False)


class AssistantConversation(TimestampMixin, Base):
    __tablename__ = "assistant_conversations"
    __table_args__ = (
        Index("ix_assistant_conversations_owner", "workspace_id", "user_id", "updated_at"),
        UniqueConstraint(
            "workspace_id", "user_id", "idempotency_key", name="uq_assistant_conversation_request"
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False, default="New chat")
    idempotency_key: Mapped[str] = mapped_column(String(100), nullable=False)
    provider_policy: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class AssistantMessage(TimestampMixin, Base):
    __tablename__ = "assistant_messages"
    __table_args__ = (
        UniqueConstraint("conversation_id", "seq", name="uq_assistant_message_seq"),
        UniqueConstraint("conversation_id", "idempotency_key", name="uq_assistant_message_request"),
        CheckConstraint("role IN ('user','assistant')", name="role_valid"),
        CheckConstraint("seq >= 1", name="seq_valid"),
        CheckConstraint(
            "(role = 'user' AND state = 'COMPLETED' AND idempotency_key IS NOT NULL "
            "AND length(body) BETWEEN 1 AND 8000) OR "
            "(role = 'assistant' AND idempotency_key IS NULL)",
            name="message_kind_valid",
        ),
        CheckConstraint(
            "state IN ('QUEUED','RUNNING','COMPLETED','FAILED','CANCELLED','INTERRUPTED')",
            name="state_valid",
        ),
        CheckConstraint("length(body) <= 24000", name="body_length"),
        CheckConstraint(
            "(state = 'RUNNING' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) "
            "OR (state <> 'RUNNING' AND lease_token IS NULL AND lease_until IS NULL)",
            name="lease_valid",
        ),
        Index("ix_assistant_messages_queue", "state", "created_at"),
        Index(
            "uq_assistant_conversation_active",
            "conversation_id",
            unique=True,
            postgresql_where=text("state IN ('QUEUED','RUNNING')"),
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assistant_conversations.id", ondelete="CASCADE")
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    role: Mapped[str] = mapped_column(String(12), nullable=False)
    state: Mapped[str] = mapped_column(String(16), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    mission_draft: Mapped[str | None] = mapped_column(Text, nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
