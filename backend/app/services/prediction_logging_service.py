from datetime import datetime, timezone
from pathlib import Path
import re
from typing import Any

import joblib
import numpy as np
from sqlalchemy.orm import Session

from app.models.model_version import ModelVersion
from app.models.prediction_log import PredictionLog
from app.models.registered_model import RegisteredModel

MAX_INPUT_LENGTH = 20_000


def _normalize_input_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "").lower()).strip()
    return cleaned[:MAX_INPUT_LENGTH]


def _resolve_model_and_artifact(
    db: Session,
    model_id: str = "effort_baseline",
    version: str | None = None,
) -> tuple[str, str, Any]:
    registered = (
        db.query(RegisteredModel)
        .filter(RegisteredModel.model_id == model_id)
        .first()
    )
    if not registered:
        raise ValueError(f"Registered model '{model_id}' not found.")

    artifact_path_str = registered.artifact_path
    resolved_version = version or registered.version

    if version and version != registered.version:
        mv = (
            db.query(ModelVersion)
            .filter(
                ModelVersion.registered_model_id == registered.id,
                ModelVersion.version == version,
            )
            .order_by(ModelVersion.id.desc())
            .first()
        )
        if not mv:
            raise ValueError(
                f"Version '{version}' not found for model '{model_id}'."
            )
        artifact_path_str = mv.artifact_path
        resolved_version = mv.version

    artifact_path = Path(artifact_path_str)
    if not artifact_path.exists():
        raise FileNotFoundError(f"Model artifact not found at: {artifact_path}")

    bundle = joblib.load(artifact_path)
    estimator = bundle["model"] if isinstance(bundle, dict) and "model" in bundle else bundle
    return registered.model_id, resolved_version, estimator


def predict_and_log_effort(
    db: Session,
    input_text: str,
    model_id: str = "effort_baseline",
    version: str | None = None,
    project_id: int | None = None,
    requested_by_user_id: int | None = None,
) -> dict[str, Any]:
    normalized = _normalize_input_text(input_text)
    if not normalized:
        raise ValueError("input_text cannot be empty.")

    resolved_model_id, resolved_version, estimator = _resolve_model_and_artifact(
        db=db,
        model_id=model_id,
        version=version,
    )

    raw_pred = estimator.predict([normalized])
    predicted_hours = float(max(np.asarray(raw_pred, dtype=float)[0], 0.0))

    log_entry = PredictionLog(
        project_id=project_id,
        requested_by_user_id=requested_by_user_id,
        model_id=resolved_model_id,
        model_version=resolved_version,
        input_text=input_text.strip(),
        predicted_hours=predicted_hours,
        created_at=datetime.now(timezone.utc),
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)

    return {
        "id": log_entry.id,
        "model_id": log_entry.model_id,
        "model_version": log_entry.model_version,
        "predicted_hours": log_entry.predicted_hours,
        "project_id": log_entry.project_id,
        "requested_by_user_id": log_entry.requested_by_user_id,
        "created_at": log_entry.created_at.isoformat(),
    }