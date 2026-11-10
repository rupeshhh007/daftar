"""Workspace-bound single-use provider pairing and durable host identity."""

from alembic import op
import sqlalchemy as sa

revision = "a80c4f911e52"
down_revision = "3dce4f9543ba"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint(
        op.f("ck_provider_connections_provider_valid"), "provider_connections", type_="check"
    )
    op.create_check_constraint(
        "provider_valid",
        "provider_connections",
        "provider_id IN ('gemini_subscription','claude_subscription','chatgpt_plan')",
    )
    op.create_table(
        "provider_host_identity",
        sa.Column("name", sa.String(20), primary_key=True),
        sa.Column("host_id", sa.String(80), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_table(
        "provider_import_attempts",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.Uuid(),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "owner_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "session_hash",
            sa.String(64),
            sa.ForeignKey("user_sessions.token_hash", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("runtime_accounts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("credential_digest", sa.String(64), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_provider_import_attempts_workspace_id", "provider_import_attempts", ["workspace_id"]
    )


def downgrade() -> None:
    connection = op.get_bind()
    if connection.scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM provider_connections WHERE provider_id = 'chatgpt_plan')"
        )
    ):
        raise RuntimeError("Remove imported ChatGPT account records before rolling back")
    op.drop_table("provider_import_attempts")
    op.drop_table("provider_host_identity")
    op.drop_constraint(
        op.f("ck_provider_connections_provider_valid"), "provider_connections", type_="check"
    )
    op.create_check_constraint(
        "provider_valid",
        "provider_connections",
        "provider_id IN ('gemini_subscription','claude_subscription')",
    )
