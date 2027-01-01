from sqlalchemy.orm import Session

from app.models.activity_log import ActivityLog

ACTION_CATEGORY_MAP = {
    "user_registered": "user",
    "login": "user",
    "project_created": "project",
    "estimate_generated": "project",
    "employee_assigned": "resource",
    "employee_released": "resource",
    "risk_detected": "system",
    "report_generated": "system",
}


def infer_category(action: str, category: str | None = None) -> str:
    if category and category.strip():
        return category.strip().lower()
    normalized = (action or "").strip().lower()
    return ACTION_CATEGORY_MAP.get(normalized, "system")


def record_activity(
    db: Session,
    *,
    user_id: int,
    action: str,
    description: str,
    category: str | None = None,
    commit: bool = False,
) -> ActivityLog:
    entry = ActivityLog(
        user_id=user_id,
        action=action.strip().lower(),
        category=infer_category(action, category),
        description=description.strip(),
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    return entry