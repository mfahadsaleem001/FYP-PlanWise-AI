"""Allow private support threads and record recipient reads."""
from alembic import op
import sqlalchemy as sa

revision = "d9e20f37c118"
down_revision = "c41be390a1ef"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("project_messages", sa.Column("direct_owner_id", sa.Integer(), nullable=True))
    op.add_column("project_messages", sa.Column("seen_at", sa.DateTime(), nullable=True))
    op.create_foreign_key("fk_message_direct_owner", "project_messages", "users",
                          ["direct_owner_id"], ["id"], ondelete="CASCADE")
    op.create_index("ix_project_messages_direct_owner_id", "project_messages", ["direct_owner_id"])
    op.alter_column("project_messages", "project_request_id", nullable=True)
    op.create_check_constraint("ck_message_thread", "project_messages",
                               "(direct_owner_id IS NULL) <> (project_request_id IS NULL)")


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS(SELECT 1 FROM project_messages WHERE direct_owner_id IS NOT NULL)")):
        raise RuntimeError("Archive support messages before removing direct conversations.")
    op.drop_constraint("ck_message_thread", "project_messages", type_="check")
    op.alter_column("project_messages", "project_request_id", nullable=False)
    op.drop_index("ix_project_messages_direct_owner_id", table_name="project_messages")
    op.drop_constraint("fk_message_direct_owner", "project_messages", type_="foreignkey")
    op.drop_column("project_messages", "seen_at")
    op.drop_column("project_messages", "direct_owner_id")
