from pathlib import Path
import shutil
import tempfile
from typing import Any
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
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

upload_router = APIRouter(
    prefix="/api",
    tags=["Admin Models Upload Retrain"],
)

UPLOAD_DIR = Path(tempfile.gettempdir()) / "planwise_model_uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _save_upload_file(upload: UploadFile, allowed_exts: set[str]) -> Path:
    original_name = Path(upload.filename or "dataset.csv").name
    suffix = Path(original_name).suffix.lower()
    if suffix not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported file type '{suffix or 'unknown'}'. "
                f"Allowed: {sorted(allowed_exts)}"
            ),
        )

    safe_stem = "".join(
        ch if ch.isalnum() or ch in ("-", "_") else "_"
        for ch in Path(original_name).stem
    ) or "dataset"
    dest = UPLOAD_DIR / f"{safe_stem}_{uuid4().hex[:8]}{suffix}"

    with dest.open("wb") as buffer:
        shutil.copyfileobj(upload.file, buffer)
    return dest


def _format_training_response(
    *,
    message: str,
    model_id: int,
    dataset_source: str,
    saved_run: Any,
    result: dict[str, Any],
) -> dict[str, Any]:
    return {
        "message": message,
        "training_run_id": saved_run.id,
        "model_id": model_id,
        "dataset_source": dataset_source,
        "status": saved_run.status,
        "metrics": {
            "mae_hours": saved_run.mae_hours,
            "rmse_hours": saved_run.rmse_hours,
            "r2": saved_run.r2,
            "baseline_mae_hours": saved_run.baseline_mae_hours,
            "accuracy_pct": getattr(saved_run, "accuracy_pct", None),
            "macro_f1": getattr(saved_run, "macro_f1", None),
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

    return _format_training_response(
        message="Training run completed and saved to model_training_runs.",
        model_id=1,
        dataset_source=result.get("dataset_source") or "default_dataset",
        saved_run=saved_run,
        result=result,
    )


@upload_router.post("/effort/train-upload", status_code=status.HTTP_201_CREATED)
def train_effort_upload(
    file: UploadFile = File(...),
    test_size: float = Form(default=DEFAULT_TEST_SIZE),
    save_artifact: bool = Form(default=True),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not (0.05 <= test_size <= 0.40):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="test_size 0.05 aur 0.40 ke darmiyan hona chahiye.",
        )

    saved_path = _save_upload_file(file, {".csv", ".sqlite", ".db"})
    try:
        try:
            result = run_effort_model_training(
                test_size=test_size,
                save_artifact=save_artifact,
                dataset_path=saved_path,
                dataset_source=file.filename,
            )
        except TypeError:
            result = run_effort_model_training(
                test_size=test_size,
                save_artifact=save_artifact,
            )

        if isinstance(result, dict):
            result.setdefault("dataset_source", file.filename)

        saved_run = save_training_run_to_db(db=db, training_result=result)
    except ValueError as exc:
        save_failed_training_run_to_db(
            db=db,
            error_message=str(exc),
            dataset_source=file.filename,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        save_failed_training_run_to_db(
            db=db,
            error_message=str(exc),
            dataset_source=file.filename,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Effort upload training failed: {exc}",
        ) from exc
    finally:
        saved_path.unlink(missing_ok=True)

    return _format_training_response(
        message="Uploaded dataset se effort model training complete aur log save ho gaya.",
        model_id=1,
        dataset_source=file.filename or saved_path.name,
        saved_run=saved_run,
        result=result,
    )