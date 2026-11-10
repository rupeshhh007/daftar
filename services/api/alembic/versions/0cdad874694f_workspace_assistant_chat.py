"""workspace_assistant_chat

Revision ID: 0cdad874694f
Revises: d3b752ad08b4
Create Date: 2026-11-07 16:42:26.882995
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0cdad874694f"
down_revision: Union[str, None] = "d3b752ad08b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "mission_autopilots", sa.Column("reviewer_policy", postgresql.JSONB(), nullable=True)
    )
    op.drop_constraint(
        op.f("ck_agent_provider_assignments_role_valid"),
        "agent_provider_assignments",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_agent_provider_assignments_role_valid"),
        "agent_provider_assignments",
        "role IN ('MANAGER','PRODUCT_MANAGER','ENGINEER','REVIEWER')",
    )
    op.create_table(
        "assistant_conversations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("project_id", sa.UUID(), nullable=True),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("idempotency_key", sa.String(length=100), nullable=False),
        sa.Column("provider_policy", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_assistant_conversations_project_id_projects"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_assistant_conversations_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspaces.id"],
            name=op.f("fk_assistant_conversations_workspace_id_workspaces"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assistant_conversations")),
        sa.UniqueConstraint(
            "workspace_id", "user_id", "idempotency_key", name="uq_assistant_conversation_request"
        ),
    )
    op.create_index(
        "ix_assistant_conversations_owner",
        "assistant_conversations",
        ["workspace_id", "user_id", "updated_at"],
        unique=False,
    )
    op.create_table(
        "assistant_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("role", sa.String(length=12), nullable=False),
        sa.Column("state", sa.String(length=16), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("mission_draft", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(length=100), nullable=True),
        sa.Column("error_code", sa.String(length=100), nullable=True),
        sa.Column("lease_token", sa.Uuid(), nullable=True),
        sa.Column("lease_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(state = 'RUNNING' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) OR (state <> 'RUNNING' AND lease_token IS NULL AND lease_until IS NULL)",
            name=op.f("ck_assistant_messages_lease_valid"),
        ),
        sa.CheckConstraint(
            "role IN ('user','assistant')", name=op.f("ck_assistant_messages_role_valid")
        ),
        sa.CheckConstraint(
            "state IN ('QUEUED','RUNNING','COMPLETED','FAILED','CANCELLED','INTERRUPTED')",
            name=op.f("ck_assistant_messages_state_valid"),
        ),
        sa.CheckConstraint("length(body) <= 24000", name=op.f("ck_assistant_messages_body_length")),
        sa.CheckConstraint("seq >= 1", name=op.f("ck_assistant_messages_seq_valid")),
        sa.CheckConstraint(
            "(role = 'user' AND state = 'COMPLETED' AND idempotency_key IS NOT NULL AND length(body) BETWEEN 1 AND 8000) OR (role = 'assistant' AND idempotency_key IS NULL)",
            name=op.f("ck_assistant_messages_message_kind_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["assistant_conversations.id"],
            name=op.f("fk_assistant_messages_conversation_id_assistant_conversations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assistant_messages")),
        sa.UniqueConstraint(
            "conversation_id", "idempotency_key", name="uq_assistant_message_request"
        ),
        sa.UniqueConstraint("conversation_id", "seq", name="uq_assistant_message_seq"),
    )
    op.create_index(
        "ix_assistant_messages_queue", "assistant_messages", ["state", "created_at"], unique=False
    )
    op.create_index(
        "uq_assistant_conversation_active",
        "assistant_messages",
        ["conversation_id"],
        unique=True,
        postgresql_where=sa.text("state IN ('QUEUED','RUNNING')"),
    )
    op.add_column(
        "build_worker_presence",
        sa.Column("assistant_last_seen", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.execute("DELETE FROM agent_provider_assignments WHERE role = 'REVIEWER'")
    op.drop_constraint(
        op.f("ck_agent_provider_assignments_role_valid"),
        "agent_provider_assignments",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_agent_provider_assignments_role_valid"),
        "agent_provider_assignments",
        "role IN ('MANAGER','PRODUCT_MANAGER','ENGINEER')",
    )
    op.drop_column("mission_autopilots", "reviewer_policy")
    op.drop_column("build_worker_presence", "assistant_last_seen")
    op.drop_index(
        "uq_assistant_conversation_active",
        table_name="assistant_messages",
        postgresql_where=sa.text("state IN ('QUEUED','RUNNING')"),
    )
    op.drop_index("ix_assistant_messages_queue", table_name="assistant_messages")
    op.drop_table("assistant_messages")
    op.drop_index("ix_assistant_conversations_owner", table_name="assistant_conversations")
    op.drop_table("assistant_conversations")
