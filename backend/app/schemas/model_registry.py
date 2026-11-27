from typing import Literal

from pydantic import BaseModel

class ModelStatusUpdate(BaseModel):
    status: Literal["available", "inactive", "archived"]