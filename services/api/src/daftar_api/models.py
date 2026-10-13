from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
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
    EventType,
    JobKind,
    JobState,
    RunState,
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


class Project(TimestampMixin, Base):
    __tablename__ = "projects"
    __table_args__ = (Index("ix_projects_workspace_created", "workspace_id", "created_at"),)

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
    plan: Mapped[Plan] = relationship(back_populates="tasks")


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
