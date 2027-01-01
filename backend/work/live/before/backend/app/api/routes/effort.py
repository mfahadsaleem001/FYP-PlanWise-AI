from app.services.estimate_planning import schedule
from app.services.training_guard import schedule_training
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session
import time
from decimal import Decimal
from app.models.model_inference_log import ModelInferenceLog

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import SessionLocal, get_db
from app.models.model_training_run import ModelTrainingRun
from app.models.user import User
from app.services.activity_log_service import create_activity_log
from app.services.ml_models_service import _load_artifact, estimate_tasks
from app.services.model_training_service import (
    DEFAULT_TEST_SIZE,
    complete_training_run,
    create_training_run,
    fail_training_run,
    run_effort_model_training,
)

router = APIRouter(prefix="/api", tags=["Effort & Scope ML"])


class EffortEstimateRequest(BaseModel):
    work_items: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_items(self):
        items = [item.strip() for item in self.work_items]
        if any(not item or len(item)>500 for item in items):
            raise ValueError("Use a description of 1 to 500 characters per task.")
        if items and self.tasks is not None and self.tasks != len(items):
            raise ValueError("Task count must match the work breakdown.")
        self.work_items = items
        return self

    tasks: int | None = Field(default=None, ge=1, le=10000)
    utilization_pct: float = Field(default=100, ge=1, le=100)
    reserve_pct: float = Field(default=0, ge=0, le=100)
    description: str = Field(..., min_length=1)
    features_count: int = Field(default=1, ge=1, le=1000)
    team_size: int = Field(default=1, ge=1, le=100)
    available_days: int | None = Field(default=None, ge=1, le=3650)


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
    t0 = time.perf_counter()
    cleaned = payload.description.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Project description empty nahi ho sakti.",
        )

    try:
        result = estimate_tasks(cleaned, payload.features_count, payload.work_items)
    except RuntimeError as exc:
        raise HTTPException(503, "Effort prediction unavailable.") from exc
    result.update(schedule(result["raw_hours"], payload.features_count, payload.team_size, payload.available_days, tasks=payload.tasks, utilization_pct=payload.utilization_pct, reserve_pct=payload.reserve_pct, task_estimates=result.get("task_estimates")))
    result["unit"] = "project_hours"

    _record_activity_safe(
        db=db,
        user_id=current_user.id,
        action="estimate_generated",
        category="project",
        description=(
            f"Effort estimate generated ({payload.features_count} features)."
        ),
    )

    try:
        elapsed_ms = Decimal(str(round(max((time.perf_counter() - t0) * 1000.0, 0.1), 2)))
        uid = int(getattr(current_user, "id", 0) or 0)
        pid = int(getattr(payload, "project_id", 0) or 0)
        est_h = result.get("model_1_baseline_hours") if isinstance(result, dict) else None
        sem_h = result.get("model_2_semantic_hours") if isinstance(result, dict) else None
        scope = result.get("model_3_scope_tier") if isinstance(result, dict) else None
        entries = [
            ModelInferenceLog(
                model_id=1,
                model_version="v1.0.0",
                project_id=pid,
                user_id=uid,
                prediction_summary=f"baseline_effort={est_h}h",
                confidence_pct=None,
                latency_ms=elapsed_ms,
                had_error=False,
            ),
            ModelInferenceLog(
                model_id=2,
                model_version="v2-minilm-ridge",
                project_id=pid,
                user_id=uid,
                prediction_summary=f"semantic_effort={sem_h}h",
                confidence_pct=None,
                latency_ms=elapsed_ms,
                had_error=False,
            ),
            ModelInferenceLog(
                model_id=3,
                model_version="v1-minilm-logreg",
                project_id=pid,
                user_id=uid,
                prediction_summary=f"scope={scope}",
                confidence_pct=None,
                latency_ms=elapsed_ms,
                had_error=False,
            ),
        ]
        with db.begin_nested():
            db.add_all(entries)
            db.flush()
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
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
        schedule_training(background_tasks,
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
