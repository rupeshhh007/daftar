"""add provider-neutral execution requests

Revision ID: a19c7d4e5f60
Revises: c41d8f0a6e22
Create Date: 2026-10-16 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a19c7d4e5f60"
down_revision: str | None = "c41d8f0a6e22"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "coding_sessions",
        sa.Column("provider_id", sa.String(length=40), server_default="codex", nullable=False),
    )
    op.add_column(
        "coding_sessions", sa.Column("provider_version", sa.String(length=120), nullable=True)
    )
    op.add_column(
        "coding_sessions",
        sa.Column("max_duration_seconds", sa.Integer(), server_default="7200", nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_coding_sessions_max_duration_seconds_valid"),
        "coding_sessions",
        "max_duration_seconds >= 60 AND max_duration_seconds <= 14400",
    )
    op.alter_column("coding_sessions", "provider_id", server_default=None)
    op.alter_column("coding_sessions", "max_duration_seconds", server_default=None)

    op.create_table(
        "execution_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("repository_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("task", sa.Text(), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("preferred_provider", sa.String(length=40), nullable=True),
        sa.Column("recommended_provider", sa.String(length=40), nullable=True),
        sa.Column("recommendation", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("capability_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("state", sa.String(length=32), nullable=False),
        sa.Column("confirmation_idempotency_key", sa.String(length=200), nullable=True),
        sa.Column("confirmed_provider", sa.String(length=40), nullable=True),
        sa.Column("confirmed_model", sa.String(length=120), nullable=True),
        sa.Column(
            "confirmed_configuration", postgresql.JSONB(astext_type=sa.Text()), nullable=True
        ),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("coding_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("parent_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "state IN ('AWAITING_CONFIRMATION', 'CONFIRMED', 'CANCELLED')",
            name=op.f("ck_execution_requests_state_valid"),
        ),
        sa.CheckConstraint(
            "mode IN ('read_only', 'workspace_write')",
            name=op.f("ck_execution_requests_mode_valid"),
        ),
        sa.CheckConstraint(
            "(state IN ('AWAITING_CONFIRMATION', 'CANCELLED') AND "
            "confirmation_idempotency_key IS NULL AND confirmed_provider IS NULL AND "
            "confirmed_model IS NULL AND confirmed_configuration IS NULL AND "
            "confirmed_at IS NULL AND coding_session_id IS NULL) OR "
            "(state = 'CONFIRMED' AND confirmation_idempotency_key IS NOT NULL AND "
            "confirmed_provider IS NOT NULL AND confirmed_model IS NOT NULL AND "
            "confirmed_configuration IS NOT NULL AND confirmed_at IS NOT NULL AND "
            "coding_session_id IS NOT NULL)",
            name=op.f("ck_execution_requests_confirmation_consistent"),
        ),
        sa.ForeignKeyConstraint(
            ["repository_id"],
            ["repository_registrations.id"],
            name=op.f("fk_execution_requests_repository_id_repository_registrations"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["coding_session_id"],
            ["coding_sessions.id"],
            name=op.f("fk_execution_requests_coding_session_id_coding_sessions"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["parent_session_id"],
            ["coding_sessions.id"],
            name=op.f("fk_execution_requests_parent_session_id_coding_sessions"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_execution_requests")),
        sa.UniqueConstraint("coding_session_id", name="uq_execution_request_coding_session"),
    )
    op.create_index(
        "ix_execution_requests_repository_created",
        "execution_requests",
        ["repository_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_execution_requests_repository_created", table_name="execution_requests")
    op.drop_table("execution_requests")
    op.drop_constraint(
        op.f("ck_coding_sessions_max_duration_seconds_valid"),
        "coding_sessions",
        type_="check",
    )
    op.drop_column("coding_sessions", "max_duration_seconds")
    op.drop_column("coding_sessions", "provider_version")
    op.drop_column("coding_sessions", "provider_id")
