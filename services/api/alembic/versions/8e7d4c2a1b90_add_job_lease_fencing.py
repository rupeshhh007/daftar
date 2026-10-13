"""add durable job lease fencing

Revision ID: 8e7d4c2a1b90
Revises: f280c9ccab0f
Create Date: 2026-10-13 16:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "8e7d4c2a1b90"
down_revision: str | None = "f280c9ccab0f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("jobs", sa.Column("lease_owner", sa.String(length=100), nullable=True))
    op.add_column("jobs", sa.Column("lease_token", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column(
        "jobs",
        sa.Column("max_attempts", sa.Integer(), server_default="3", nullable=False),
    )

    # Baseline rows have no fence identity. Requeue active leases rather than preserving
    # ownership that can no longer be proven, and retain any pre-existing attempt count.
    op.execute(
        sa.text(
            "UPDATE jobs SET state = 'QUEUED', lease_until = NULL, "
            "last_error = COALESCE(last_error, 'Lease reset while enabling ownership fencing') "
            "WHERE state = 'RUNNING'"
        )
    )
    op.execute(sa.text("UPDATE jobs SET max_attempts = GREATEST(3, attempts)"))

    op.drop_constraint(op.f("ck_jobs_attempts_nonnegative"), "jobs", type_="check")
    op.drop_constraint(op.f("ck_jobs_running_has_lease"), "jobs", type_="check")
    op.drop_constraint(op.f("ck_jobs_state_valid"), "jobs", type_="check")
    op.create_check_constraint(
        op.f("ck_jobs_attempts_within_limit"),
        "jobs",
        "attempts >= 0 AND attempts <= max_attempts",
    )
    op.create_check_constraint(
        op.f("ck_jobs_max_attempts_positive"), "jobs", "max_attempts >= 1"
    )
    op.create_check_constraint(
        op.f("ck_jobs_lease_consistent"),
        "jobs",
        "(state = 'RUNNING' AND lease_until IS NOT NULL AND lease_owner IS NOT NULL "
        "AND lease_token IS NOT NULL) OR (state <> 'RUNNING' AND lease_until IS NULL "
        "AND lease_owner IS NULL AND lease_token IS NULL)",
    )
    op.create_check_constraint(
        op.f("ck_jobs_state_valid"),
        "jobs",
        "state IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED')",
    )
    op.create_index("ix_jobs_expired_lease", "jobs", ["state", "lease_until"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_jobs_expired_lease", table_name="jobs")
    op.drop_constraint(op.f("ck_jobs_state_valid"), "jobs", type_="check")
    op.drop_constraint(op.f("ck_jobs_lease_consistent"), "jobs", type_="check")
    op.drop_constraint(op.f("ck_jobs_max_attempts_positive"), "jobs", type_="check")
    op.drop_constraint(op.f("ck_jobs_attempts_within_limit"), "jobs", type_="check")
    op.execute(
        sa.text(
            "UPDATE jobs SET state = 'FAILED', "
            "last_error = COALESCE(last_error, 'Mission cancelled') "
            "WHERE state = 'CANCELLED'"
        )
    )
    op.create_check_constraint(
        op.f("ck_jobs_state_valid"),
        "jobs",
        "state IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED')",
    )
    op.create_check_constraint(
        op.f("ck_jobs_running_has_lease"),
        "jobs",
        "(state = 'RUNNING' AND lease_until IS NOT NULL) OR state <> 'RUNNING'",
    )
    op.create_check_constraint(
        op.f("ck_jobs_attempts_nonnegative"), "jobs", "attempts >= 0"
    )
    op.drop_column("jobs", "max_attempts")
    op.drop_column("jobs", "lease_token")
    op.drop_column("jobs", "lease_owner")
