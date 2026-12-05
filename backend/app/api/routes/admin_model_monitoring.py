from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.user import User
from app.schemas.model_monitoring import (
    MonitoredModelsResponse,
    MonitoringSummaryResponse,
    TrainingRunsResponse,
    VersionComparisonResponse,
)
from app.services.model_monitoring_service import (
    get_monitored_models,
    get_monitoring_summary,
    get_training_runs,
    get_version_comparison,
)
from app.services.model_training_service import (
    DEFAULT_TEST_SIZE,
    run_effort_model_training,
    save_failed_training_run_to_db,
    save_training_run_to_db,
)

router = APIRouter(
    prefix="/api/admin/models/monitoring",
    tags=["Admin Model Monitoring"],
)


@router.get("/summary", response_model=MonitoringSummaryResponse)
def read_monitoring_summary(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return get_monitoring_summary(db)


@router.get("/models", response_model=MonitoredModelsResponse)
def read_monitored_models(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return get_monitored_models(db)


@router.get("/training-runs", response_model=TrainingRunsResponse)
def read_training_runs(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return get_training_runs(db)


@router.get("/versions/compare", response_model=VersionComparisonResponse)
def read_version_comparison(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return get_version_comparison(db)


@router.post("/train", status_code=status.HTTP_201_CREATED)
def trigger_model_training(
    test_size: float = Query(
        default=DEFAULT_TEST_SIZE,
        ge=0.05,
        le=0.40,
        description="Fraction of projects held out for testing (default 0.20 = 80/20 split).",
    ),
    save_artifact: bool = Query(
        default=True,
        description="Save candidate .joblib artifact in backend/models without touching effort_baseline.joblib.",
    ),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        result = run_effort_model_training(
            test_size=test_size,
            save_artifact=save_artifact,
        )
        saved_run = save_training_run_to_db(db=db, training_result=result)
    except ValueError as exc:
        save_failed_training_run_to_db(db=db, error_message=str(exc))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        save_failed_training_run_to_db(db=db, error_message=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Model training failed: {exc}",
        ) from exc

    return {
        "message": "Training run completed and saved to model_training_runs.",
        "training_run_id": saved_run.id,
        "status": saved_run.status,
        "metrics": {
            "mae_hours": saved_run.mae_hours,
            "rmse_hours": saved_run.rmse_hours,
            "r2": saved_run.r2,
            "baseline_mae_hours": saved_run.baseline_mae_hours,
        },
        "split": {
            "dataset_rows": saved_run.dataset_rows,
            "training_rows": saved_run.training_rows,
            "testing_rows": saved_run.testing_rows,
            "training_projects": saved_run.training_projects,
            "testing_projects": saved_run.testing_projects,
        },
        "artifact_path": result.get("artifact_path"),
    }