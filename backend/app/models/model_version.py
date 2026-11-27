from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    registered_model_id: Mapped[int] = mapped_column(
        ForeignKey("registered_models.id"),
        nullable=False,
        index=True,
    )

    training_run_id: Mapped[int | None] = mapped_column(
        ForeignKey("model_training_runs.id"),
        nullable=True,
    )

    version: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    artifact_path: Mapped[str] = mapped_column(
        String(500),
        nullable=False,
    )

    mae_hours: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    rmse_hours: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    r2: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )