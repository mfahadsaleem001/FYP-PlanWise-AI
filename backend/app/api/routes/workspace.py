"""User workspace. Every resource is scoped to the authenticated account."""
import base64
import logging
import math
from time import perf_counter
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import model_validator, BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.config import settings
from app.core.security import hash_password, verify_password
import re
from app.cost_model import predict_project_cost
from app.services.project_profile import project_category, clean_description
from app.services.estimate_planning import schedule
from app.database.connection import get_db
from app.models.activity_log import ActivityLog
from app.models.employee import Employee
from app.models.model_inference_log import ModelInferenceLog
from app.models.project import Project
from app.models.project_employee_assignment import ProjectEmployeeAssignment as Assignment
from app.models.project_message import ProjectMessage
from app.models.project_request import ProjectRequest
from app.models.user import User
from app.models.workspace import Estimate, WorkspaceProfile
from app.services.estimate_planning import assigned_teams, project_result, roles_for
from app.services.estimate_planning import EstimateResponse, completed_indices
from app.services.admin_notifications import create_admin_notification
from app.services.ml_models_service import estimate_tasks

router = APIRouter(prefix="/api/workspace", tags=["User workspace"])
logger = logging.getLogger(__name__)


def member(user: User = Depends(get_current_user)):
    if user.role != "user" or user.status != "active":
        raise HTTPException(403, "An active user account is required.")
    return user


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class EstimateInput(Input):
    technology: str = Field(default="", max_length=300)
    technologies: list[str] = Field(default_factory=list, max_length=25)
    category: str = Field(default="", max_length=100)
    domain: str = Field(default="", max_length=120)
    work_items: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_items(self):
        items = [item.strip() for item in self.work_items]
        if any(not item or len(item)>500 for item in items):
            raise ValueError("Use a description of 1 to 500 characters per task.")
        if items and self.tasks is not None and self.tasks != len(items):
            raise ValueError("Task count must match the work breakdown.")
        self.work_items = items
        return self

    tasks: int | None = Field(default=None, ge=1, le=10000)
    utilization_pct: float = Field(default=100, ge=1, le=100)
    reserve_pct: float = Field(default=0, ge=0, le=100)
    submission: UUID = Field(default_factory=uuid4)
    name: str = Field(min_length=2, max_length=150)
    description: str = Field(min_length=10, max_length=10000, pattern=r"\w")
    project_type: str = Field(min_length=2, max_length=50)
    features: int | None = Field(default=None, ge=1, le=1000)
    team: int | None = Field(default=None, ge=1, le=100)
    deadline: int | None = Field(default=None, ge=1, le=3650)


class Preferences(Input):
    theme: Literal["light", "dark", "system"] = "light"
    compact: bool = False
    auto_save: bool = False
    email_alerts: bool = False
    project_alerts: bool = True
    risk_alerts: bool = True
    format: Literal["PDF", "TXT"] = "PDF"


class Development(Input):
    withdraw: bool = False
    priority: Literal["Standard", "High", "Flexible"] = "Standard"
    note: str = Field(default="", max_length=1000)


class Details(Input):
    avatar: str = Field(default="", max_length=60000)
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field(default="", max_length=40)
    company: str = Field(default="", max_length=100)
    title: str = Field(default="", max_length=80)


class Password(BaseModel):
    current: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=10, max_length=128)


class Read(Input):
    ids: list[str] = Field(max_length=200)


class Plan(Input):
    index: int = Field(ge=0)
    applied: bool


def record(db, user, action, description):
    db.add(ActivityLog(user_id=user.id, action=action, category="project" if action.startswith("project") else "user",
                       description=description))


def profile_for_write(db, user):
    db.scalar(select(User).where(User.id == user.id).with_for_update())
    profile = db.get(WorkspaceProfile, user.id)
    if not profile:
        profile = WorkspaceProfile(user_id=user.id, seen=[])
        db.add(profile)
    return profile


def owned(db, user, project_id):
    row = db.execute(select(Project, Estimate).join(Estimate, Estimate.project_id == Project.id)
                     .where(Project.id == project_id, Project.owner_id == user.id).with_for_update()).first()
    if not row:
        raise HTTPException(404, "Estimate not found.")
    return row


@router.put("/profile")
def update_profile(payload: Details, user: User = Depends(member), db: Session = Depends(get_db)):
    if payload.avatar:
        prefix = "data:image/jpeg;base64,"
        try:
            raw = base64.b64decode(payload.avatar.removeprefix(prefix), validate=True)
            if not payload.avatar.startswith(prefix) or not raw.startswith(bytes.fromhex("ffd8ff")) or not raw.endswith(bytes.fromhex("ffd9")):
                raise ValueError
        except ValueError:
            raise HTTPException(422, "Invalid photo.")
    profile = profile_for_write(db, user)
    profile.details = {**(profile.details or {}), **payload.model_dump(exclude={"name"}, exclude_unset=True)}
    user.name = payload.name
    record(db, user, "profile_updated", "Updated account details.")
    db.commit()
    return {"saved": True}


@router.put("/password")
def change_password(payload: Password, user: User = Depends(member), db: Session = Depends(get_db)):
    if not user.password_hash or not verify_password(payload.current, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    if payload.current == payload.password or not payload.password.strip():
        raise HTTPException(422, "Choose a different password.")
    user.password_hash = hash_password(payload.password)
    record(db, user, "password_changed", "Changed account password.")
    db.commit()
    return {"saved": True}


@router.put("/settings")
def update_settings(payload: Preferences, user: User = Depends(member), db: Session = Depends(get_db)):
    if payload.email_alerts and not (settings.smtp_email and settings.smtp_app_password):
        raise HTTPException(503, "Email delivery is not configured.")
    profile_for_write(db, user).preferences = payload.model_dump()
    db.commit()
    return {"saved": True}


def estimate_values(payload):
    payload.description = clean_description(payload.description)
    start = perf_counter()
    if payload.features is None and not payload.work_items and payload.tasks is None:
        # Extract distinct requirement clauses. Keep a bounded input for batch inference.
        parts = re.split(r"(?:[;•\n]+|[.!?]\s+|,\s+|\s+(?:and|plus|then)\s+)", payload.description, flags=re.I)
        unique = {}
        for part in parts:
            part = re.sub(r"^\s*(?:[-*]|\d+[.)])\s*", "", part).strip(" .,;")
            part = re.sub(r"^and\s+", "", part, flags=re.I)
            if part:
                unique.setdefault(part.casefold(), part)
        units = [item[i:i+500] for item in unique.values() for i in range(0,len(item),500)]
        if not units:
            raise ValueError("No requirements")
        if len(units)>50:
            # Preserve all text without exceeding the task limit.
            units = [payload.description[i:i+500] for i in range(0,len(payload.description),500)]
        payload.work_items = units
    if payload.features is None:
        payload.features = len(payload.work_items) or payload.tasks
    effort = estimate_tasks(payload.description, payload.features, payload.work_items)
    hours = effort["estimated_hours"]
    if not math.isfinite(hours) or hours <= 0:
        raise ValueError("Invalid effort")

    scope = str(effort["model_3_scope_tier"]).title()
    tier = {"Low": "Small", "High": "Large"}.get(scope, scope)
    if tier not in ("Small", "Medium", "Large"):
        tier = "Small" if hours <= 5 else "Medium" if hours <= 12 else "Large"
    cost_type = project_category(payload.project_type)
    if payload.team is None:
        payload.team = len(roles_for(cost_type, tier, " ".join([payload.project_type, payload.description, *payload.work_items])))
    effort_ms = (perf_counter() - start) * 1000
    start = perf_counter()
    plan = schedule(hours, payload.features, payload.team, payload.deadline, tasks=payload.tasks,
                    utilization_pct=payload.utilization_pct, reserve_pct=payload.reserve_pct, task_estimates=effort.get("task_estimates"))
    cost = predict_project_cost(plan["estimated_hours"], tier, cost_type, payload.team, payload.description, effort.get("task_estimates"))
    cost_ms = (perf_counter() - start) * 1000
    start = perf_counter()
    result = project_result(payload.model_dump(), dict(raw_hours=hours, hours=hours,
        scope=tier, cost=cost, effort=effort, cost_category=cost_type), infer=True)
    risk = result["risk"]
    risk_ms = (perf_counter() - start) * 1000
    timings = [
        (2 if effort["model_2_semantic_hours"] is not None else 1, effort_ms, f"{plan['estimated_hours']} project hours, {tier} scope"),
        (4, risk_ms, f"Risk {risk['risk_level']} ({risk['risk_score']}/100)"),
        (3, effort_ms, f"Scope {tier}")]
    if cost.get("model_weight"):
        timings.append((5, cost_ms, f"PKR {cost['total_cost_pkr']:,.0f}"))
    return result, timings


@router.post("/estimates", status_code=201, response_model=EstimateResponse)
def create_estimate(payload: EstimateInput, user: User = Depends(member), db: Session = Depends(get_db)):
    key = str(payload.submission)
    existing = select(Estimate).join(Project).where(Estimate.submission == key, Project.owner_id == user.id)
    previous = db.scalar(existing)
    if previous:
        return {"id": previous.project_id, "result": live_result(db, previous)}
    try:
        result, timings = estimate_values(payload)
    except Exception as exc:
        logger.exception("Estimate calculation failed")
        raise HTTPException(503, "Estimation unavailable. No project was saved. Please retry.") from exc
    project = Project(owner_id=user.id, name=payload.name, description=payload.description, project_type=payload.project_type)
    db.add(project)
    db.flush()
    pid = project.id
    db.add(Estimate(project_id=pid, submission=key, inputs=payload.model_dump(exclude={"submission"}), result=result))
    confidence = result["risk"].get("confidence")
    for model, ms, summary in timings:
        db.add(ModelInferenceLog(model_id=model, user_id=user.id, project_id=pid, prediction_summary=summary,
                                 confidence_pct=float(str(confidence).rstrip("%")) if model == 4 and confidence is not None else None,
                                 model_version="unversioned", latency_ms=min(999999, round(ms, 2))))
    record(db, user, "project_estimated", f"Estimated {project.name} (#{pid}).")
    try:
        create_admin_notification(db, notif_type="project", title="New project estimate",
                                  description=f"{user.name} estimated {project.name} (#{pid}).")
        db.commit()
    except IntegrityError:
        db.rollback()
        previous = db.scalar(existing)
        if not previous:
            raise HTTPException(409, "Could not save this estimate.")
        return {"id": previous.project_id, "result": live_result(db, previous)}
    return {"id": pid, "result": result}


@router.post("/projects/{project_id}/request", status_code=201)
def request_development(project_id: int, payload: Development | None = None, user: User = Depends(member), db: Session = Depends(get_db)):
    project, estimate = owned(db, user, project_id)
    if estimate.request_id:
        raise HTTPException(409, "This project already has a request.")
    if payload and payload.withdraw:
        raise HTTPException(422, "Invalid new request.")
    estimate.inputs = {**estimate.inputs, **(payload or Development()).model_dump()}
    request = ProjectRequest(owner_id=user.id, name=project.name, description=clean_description(project.description),
                             project_type=project.project_type)
    db.add(request)
    db.flush()
    estimate.request_id = request.id
    record(db, user, "project_requested", f"Requested development of {project.name}.")
    create_admin_notification(db, notif_type="project", title="Development requested",
                              description=f"{user.name} submitted {project.name} for review.")
    request_id = request.id
    db.commit()
    return {"id": request_id}


@router.patch("/projects/{project_id}/request")
def revise_request(project_id: int, payload: Development | None = None,
                   user: User = Depends(member), db: Session = Depends(get_db)):
    project, estimate = owned(db, user, project_id)
    request = db.get(ProjectRequest, estimate.request_id, with_for_update=True) if estimate.request_id else None
    if not request or request.owner_id != user.id or request.status != "pending":
        raise HTTPException(409, "Only pending requests can be changed.")
    if not payload:
        raise HTTPException(422, "Specify request changes.")
    if not payload.withdraw:
        estimate.inputs = {**estimate.inputs, **payload.model_dump()}
        action = "updated"
    else:
        request.status = "withdrawn"
        estimate.request_id = None
        action = "withdrawn"
    record(db, user, "project_request_" + action, project.name)
    create_admin_notification(db, notif_type="project", title="Development request " + action,
                              description=f"{user.name} · {project.name}")
    db.commit()
    return {"saved": True}


@router.patch("/projects/{project_id}/plan")
def update_plan(project_id: int, payload: Plan, user: User = Depends(member), db: Session = Depends(get_db)):
    _, estimate = owned(db, user, project_id)
    current = live_result(db, estimate)
    actions = current["recommendations"]
    if payload.index >= len(actions):
        raise HTTPException(422, "Invalid recommendation.")
    completed = {actions[i] for i in completed_indices(estimate, current)}
    (completed.add if payload.applied else completed.discard)(actions[payload.index])
    estimate.completed = sorted(completed)
    db.commit()
    return {"saved": True}


def live_result(db, estimate):
    teams = assigned_teams(db, [estimate.project_id])
    return project_result(estimate.inputs, estimate.result, teams.get(estimate.project_id, []))


def snapshot(db, user):
    profile = db.get(WorkspaceProfile, user.id)
    prefs = Preferences(**(profile.preferences if profile else {}))
    seen = set(profile.seen if profile else [])
    events = []

    def event(key, title, description, when, url):
        events.append(dict(id=key, title=title, description=description,
                           date=when.isoformat(), url=url, read=key in seen))

    teams = assigned_teams(
        db, list(db.scalars(select(Project.id).where(Project.owner_id == user.id))))
    if prefs.project_alerts:
        for assignment, name, project_name in db.execute(select(Assignment, User.name, Project.name)
                .select_from(Assignment).join(Project, Project.id == Assignment.project_id)
                .join(Employee, Employee.id == Assignment.employee_id)
                .join(User, User.id == Employee.user_id).where(Project.owner_id == user.id)):
            event(f"team-{assignment.id}", "Team assigned", f"{name} joined {project_name}.",
                  assignment.assigned_at, f"/app/projects/{assignment.project_id}")

    projects = []
    for project, estimate in db.execute(select(Project, Estimate).outerjoin(Estimate, Estimate.project_id == Project.id)
            .where(Project.owner_id == user.id).order_by(Project.created_at.desc(), Project.id.desc())):
        pid = project.id
        item = dict(id=pid, name=project.name, description=clean_description(project.description), type=project.project_type,
                    status=project.status, created=project.created_at, team=[{k:v for k,v in m.items() if k != "skills"} for m in teams.get(pid, [])],
                    result=None, request_id=None, completed=[])
        if estimate:
            result = project_result(estimate.inputs, estimate.result, teams.get(pid, []))
            item.update(result=result, inputs=estimate.inputs, completed=completed_indices(estimate, result),
                        request_id=estimate.request_id)
            risk = result["risk"]
            if prefs.risk_alerts and not result.get("delivery") and (result["schedule_flags"] or risk["risk_level"].lower() in ("high", "critical")):
                event(f"risk-{pid}", "Risk review", project.name, estimate.created_at, f"/app/risks?project={pid}")
        if prefs.project_alerts:
            event(f"project-{pid}", "Estimate ready" if estimate else "Project added",
                  project.name, project.created_at, f"/app/projects/{pid}")
        projects.append(item)

    requests = []
    for req in db.scalars(select(ProjectRequest).where(ProjectRequest.owner_id == user.id)
                          .order_by(ProjectRequest.id.desc())):
        requests.append(dict(id=req.id, name=req.name, status=req.status, created=req.created_at))
        if req.reviewed_at:
            event(f"review-{req.id}-{req.status}", f"Request {req.status}", req.name, req.reviewed_at,
                  f"/app/recommendations?request={req.id}")
    for message, name in db.execute(select(ProjectMessage, ProjectRequest.name)
            .outerjoin(ProjectRequest, ProjectRequest.id == ProjectMessage.project_request_id)
            .where(or_(ProjectRequest.owner_id == user.id, ProjectMessage.direct_owner_id == user.id),
                   ProjectMessage.sender_id != user.id)
            .order_by(ProjectMessage.id.desc()).limit(100)):
        if message.seen_at:
            seen.add(f"chat-{message.id}")
        url = f"/app/messages?request={message.project_request_id}" if message.project_request_id else f"/app/messages?support={user.id}"
        event(f"chat-{message.id}", "Admin message", name or "General support", message.created_at, url)
    events.sort(key=lambda e: e["date"], reverse=True)
    details = profile.details if profile else {}
    return dict(user=dict(id=user.id, name=user.name, email=user.email, joined=user.created_at,
                          role=user.role, **details), settings=prefs, projects=projects,
                requests=requests, notifications=events[:200])


@router.get("")
def workspace(response: Response, user: User = Depends(member), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "private, no-store"
    return snapshot(db, user)


@router.patch("/notifications")
def mark_read(payload: Read, user: User = Depends(member), db: Session = Depends(get_db)):
    profile = profile_for_write(db, user)
    allowed = {event["id"] for event in snapshot(db, user)["notifications"]}
    if not set(payload.ids).issubset(allowed):
        raise HTTPException(404, "Notification no longer available.")
    profile.seen = list(dict.fromkeys(profile.seen + payload.ids))[-2000:]
    db.commit()
    return {"saved": True}
