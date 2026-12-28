"""Add workspace storage without modifying existing project or user rows."""
from alembic import op
import sqlalchemy as sa

revision = "c41be390a1ef"
down_revision = "aa9468fc030f"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("workspace_profiles",
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("preferences", sa.JSON, nullable=False),
        sa.Column("details", sa.JSON, nullable=False),
        sa.Column("seen", sa.JSON, nullable=False))
    op.create_table("workspace_estimates",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("project_id", sa.Integer, sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("request_id", sa.Integer, sa.ForeignKey("project_requests.id", ondelete="SET NULL"), unique=True),
        sa.Column("submission", sa.String(36), nullable=False, unique=True),
        sa.Column("inputs", sa.JSON, nullable=False),
        sa.Column("result", sa.JSON, nullable=False),
        sa.Column("completed", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=False))


def downgrade():
    op.drop_table("workspace_estimates")
    op.drop_table("workspace_profiles")
