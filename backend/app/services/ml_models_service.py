from functools import lru_cache
from pathlib import Path
from typing import Any
import joblib

BASE_DIR = Path(__file__).resolve().parents[2]
MODELS_DIR = BASE_DIR / "models"


def _resolve_effort_baseline_path() -> Path:
    candidates = sorted(
        list(MODELS_DIR.glob("effort_candidate_analyzed_*.joblib"))
        + list(MODELS_DIR.glob("effort_candidate_run_*.joblib")),
        reverse=True,
    )
    return candidates[0] if candidates else (MODELS_DIR / "effort_baseline.joblib")


@lru_cache(maxsize=4)
def _load_artifact(path_str: str, modified_ns: int | None = None) -> Any:
    path = Path(path_str)
    return joblib.load(path) if path.exists() else None


@lru_cache(maxsize=2)
def _load_embedder(embedder_name: str) -> Any:
    try:
        from sentence_transformers import SentenceTransformer

        return SentenceTransformer(embedder_name)
    except Exception:
        return None


def _extract_estimator(artifact: Any) -> Any:
    if artifact is None:
        return None
    if isinstance(artifact, dict):
        for key in ("model", "estimator", "regressor", "classifier"):
            if artifact.get(key) is not None:
                return artifact[key]
        return None
    return artifact


def _predict_with_minilm_artifact(artifact: Any, text: str) -> Any:
    estimator = _extract_estimator(artifact)
    if estimator is None:
        return None

    embedder_name = artifact.get("embedder_name") if isinstance(artifact, dict) else None
    if embedder_name:
        embedder = _load_embedder(str(embedder_name))
        if embedder is not None:
            try:
                embeddings = embedder.encode([text])
                return estimator.predict(embeddings)[0]
            except Exception:
                pass

    try:
        return estimator.predict([text])[0]
    except Exception:
        return None


def scope_from_hours(hours: float) -> str:
    if hours <= 5.0:
        return "Small"
    if hours <= 12.0:
        return "Medium"
    return "Large"


def predict_effort_and_scope(text: str, features_count: int = 10) -> dict[str, Any]:
    cleaned = (text or "").strip()
    words = max(len(cleaned.split()), 1)

    baseline_art = _load_artifact(str(_resolve_effort_baseline_path()))
    semantic_art = _load_artifact(str(MODELS_DIR / "semantic_effort_minilm_ridge.joblib"))
    # A background worker can atomically replace this file in another process.
    scope_path = MODELS_DIR / "task_scope_minilm_logreg.joblib"
    scope_version = scope_path.stat().st_mtime_ns if scope_path.is_file() else None
    scope_art = _load_artifact(str(scope_path), scope_version)

    baseline_est = _extract_estimator(baseline_art)
    baseline_hours = None
    if baseline_est is not None:
        try:
            baseline_hours = max(float(baseline_est.predict([cleaned])[0]), 0.5)
        except Exception:
            baseline_hours = None
    if baseline_hours is None:
        baseline_hours = round(max(2.0, min(80.0, words * 0.25 + features_count * 0.6)), 2)

    raw_semantic = _predict_with_minilm_artifact(semantic_art, cleaned)
    semantic_hours = None
    if raw_semantic is not None:
        try:
            semantic_hours = max(float(raw_semantic), 0.5)
        except Exception:
            semantic_hours = None

    raw_scope = _predict_with_minilm_artifact(scope_art, cleaned)
    scope_tier = str(raw_scope).strip() if raw_scope is not None else None

    effective_hours = semantic_hours if semantic_hours is not None else baseline_hours
    if not scope_tier:
        scope_tier = scope_from_hours(effective_hours)

    return {
        "model_1_baseline_hours": round(float(baseline_hours), 2),
        "model_2_semantic_hours": round(float(semantic_hours), 2) if semantic_hours is not None else None,
        "model_3_scope_tier": scope_tier,
        "estimated_hours": round(float(effective_hours), 2),
        "scope_thresholds_hours": {"small_max": 5.0, "medium_max": 12.0},
    }
