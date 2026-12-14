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
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    agg_rows = db.execute(
        text(
            """
            SELECT
                model_id,
                COUNT(*) AS total_predictions,
                COUNT(DISTINCT NULLIF(project_id, 0)) AS total_projects,
                COUNT(DISTINCT NULLIF(user_id, 0)) AS total_users,
                ROUND(AVG(confidence_pct), 1) AS avg_confidence,
                ROUND(AVG(latency_ms), 0) AS avg_latency_ms,
                ROUND(
                    100.0 * SUM(CASE WHEN had_error THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0),
                    1
                ) AS error_rate_pct,
                MAX(created_at) AS last_run_at
            FROM model_inference_logs
            GROUP BY model_id
            ORDER BY model_id
            """
        )
    ).mappings().all()

    recent_logs = db.execute(
        text(
            """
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
            ORDER BY mil.created_at DESC, mil.id DESC
            LIMIT :limit
            """
        ),
        {"limit": limit},
    ).mappings().all()

    return {
        "metrics_by_model": [dict(r) for r in agg_rows],
        "recent_inference_logs": [dict(r) for r in recent_logs],
    }