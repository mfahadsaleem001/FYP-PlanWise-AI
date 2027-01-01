from typing import Literal

from app.services.workspace_alerts import queue_alert
from fastapi import BackgroundTasks, APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, object_session
from sqlalchemy import select
from app.services.estimate_planning import assigned_teams, project_result
from app.models.workspace import Estimate

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.project_request import ProjectRequest
from app.models.user import User
from app.risk_model import predict_risk
from app.schemas.project_request import (
    ProjectRequestCreate,
    ProjectRequestResponse,
    ProjectRequestReview,
)
from app.services.project_request_service import (
    create_project_request,
    get_all_project_requests,
    get_requests_by_owner,
    review_project_request,
)


router = APIRouter(
    prefix="/api/project-requests",
    tags=["Project Requests"],
)


def _evaluate_request_risk(
    request_obj: ProjectRequest,
    override_data: object = None,
) -> dict:
    source = override_data if override_data is not None else request_obj
    payload = {
        "complexity": getattr(source, "complexity", None)
        or getattr(request_obj, "complexity", None)
        or "Medium",
        "features_count": getattr(source, "features_count", None)
        or getattr(request_obj, "features_count", None)
        or 20,
        "tech_type": getattr(source, "project_type", None)
        or getattr(source, "tech_type", None)
        or getattr(request_obj, "project_type", None)
        or getattr(request_obj, "tech_type", None)
        or "Web",
        "deadline_days": getattr(source, "deadline_days", None)
        or getattr(request_obj, "deadline_days", None)
        or 30,
        "estimated_days": getattr(source, "estimated_days", None)
        or getattr(request_obj, "estimated_days", None)
        or 30,
        "description": getattr(source, "description", None)
        or getattr(request_obj, "description", None)
        or "",
    }
    return predict_risk(payload)


def _serialize_request_with_risk(
    request_obj: ProjectRequest,
    override_data: object = None,
) -> dict:
    base = ProjectRequestResponse.model_validate(request_obj).model_dump()
    base.update(owner_name=request_obj.owner.name, owner_email=request_obj.owner.email)
    saved = object_session(request_obj).scalar(select(Estimate).where(Estimate.request_id == request_obj.id))
    if saved:
        result = project_result(saved.inputs, saved.result, assigned_teams(object_session(request_obj), [saved.project_id]).get(saved.project_id, []))
        base.update(estimated_cost=f"PKR {result['cost']['total_cost_pkr']:,.2f}",
                    estimated_duration=f"{result['days']} working days" if result["days"] else "No capacity",
                    complexity=result["scope"], team_size=saved.inputs["team"])
        priority = saved.inputs.get("priority", "Standard")
        note = saved.inputs.get("note", "")
        base["description"] += f"\n\nPriority: {priority}\n{note}".rstrip()
    risk = result["risk"] if saved else _evaluate_request_risk(request_obj, override_data=override_data)
    return {
        **base,
        "risk_score": risk["risk_score"],
        "risk_level": risk["risk_level"],
        "risk": risk,
    }


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
def submit_project_request(
    request_data: ProjectRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    created = create_project_request(
        db=db,
        request_data=request_data,
        owner_id=current_user.id,
    )
    return _serialize_request_with_risk(created, override_data=request_data)


@router.get("/my")
def read_my_project_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    requests_list = get_requests_by_owner(
        db=db,
        owner_id=current_user.id,
    )
    return [_serialize_request_with_risk(item) for item in requests_list if item.status != "withdrawn"]


@router.get("")
def read_all_project_requests(
    request_status: Literal["pending", "accepted", "rejected"] | None = Query(
        default=None,
        alias="status",
    ),
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_admin),
):
    requests_list = get_all_project_requests(
        db=db,
        status_filter=request_status,
    )
    return [_serialize_request_with_risk(item) for item in requests_list if item.status != "withdrawn"]


@router.patch("/{request_id}/review")
def review_request(
    request_id: int,
    review_data: ProjectRequestReview,
    tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_admin),
):
    project_request = db.get(ProjectRequest, request_id, with_for_update=True)
    if project_request and project_request.status == "withdrawn":
        raise HTTPException(409, "The owner withdrew this request.")

    if project_request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project request not found",
        )

    try:
        reviewed = review_project_request(
            db=db,
            project_request=project_request,
            review_data=review_data,
            reviewer_id=reviewer.id,
        )
        queue_alert(tasks, db, reviewed.owner_id, "Your project request has been reviewed")
        return _serialize_request_with_risk(reviewed)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc