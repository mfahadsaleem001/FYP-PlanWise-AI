
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class ProjectMessage(Base):
    __tablename__ = "project_messages"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    __table_args__ = (
        CheckConstraint("(direct_owner_id IS NULL) <> (project_request_id IS NULL)", name="ck_message_thread"),
    )

    direct_owner_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE", name="fk_message_direct_owner"), index=True
    )
    seen_at: Mapped[datetime | None] = mapped_column(DateTime)

    project_request_id: Mapped[int | None] = mapped_column(
        ForeignKey("project_requests.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    sender_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )

    message: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
        index=True,
    )

