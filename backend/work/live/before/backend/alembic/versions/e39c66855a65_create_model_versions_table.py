"""create model versions table

Revision ID: e39c66855a65
Revises: 4c15ecdbee81
Create Date: 2026-11-21 13:47:08.174329

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e39c66855a65"
down_revision: Union[str, Sequence[str], None] = "4c15ecdbee81"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create model_versions table."""

    op.create_table(
        "model_versions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("registered_model_id", sa.Integer(), nullable=False),
        sa.Column("training_run_id", sa.Integer(), nullable=True),
        sa.Column("version", sa.String(length=30), nullable=False),
        sa.Column("artifact_path", sa.String(length=500), nullable=False),
        sa.Column("mae_hours", sa.Float(), nullable=True),
        sa.Column("rmse_hours", sa.Float(), nullable=True),
        sa.Column("r2", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["registered_model_id"],
            ["registered_models.id"],
        ),
        sa.ForeignKeyConstraint(
            ["training_run_id"],
            ["model_training_runs.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_model_versions_id",
        "model_versions",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_model_versions_registered_model_id",
        "model_versions",
        ["registered_model_id"],
        unique=False,
    )


def downgrade() -> None:
    """Remove model_versions table."""

    op.drop_index(
        "ix_model_versions_registered_model_id",
        table_name="model_versions",
    )

    op.drop_index(
        "ix_model_versions_id",
        table_name="model_versions",
    )

    op.drop_table("model_versions")