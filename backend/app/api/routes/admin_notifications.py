from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.database.connection import get_db 
from app.core.dependencies import require_admin  
from app.models.admin_notification import AdminNotification
from app.schemas.admin_notification import (
    NotificationListResponse,
    NotificationOut,
    NotificationSummary,
)

router = APIRouter(
    prefix="/api/admin/notifications",
    tags=["Admin Notifications"],
    dependencies=[Depends(require_admin)],
)


@router.get("", response_model=NotificationListResponse)
def list_notifications(
    filter: str = Query("all"),
    search: str | None = Query(None),
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    query = db.query(AdminNotification)

    normalized_filter = (filter or "all").strip().lower()
    if normalized_filter == "unread":
        query = query.filter(AdminNotification.is_read.is_(False))
    elif normalized_filter in {"resource", "risk", "system"}:
        query = query.filter(func.lower(AdminNotification.type) == normalized_filter)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                AdminNotification.title.ilike(pattern),
                AdminNotification.description.ilike(pattern),
                AdminNotification.type.ilike(pattern),
            )
        )

    total = query.count()
    items = (
        query.order_by(AdminNotification.created_at.desc(), AdminNotification.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    total_all = db.query(func.count(AdminNotification.id)).scalar() or 0
    unread_all = (
        db.query(func.count(AdminNotification.id))
        .filter(AdminNotification.is_read.is_(False))
        .scalar()
        or 0
    )
    resource_all = (
        db.query(func.count(AdminNotification.id))
        .filter(func.lower(AdminNotification.type) == "resource")
        .scalar()
        or 0
    )
    risk_all = (
        db.query(func.count(AdminNotification.id))
        .filter(func.lower(AdminNotification.type) == "risk")
        .scalar()
        or 0
    )

    return NotificationListResponse(
        items=[NotificationOut.model_validate(item) for item in items],
        total=total,
        summary=NotificationSummary(
            total=total_all,
            unread=unread_all,
            resource=resource_all,
            risk=risk_all,
        ),
    )


@router.patch("/read-all")
def mark_all_notifications_read(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    updated = (
        db.query(AdminNotification)
        .filter(AdminNotification.is_read.is_(False))
        .update(
            {AdminNotification.is_read: True, AdminNotification.read_at: now},
            synchronize_session=False,
        )
    )
    db.commit()
    return {"updated": updated}


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
):
    notification = (
        db.query(AdminNotification)
        .filter(AdminNotification.id == notification_id)
        .first()
    )
    if not notification:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )

    if not notification.is_read:
        notification.is_read = True
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notification)

    return NotificationOut.model_validate(notification)