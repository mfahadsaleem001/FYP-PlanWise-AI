from typing import Any, Literal

from pydantic import BaseModel, Field


class AdminSettingsPayload(BaseModel):
    theme: Literal["light", "dark", "system"] = "light"
    projectTypes: list[str] = Field(default_factory=list)
    settings: dict[str, Any] = Field(default_factory=dict)


class AdminSettingsResponse(BaseModel):
    theme: Literal["light", "dark", "system"]
    projectTypes: list[str]
    settings: dict[str, Any]