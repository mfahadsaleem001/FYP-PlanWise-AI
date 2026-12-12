from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.services.prediction_logging_service import predict_and_log_effort

router = APIRouter(
    prefix="/api/admin/models/monitoring",
    tags=["Admin Model Monitoring"],
)


class PredictLogRequest(BaseModel):
    input_text: str = Field(..., min_length=1)
    model_id: str = Field(default="effort_baseline", min_length=1)
    version: str | None = Field(default=None)
    project_id: int | None = Field(default=None, ge=1)


class PredictLogResponse(BaseModel):
    id: int
    model_id: str
    model_version: str
    predicted_hours: float
    task_scope: str | None = None
    scope_thresholds_hours: dict[str, float] | None = None
    project_id: int | None = None
    requested_by_user_id: int | None = None
    created_at: str


@router.post(
    "/predict-log",
    response_model=PredictLogResponse,
    status_code=status.HTTP_201_CREATED,
)
def predict_and_log(
    payload: PredictLogRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
):
    cleaned_text = payload.input_text.strip()
    if not cleaned_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Text empty ya whitespace-only nahi ho sakta.",
        )

    try:
        return predict_and_log_effort(
            db=db,
            input_text=cleaned_text,
            model_id=payload.model_id.strip(),
            version=payload.version.strip() if payload.version else None,
            project_id=payload.project_id,
            requested_by_user_id=getattr(current_user, "id", None),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Prediction logging failed: {exc}",
        )