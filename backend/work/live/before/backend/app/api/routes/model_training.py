from app.services.training_guard import schedule_training
from pathlib import Path
import shutil
import tempfile
from uuid import uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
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
from app.database.connection import SessionLocal, get_db
from app.models.model_training_run import ModelTrainingRun
from app.models.user import User
from app.services.josse_model_training_service import (
    complete_josse_run,
    train_scope_classifier,
    train_semantic_effort,
)
from app.services.model_training_service import create_training_run

router = APIRouter(prefix="/api/models", tags=["Model Training"])

UPLOAD_DIR = Path(tempfile.gettempdir()) / "planwise_model_uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MODEL_META = {
    2: {
        "model_name": "semantic_effort_minilm_ridge",
        "model_type": "MiniLM + Ridge Regression",
        "allowed_exts": {".csv", ".sqlite", ".db"},
    },
    3: {
        "model_name": "task_scope_minilm_logreg",
        "model_type": "MiniLM + Logistic Regression",
        "allowed_exts": {".csv"},
    },
}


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


def _run_josse_training(
    run_id: int,
    model_id: int,
    test_size: float,
    uploaded_path: str | None = None,
    uploaded_filename: str | None = None,
) -> None:
    db = SessionLocal()
    try:
        run = db.get(ModelTrainingRun, run_id)
        if run is None:
            return
        run.status = "running"
        if uploaded_filename:
            run.dataset_source = uploaded_filename
        db.commit()

        result = (
            train_semantic_effort(
                test_size,
                dataset_path=uploaded_path,
                original_filename=uploaded_filename,
            )
            if model_id == 2
            else train_scope_classifier(
                test_size,
                dataset_path=uploaded_path,
                original_filename=uploaded_filename,
            )
        )
        if uploaded_filename and isinstance(result, dict):
            result.setdefault("dataset_source", uploaded_filename)

        complete_josse_run(db, run_id, result)
        from app.services.ml_models_service import _load_artifact

        _load_artifact.cache_clear()
    except Exception as exc:
        db.rollback()
        run = db.get(ModelTrainingRun, run_id)
        if run is not None:
            run.status = "failed"
            run.error_message = f"{type(exc).__name__}: {exc}"[:2000]
            db.commit()
    finally:
        db.close()
        if uploaded_path:
            Path(uploaded_path).unlink(missing_ok=True)


@router.post("/{model_id}/train", status_code=status.HTTP_202_ACCEPTED)
def request_model_training(
    model_id: int,
    background_tasks: BackgroundTasks,
    test_size: float = Query(default=0.2, ge=0.05, le=0.40),
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    meta = MODEL_META.get(model_id)
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model {model_id} has no training route. Use the registered model training endpoint.",
        )
    try:
        run = create_training_run(db, meta["model_name"], meta["model_type"])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not create a training run: {exc}") from exc

    schedule_training(background_tasks, _run_josse_training, run.id, model_id, test_size)
    return {
        "status": run.status,
        "training_run_id": run.id,
        "model_id": model_id,
        "test_size": test_size,
        "message": "Training queued using the local JOSSE SQLite dataset and a project-grouped evaluation split.",
        "quality_status": "queued",
    }


@router.post("/{model_id}/train-upload", status_code=status.HTTP_202_ACCEPTED)
def request_model_training_with_upload(
    model_id: int,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    test_size: float = Form(default=0.2),
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    meta = MODEL_META.get(model_id)
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model {model_id} has no upload training route.",
        )
    if not (0.05 <= test_size <= 0.40):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="test_size 0.05 aur 0.40 ke darmiyan hona chahiye.",
        )

    saved_path = _save_upload_file(file, meta["allowed_exts"])
    try:
        run = create_training_run(db, meta["model_name"], meta["model_type"])
        run.dataset_source = file.filename
        db.commit()
    except Exception as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Could not create a training run: {exc}") from exc

    schedule_training(background_tasks,
        _run_josse_training,
        run.id,
        model_id,
        test_size,
        str(saved_path),
        file.filename,
    )
    return {
        "status": run.status,
        "training_run_id": run.id,
        "model_id": model_id,
        "test_size": test_size,
        "dataset_source": file.filename,
        "message": f"Uploaded '{file.filename}' aur model {model_id} training queue ho gayi.",
        "quality_status": "queued",
    }


@router.get("/{model_id}/train/{run_id}")
def read_model_training_status(
    model_id: int,
    run_id: int,
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    run = db.get(ModelTrainingRun, run_id)
    meta = MODEL_META.get(model_id)
    if run is None or meta is None or run.model_name != meta["model_name"]:
        raise HTTPException(status_code=404, detail="Training run not found for this model.")
    metrics = {
        "mae_hours": run.mae_hours,
        "rmse_hours": run.rmse_hours,
        "r2": run.r2,
        "accuracy_pct": run.accuracy_pct,
        "macro_f1": run.macro_f1,
    }
    accuracy = f"{run.accuracy_pct:.3f}%" if run.accuracy_pct is not None else run.r2
    return {
        "status": run.status,
        "training_run_id": run.id,
        "model_id": model_id,
        "accuracy": accuracy,
        "metrics": metrics,
        "dataset_source": run.dataset_source,
        "artifact_path": run.artifact_path,
        "error": run.error_message,
        "trained_at": run.trained_at.isoformat() if run.trained_at else None,
        "quality_status": (
            "completed_low_r2"
            if run.status == "completed" and run.r2 is not None and run.r2 < 0
            else run.status
        ),
    }
