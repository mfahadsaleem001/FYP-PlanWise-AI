from datetime import datetime
from pydantic import BaseModel, ConfigDict


class ActivityLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    title: str
    description: str
    category: str
    user: str
    user_id: int
    date: datetime


class ActivityLogResponse(BaseModel):
    items: list[ActivityLogItem]
    total: int
    limit: int
    offset: int