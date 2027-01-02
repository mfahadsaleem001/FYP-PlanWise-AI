import json
import hashlib
import math
from pathlib import Path
from functools import lru_cache
import joblib
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.user import User

router = APIRouter(prefix="/api/admin/models", tags=["Admin Model Monitoring"])


@lru_cache(maxsize=4)
def classifier_metrics(path, modified):
    bundle = joblib.load(path)
    metrics = bundle.get("evaluation_metrics", bundle)
    accuracy = float(metrics["accuracy_pct"])
    if not math.isfinite(accuracy) or not 0 <= accuracy <= 100:
        raise ValueError("Invalid accuracy")
    return {"accuracy_pct": accuracy, "macro_f1": metrics.get("macro_f1"),
            "dataset_source":bundle.get("dataset_source"), "dataset_rows":bundle.get("dataset_rows")}


def active_classifiers():
    root = Path(__file__).resolve().parents[3]
    scores = {}
    for mid, path in [(3, root/"models/task_scope_minilm_logreg.joblib"),
                      (4, root/"app/artifacts/risk_full_pipeline.joblib")]:
        try:
            scores[mid] = dict(classifier_metrics(path, path.stat().st_mtime_ns),
                               evaluation_basis="generated_rule_labels" if mid == 4 else "held_out_scope")
        except (OSError, KeyError, ValueError, TypeError, EOFError):
            continue
    return scores


@lru_cache(maxsize=8)
def artifact_digest(path, modified_ns, size):
    with path.open("rb") as stream:
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def cost_validation(db):
    """Only score raw predictions saved before delivery for the active file."""
    from app.cost_model import ARTIFACT_PATH
    try:
        stat = ARTIFACT_PATH.stat()
        fingerprint = artifact_digest(ARTIFACT_PATH, stat.st_mtime_ns, stat.st_size)
    except OSError:
        return None
    row = db.execute(text("""
        WITH pairs AS (
          SELECT (result->'cost'->>'model_prediction_pkr')::numeric AS predicted,
                 (result->'delivery'->>'cost_pkr')::numeric AS actual
            FROM workspace_estimates
           WHERE result->'cost'->>'model_sha256' = :fingerprint
             AND (result->'cost'->>'model_weight')::numeric > 0
             AND result->'delivery'->>'revision' IS NOT NULL
             AND (result->'delivery'->>'cost_pkr')::numeric > 0
        )
        SELECT count(*) AS n,
               count(*) FILTER (WHERE predicted IS NULL OR predicted <= 0) AS invalid,
               avg(abs(predicted-actual)) AS mae,
               sqrt(avg(power(predicted-actual,2))) AS rmse,
               avg(CASE WHEN abs(predicted-actual)<=0.25*actual THEN 1 ELSE 0 END) AS within25,
               1 - sum(power(predicted-actual,2))/nullif(var_pop(actual)*count(*),0) AS r2
        FROM pairs
    """), {"fingerprint":fingerprint}).mappings().one()
    if not row["n"]:
        return None
    return {key: float(v) if v is not None else None for key,v in row.items()}


def regression_validation(db):
    from app.services.ml_models_service import _resolve_effort_baseline_path
    root = Path(__file__).resolve().parents[3]
    cost = cost_validation(db)
    scores = {5: cost} if cost else {}
    try:
        report = json.loads(Path(__file__).with_name("effort_holdout.json").read_text("utf8"))
    except (OSError, ValueError):
        return scores
    for mid, path in [(1, _resolve_effort_baseline_path()), (2, root/"models/semantic_effort_minilm_ridge.joblib")]:
        try:
            stat = path.stat()
            row = report[str(mid)]
            if artifact_digest(path, stat.st_mtime_ns, stat.st_size) == row["sha256"]:
                scores[mid] = {k: row[k] for k in ("n","within25","invalid","mae","rmse","r2")}
        except (OSError, KeyError, TypeError):
            continue
    return scores


@router.get("/monitoring")
def get_model_monitoring_summary(
    limit: int = Query(default=50, ge=1, le=200),
    model_id: Optional[int] = Query(default=None, ge=1),
    hours: Optional[int] = Query(default=None, ge=1, le=720),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    filters = []
    params: dict = {"limit": limit}

    if model_id is not None:
        filters.append("model_id = :model_id")
        params["model_id"] = model_id

    if hours is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
        filters.append("created_at >= :cutoff")
        params["cutoff"] = cutoff

    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    prefixed_filters = [
        f.replace("created_at", "mil.created_at").replace("model_id", "mil.model_id")
        for f in filters
    ]
    logs_where_clause = f"WHERE {' AND '.join(prefixed_filters)}" if prefixed_filters else ""

    agg_rows = db.execute(
        text(
            f"""
            SELECT
                model_id,
                COUNT(*) AS total_predictions,
                COUNT(*) FILTER (WHERE had_error IS FALSE) AS successful_predictions,
                COUNT(DISTINCT NULLIF(project_id, 0)) AS total_projects,
                COUNT(DISTINCT NULLIF(user_id, 0)) AS total_users,
                ROUND((AVG(confidence_pct) FILTER (WHERE model_id = 4 AND had_error IS FALSE))::numeric, 1) AS avg_confidence,
                ROUND(AVG(latency_ms)::numeric, 0) AS avg_latency_ms,
                ROUND(
                    (100.0 * SUM(CASE WHEN had_error THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0))::numeric,
                    1
                ) AS error_rate_pct,
                MAX(created_at) AS last_run_at
            FROM model_inference_logs
            {where_clause}
            GROUP BY model_id
            ORDER BY model_id
            """
        ),
        params,
    ).mappings().all()

    recent_logs = db.execute(
        text(
            f"""
            SELECT
                mil.id,
                mil.model_id,
                mil.model_version,
                mil.project_id,
                p.name AS project_name,
                mil.user_id,
                u.name AS user_name,
                mil.prediction_summary,
                mil.confidence_pct,
                mil.latency_ms,
                mil.had_error,
                mil.created_at
            FROM model_inference_logs mil
            LEFT JOIN projects p ON p.id = mil.project_id
            LEFT JOIN users u ON u.id = mil.user_id
            {logs_where_clause}
            ORDER BY mil.created_at DESC, mil.id DESC
            LIMIT :limit
            """
        ),
        params,
    ).mappings().all()

    training_runs = db.execute(
        text(
            """
            SELECT
                id,
                model_name,
                model_type,
                status,
                trained_at,
                error_message,
                dataset_rows,
                training_rows,
                testing_rows,
                mae_hours,
                rmse_hours,
                r2,
                baseline_mae_hours,
                accuracy_pct,
                macro_f1,
                dataset_source,
                artifact_path
            FROM model_training_runs
            ORDER BY trained_at DESC, id DESC
            LIMIT 50
            """
        )
    ).mappings().all()

    effort_run = next(
        (
            r for r in training_runs
            if r["model_name"] in {"word_char_ridge", "word_ridge_1", "word_ridge_10"}
            and r["status"] == "completed"
        ),
        None,
    )

    # --- per-model training run matcher ---
    def _pick_run_for_model(mid: int):
        for r in training_runs:
            if (r.get("status") or "").lower() != "completed":
                continue
            mname = (r.get("model_name") or "").lower()
            mtype = (r.get("model_type") or "").lower()
            if mid == 1 and (mname in {"word_char_ridge", "word_ridge_1", "word_ridge_10"} or "baseline" in mname or "tf-idf" in mtype):
                return r
            if mid == 2 and ("minilm" in mname and "ridge" in mname or "semantic" in mname):
                return r
            if mid == 3 and ("scope" in mname or "complexity" in mname or "logreg" in mname):
                return r
            if mid == 4 and ("risk" in mname or "risk" in mtype):
                return r
            if mid == 5 and ("cost" in mname or "cost_estimator" in mtype ):
                return r
        return None

    def _serialize_run(r):
        if not r:
            return None
        return {
            "run_id": r["id"],
            "model_name": r["model_name"],
            "model_type": r["model_type"],
            "mae_hours": float(r["mae_hours"]) if r["mae_hours"] is not None else None,
            "rmse_hours": float(r["rmse_hours"]) if r["rmse_hours"] is not None else None,
            "r2": float(r["r2"]) if r["r2"] is not None else None,
            "accuracy_pct": float(r["accuracy_pct"]) if r["accuracy_pct"] is not None else None,
            "macro_f1": float(r["macro_f1"]) if r["macro_f1"] is not None else None,
            "baseline_mae_hours": float(r["baseline_mae_hours"]) if r["baseline_mae_hours"] is not None else None,
            "error_message": r["error_message"],
            "trained_at": r["trained_at"].isoformat() if r["trained_at"] else None,
        }

    metrics_by_model = []
    seen_model_ids = set()

    for r in agg_rows:
        mid = int(r["model_id"])
        seen_model_ids.add(mid)
        item = {
            "model_id": mid,
            "total_predictions": int(r["total_predictions"] or 0),
            "total_projects": int(r["total_projects"] or 0),
            "total_users": int(r["total_users"] or 0),
            "avg_confidence": float(r["avg_confidence"]) if r["avg_confidence"] is not None else None,
            "avg_latency_ms": float(r["avg_latency_ms"]) if r["avg_latency_ms"] is not None else None,
            "successful_predictions": int(r["successful_predictions"]),
            "error_rate_pct": float(r["error_rate_pct"]) if r["error_rate_pct"] is not None else 0.0,
            "last_run_at": r["last_run_at"].isoformat() if r["last_run_at"] else None,
            "accuracy": None,
            "training_metrics": None,
        }
        matched_run = effort_run if (mid == 1 and effort_run is not None) else _pick_run_for_model(mid)
        if matched_run is not None:
            acc_val = matched_run["accuracy_pct"] if matched_run["accuracy_pct"] is not None else matched_run["r2"]
            item["accuracy"] = float(acc_val) if acc_val is not None else None
            item["training_metrics"] = _serialize_run(matched_run)
        metrics_by_model.append(item)

    if (model_id is None or model_id == 1) and 1 not in seen_model_ids and effort_run is not None:
        metrics_by_model.insert(
            0,
            {
                "model_id": 1,
                "total_predictions": 0,
                "total_projects": 0,
                "total_users": 0,
                "avg_confidence": None,
                "avg_latency_ms": None,
                "error_rate_pct": None,
                "last_run_at": effort_run["trained_at"].isoformat() if effort_run["trained_at"] else None,
                "accuracy": float(effort_run["r2"]) if effort_run["r2"] is not None else None,
                "training_metrics": {
                    "run_id": effort_run["id"],
                    "model_name": effort_run["model_name"],
                    "model_type": effort_run["model_type"],
                    "mae_hours": float(effort_run["mae_hours"]) if effort_run["mae_hours"] is not None else None,
                    "rmse_hours": float(effort_run["rmse_hours"]) if effort_run["rmse_hours"] is not None else None,
                    "r2": float(effort_run["r2"]) if effort_run["r2"] is not None else None,
                    "baseline_mae_hours": float(effort_run["baseline_mae_hours"]) if effort_run["baseline_mae_hours"] is not None else None,
                    "error_message": effort_run["error_message"],
                    "trained_at": effort_run["trained_at"].isoformat() if effort_run["trained_at"] else None,
                },
            },
        )

    formatted_logs = [
        {
            **dict(r),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in recent_logs
    ]

    formatted_runs = [
        {
            **dict(r),
            "trained_at": r["trained_at"].isoformat() if r["trained_at"] else None,
            "mae_hours": float(r["mae_hours"]) if r["mae_hours"] is not None else None,
            "rmse_hours": float(r["rmse_hours"]) if r["rmse_hours"] is not None else None,
            "r2": float(r["r2"]) if r["r2"] is not None else None,
            "baseline_mae_hours": float(r["baseline_mae_hours"]) if r["baseline_mae_hours"] is not None else None,
            "accuracy_pct": float(r["accuracy_pct"]) if r["accuracy_pct"] is not None else None,
            "macro_f1": float(r["macro_f1"]) if r["macro_f1"] is not None else None,
            "accuracy": float(r["r2"]) if r["r2"] is not None else None,
            "quality_status": (
                "completed_low_r2"
                if r["status"] == "completed" and r["r2"] is not None and r["r2"] < 0
                else r["status"]
            ),
        }
        for r in training_runs
    ]

    # Compare only immutable creation snapshots to independently entered outcomes.
    # Skip legacy records without original project-level hours.
    delivery = db.execute(text("""
        SELECT COUNT(*) AS projects,
               COUNT(result->'delivery'->>'observed_risk') AS risk_labels,
               COUNT(*) FILTER (WHERE result->'delivery'->>'observed_risk' IS NOT NULL
                 AND result->'risk'->>'model_predicted_level' IN ('Low','Medium','High','Critical')) AS risk_pairs,
               AVG(CASE WHEN result->'delivery'->>'observed_risk' IS NOT NULL
                 AND result->'risk'->>'model_predicted_level' IN ('Low','Medium','High','Critical')
                 THEN CASE WHEN result->'delivery'->>'observed_risk'=result->'risk'->>'model_predicted_level'
                 THEN 100.0 ELSE 0.0 END END) AS historical_risk_accuracy_pct,
               AVG(ABS((result->>'estimated_hours')::numeric -
                       (result->'delivery'->>'hours')::numeric)) AS effort_mae,
               AVG(ABS((result->'cost'->>'total_cost_pkr')::numeric -
                       (result->'delivery'->>'cost_pkr')::numeric)) AS cost_mae,
               AVG(ABS((result->>'estimated_days')::numeric -
                       (result->'delivery'->>'working_days')::numeric)) AS days_mae
          FROM workspace_estimates
         WHERE result->'delivery'->>'revision' IS NOT NULL
           AND result->>'estimated_hours' IS NOT NULL
           AND result->'cost'->>'pricing_hours' IS NOT NULL
           AND result->>'estimated_days' IS NOT NULL
    """)).mappings().one()
    return {
        "active_classifiers": active_classifiers(),
        "regression_validation": regression_validation(db),
        "external_validation": json.loads(Path(__file__).with_name("project_validation.json").read_text("utf8")),
        "delivery_validation": {key: round(float(v), 2) if v is not None else None for key,v in delivery.items()},
        "metrics_by_model": metrics_by_model,
        "recent_inference_logs": formatted_logs,
        "latest_training_runs": formatted_runs,
    }


@lru_cache(maxsize=20)
def _check_prediction(mid, path, version, interval):
    import pandas as pd
    from app.services.ml_models_service import _load_artifact, _predict_with_minilm_artifact
    text_input = "Build a dashboard to review payments and export monthly reports."
    bundle = _load_artifact(str(path), version)
    if mid == 1:
        value = bundle["model"].predict([text_input])[0]
    elif mid in (2, 3):
        value = _predict_with_minilm_artifact(bundle, text_input)
        if mid == 3:
            return str(value).lower() in {"small", "medium", "large"}
    elif mid == 4:
        from app.risk_model import predict_risk
        result = predict_risk(dict(description=text_input, features_count=2, team_size=3,
                                   estimated_days=5, deadline_days=None, tech_type="Web", complexity="Medium"))
        return (result.get("model_engine") == "risk_full_pipeline_hgb"
                and result.get("model_predicted_level") in {"Low", "Medium", "High", "Critical"})
    else:
        row = pd.DataFrame([dict(effort_hours=120., complexity="Medium", project_type="Web")])
        value = bundle["pipeline"].predict(row)[0]
    return math.isfinite(float(value)) and float(value)>0


@router.get("/runtime-checks")
def runtime_checks(current_admin: User = Depends(require_admin)):
    """Read-only probes. Never log these as customer predictions or accuracy samples."""
    import logging
    import time
    from app.services.ml_models_service import _resolve_effort_baseline_path
    base = Path(__file__).resolve().parents[3]
    paths = [_resolve_effort_baseline_path(), base/"models/semantic_effort_minilm_ridge.joblib",
             base/"models/task_scope_minilm_logreg.joblib",base/"app/artifacts/risk_full_pipeline.joblib",
             base/"app/artifacts/cost_model.pkl"]
    result = {}
    for mid, path in enumerate(paths, 1):
        try:
            result[mid] = bool(_check_prediction(mid, path, path.stat().st_mtime_ns, int(time.monotonic()//300)))
        except Exception:
            logging.getLogger(__name__).exception("Model %s failed its inference check", mid)
            result[mid] = False
    return result
