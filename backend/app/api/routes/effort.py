from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.dependencies import get_current_user, require_admin
from app.services.ml_models_service import _load_artifact, predict_effort_and_scope
from app.services.model_training_service import (
    DEFAULT_TEST_SIZE,
    run_effort_model_training,
)

router = APIRouter(prefix="/api", tags=["Effort & Scope ML"])


class EffortEstimateRequest(BaseModel):
    description: str = Field(..., min_length=1)
    features_count: int = Field(default=10, ge=1, le=500)


@router.post("/estimate-effort")
def estimate_effort(
    payload: EffortEstimateRequest,
    _=Depends(get_current_user),
):
    cleaned = payload.description.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Project description empty nahi ho sakti.",
        )
    return predict_effort_and_scope(
        text=cleaned,
        features_count=payload.features_count,
    )


@router.post("/effort/train", status_code=status.HTTP_200_OK)
def train_effort_model(
    test_size: float = Query(default=DEFAULT_TEST_SIZE, ge=0.05, le=0.40),
    _=Depends(require_admin),
):
    try:
        result = run_effort_model_training(test_size=test_size, save_artifact=True)
        _load_artifact.cache_clear()
        metrics = result.get("metrics") or result.get("unique_metrics") or {}
        r2_val = metrics.get("r2")
        return {
            "status": "trained",
            "model_id": 1,
            "accuracy": float(r2_val) if r2_val is not None else None,
            "metrics": metrics,
            "artifact_path": result.get("artifact_path"),
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Effort model training failed: {exc}",
        )
