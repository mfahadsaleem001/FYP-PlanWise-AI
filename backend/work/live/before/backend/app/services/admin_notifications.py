from sqlalchemy.orm import Session
from app.models.admin_notification import AdminNotification

def create_admin_notification(
    db: Session,
    *,
    notif_type: str,
    title: str,
    description: str = "",
    commit: bool = False,
) -> AdminNotification:
    notification = AdminNotification(
        type=(notif_type or "system").strip().lower(),
        title=title.strip(),
        description=(description or "").strip(),
        is_read=False,
    )
    db.add(notification)
    if commit:
        db.commit()
        db.refresh(notification)
    else:
        db.flush()
    return notification