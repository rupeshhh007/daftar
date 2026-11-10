"""project participants

Revision ID: 2784d0e709ab
Revises: 0cdad874694f
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "2784d0e709ab"
down_revision = "0cdad874694f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_unique_constraint("uq_projects_id_workspace", "projects", ["id", "workspace_id"])
    op.create_table(
        "project_participants",
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("project_id", "user_id", name="pk_project_participants"),
        sa.ForeignKeyConstraint(
            ["project_id", "workspace_id"],
            ["projects.id", "projects.workspace_id"],
            ondelete="CASCADE",
            name="fk_project_participants_project_workspace",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "user_id"],
            ["workspace_members.workspace_id", "workspace_members.user_id"],
            ondelete="CASCADE",
            name="fk_project_participants_workspace_member",
        ),
    )
    op.create_index(
        "ix_project_participants_workspace_user",
        "project_participants",
        ["workspace_id", "user_id"],
    )
    op.execute(
        "INSERT INTO project_participants(project_id, workspace_id, user_id) "
        "SELECT p.id,p.workspace_id,m.user_id FROM projects p "
        "JOIN workspace_members m ON m.workspace_id=p.workspace_id AND m.role='owner' "
        "UNION SELECT p.id,p.workspace_id,t.assigned_user_id FROM plan_tasks t "
        "JOIN plans pl ON pl.id=t.plan_id JOIN runs r ON r.id=pl.run_id "
        "JOIN projects p ON p.id=r.project_id "
        "JOIN workspace_members m ON m.workspace_id=p.workspace_id AND m.user_id=t.assigned_user_id "
        "ON CONFLICT DO NOTHING"
    )


def downgrade() -> None:
    op.drop_table("project_participants")
    op.drop_constraint("uq_projects_id_workspace", "projects", type_="unique")
