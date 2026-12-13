from typing import Literal
from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.cost_model import predict_project_cost, train_cost_model

router = APIRouter(prefix="/api", tags=["Cost Estimation"])


class CostEstimateRequest(BaseModel):
    effort_hours: float = Field(..., gt=0)
    complexity: Literal["Small", "Medium", "Large"]
    project_type: Literal["Web", "Mobile", "E-commerce", "AI"] = "Web"
    team_size: int = Field(default=2, ge=1)


@router.post("/cost/train")
def train_cost_endpoint() -> dict:
    return train_cost_model()


@router.post("/estimate-cost")
def estimate_cost_endpoint(payload: CostEstimateRequest) -> dict:
    cost_result = predict_project_cost(
        effort_hours=payload.effort_hours,
        complexity=payload.complexity,
        project_type=payload.project_type,
        team_size=payload.team_size,
    )
    return {
        "effort_hours": payload.effort_hours,
        "complexity": payload.complexity,
        "project_type": payload.project_type,
        **cost_result,
    }