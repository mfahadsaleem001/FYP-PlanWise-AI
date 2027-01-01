"""Owner-scoped support and project conversations shared by the two panels."""
from dataclasses import dataclass
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.project_message import ProjectMessage as Message
from app.models.project_request import ProjectRequest
from app.models.user import User
from app.schemas.project_message import MessageReceipt, ProjectMessageCreate, ProjectMessageResponse
from app.services.admin_notifications import create_admin_notification
from app.services.workspace_alerts import queue_alert

router = APIRouter(prefix="/api/project-requests", tags=["Project Messages"])


def participant(user: User = Depends(get_current_user)):
    if user.role not in ("admin", "user") or user.status != "active":
        raise HTTPException(403, "Messaging is unavailable for this account.")
    return user


@dataclass(frozen=True)
class Conversation:
    owner_id: int
    request: ProjectRequest | None = None

    @property
    def condition(self):
        if self.request is None:
            return Message.direct_owner_id == self.owner_id
        return Message.project_request_id == self.request.id


def resolve(db, user, key):
    kind, _, raw_id = key.partition("-")
    if not raw_id.isdecimal() or len(raw_id) > 10 or int(raw_id) > 2147483647:
        raise HTTPException(404, "Conversation not found")
    identifier = int(raw_id)
    if kind == "project":
        request = db.get(ProjectRequest, identifier)
        if request is None:
            raise HTTPException(404, "Project request not found")
        thread = Conversation(request.owner_id, request)
    elif kind == "support":
        if user.role != "admin" and identifier != user.id:
            raise HTTPException(403, "Private conversation")
        owner = db.get(User, identifier)
        if not owner or owner.role != "user":
            raise HTTPException(404, "User not found")
        thread = Conversation(identifier)
    else:
        raise HTTPException(404, "Conversation not found")
    if user.role != "admin" and thread.owner_id != user.id:
        raise HTTPException(403, "You cannot access this conversation")
    return thread


def incoming(user):
    # Admins share one inbox. Another admin cannot acknowledge an admin reply.
    if user.role == "admin":
        return Message.sender_id.in_(select(User.id).where(User.role == "user"))
    return Message.sender_id != user.id


@router.get("/inbox/threads")
def inbox(db: Session = Depends(get_db), user: User = Depends(participant)):
    owners = select(User.id, User.name).where(User.role == "user")
    projects = select(ProjectRequest)
    if user.role == "user":
        owners = owners.where(User.id == user.id)
        projects = projects.where(ProjectRequest.owner_id == user.id)
    names = dict(db.execute(owners).all())
    threads = {}

    def add(key, owner, title, status=None):
        threads[key] = dict(key=key, owner=names.get(owner, "User"), title=title,
                            status=status, unread=0, latest=None, preview="", last_id=0)

    if user.role == "user":
        add(f"support-{user.id}", user.id, "General support")
    for project in db.scalars(projects.order_by(ProjectRequest.id.desc())):
        add(f"project-{project.id}", project.owner_id, project.name, project.status)

    # One aggregate for all previews, including conversations with no unread messages.
    unread = case((incoming(user) & Message.seen_at.is_(None), 1), else_=0)
    summary = select(func.max(Message.id).label("last_id"), func.sum(unread).label("unread"))
    if user.role == "user":
        own_requests = select(ProjectRequest.id).where(ProjectRequest.owner_id == user.id)
        summary = summary.where((Message.direct_owner_id == user.id) |
                                Message.project_request_id.in_(own_requests))
    summary = summary.group_by(Message.direct_owner_id, Message.project_request_id).subquery()
    query = select(Message, summary.c.unread).join(summary, summary.c.last_id == Message.id)
    for msg, count in db.execute(query):
        key = f"project-{msg.project_request_id}" if msg.project_request_id else f"support-{msg.direct_owner_id}"
        if key not in threads and msg.direct_owner_id in names:
            add(key, msg.direct_owner_id, "General support")
        if key in threads:
            threads[key].update(unread=count, latest=msg.created_at, preview=msg.message[:120], last_id=msg.id)
    return sorted(threads.values(), key=lambda row: -row["last_id"])


def present(msg, sender):
    return ProjectMessageResponse(
        id=msg.id, project_request_id=msg.project_request_id, sender_id=msg.sender_id,
        sender_name=sender.name, sender_role=sender.role, message=msg.message,
        created_at=msg.created_at, seen_at=msg.seen_at,
    )


def history(db, thread, before=None, limit=None):
    query = select(Message, User).join(User, Message.sender_id == User.id).where(thread.condition)
    if before:
        query = query.where(Message.id < before)
    rows = db.execute(query.order_by(Message.id.desc()).limit(limit)).all()
    return [present(msg, sender) for msg, sender in reversed(rows)]


@router.get("/inbox/{key}/history", response_model=list[ProjectMessageResponse])
def read_thread(key: str, before: int | None = Query(None, gt=0, le=2147483647),
                db: Session = Depends(get_db), user: User = Depends(participant)):
    return history(db, resolve(db, user, key), before, 50)


@router.patch("/inbox/{key}/seen")
def mark_seen(key: str, receipt: MessageReceipt, db: Session = Depends(get_db),
              user: User = Depends(participant)):
    thread = resolve(db, user, key)
    result = db.execute(update(Message).where(
        thread.condition, incoming(user), Message.seen_at.is_(None), Message.id.in_(receipt.ids)
    ).values(seen_at=datetime.utcnow()).execution_options(synchronize_session=False))
    db.commit()
    return {"updated": result.rowcount}


def publish(db, user, thread, payload, tasks):
    body = payload.message.strip()
    if not body:
        raise HTTPException(422, "Message cannot be empty")
    request = thread.request
    if request and request.status == "withdrawn":
        raise HTTPException(409, "This request has been withdrawn.")
    msg = Message(project_request_id=request.id if request else None,
                  direct_owner_id=None if request else thread.owner_id,
                  sender_id=user.id, message=body)
    if user.role == "user":
        topic = request.name if request else "General support"
        create_admin_notification(db, notif_type="project", title="New project message" if request else "New support message",
                                  description=f"{user.name} · {topic}")
    db.add(msg)
    db.commit()
    db.refresh(msg)
    if user.role == "admin":
        queue_alert(tasks, db, thread.owner_id, "New message from your administrator")
    return present(msg, user)


@router.post("/inbox/{key}/history", response_model=ProjectMessageResponse, status_code=201)
def reply(key: str, payload: ProjectMessageCreate, tasks: BackgroundTasks,
          db: Session = Depends(get_db), user: User = Depends(participant)):
    return publish(db, user, resolve(db, user, key), payload, tasks)


# Preserve the existing project request dialog and API clients.
@router.get("/{request_id}/messages", response_model=list[ProjectMessageResponse])
def get_messages(request_id: int, db: Session = Depends(get_db), user: User = Depends(participant)):
    return history(db, resolve(db, user, f"project-{request_id}"))


@router.post("/{request_id}/messages", response_model=ProjectMessageResponse, status_code=201)
def send_message(request_id: int, payload: ProjectMessageCreate, tasks: BackgroundTasks,
                 db: Session = Depends(get_db), user: User = Depends(participant)):
    return publish(db, user, resolve(db, user, f"project-{request_id}"), payload, tasks)

