"""restore missing task and message tables

Revision ID: a488ed4633f2
Revises: e39c66855a65
Create Date: 2026-11-21 15:56:50.220626

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a488ed4633f2"
down_revision: Union[str, Sequence[str], None] = "e39c66855a65"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Restore project_messages
    op.create_table(
        "project_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_request_id", sa.Integer(), nullable=False),
        sa.Column("sender_id", sa.Integer(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_request_id"],
            ["project_requests.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sender_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_project_messages_id", "project_messages", ["id"])
    op.create_index(
        "ix_project_messages_project_request_id",
        "project_messages",
        ["project_request_id"],
    )
    op.create_index(
        "ix_project_messages_sender_id",
        "project_messages",
        ["sender_id"],
    )
    op.create_index(
        "ix_project_messages_created_at",
        "project_messages",
        ["created_at"],
    )

    # 2. Restore tasks
    op.create_table(
        "tasks",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("priority", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("due_date", sa.DateTime(), nullable=False),
        sa.Column("created_by", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("weekly_plan_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["weekly_plan_id"],
            ["weekly_plans.id"],
            ondelete="CASCADE",
            name="fk_tasks_weekly_plan",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_tasks_id", "tasks", ["id"])
    op.create_index("ix_tasks_project_id", "tasks", ["project_id"])
    op.create_index("ix_tasks_created_by", "tasks", ["created_by"])
    op.create_index("ix_tasks_weekly_plan_id", "tasks", ["weekly_plan_id"])

    # 3. Restore task_assignments
    op.create_table(
        "task_assignments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("employee_id", sa.Integer(), nullable=False),
        sa.Column("assigned_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"],
            ["employees.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "task_id",
            "employee_id",
            name="uq_task_employee_assignment",
        ),
    )
    op.create_index("ix_task_assignments_id", "task_assignments", ["id"])
    op.create_index(
        "ix_task_assignments_task_id",
        "task_assignments",
        ["task_id"],
    )
    op.create_index(
        "ix_task_assignments_employee_id",
        "task_assignments",
        ["employee_id"],
    )

    # 4. Restore task_weekly_plans
    op.create_table(
        "task_weekly_plans",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("weekly_plan_id", sa.Integer(), nullable=False),
        sa.Column("is_original", sa.Boolean(), nullable=False),
        sa.Column("added_by", sa.Integer(), nullable=False),
        sa.Column("assigned_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["weekly_plan_id"],
            ["weekly_plans.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["added_by"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "task_id",
            "weekly_plan_id",
            name="uq_task_weekly_plan",
        ),
    )
    op.create_index(
        "ix_task_weekly_plans_id",
        "task_weekly_plans",
        ["id"],
    )
    op.create_index(
        "ix_task_weekly_plans_task_id",
        "task_weekly_plans",
        ["task_id"],
    )
    op.create_index(
        "ix_task_weekly_plans_weekly_plan_id",
        "task_weekly_plans",
        ["weekly_plan_id"],
    )

    # 5. Restore task_assignment_history
    op.create_table(
        "task_assignment_history",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("employee_id", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("changed_by", sa.Integer(), nullable=False),
        sa.Column("changed_at", sa.DateTime(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"],
            ["employees.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["changed_by"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_task_assignment_history_id",
        "task_assignment_history",
        ["id"],
    )
    op.create_index(
        "ix_task_assignment_history_task_id",
        "task_assignment_history",
        ["task_id"],
    )
    op.create_index(
        "ix_task_assignment_history_employee_id",
        "task_assignment_history",
        ["employee_id"],
    )
    op.create_index(
        "ix_task_assignment_history_changed_by",
        "task_assignment_history",
        ["changed_by"],
    )


def downgrade() -> None:
    # Remove only the five tables created by this recovery migration.
    op.drop_table("task_assignment_history")
    op.drop_table("task_weekly_plans")
    op.drop_table("task_assignments")
    op.drop_table("tasks")
    op.drop_table("project_messages")