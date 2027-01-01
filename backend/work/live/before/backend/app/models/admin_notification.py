from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, func
from app.database.base import Base  


class AdminNotification(Base):
    __tablename__ = "admin_notifications"

    id = Column(Integer, primary_key=True, index=True)
    type = Column(String(40), nullable=False, default="system", index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False, default="")
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )