"""add subscription runtime records

Revision ID: c41d8f0a6e22
Revises: 8e7d4c2a1b90
Create Date: 2026-10-14 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c41d8f0a6e22"
down_revision: str | None = "8e7d4c2a1b90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "runtime_accounts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("issuer", sa.String(length=240), nullable=False),
        sa.Column("subject", sa.String(length=240), nullable=False),
        sa.Column("client_id", sa.String(length=240), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("display_name", sa.String(length=240), nullable=True),
        sa.Column("state", sa.String(length=32), nullable=False),
        sa.Column("scopes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "state IN ('CONNECTED', 'REAUTH_REQUIRED', 'DISCONNECTED')",
            name=op.f("ck_runtime_accounts_state_valid"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_runtime_accounts")),
        sa.UniqueConstraint("issuer", "subject", "client_id", name="uq_runtime_account_identity"),
    )
    op.create_index("ix_runtime_accounts_active", "runtime_accounts", ["active"])
    op.create_index(
        "uq_runtime_accounts_one_active",
        "runtime_accounts",
        ["active"],
        unique=True,
        postgresql_where=sa.text("active IS TRUE"),
    )

    op.create_table(
        "chat_conversations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("next_seq", sa.Integer(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "next_seq >= 1", name=op.f("ck_chat_conversations_next_seq_positive")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_conversations")),
    )
    op.create_index("ix_chat_conversations_updated", "chat_conversations", ["updated_at"])

    op.create_table(
        "repository_registrations",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("canonical_path", sa.Text(), nullable=False),
        sa.Column("display_name", sa.String(length=240), nullable=False),
        sa.Column("current_branch", sa.String(length=240), nullable=True),
        sa.Column("dirty", sa.Boolean(), nullable=False),
        sa.Column("write_approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_repository_registrations")),
        sa.UniqueConstraint("canonical_path", name="uq_repository_canonical_path"),
    )

    op.create_table(
        "chat_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("conversation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("state", sa.String(length=20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("provider_response_id", sa.String(length=240), nullable=True),
        sa.Column("error_code", sa.String(length=100), nullable=True),
        sa.Column("idempotency_key", sa.String(length=200), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role IN ('USER', 'ASSISTANT')", name=op.f("ck_chat_messages_role_valid")
        ),
        sa.CheckConstraint(
            "state IN ('PENDING', 'STREAMING', 'COMPLETED', 'INTERRUPTED', 'FAILED', 'CANCELLED')",
            name=op.f("ck_chat_messages_state_valid"),
        ),
        sa.CheckConstraint("seq >= 1", name=op.f("ck_chat_messages_seq_positive")),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["chat_conversations.id"],
            name=op.f("fk_chat_messages_conversation_id_chat_conversations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_messages")),
        sa.UniqueConstraint("conversation_id", "seq", name="uq_chat_messages_conversation_seq"),
        sa.UniqueConstraint(
            "conversation_id", "idempotency_key", name="uq_chat_messages_conversation_idempotency"
        ),
    )
    op.create_index(
        "ix_chat_messages_conversation_created", "chat_messages", ["conversation_id", "created_at"]
    )

    op.create_table(
        "coding_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("repository_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("task", sa.Text(), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("state", sa.String(length=32), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("next_seq", sa.Integer(), nullable=False),
        sa.Column("thread_id", sa.String(length=240), nullable=True),
        sa.Column("turn_id", sa.String(length=240), nullable=True),
        sa.Column("workspace_path", sa.Text(), nullable=True),
        sa.Column("final_message", sa.Text(), nullable=True),
        sa.Column("diff_text", sa.Text(), nullable=True),
        sa.Column("diff_stat", sa.Text(), nullable=True),
        sa.Column("error_code", sa.String(length=100), nullable=True),
        sa.Column("inference_turns", sa.Integer(), nullable=False),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "state IN ('CREATED', 'RUNNING', 'WAITING_FOR_APPROVAL', "
            "'COMPLETED', 'FAILED', 'CANCELLED')",
            name=op.f("ck_coding_sessions_state_valid"),
        ),
        sa.CheckConstraint("next_seq >= 1", name=op.f("ck_coding_sessions_next_seq_positive")),
        sa.CheckConstraint(
            "inference_turns >= 0", name=op.f("ck_coding_sessions_inference_turns_nonnegative")
        ),
        sa.CheckConstraint(
            "retry_count >= 0", name=op.f("ck_coding_sessions_retry_count_nonnegative")
        ),
        sa.ForeignKeyConstraint(
            ["repository_id"],
            ["repository_registrations.id"],
            name=op.f("fk_coding_sessions_repository_id_repository_registrations"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coding_sessions")),
    )
    op.create_index(
        "ix_coding_sessions_repository_created", "coding_sessions", ["repository_id", "created_at"]
    )
    op.create_index("ix_coding_sessions_state", "coding_sessions", ["state"])

    op.create_table(
        "coding_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("seq >= 1", name=op.f("ck_coding_events_seq_positive")),
        sa.CheckConstraint(
            "event_type IN ('coding.session_started', 'coding.file_inspected', "
            "'coding.edit_proposed', "
            "'coding.edit_applied', 'coding.command_started', 'coding.command_completed', "
            "'coding.test_started', 'coding.test_completed', 'coding.approval_required', "
            "'coding.approval_resolved', 'coding.agent_message_delta', 'coding.session_failed', "
            "'coding.session_finished', 'coding.session_cancelled')",
            name=op.f("ck_coding_events_event_type_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["coding_sessions.id"],
            name=op.f("fk_coding_events_session_id_coding_sessions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coding_events")),
        sa.UniqueConstraint("session_id", "seq", name="uq_coding_events_session_seq"),
    )
    op.create_index("ix_coding_events_replay", "coding_events", ["session_id", "seq"])

    op.create_table(
        "tool_approvals",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_id", sa.String(length=240), nullable=False),
        sa.Column("request_method", sa.String(length=120), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("command", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("cwd", sa.Text(), nullable=True),
        sa.Column("state", sa.String(length=20), nullable=False),
        sa.Column("decided_by", sa.String(length=80), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "state IN ('PENDING', 'APPROVED', 'DENIED')",
            name=op.f("ck_tool_approvals_state_valid"),
        ),
        sa.CheckConstraint(
            "(state = 'PENDING' AND decided_by IS NULL AND decided_at IS NULL) OR "
            "(state IN ('APPROVED', 'DENIED') AND decided_by IS NOT NULL "
            "AND decided_at IS NOT NULL)",
            name=op.f("ck_tool_approvals_decision_consistent"),
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["coding_sessions.id"],
            name=op.f("fk_tool_approvals_session_id_coding_sessions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tool_approvals")),
        sa.UniqueConstraint("session_id", "request_id", name="uq_tool_approvals_session_request"),
    )
    op.create_index("ix_tool_approvals_session_state", "tool_approvals", ["session_id", "state"])

    op.create_table(
        "usage_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("provider", sa.String(length=80), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("operation", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("inference_turns", sa.Integer(), nullable=False),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("separately_billed", sa.Boolean(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_usage_records")),
    )
    op.create_index(
        "ix_usage_records_session_created", "usage_records", ["session_id", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_usage_records_session_created", table_name="usage_records")
    op.drop_table("usage_records")
    op.drop_index("ix_tool_approvals_session_state", table_name="tool_approvals")
    op.drop_table("tool_approvals")
    op.drop_index("ix_coding_events_replay", table_name="coding_events")
    op.drop_table("coding_events")
    op.drop_index("ix_coding_sessions_state", table_name="coding_sessions")
    op.drop_index("ix_coding_sessions_repository_created", table_name="coding_sessions")
    op.drop_table("coding_sessions")
    op.drop_index("ix_chat_messages_conversation_created", table_name="chat_messages")
    op.drop_table("chat_messages")
    op.drop_table("repository_registrations")
    op.drop_index("ix_chat_conversations_updated", table_name="chat_conversations")
    op.drop_table("chat_conversations")
    op.drop_index("uq_runtime_accounts_one_active", table_name="runtime_accounts")
    op.drop_index("ix_runtime_accounts_active", table_name="runtime_accounts")
    op.drop_table("runtime_accounts")
