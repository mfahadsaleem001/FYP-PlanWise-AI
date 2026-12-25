from sqlalchemy import Column, DateTime, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB

from app.database.base import Base


class AdminSettings(Base):
    __tablename__ = "admin_settings"

    id = Column(Integer, primary_key=True, index=True)
    scope = Column(String(50), unique=True, nullable=False, default="global")
    theme = Column(String(20), nullable=False, default="light")
    project_types = Column(JSONB, nullable=False, default=list)
    settings_json = Column(JSONB, nullable=False, default=dict)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )