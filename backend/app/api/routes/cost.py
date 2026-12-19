import time
from decimal import Decimal
from typing import Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.cost_model import predict_project_cost, train_cost_model
from app.database.connection import get_db
from app.models.model_inference_log import ModelInferenceLog
from app.models.user import User

router = APIRouter(prefix="/api", tags=["Cost Estimation"])


class CostEstimateRequest(BaseModel):
    effort_hours: float = Field(..., gt=0)
    complexity: Literal["Small", "Medium", "Large"]
    project_type: Literal["Web", "Mobile", "E-commerce", "AI"] = "Web"
    team_size: int = Field(default=2, ge=1)
    project_id: Optional[int] = Field(default=None, ge=1)


def _record_cost_inference_log(
    db: Session,
    user_id: int,
    project_id: int,
    cost_result: dict,
    latency_ms: float,
    had_error: bool = False,
) -> None:
    """
    Records Cost Estimation Model (#5) inference into model_inference_logs
    using a savepoint so logging failures never disturb the user's response.
    """
    total_cost = cost_result.get("estimated_total_cost")
    if total_cost is None:
        total_cost = cost_result.get("total_cost", 0)

    currency = cost_result.get("currency", "PKR")
    summary = f"{currency} {total_cost}"[:120]

    confidence_raw = cost_result.get("confidence")
    confidence_val = None
    if confidence_raw is not None:
        try:
            confidence_val = Decimal(
                str(str(confidence_raw).replace("%", "").strip())
            )
        except Exception:
            confidence_val = None

    log_entry = ModelInferenceLog(
        model_id=5,
        model_version="v1.0.0",
        project_id=int(project_id or 0),
        user_id=int(user_id),
        prediction_summary=summary,
        confidence_pct=confidence_val,
        latency_ms=Decimal(str(round(max(latency_ms, 0.1), 2))),
        had_error=had_error,
    )
    try:
        with db.begin_nested():
            db.add(log_entry)
            db.flush()
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass


@router.post("/cost/train")
def train_cost_endpoint(
    current_admin: User = Depends(require_admin),
) -> dict:
    return train_cost_model()


@router.post("/estimate-cost")
def estimate_cost_endpoint(
    payload: CostEstimateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    start_ts = time.perf_counter()
    had_error = False
    cost_result: dict = {}

    try:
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
    except Exception:
        had_error = True
        raise
    finally:
        elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
        _record_cost_inference_log(
            db=db,
            user_id=current_user.id,
            project_id=payload.project_id or 0,
            cost_result=cost_result,
            latency_ms=elapsed_ms,
            had_error=had_error,
        )