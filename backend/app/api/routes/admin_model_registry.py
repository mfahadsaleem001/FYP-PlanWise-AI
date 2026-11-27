from pathlib import Path
import joblib
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.registered_model import RegisteredModel
from app.models.user import User
from app.schemas.model_registry import ModelStatusUpdate

router = APIRouter(
    prefix="/api/admin/models",
    tags=["Admin Model Registry"],
)

MODEL_PATH = (
    Path(__file__).resolve().parents[3]
    / "models"
    / "effort_baseline.joblib"
)


@router.post("/registry")
def register_model(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not MODEL_PATH.exists():
        raise HTTPException(
            status_code=503,
            detail="Trained model artifact was not found.",
        )

    try:
        artifact = joblib.load(MODEL_PATH)
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to load the trained model artifact.",
        )

    model_id = "effort_baseline"

    existing_model = (
        db.query(RegisteredModel)
        .filter(RegisteredModel.model_id == model_id)
        .first()
    )

    if existing_model:
        raise HTTPException(
            status_code=409,
            detail="Model is already registered.",
        )

    registered_model = RegisteredModel(
        model_id=model_id,
        model_name="Project Effort Estimation",
        model_type=artifact.get("model_type"),
        version="1.0.0",
        artifact_path=str(MODEL_PATH),
        target_unit=artifact.get("target_unit"),
        status="available",
    )

    try:
        db.add(registered_model)
        db.commit()
        db.refresh(registered_model)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to register the model.",
        )

    return {
        "message": "Model registered successfully.",
        "model": {
            "id": registered_model.id,
            "model_id": registered_model.model_id,
            "model_name": registered_model.model_name,
            "model_type": registered_model.model_type,
            "version": registered_model.version,
            "artifact_path": registered_model.artifact_path,
            "target_unit": registered_model.target_unit,
            "status": registered_model.status,
            "registered_at": (
                registered_model.registered_at.isoformat()
                if registered_model.registered_at
                else None
            ),
        },
    }


@router.get("/registry")
def get_registered_models(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    models = (
        db.query(RegisteredModel)
        .order_by(RegisteredModel.registered_at.desc())
        .all()
    )

    return {
        "total_models": len(models),
        "items": [
            {
                "id": model.id,
                "model_id": model.model_id,
                "model_name": model.model_name,
                "model_type": model.model_type,
                "version": model.version,
                "artifact_path": model.artifact_path,
                "target_unit": model.target_unit,
                "status": model.status,
                "registered_at": (
                    model.registered_at.isoformat()
                    if model.registered_at
                    else None
                ),
            }
            for model in models
        ],
    }
    
@router.get("/registry/{model_id}")
def get_registered_model_details(
    model_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model = (
        db.query(RegisteredModel)
        .filter(RegisteredModel.model_id == model_id)
        .first()
    )

    if not model:
        raise HTTPException(
            status_code=404,
            detail="Registered model not found.",
        )

    return {
        "id": model.id,
        "model_id": model.model_id,
        "model_name": model.model_name,
        "model_type": model.model_type,
        "version": model.version,
        "artifact_path": model.artifact_path,
        "target_unit": model.target_unit,
        "status": model.status,
        "registered_at": (
            model.registered_at.isoformat()
            if model.registered_at
            else None
        ),
    }
    
@router.patch("/registry/{model_id}/status")
def update_registered_model_status(
    model_id: str,
    status_data: ModelStatusUpdate,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model = (
        db.query(RegisteredModel)
        .filter(RegisteredModel.model_id == model_id)
        .first()
    )

    if not model:
        raise HTTPException(
            status_code=404,
            detail="Registered model not found.",
        )

    model.status = status_data.status

    try:
        db.commit()
        db.refresh(model)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to update model status.",
        )

    return {
        "message": "Model status updated successfully.",
        "model_id": model.model_id,
        "model_name": model.model_name,
        "status": model.status,
    }
    
@router.get("/registry/{model_id}/validate")
def validate_registered_model(
    model_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model = (
        db.query(RegisteredModel)
        .filter(RegisteredModel.model_id == model_id)
        .first()
    )

    if not model:
        raise HTTPException(
            status_code=404,
            detail="Registered model not found.",
        )

    artifact_path = Path(model.artifact_path)

    if not artifact_path.is_file():
        return {
            "model_id": model.model_id,
            "is_valid": False,
            "message": "Model artifact file was not found.",
        }

    try:
        artifact = joblib.load(artifact_path)
    except Exception:
        return {
            "model_id": model.model_id,
            "is_valid": False,
            "message": "Model artifact could not be loaded.",
        }

    model_type_matches = (
        artifact.get("model_type") == model.model_type
    )

    target_unit_matches = (
        artifact.get("target_unit") == model.target_unit
    )

    is_valid = (
        model_type_matches
        and target_unit_matches
    )

    return {
        "model_id": model.model_id,
        "model_name": model.model_name,
        "is_valid": is_valid,
        "checks": {
            "artifact_exists": True,
            "artifact_loadable": True,
            "model_type_matches": model_type_matches,
            "target_unit_matches": target_unit_matches,
        },
    }