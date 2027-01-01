"""Only the current employee's assignments may enter the employee workspace."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.routes.employee_access import active_employee
from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.employee import Employee
from app.models.employee_message import EmployeeMessage as Message
from app.models.project import Project
from app.models.project_employee_assignment import ProjectEmployeeAssignment as Assignment
from app.models.task import Task
from app.models.task_assignment import TaskAssignment
from app.models.user import User
from app.models.weekly_plan import WeeklyPlan
from app.models.workspace import WorkspaceProfile

router = APIRouter(prefix="/api/employee", tags=["Employee workspace"])
Channel = Literal["admin", "team"]


class ProfileInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field(max_length=30)
    location: str = Field(max_length=150)
    bio: str = Field(max_length=600)


class Preferences(BaseModel):
    messages: bool = True
    projectUpdates: bool = True
    deadlineReminders: bool = True


class Receipt(BaseModel):
    ids: list[str] = Field(max_length=500)
    dismiss: bool | None = None


class Text(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


def profile_for(db, employee):
    profile = db.get(WorkspaceProfile, employee.user_id)
    if not profile:
        profile = WorkspaceProfile(user_id=employee.user_id, preferences={}, details={}, seen=[])
        db.add(profile)
    return profile


def stamp(value):
    return value.isoformat() + "Z" if value else None


def member(db, project_id, employee_id):
    row = db.scalar(select(Assignment).where(Assignment.project_id == project_id,
                                             Assignment.employee_id == employee_id))
    if not row:
        raise HTTPException(403, "This project is not assigned to the employee.")
    return row


@router.get("/workspace")
def workspace(employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    user = db.get(User, employee.user_id)
    profile = profile_for(db, employee)
    prefs = Preferences(**profile.preferences).model_dump()
    projects = {}
    notifications = []

    def notify(key, category, title, message, project, when, channel=None):
        preference = {"message": "messages", "deadline": "deadlineReminders"}.get(category, "projectUpdates")
        if prefs[preference]:
            notifications.append(dict(id=key, type=category, title=title, message=message,
                                      project=project.name, projectId=project.id, channel=channel,
                                      created=stamp(when), unread=key not in profile.seen))

    rows = db.execute(select(Project, Assignment).join(Assignment).where(
        Assignment.employee_id == employee.id).order_by(Assignment.assigned_at.desc()))
    for project, assignment in rows:
        projects[project.id] = dict(id=project.id, name=project.name, type=project.project_type,
                                    status=project.status, description=project.description,
                                    role=employee.job_title, assigned=stamp(assignment.assigned_at),
                                    members=[], tasks=[], plans=[])
        notify(f"assignment-{assignment.id}", "project", "Project assigned",
               f"You joined {project.name}.", project, assignment.assigned_at)

    if projects:
        assignment_ids = list(projects)
        for row, colleague, account in db.execute(
            select(Assignment, Employee, User).join(Employee, Assignment.employee_id == Employee.id)
            .join(User, Employee.user_id == User.id).where(Assignment.project_id.in_(assignment_ids))
            .order_by(User.name)
        ):
            projects[row.project_id]["members"].append(dict(
                id=colleague.id, name=account.name, role=colleague.job_title,
                current=colleague.id == employee.id))
        for plan in db.scalars(select(WeeklyPlan).where(WeeklyPlan.project_id.in_(assignment_ids))
                               .order_by(WeeklyPlan.week_start_date)):
            projects[plan.project_id]["plans"].append(dict(id=plan.id, start=plan.week_start_date,
                                                           end=plan.week_end_date))
        for task, project in db.execute(
            select(Task, Project).join(Project, Task.project_id == Project.id)
            .join(TaskAssignment, Task.id == TaskAssignment.task_id)
            .where(Task.project_id.in_(assignment_ids), TaskAssignment.employee_id == employee.id)
            .order_by(Task.due_date)
        ):
            projects[task.project_id]["tasks"].append(dict(
                id=task.id, title=task.title, description=task.description, status=task.status,
                priority=task.priority, deadline=task.due_date.date(), plan=task.weekly_plan_id,
                updated=stamp(task.updated_at)))
            notify(f"task-{task.id}-{task.updated_at.isoformat()}", "task", task.title,
                   task.status.replace("_", " ").title(), project, task.updated_at)
            if task.status.lower() not in ("completed", "done", "cancelled") and 0 <= (
                    task.due_date.date() - datetime.utcnow().date()).days <= 3:
                notify(f"deadline-{task.id}-{task.due_date.date()}", "deadline", "Deadline approaching",
                       f"{task.title} is due {task.due_date.date()}.", project, task.updated_at)
        incoming = (select(Message, Project, User).join(Project, Project.id == Message.project_id)
                    .join(User, User.id == Message.sender_id)
                    .where(Message.project_id.in_(assignment_ids), Message.sender_id != employee.user_id,
                           or_(Message.employee_id.is_(None), Message.employee_id == employee.id))
                    .order_by(Message.id.desc()).limit(100))
        for msg, project, sender in db.execute(incoming):
            notify(f"chat-{msg.id}", "message", f"Message from {sender.name}", msg.body[:140],
                   project, msg.created_at, "admin" if msg.employee_id else "team")

    notifications.sort(key=lambda item: item["created"], reverse=True)
    return dict(projects=list(projects.values()), notifications=notifications[:500],
                dismissed=profile.details.get("dismissed", []), preferences=prefs,
                profile=dict(id=employee.id, userId=user.id, name=user.name, email=user.email,
                             role=employee.job_title, phone=employee.phone or "", skills=employee.skills,
                             location=employee.location or "", joined=stamp(employee.created_at),
                             experience=employee.experience, bio=profile.details.get("bio", "")))


@router.put("/profile")
def save_profile(data: ProfileInput, employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    if len(data.name.strip()) < 2:
        raise HTTPException(422, "Enter your full name.")
    db.get(User, employee.user_id).name = data.name.strip()
    employee.phone, employee.location = data.phone.strip(), data.location.strip()
    profile = profile_for(db, employee)
    profile.details = {**profile.details, "bio": data.bio.strip()}
    db.commit()
    return {"saved": True}


@router.put("/preferences")
def preferences(data: Preferences, employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    profile_for(db, employee).preferences = data.model_dump()
    db.commit()
    return {"saved": True}


@router.patch("/notifications")
def receipts(data: Receipt, employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    db.get(User, employee.user_id, with_for_update=True)
    profile = profile_for(db, employee)
    keys = [value for value in data.ids if 0 < len(value) < 100]
    if data.dismiss is None:
        profile.seen = list(dict.fromkeys(profile.seen + keys))[-5000:]
    else:
        previous = profile.details.get("dismissed", [])
        updated = list(dict.fromkeys(previous + keys)) if data.dismiss else [k for k in previous if k not in keys]
        profile.details = {**profile.details, "dismissed": updated[-5000:]}
    db.commit()
    return {"saved": True}


def history(db, project_id, private_id, viewer, before):
    query = select(Message, User).join(User, Message.sender_id == User.id).where(
        Message.project_id == project_id, Message.employee_id == private_id)
    if before:
        query = query.where(Message.id < before)
    rows = db.execute(query.order_by(Message.id.desc()).limit(50)).all()
    return [dict(id=m.id, name=u.name, text=m.body, mine=m.sender_id == viewer, time=stamp(m.created_at))
            for m, u in reversed(rows)]


def post(db, project_id, private_id, sender, data):
    if not data.body.strip():
        raise HTTPException(422, "Enter a message.")
    msg = Message(project_id=project_id, employee_id=private_id, sender_id=sender.id,
                  body=data.body.strip())
    db.add(msg)
    db.commit()
    return {"id": msg.id}


@router.get("/projects/{project_id}/messages/{channel}")
def read_chat(project_id: int, channel: Channel, before: int | None = Query(None, gt=0),
              employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    member(db, project_id, employee.id)
    return history(db, project_id, employee.id if channel == "admin" else None, employee.user_id, before)


@router.post("/projects/{project_id}/messages/{channel}", status_code=201)
def send_chat(project_id: int, channel: Channel, data: Text,
              employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    member(db, project_id, employee.id)
    return post(db, project_id, employee.id if channel == "admin" else None, db.get(User, employee.user_id), data)


@router.get("/admin/threads")
def threads(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.execute(select(Project, Employee, User).select_from(Assignment)
                      .join(Project, Assignment.project_id == Project.id)
                      .join(Employee, Assignment.employee_id == Employee.id)
                      .join(User, Employee.user_id == User.id).where(User.status == "active")
                      .order_by(Project.name, User.name))
    return [dict(id=f"{p.id}/{e.id}", name=p.name, employee=u.name, email=u.email) for p, e, u in rows]


@router.get("/admin/threads/{project_id}/{employee_id}")
def admin_read(project_id: int, employee_id: int, before: int | None = Query(None, gt=0),
               admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    member(db, project_id, employee_id)
    return history(db, project_id, employee_id, admin.id, before)


@router.post("/admin/threads/{project_id}/{employee_id}", status_code=201)
def admin_send(project_id: int, employee_id: int, data: Text,
               admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    member(db, project_id, employee_id)
    return post(db, project_id, employee_id, admin, data)
