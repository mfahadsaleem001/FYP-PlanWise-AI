"""Version employee sessions and store project-scoped staff conversations."""
from alembic import op
import sqlalchemy as sa

revision = "e106da0271b3"
down_revision = "d9e20f37c118"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("employees", sa.Column("session_version", sa.Integer(), nullable=False, server_default="1"))
    op.create_table(
        "employee_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("employee_id", sa.Integer(), sa.ForeignKey("employees.id", ondelete="CASCADE")),
        sa.Column("sender_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_staff_conversation", "employee_messages", ["project_id", "employee_id", "id"])


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM employee_messages")):
        raise RuntimeError("Archive employee messages before downgrading.")
    op.drop_table("employee_messages")
    op.drop_column("employees", "session_version")
