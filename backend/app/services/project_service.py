import time
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.model_inference_log import ModelInferenceLog
from app.models.project import Project
from app.models.user import User
from app.schemas.project import ProjectCreate, ProjectUpdate
from app.schemas.project_request import (
    ProjectRequestCreate,
    ProjectRequestResponse,
    ProjectRequestReview,
)


def _estimate_scope_and_complexity(project: Project) -> tuple[float, str, float]:
    """
    Derives a lightweight heuristic effort (hours), complexity tier, and
    confidence percentage from project description & type when a project is
    created or updated.
    """
    desc = (project.description or "").strip()
    word_count = len(desc.split()) if desc else 0
    ptype = (project.project_type or "Web").lower()

    base_hours = 6.0 + min(word_count * 0.15, 24.0)
    if any(k in ptype for k in ("ai", "ml", "blockchain")):
        base_hours *= 1.4
    elif any(k in ptype for k in ("mobile", "e-commerce", "ecom")):
        base_hours *= 1.2

    hours = round(base_hours, 1)
    if hours <= 5.0:
        tier = "Small"
    elif hours <= 12.0:
        tier = "Medium"
    else:
        tier = "Large"

    confidence = min(92.0, max(72.0, 74.0 + min(word_count * 0.25, 16.0)))
    return hours, tier, round(confidence, 1)


def _record_project_estimation_logs(
    db: Session,
    project: Project,
    user_id: int,
) -> None:
    """
    Logs Baseline Effort (#1) and Complexity Classification (#3) runs for
    a user's project into model_inference_logs using a savepoint so
    telemetry failures never disturb the main CRUD transaction.
    """
    if project.id is None or user_id is None:
        return

    start_ts = time.perf_counter()
    had_error = False

    try:
        hours, tier, confidence = _estimate_scope_and_complexity(project)
        summary_1 = f"Est: {hours}h ({tier})"[:120]
        summary_3 = f"Tier: {tier}"[:120]
        conf_dec: Decimal | None = Decimal(str(confidence))
    except Exception:
        had_error = True
        summary_1 = "Est: fallback"
        summary_3 = "Tier: fallback"
        conf_dec = None

    elapsed_ms = Decimal(
        str(round(max((time.perf_counter() - start_ts) * 1000.0, 0.5), 2))
    )

    entries = [
        ModelInferenceLog(
            model_id=1,
            model_version="v1.0.0",
            project_id=int(project.id),
            user_id=int(user_id),
            prediction_summary=summary_1,
            confidence_pct=conf_dec,
            latency_ms=elapsed_ms,
            had_error=had_error,
        ),
        ModelInferenceLog(
            model_id=3,
            model_version="v0.9.2",
            project_id=int(project.id),
            user_id=int(user_id),
            prediction_summary=summary_3,
            confidence_pct=conf_dec,
            latency_ms=elapsed_ms,
            had_error=had_error,
        ),
    ]

    try:
        with db.begin_nested():
            db.add_all(entries)
            db.flush()
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass


def create_project(
    db: Session,
    project_data: ProjectCreate,
    owner_id: int,
) -> Project:
    project = Project(
        name=project_data.name,
        description=project_data.description,
        project_type=project_data.project_type,
        owner_id=owner_id,
    )

    db.add(project)
    db.commit()
    db.refresh(project)

    _record_project_estimation_logs(db=db, project=project, user_id=owner_id)

    return project


def get_project_by_id(
    db: Session,
    project_id: int,
    owner_id: int,
) -> Project | None:
    statement = select(Project).where(
        Project.id == project_id,
        Project.owner_id == owner_id,
    )

    return db.scalar(statement)


def get_projects_by_owner(
    db: Session,
    owner_id: int,
) -> list[Project]:
    statement = (
        select(Project)
        .where(Project.owner_id == owner_id)
        .order_by(Project.created_at.desc())
    )

    return list(db.scalars(statement).all())


def update_project(
    db: Session,
    project: Project,
    project_data: ProjectUpdate,
) -> Project:
    update_data = project_data.model_dump(
        exclude_unset=True,
    )

    for field, value in update_data.items():
        setattr(project, field, value)

    db.commit()
    db.refresh(project)

    _record_project_estimation_logs(db=db, project=project, user_id=project.owner_id)

    return project


def delete_project(
    db: Session,
    project: Project,
) -> None:
    db.delete(project)
    db.commit()