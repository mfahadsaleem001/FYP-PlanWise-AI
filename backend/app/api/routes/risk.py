import time
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.model_inference_log import ModelInferenceLog
from app.models.user import User
from app.risk_model import predict_risk, train_risk_model

router = APIRouter(prefix="/api", tags=["Risk Assessment"])


class RiskRequest(BaseModel):
    complexity: str = Field(default="Medium")
    features_count: int = Field(default=20, ge=1, le=500)
    tech_type: str = Field(default="Web")
    deadline_days: float = Field(default=30, gt=0)
    estimated_days: float = Field(default=30, gt=0)
    description: str = Field(default="")
    project_id: Optional[int] = Field(default=None, ge=1)


def _record_risk_api_log(
    db: Session,
    user_id: int,
    project_id: int,
    risk_result: dict,
    latency_ms: float,
    had_error: bool = False,
) -> None:
    """
    Records Risk Classification Model (#4) inference into model_inference_logs
    using a savepoint so logging failures never disturb the user's response.
    """
    confidence_raw = risk_result.get("confidence")
    confidence_val = None
    if confidence_raw is not None:
        try:
            confidence_val = Decimal(
                str(str(confidence_raw).replace("%", "").strip())
            )
        except Exception:
            confidence_val = None

    summary = (
        f"Risk: {risk_result.get('risk_level', 'Unknown')} "
        f"({risk_result.get('risk_score', 0)}/100)"
    )[:120]

    log_entry = ModelInferenceLog(
        model_id=4,
        model_version="v0.8.5",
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


@router.post("/calculate-risk")
def calculate_risk_endpoint(
    body: RiskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    payload = body.model_dump(exclude={"project_id"})
    start_ts = time.perf_counter()
    had_error = False
    risk_result: dict = {}

    try:
        risk_result = predict_risk(payload)
        return risk_result
    except Exception:
        had_error = True
        raise
    finally:
        elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
        _record_risk_api_log(
            db=db,
            user_id=current_user.id,
            project_id=body.project_id or 0,
            risk_result=risk_result,
            latency_ms=elapsed_ms,
            had_error=had_error,
        )


@router.post("/risk/train")
def train_risk_endpoint(
    test_size: float = Query(default=0.2, ge=0.05, le=0.40),
    current_admin: User = Depends(require_admin),
):
    return train_risk_model(test_size=test_size)
