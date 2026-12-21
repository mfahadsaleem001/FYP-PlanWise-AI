from pathlib import Path
import shutil
import tempfile
from typing import Any, Callable, Optional
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.services.prediction_logging_service import predict_and_log_effort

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


def _save_upload_temp(upload: UploadFile, allowed_exts: set[str]) -> Path:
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


def _run_upload_training(
    *,
    model_id: int,
    file: UploadFile,
    allowed_exts: set[str],
    trainer_fn: Callable[[Path, float], dict[str, Any]],
    test_size: float = 0.2,
) -> dict[str, Any]:
    if not (0.05 <= test_size <= 0.5):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="test_size 0.05 aur 0.5 ke darmiyan hona chahiye.",
        )

    saved_path = _save_upload_temp(file, allowed_exts)
    try:
        result = trainer_fn(saved_path, test_size)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except NotImplementedError as exc:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Training failed: {exc}",
        ) from exc
    finally:
        saved_path.unlink(missing_ok=True)

    return {
        "status": result.get("status", "completed"),
        "model_id": model_id,
        "dataset_source": result.get("dataset_source") or file.filename,
        "artifact_path": result.get("artifact_path"),
        "last_trained": result.get("last_trained"),
        "metrics": result.get("metrics", {}),
        "accuracy_pct": result.get("accuracy_pct"),
        "r2": result.get("r2"),
        "macro_f1": result.get("macro_f1"),
    }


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


@upload_router.post("/effort/train-upload")
def train_effort_upload(
    file: UploadFile = File(...),
    test_size: float = Form(0.2),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
) -> dict[str, Any]:
    def _trainer(path: Path, split: float) -> dict[str, Any]:
        # Apne actual effort training function ko yahan connect karein
        raise NotImplementedError(
            "Effort upload trainer abhi connect nahi hua."
        )

    return _run_upload_training(
        model_id=1,
        file=file,
        allowed_exts={".csv", ".sqlite", ".db"},
        trainer_fn=_trainer,
        test_size=test_size,
    )


@upload_router.post("/models/2/train-upload")
def train_model_2_upload(
    file: UploadFile = File(...),
    test_size: float = Form(0.2),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
) -> dict[str, Any]:
    def _trainer(path: Path, split: float) -> dict[str, Any]:
        # Apne MiniLM + Ridge training function ko yahan connect karein
        raise NotImplementedError(
            "Semantic Effort (MiniLM) upload trainer abhi connect nahi hua."
        )

    return _run_upload_training(
        model_id=2,
        file=file,
        allowed_exts={".csv", ".sqlite", ".db"},
        trainer_fn=_trainer,
        test_size=test_size,
    )


@upload_router.post("/models/3/train-upload")
def train_model_3_upload(
    file: UploadFile = File(...),
    test_size: float = Form(0.2),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
) -> dict[str, Any]:
    def _trainer(path: Path, split: float) -> dict[str, Any]:
        # Apne complexity/scope classifier trainer ko yahan connect karein
        raise NotImplementedError(
            "Complexity Classification upload trainer abhi connect nahi hua."
        )

    return _run_upload_training(
        model_id=3,
        file=file,
        allowed_exts={".csv"},
        trainer_fn=_trainer,
        test_size=test_size,
    )


@upload_router.post("/risk/train-upload")
def train_risk_upload(
    file: UploadFile = File(...),
    test_size: float = Form(0.2),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
) -> dict[str, Any]:
    def _trainer(path: Path, split: float) -> dict[str, Any]:
        # Apne risk training function ko yahan connect karein
        raise NotImplementedError(
            "Risk Classification upload trainer abhi connect nahi hua."
        )

    return _run_upload_training(
        model_id=4,
        file=file,
        allowed_exts={".csv"},
        trainer_fn=_trainer,
        test_size=test_size,
    )


@upload_router.post("/cost/train-upload")
def train_cost_upload(
    file: UploadFile = File(...),
    test_size: Optional[float] = Form(0.2),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _=Depends(require_admin),
) -> dict[str, Any]:
    def _trainer(path: Path, split: float) -> dict[str, Any]:
        # Apne cost training function ko yahan connect karein
        raise NotImplementedError(
            "Cost Estimation upload trainer abhi connect nahi hua."
        )

    return _run_upload_training(
        model_id=5,
        file=file,
        allowed_exts={".csv"},
        trainer_fn=_trainer,
        test_size=test_size or 0.2,
    )