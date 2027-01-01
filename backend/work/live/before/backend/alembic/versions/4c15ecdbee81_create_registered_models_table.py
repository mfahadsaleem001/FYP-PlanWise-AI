"""create registered models table

Revision ID: 4c15ecdbee81
Revises: e0a1cf02766e
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4c15ecdbee81"
down_revision: Union[str, Sequence[str], None] = "e0a1cf02766e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "registered_models",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("model_id", sa.String(length=100), nullable=False),
        sa.Column("model_name", sa.String(length=150), nullable=False),
        sa.Column("model_type", sa.String(length=100), nullable=False),
        sa.Column("version", sa.String(length=30), nullable=False),
        sa.Column("artifact_path", sa.String(length=500), nullable=False),
        sa.Column("target_unit", sa.String(length=50), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_registered_models_id",
        "registered_models",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_registered_models_model_id",
        "registered_models",
        ["model_id"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_registered_models_model_id",
        table_name="registered_models",
    )

    op.drop_index(
        "ix_registered_models_id",
        table_name="registered_models",
    )

    op.drop_table("registered_models")