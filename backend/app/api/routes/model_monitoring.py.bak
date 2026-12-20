from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.user import User

router = APIRouter(prefix="/api/admin/models", tags=["Admin Model Monitoring"])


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
    prefixed_filters = [f.replace("created_at", "mil.created_at").replace("model_id", "mil.model_id") for f in filters]
    logs_where_clause = f"WHERE {' AND '.join(prefixed_filters)}" if prefixed_filters else ""

    agg_rows = db.execute(
        text(
            f"""
            SELECT
                model_id,
                COUNT(*) AS total_predictions,
                COUNT(DISTINCT NULLIF(project_id, 0)) AS total_projects,
                COUNT(DISTINCT NULLIF(user_id, 0)) AS total_users,
                ROUND(AVG(confidence_pct)::numeric, 1) AS avg_confidence,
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

    metrics_by_model = [
        {
            "model_id": r["model_id"],
            "total_predictions": int(r["total_predictions"] or 0),
            "total_projects": int(r["total_projects"] or 0),
            "total_users": int(r["total_users"] or 0),
            "avg_confidence": float(r["avg_confidence"]) if r["avg_confidence"] is not None else None,
            "avg_latency_ms": float(r["avg_latency_ms"]) if r["avg_latency_ms"] is not None else None,
            "error_rate_pct": float(r["error_rate_pct"]) if r["error_rate_pct"] is not None else 0.0,
            "last_run_at": r["last_run_at"].isoformat() if r["last_run_at"] else None,
        }
        for r in agg_rows
    ]

    formatted_logs = [
        {
            **dict(r),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in recent_logs
    ]

    return {
        "metrics_by_model": metrics_by_model,
        "recent_inference_logs": formatted_logs,
    }