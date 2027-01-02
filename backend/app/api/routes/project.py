import time
from datetime import datetime, timezone
from app.models.project_request import ProjectRequest
from app.models.activity_log import ActivityLog
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.employee import Employee
from app.models.model_inference_log import ModelInferenceLog
from app.models.project import Project
from app.services.estimate_planning import assigned_teams, project_result
from app.models.workspace import Estimate
from app.models.project_employee_assignment import ProjectEmployeeAssignment
from app.models.user import User
from app.risk_model import predict_risk
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate
from app.services.activity_log_service import create_activity_log
from app.services.project_service import (
    create_project,
    delete_project,
    get_project_by_id,
    get_projects_by_owner,
    update_project,
)

router = APIRouter(
    prefix="/api/projects",
    tags=["Projects"],
)


class ProjectEmployeeAssignmentRequest(BaseModel):
    employee_ids: list[int] = Field(default_factory=list)


def _record_activity_safe(
    db: Session,
    *,
    user_id: int,
    action: str,
    description: str,
    category: str,
) -> None:
    try:
        create_activity_log(
            db=db,
            user_id=user_id,
            action=action,
            category=category,
            description=description,
        )
    except Exception:
        db.rollback()


def _evaluate_project_risk(project_obj: Project, override_data: object = None) -> dict:
    source = override_data if override_data is not None else project_obj
    payload = {
        "complexity": getattr(source, "complexity", None)
        or getattr(project_obj, "complexity", None)
        or "Medium",
        "features_count": getattr(source, "features_count", None)
        or getattr(project_obj, "features_count", None)
        or 20,
        "tech_type": getattr(source, "project_type", None)
        or getattr(project_obj, "project_type", None)
        or "Web",
        "deadline_days": getattr(source, "deadline_days", None)
        or getattr(project_obj, "deadline_days", None)
        or 30,
        "estimated_days": getattr(source, "estimated_days", None)
        or getattr(project_obj, "estimated_days", None)
        or 30,
        "description": getattr(source, "description", None)
        or getattr(project_obj, "description", None)
        or "",
    }
    return predict_risk(payload)


def _record_risk_inference_log(
    db: Session,
    project_obj: Project,
    user_id: int,
    risk: dict,
    latency_ms: float,
    had_error: bool = False,
) -> None:
    """
    Records Risk Classification Model (#4) inference for a user's project run
    into model_inference_logs without breaking the project workflow if logging fails.
    """
    confidence_raw = risk.get("confidence")
    confidence_val = None
    if confidence_raw is not None:
        try:
            confidence_val = Decimal(
                str(str(confidence_raw).replace("%", "").strip())
            )
        except Exception:
            confidence_val = None

    summary = (
        f"Risk: {risk.get('risk_level', 'Unknown')} "
        f"({risk.get('risk_score', 0)}/100)"
    )[:120]

    log_entry = ModelInferenceLog(
        model_id=4,
        model_version="v0.8.5",
        project_id=project_obj.id,
        user_id=user_id,
        prediction_summary=summary,
        confidence_pct=confidence_val,
        latency_ms=Decimal(str(round(max(latency_ms, 0.1), 2))),
        had_error=had_error,
    )
    try:
        db.add(log_entry)
        db.commit()
    except Exception:
        db.rollback()


def _serialize_project_with_risk(project_obj: Project, override_data: object = None) -> dict:
    base = ProjectResponse.model_validate(project_obj).model_dump()
    from sqlalchemy.orm import object_session
    db = object_session(project_obj)
    saved = db.scalar(select(Estimate).where(Estimate.project_id == project_obj.id)) if db else None
    if saved:
        result = project_result(saved.inputs, saved.result, assigned_teams(db, [project_obj.id]).get(project_obj.id, []))
        return {**base, "estimate": result, "risk": result["risk"], "risk_score": result["risk"]["risk_score"],
                "risk_level": result["risk"]["risk_level"]}
    risk = _evaluate_project_risk(project_obj, override_data=override_data)
    return {
        **base,
        "risk_score": risk["risk_score"],
        "risk_level": risk["risk_level"],
        "risk": risk,
    }


# Admin: Get all projects, including their assigned employees
# Keep this route before /{project_id}
@router.get("/admin/all")
def get_all_admin_projects(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    statement = (
        select(Project, User)
        .join(User, Project.owner_id == User.id)
        .order_by(Project.created_at.desc())
    )

    results = db.execute(statement).all()

    if not results:
        return []

    project_ids = [project.id for project, _ in results]

    assignment_statement = (
        select(ProjectEmployeeAssignment, Employee, User)
        .join(
            Employee,
            ProjectEmployeeAssignment.employee_id == Employee.id,
        )
        .join(User, Employee.user_id == User.id)
        .where(ProjectEmployeeAssignment.project_id.in_(project_ids))
    )

    assignment_results = db.execute(assignment_statement).all()

    teams_by_project = {}

    for assignment, employee, employee_user in assignment_results:
        teams_by_project.setdefault(assignment.project_id, []).append(
            {
                "id": employee.id,
                "user_id": employee.user_id,
                "name": employee_user.name,
                "email": employee_user.email,
                "role": employee.job_title,
                "job_title": employee.job_title,
                "availability_status": employee.availability_status,
                "capacity_hours": employee.capacity_hours,
                "assigned_at": assignment.assigned_at,
            }
        )

    capacity = assigned_teams(db, project_ids)
    snapshots = {e.project_id: project_result(e.inputs, e.result, capacity.get(e.project_id, [])) for e in db.scalars(
        select(Estimate).where(Estimate.project_id.in_(project_ids)))}
    accepted = set(db.scalars(select(Estimate.project_id).join(ProjectRequest,
        Estimate.request_id == ProjectRequest.id).where(Estimate.project_id.in_(project_ids),
        ProjectRequest.status == "accepted")))
    items = []
    for project, owner in results:
        saved = snapshots.get(project.id, {})
        risk = saved.get("risk") or _evaluate_project_risk(project)
        items.append(
            {
                "id": project.id,
                "name": project.name,
                "description": project.description,
                "type": project.project_type,
                "status": project.status,
                "owner_id": project.owner_id,
                "owner": owner.name,
                "can_record_delivery": project.id in accepted,
                "delivery": saved.get("delivery"),
                "team_plan": saved.get("team_plan", []),
                "recommended_team": saved.get("recommended_team"),
                "estimated_hours": saved.get("estimated_hours"),
                "available_days": saved.get("available_days"),
                "estimated_cost": f"PKR {saved['cost']['total_cost_pkr']:,.0f}" if saved else None,
                "estimated_duration": f"{saved['days']} working days" if saved.get("days") else None,
                "complexity": saved.get("scope"),
                "owner_email": owner.email,
                "created_at": project.created_at,
                "updated_at": project.updated_at,
                "team": teams_by_project.get(project.id, []),
                "teamSize": len(teams_by_project.get(project.id, [])),
                "risk_score": risk["risk_score"],
                "risk_level": risk["risk_level"],
                "risk": risk,
            }
        )

    return items


class Delivery(BaseModel):
    observed_risk: str | None = Field(default=None, pattern="^(Low|Medium|High|Critical)$")
    hours: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    working_days: int = Field(gt=0, strict=True)
    cost_pkr: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    revision: int = Field(ge=0, strict=True)


@router.put("/{project_id}/delivery")
def record_delivery(project_id: int, payload: Delivery, current_admin: User = Depends(require_admin),
                    db: Session = Depends(get_db)):
    estimate = db.scalar(select(Estimate).where(Estimate.project_id == project_id).with_for_update())
    if not estimate:
        raise HTTPException(404, "Estimate not found")
    request = db.get(ProjectRequest, estimate.request_id) if estimate.request_id else None
    project = db.get(Project, project_id)
    if not request or request.status != "accepted" or request.owner_id != project.owner_id:
        raise HTTPException(409, "Only accepted development projects can be completed.")
    previous = estimate.result.get("delivery", {})
    if previous.get("revision", 0) != payload.revision:
        raise HTTPException(409, "Delivery changed. Refresh before saving again.")
    delivery = dict(observed_risk=payload.observed_risk if "observed_risk" in payload.model_fields_set else previous.get("observed_risk"),
                    hours=float(payload.hours), working_days=payload.working_days,
                    cost_pkr=float(payload.cost_pkr), revision=payload.revision + 1,
                    recorded_at=datetime.now(timezone.utc).isoformat())
    estimate.result = {**estimate.result, "delivery": delivery}
    project.status = "completed"
    db.add(ActivityLog(user_id=current_admin.id, action="delivery_recorded", category="project",
                       description=f"Recorded actual delivery for project {project_id}, revision {delivery['revision']}."))
    db.commit()
    return delivery


# Admin: Assign or replace employees assigned to a project
@router.put("/{project_id}/employees")
def assign_project_employees(
    project_id: int,
    assignment_data: ProjectEmployeeAssignmentRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    employee_ids = assignment_data.employee_ids

    # Reject duplicate IDs in the request
    if len(employee_ids) != len(set(employee_ids)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Duplicate employee IDs are not allowed",
        )

    # Verify that every requested employee exists
    if employee_ids:
        # Serialize assignment with deactivation, including stale admin tabs.
        employees_statement = (
            select(Employee.id, User.status)
            .join(User, User.id == Employee.user_id)
            .where(Employee.id.in_(employee_ids), User.role == "employee")
            .order_by(User.id).with_for_update(of=User)
        )
        rows = db.execute(employees_statement).all()
        if any(row.status != "active" for row in rows):
            raise HTTPException(409, "Only active employees can be assigned. Refresh the team list.")
        existing_employee_ids = {row.id for row in rows}

        missing_employee_ids = set(employee_ids) - existing_employee_ids

        if missing_employee_ids:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "message": "One or more employees were not found",
                    "employee_ids": sorted(missing_employee_ids),
                },
            )

    try:
        # Replace the project's current team with the submitted selection
        db.execute(
            delete(ProjectEmployeeAssignment).where(
                ProjectEmployeeAssignment.project_id == project_id
            )
        )

        for employee_id in employee_ids:
            db.add(
                ProjectEmployeeAssignment(
                    project_id=project_id,
                    employee_id=employee_id,
                )
            )

        db.commit()

    except Exception:
        db.rollback()
        raise

    _record_activity_safe(
        db=db,
        user_id=current_admin.id,
        action="employee_assigned",
        category="resource",
        description=(
            f"Assigned {len(employee_ids)} team member(s) to {project.name}."
        ),
    )

    return {
        "message": "Project employees assigned successfully",
        "project_id": project_id,
        "employee_ids": employee_ids,
        "team_size": len(employee_ids),
    }


# Create a project
@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
def create_new_project(
    project_data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = create_project(
        db=db,
        project_data=project_data,
        owner_id=current_user.id,
    )

    _record_activity_safe(
        db=db,
        user_id=current_user.id,
        action="project_created",
        category="project",
        description=f"{project.name} was added to the system.",
    )

    start_ts = time.perf_counter()
    risk = _evaluate_project_risk(project, override_data=project_data)
    elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
    _record_risk_inference_log(
        db=db,
        project_obj=project,
        user_id=current_user.id,
        risk=risk,
        latency_ms=elapsed_ms,
        had_error=False,
    )

    if str(risk.get("risk_level", "")).lower() in {"high", "critical"}:
        _record_activity_safe(
            db=db,
            user_id=current_user.id,
            action="risk_detected",
            category="system",
            description=(
                f"High-risk issue detected for {project.name} "
                f"({risk.get('risk_score', 0)}/100)."
            ),
        )

    base = ProjectResponse.model_validate(project).model_dump()
    return {
        **base,
        "risk_score": risk["risk_score"],
        "risk_level": risk["risk_level"],
        "risk": risk,
    }


# Get projects belonging to the logged-in user
@router.get("")
def get_my_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    projects = get_projects_by_owner(
        db=db,
        owner_id=current_user.id,
    )

    return [_serialize_project_with_risk(project) for project in projects]


# Get a specific project
@router.get("/{project_id}")
def get_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_by_id(
        db=db,
        project_id=project_id,
        owner_id=current_user.id,
    )

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    return _serialize_project_with_risk(project)


# Update a project
@router.patch("/{project_id}")
def update_existing_project(
    project_id: int,
    project_data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_by_id(
        db=db,
        project_id=project_id,
        owner_id=current_user.id,
    )

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    updated_project = update_project(
        db=db,
        project=project,
        project_data=project_data,
    )

    _record_activity_safe(
        db=db,
        user_id=current_user.id,
        action="project_updated",
        category="project",
        description=f"{updated_project.name} was updated.",
    )

    start_ts = time.perf_counter()
    risk = _evaluate_project_risk(updated_project, override_data=project_data)
    elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
    _record_risk_inference_log(
        db=db,
        project_obj=updated_project,
        user_id=current_user.id,
        risk=risk,
        latency_ms=elapsed_ms,
        had_error=False,
    )

    if str(risk.get("risk_level", "")).lower() in {"high", "critical"}:
        _record_activity_safe(
            db=db,
            user_id=current_user.id,
            action="risk_detected",
            category="system",
            description=(
                f"High-risk issue detected for {updated_project.name} "
                f"({risk.get('risk_score', 0)}/100)."
            ),
        )

    base = ProjectResponse.model_validate(updated_project).model_dump()
    return {
        **base,
        "risk_score": risk["risk_score"],
        "risk_level": risk["risk_level"],
        "risk": risk,
    }


# Delete a project
@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_existing_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = get_project_by_id(
        db=db,
        project_id=project_id,
        owner_id=current_user.id,
    )

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    project_name = project.name

    delete_project(
        db=db,
        project=project,
    )

    _record_activity_safe(
        db=db,
        user_id=current_user.id,
        action="project_deleted",
        category="project",
        description=f"{project_name} was deleted.",
    )

    return None
