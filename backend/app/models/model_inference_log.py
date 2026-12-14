from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Index, Integer, Numeric, String

from app.database.connection import Base 


class ModelInferenceLog(Base):
    __tablename__ = "model_inference_logs"

    id = Column(Integer, primary_key=True, index=True)
    model_id = Column(Integer, nullable=False)
    model_version = Column(String(64), nullable=False)
    project_id = Column(Integer, nullable=False)
    user_id = Column(Integer, nullable=False)
    prediction_summary = Column(String(120), nullable=False)
    confidence_pct = Column(Numeric(5, 2), nullable=True)
    latency_ms = Column(Numeric(8, 2), nullable=False)
    had_error = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        Index("idx_inference_logs_model_id", "model_id", "created_at"),
    )