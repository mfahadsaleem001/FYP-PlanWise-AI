import csv
import io
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.activity_log import ActivityLog
from app.models.user import User 
from app.schemas.activity_log import ActivityLogItem, ActivityLogResponse
from app.services.activity_logger import infer_category

router = APIRouter(prefix="/api/admin/activity-logs", tags=["Admin Activity Logs"])

ACTION_TITLE_MAP = {
    "user_registered": "New user registered",
    "login": "User signed in",
    "project_created": "Project created",
    "estimate_generated": "Estimate generated",
    "employee_assigned": "Resource assigned",
    "employee_released": "Resource released",
    "risk_detected": "High-risk issue detected",
    "report_generated": "Report generated",
}


def _format_title(action: str) -> str:
    normalized = (action or "").strip().lower()
    if normalized in ACTION_TITLE_MAP:
        return ACTION_TITLE_MAP[normalized]
    return normalized.replace("_", " ").capitalize() or "System activity"


def _apply_filters(query, search: str | None, category: str | None, time_filter: str):
    if category and category.lower() != "all":
        cat = category.strip().lower()
        query = query.filter(ActivityLog.category == cat)

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    tf = (time_filter or "all").lower()
    if tf == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        query = query.filter(ActivityLog.created_at >= start)
    elif tf == "week":
        query = query.filter(ActivityLog.created_at >= now - timedelta(days=7))
    elif tf == "month":
        query = query.filter(ActivityLog.created_at >= now - timedelta(days=30))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                ActivityLog.action.ilike(pattern),
                ActivityLog.description.ilike(pattern),
                ActivityLog.category.ilike(pattern),
                User.name.ilike(pattern),  # agar User model mein full_name/username ho to adjust karein
            )
        )
    return query


def _to_item(row: ActivityLog, actor_name: str | None) -> ActivityLogItem:
    return ActivityLogItem(
        id=row.id,
        type=row.action,
        title=_format_title(row.action),
        description=row.description,
        category=infer_category(row.action, row.category),
        user=actor_name or f"User #{row.user_id}",
        user_id=row.user_id,
        date=row.created_at,
    )


@router.get("", response_model=ActivityLogResponse)
def list_activity_logs(
    search: str | None = Query(default=None),
    category: str | None = Query(default="all"),
    time_filter: str = Query(default="all"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    base_query = (
        db.query(ActivityLog, User.name)
        .outerjoin(User, User.id == ActivityLog.user_id)
    )
    filtered_query = _apply_filters(base_query, search, category, time_filter)

    total = filtered_query.count()
    rows = (
        filtered_query.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return ActivityLogResponse(
        items=[_to_item(log, actor_name) for log, actor_name in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/export")
def export_activity_logs(
    search: str | None = Query(default=None),
    category: str | None = Query(default="all"),
    time_filter: str = Query(default="all"),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    base_query = (
        db.query(ActivityLog, User.name)
        .outerjoin(User, User.id == ActivityLog.user_id)
    )
    rows = (
        _apply_filters(base_query, search, category, time_filter)
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .limit(5000)
        .all()
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["ID", "Date", "Category", "Action", "User", "Description"])
    for log, actor_name in rows:
        writer.writerow([
            log.id,
            log.created_at.isoformat(),
            infer_category(log.action, log.category),
            log.action,
            actor_name or f"User #{log.user_id}",
            log.description,
        ])

    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="activity-logs.csv"'},
    )