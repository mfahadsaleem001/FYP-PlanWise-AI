from datetime import datetime, timezone
from pathlib import Path
import re
from typing import Any

import joblib
import numpy as np
from sentence_transformers import SentenceTransformer
from sqlalchemy.orm import Session

from app.models.model_version import ModelVersion
from app.models.prediction_log import PredictionLog
from app.models.registered_model import RegisteredModel

MAX_INPUT_LENGTH = 20_000
SEMANTIC_MODEL_ID = "semantic_minilm_ridge"
SEMANTIC_ARTIFACT_PATH = Path("models/semantic_effort_minilm_ridge.joblib")

SCOPE_SMALL_MAX_HOURS = 5.0
SCOPE_MEDIUM_MAX_HOURS = 12.0

_EMBEDDER_CACHE: dict[str, SentenceTransformer] = {}
_SEMANTIC_BUNDLE_CACHE: dict[str, Any] | None = None


def scope_from_hours(hours: float) -> str:
    if hours <= SCOPE_SMALL_MAX_HOURS:
        return "small"
    if hours <= SCOPE_MEDIUM_MAX_HOURS:
        return "medium"
    return "large"


def _normalize_input_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    return cleaned[:MAX_INPUT_LENGTH]


def _get_embedder(model_name: str) -> SentenceTransformer:
    if model_name not in _EMBEDDER_CACHE:
        _EMBEDDER_CACHE[model_name] = SentenceTransformer(model_name)
    return _EMBEDDER_CACHE[model_name]


def _predict_semantic_minilm(normalized_text: str) -> tuple[str, float]:
    global _SEMANTIC_BUNDLE_CACHE

    if not SEMANTIC_ARTIFACT_PATH.exists():
        raise FileNotFoundError(
            f"Semantic artifact not found at: {SEMANTIC_ARTIFACT_PATH}"
        )

    if _SEMANTIC_BUNDLE_CACHE is None:
        _SEMANTIC_BUNDLE_CACHE = joblib.load(SEMANTIC_ARTIFACT_PATH)

    embedder_name = _SEMANTIC_BUNDLE_CACHE.get(
        "embedder_name", "all-MiniLM-L6-v2"
    )
    regressor = _SEMANTIC_BUNDLE_CACHE["regressor"]

    embedder = _get_embedder(embedder_name)
    emb = embedder.encode([normalized_text], show_progress_bar=False)
    pred_log = float(np.asarray(regressor.predict(emb), dtype=float)[0])
    predicted_hours = float(max(np.expm1(pred_log), 0.0))

    return f"{embedder_name}-ridge", predicted_hours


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
    estimator = (
        bundle["model"]
        if isinstance(bundle, dict) and "model" in bundle
        else bundle
    )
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

    if model_id == SEMANTIC_MODEL_ID:
        default_ver, predicted_hours = _predict_semantic_minilm(normalized)
        resolved_model_id = SEMANTIC_MODEL_ID
        resolved_version = version.strip() if version else default_ver
    else:
        resolved_model_id, resolved_version, estimator = _resolve_model_and_artifact(
            db=db,
            model_id=model_id,
            version=version,
        )
        raw_pred = estimator.predict([normalized])
        predicted_hours = float(max(np.asarray(raw_pred, dtype=float)[0], 0.0))

    task_scope = scope_from_hours(predicted_hours)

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
        "task_scope": task_scope,
        "scope_thresholds_hours": {
            "small_max": SCOPE_SMALL_MAX_HOURS,
            "medium_max": SCOPE_MEDIUM_MAX_HOURS,
        },
        "project_id": log_entry.project_id,
        "requested_by_user_id": log_entry.requested_by_user_id,
        "created_at": log_entry.created_at.isoformat(),
    }