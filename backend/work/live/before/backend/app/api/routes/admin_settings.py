from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.admin_settings import AdminSettings
from app.schemas.admin_settings import AdminSettingsPayload, AdminSettingsResponse
from app.services.admin_settings_defaults import (
    DEFAULT_PROJECT_TYPES,
    DEFAULT_SETTINGS,
    clean_project_types,
    merge_settings,
)

router = APIRouter(prefix="/api/admin/settings", tags=["Admin Settings"])


def _get_or_create_global_row(db: Session) -> AdminSettings:
    row = db.query(AdminSettings).filter(AdminSettings.scope == "global").first()
    if row is None:
        row = AdminSettings(
            scope="global",
            theme="light",
            project_types=list(DEFAULT_PROJECT_TYPES),
            settings_json=dict(DEFAULT_SETTINGS),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def _to_response(row: AdminSettings) -> AdminSettingsResponse:
    theme = row.theme if row.theme in ("light", "dark", "system") else "light"
    return AdminSettingsResponse(
        theme=theme,
        projectTypes=clean_project_types(row.project_types),
        settings=merge_settings(row.settings_json),
    )


@router.get("", response_model=AdminSettingsResponse)
def get_admin_settings(db: Session = Depends(get_db)):
    row = _get_or_create_global_row(db)
    return _to_response(row)


@router.put("", response_model=AdminSettingsResponse)
def update_admin_settings(
    payload: AdminSettingsPayload,
    db: Session = Depends(get_db),
):
    cleaned_types = clean_project_types(payload.projectTypes)
    if not cleaned_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one project type is required.",
        )

    row = _get_or_create_global_row(db)
    row.theme = payload.theme
    row.project_types = cleaned_types
    row.settings_json = merge_settings(payload.settings)

    db.commit()
    db.refresh(row)
    return _to_response(row)


@router.post("/reset", response_model=AdminSettingsResponse)
def reset_admin_settings(db: Session = Depends(get_db)):
    row = _get_or_create_global_row(db)
    row.theme = "light"
    row.project_types = list(DEFAULT_PROJECT_TYPES)
    row.settings_json = dict(DEFAULT_SETTINGS)

    db.commit()
    db.refresh(row)
    return _to_response(row)