"""Persist team task ownership and comments.

Revision ID: 8c24b53ac219
Revises: 339afd3b2044
"""
from alembic import op
import sqlalchemy as sa

revision = "8c24b53ac219"
down_revision = "339afd3b2044"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("plan_tasks", sa.Column("assigned_user_id", sa.Uuid(), nullable=True))
    op.add_column("plan_tasks", sa.Column("assignment_revision", sa.Integer(), server_default=sa.text("0"), nullable=False))
    op.create_foreign_key(op.f("fk_plan_tasks_assigned_user_id_users"), "plan_tasks", "users", ["assigned_user_id"], ["id"], ondelete="SET NULL")
    op.create_check_constraint(op.f("ck_plan_tasks_assignment_revision_nonnegative"), "plan_tasks", "assignment_revision >= 0")
    op.create_table(
        "task_comments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("task_id", sa.Uuid(), sa.ForeignKey("plan_tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("body", sa.String(4000), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("task_id", "author_id", "idempotency_key", name="uq_task_comment_request"),
        sa.CheckConstraint("length(body) BETWEEN 1 AND 4000", name=op.f("ck_task_comments_body_length")),
    )
    op.create_index("ix_task_comments_task_created", "task_comments", ["task_id", "created_at", "id"])


def downgrade() -> None:
    op.execute("DO $$ BEGIN IF EXISTS (SELECT 1 FROM task_comments) OR EXISTS (SELECT 1 FROM plan_tasks WHERE assignment_revision > 0) THEN RAISE EXCEPTION 'Export task collaboration before downgrading'; END IF; END $$")
    op.drop_table("task_comments")
    op.drop_constraint(op.f("ck_plan_tasks_assignment_revision_nonnegative"), "plan_tasks", type_="check")
    op.drop_constraint(op.f("fk_plan_tasks_assigned_user_id_users"), "plan_tasks", type_="foreignkey")
    op.drop_column("plan_tasks", "assignment_revision")
    op.drop_column("plan_tasks", "assigned_user_id")
