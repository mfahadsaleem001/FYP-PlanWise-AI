from datetime import datetime
from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: int
    type: str
    title: str
    description: str
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime

    class Config:
        from_attributes = True


class NotificationSummary(BaseModel):
    total: int
    unread: int
    resource: int
    risk: int


class NotificationListResponse(BaseModel):
    items: list[NotificationOut]
    total: int
    summary: NotificationSummary