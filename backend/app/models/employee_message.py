from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, Text

from app.database.base import Base


class EmployeeMessage(Base):
    """Null employee_id is a shared project room. A value identifies a private admin thread."""
    __tablename__ = "employee_messages"
    __table_args__ = (Index("ix_staff_conversation", "project_id", "employee_id", "id"),)

    id = Column(Integer, primary_key=True)
    project_id = Column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    employee_id = Column(ForeignKey("employees.id", ondelete="CASCADE"))
    sender_id = Column(ForeignKey("users.id"), nullable=False)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
