from fastapi import APIRouter
from pydantic import BaseModel, Field
from app.risk_model import predict_risk, train_risk_model

router = APIRouter(prefix="/api", tags=["Risk Assessment"])


class RiskRequest(BaseModel):
    complexity: str = Field(default="Medium")
    features_count: int = Field(default=20, ge=1, le=500)
    tech_type: str = Field(default="Web")
    deadline_days: float = Field(default=30, gt=0)
    estimated_days: float = Field(default=30, gt=0)
    description: str = Field(default="")


@router.post("/calculate-risk")
def calculate_risk_endpoint(body: RiskRequest):
    return predict_risk(body.model_dump())


@router.post("/risk/train")
def train_risk_endpoint(samples: int = 1200):
    return train_risk_model(n_samples=samples)