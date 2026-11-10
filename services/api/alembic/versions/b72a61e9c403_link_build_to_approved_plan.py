"""Link coding sessions to their approved mission plan.

Revision ID: b72a61e9c403
Revises: a19c7d4e5f60
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b72a61e9c403"
down_revision: str | None = "a19c7d4e5f60"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for column, target in (("source_run_id", "runs"), ("source_plan_id", "plans")):
        op.add_column("coding_sessions", sa.Column(column, postgresql.UUID(), nullable=True))
        op.create_foreign_key(
            f"fk_coding_sessions_{column}_{target}",
            "coding_sessions",
            target,
            [column],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    for column, target in (("source_plan_id", "plans"), ("source_run_id", "runs")):
        op.drop_constraint(
            f"fk_coding_sessions_{column}_{target}", "coding_sessions", type_="foreignkey"
        )
        op.drop_column("coding_sessions", column)
