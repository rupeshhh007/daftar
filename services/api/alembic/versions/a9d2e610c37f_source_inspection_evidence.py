"""Retain actual source reads for independent review.

Revision ID: a9d2e610c37f
Revises: 830f7bd1c6f6
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "a9d2e610c37f"
down_revision = "830f7bd1c6f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "team_builds",
        sa.Column("source_inspections", postgresql.JSONB(), nullable=False, server_default="[]"),
    )
    op.alter_column("team_builds", "source_inspections", server_default=None)


def downgrade() -> None:
    op.drop_column("team_builds", "source_inspections")
