"""Add provenance and classifier metrics for JOSSE-backed model runs.

Revision ID: f13b7c904a62
Revises: a488ed4633f2
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f13b7c904a62"
down_revision: Union[str, Sequence[str], None] = "a488ed4633f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("model_training_runs", sa.Column("accuracy_pct", sa.Float(), nullable=True))
    op.add_column("model_training_runs", sa.Column("macro_f1", sa.Float(), nullable=True))
    op.add_column("model_training_runs", sa.Column("dataset_source", sa.String(length=500), nullable=True))
    op.add_column("model_training_runs", sa.Column("artifact_path", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("model_training_runs", "artifact_path")
    op.drop_column("model_training_runs", "dataset_source")
    op.drop_column("model_training_runs", "macro_f1")
    op.drop_column("model_training_runs", "accuracy_pct")
