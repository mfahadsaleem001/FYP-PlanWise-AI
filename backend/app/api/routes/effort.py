from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import SessionLocal, get_db
from app.models.model_training_run import ModelTrainingRun
from app.models.user import User
from app.services.activity_log_service import create_activity_log
from app.services.ml_models_service import _load_artifact, predict_effort_and_scope
from app.services.model_training_service import (
    DEFAULT_TEST_SIZE,
    complete_training_run,
    create_training_run,
    fail_training_run,
    run_effort_model_training,
)

router = APIRouter(prefix="/api", tags=["Effort & Scope ML"])


class EffortEstimateRequest(BaseModel):
    description: str = Field(..., min_length=1)
    features_count: int = Field(default=10, ge=1, le=500)


def _record_activity_safe(
    db: Session,
    *,
    user_id: int | None,
    action: str,
    description: str,
    category: str,
) -> None:
    if user_id is None:
        return
    try:
        create_activity_log(
            db=db,
            user_id=user_id,
            action=action,
            category=category,
            description=description,
        )
    except Exception:
        db.rollback()


@router.post("/estimate-effort")
def estimate_effort(
    payload: EffortEstimateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cleaned = payload.description.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Project description empty nahi ho sakti.",
        )

    result = predict_effort_and_scope(
        text=cleaned,
        features_count=payload.features_count,
    )

    _record_activity_safe(
        db=db,
        user_id=current_user.id,
        action="estimate_generated",
        category="project",
        description=(
            f"Effort estimate generated ({payload.features_count} features)."
        ),
    )

    return result


def _train_effort_background(
    run_id: int,
    test_size: float,
    triggered_by_user_id: int | None = None,
) -> None:
    db = SessionLocal()
    try:
        run = db.get(ModelTrainingRun, run_id)
        if run is None:
            return
        run.status = "running"
        db.commit()
        result = run_effort_model_training(test_size=test_size, save_artifact=True)
        complete_training_run(db, run_id, result)
        _load_artifact.cache_clear()

        actor_id = triggered_by_user_id or getattr(run, "triggered_by", None)
        _record_activity_safe(
            db=db,
            user_id=actor_id,
            action="report_generated",
            category="system",
            description=f"Effort model training run #{run_id} completed.",
        )
    except Exception as exc:
        db.rollback()
        fail_training_run(db, run_id, f"{type(exc).__name__}: {exc}")
        actor_id = triggered_by_user_id
        _record_activity_safe(
            db=db,
            user_id=actor_id,
            action="risk_detected",
            category="system",
            description=f"Effort model training run #{run_id} failed: {exc}",
        )
    finally:
        db.close()


@router.get("/effort/train/{run_id}")
def get_effort_training_status(
    run_id: int,
    _=Depends(require_admin),
    db: Session = Depends(get_db),
):
    run = db.get(ModelTrainingRun, run_id)
    if run is None or run.model_name != "word_char_ridge":
        raise HTTPException(status_code=404, detail="Effort training run not found.")
    metrics = {
        "mae_hours": run.mae_hours,
        "rmse_hours": run.rmse_hours,
        "r2": run.r2,
        "baseline_mae_hours": run.baseline_mae_hours,
    }
    return {
        "status": run.status,
        "training_run_id": run.id,
        "model_id": 1,
        "accuracy": run.r2,
        "metrics": metrics,
        "artifact_path": None,
        "error": run.error_message,
    }


@router.post("/effort/train", status_code=status.HTTP_202_ACCEPTED)
def train_effort_model(
    background_tasks: BackgroundTasks,
    test_size: float = Query(default=DEFAULT_TEST_SIZE, ge=0.05, le=0.40),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        run = create_training_run(db, "word_char_ridge", "effort")
        background_tasks.add_task(
            _train_effort_background,
            run.id,
            test_size,
            current_admin.id,
        )
        _record_activity_safe(
            db=db,
            user_id=current_admin.id,
            action="model_training_queued",
            category="system",
            description=f"Effort model training run #{run.id} queued.",
        )
        return {
            "status": "queued",
            "training_run_id": run.id,
            "model_id": 1,
            "accuracy": None,
            "metrics": {},
            "artifact_path": None,
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Effort model training could not be queued: {exc}",
        ) from exc