"""Durable workspace chat with idempotent message delivery."""

from alembic import op
import sqlalchemy as sa

revision = "d3b752ad08b4"
down_revision = "a80c4f911e52"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "workspace_messages",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.Uuid(),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("author_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("body", sa.String(4000), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint(
            "workspace_id", "author_id", "idempotency_key", name="uq_workspace_message_request"
        ),
        sa.CheckConstraint(
            "length(body) BETWEEN 1 AND 4000", name=op.f("ck_workspace_messages_body_length")
        ),
    )
    op.create_index(
        "ix_workspace_messages_timeline", "workspace_messages", ["workspace_id", "created_at", "id"]
    )


def downgrade() -> None:
    op.drop_table("workspace_messages")
