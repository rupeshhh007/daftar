"""Pin approved source provider identity, account and model across attempts.

Revision ID: 4c8ba71219de
Revises: bd6b9ba3665c
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "4c8ba71219de"
down_revision = "bd6b9ba3665c"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("team_builds", "mission_autopilots"):
        op.add_column(table, sa.Column("provider_policy", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    for table in ("mission_autopilots", "team_builds"):
        op.drop_column(table, "provider_policy")
