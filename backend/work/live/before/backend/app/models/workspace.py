"""Persist user preferences and the inputs and outputs of each estimate."""
from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from app.database.base import Base


class WorkspaceProfile(Base):
    __tablename__ = "workspace_profiles"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    preferences = Column(JSON, nullable=False, default=dict)
    details = Column(JSON, nullable=False, default=dict)
    seen = Column(JSON, nullable=False, default=list)


class Estimate(Base):
    __tablename__ = "workspace_estimates"
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), unique=True, nullable=False)
    request_id = Column(Integer, ForeignKey("project_requests.id", ondelete="SET NULL"), unique=True)
    submission = Column(String(36), nullable=False, unique=True)
    inputs = Column(JSON, nullable=False)
    result = Column(JSON, nullable=False)
    completed = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
