"""Employee credentials. Invitation and recovery links have distinct purposes."""
import logging
import secrets
from datetime import datetime, timedelta
from html import escape

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import security
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.database.connection import get_db
from app.models.employee import Employee
from app.models.employee_setup_token import EmployeeSetupToken as Link
from app.models.user import User
from app.schemas.employee_setup import EmployeePasswordSetupRequest as SetPassword
from app.services.email_service import send_email
from app.services.employee_setup_service import hash_setup_token

router = APIRouter(prefix="/api/employee", tags=["Employee access"])
logger = logging.getLogger(__name__)


class EmailInput(BaseModel):
    email: EmailStr


class Login(EmailInput):
    password: str = Field(min_length=1, max_length=128)


class ChangePassword(BaseModel):
    current: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=8, max_length=128)


def active_employee(db: Session = Depends(get_db),
                    credentials: HTTPAuthorizationCredentials = Depends(security)) -> Employee:
    denied = HTTPException(401, "Please sign in with an active employee account.")
    try:
        claims = decode_access_token(credentials.credentials)
        user_id = int(claims["sub"])
    except Exception:
        raise denied
    if claims.get("role") != "employee":
        raise HTTPException(403, "Employee access required.")
    employee = db.scalar(select(Employee).join(User).where(
        User.id == user_id, User.role == "employee", User.status == "active",
        User.password_hash.is_not(None), Employee.session_version == claims.get("staff_version"),
    ))
    if employee is None:
        raise denied
    return employee


def issue(employee):
    return {"access_token": create_access_token(employee.user_id, "employee",
                                                staff_version=employee.session_version)}


@router.post("/login")
def login(data: Login, db: Session = Depends(get_db)):
    row = db.execute(select(User, Employee).join(Employee).where(
        User.email == data.email.lower(), User.role == "employee", User.status == "active"
    )).first()
    if not row or not row.User.password_hash or not verify_password(data.password, row.User.password_hash):
        raise HTTPException(401, "Invalid credentials or inactive employee account.")
    result = issue(row.Employee)
    row.User.last_login_at = datetime.utcnow()
    db.commit()
    return result


def revoke_links(db, user_id):
    db.execute(update(Link).where(Link.user_id == user_id, Link.used_at.is_(None))
               .values(used_at=datetime.utcnow()))


def finish_password(db, user, employee, password):
    if user.password_hash and verify_password(password, user.password_hash):
        raise HTTPException(400, "Choose a different password.")
    if not password.strip():
        raise HTTPException(400, "Enter a valid password.")
    user.password_hash = hash_password(password)
    user.status = "active"
    employee.session_version += 1
    revoke_links(db, user.id)
    db.commit()


def complete_link(db: Session, data: SetPassword, *, recovery: bool):
    # Lock in the same order as resend and password changes. Recheck after waiting.
    digest = hash_setup_token(data.token)
    user_id = db.scalar(select(Link.user_id).where(Link.token_hash == digest))
    invalid = HTTPException(400, "Invalid, expired or already used link.")
    if not user_id or data.token.startswith("reset.") != recovery:
        raise invalid
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    employee = db.scalar(select(Employee).where(Employee.user_id == user_id).with_for_update())
    link = db.scalar(select(Link).where(Link.token_hash == digest, Link.used_at.is_(None),
                                        Link.expires_at > datetime.utcnow()).with_for_update())
    expected = "active" if recovery else "pending_setup"
    if not user or not employee or not link or user.role != "employee" or user.status != expected:
        raise invalid
    if bool(user.password_hash) != recovery:
        raise invalid
    finish_password(db, user, employee, data.password)
    return {"message": "Password saved. Sign in with your work email."}


@router.post("/reset-password")
def reset(data: SetPassword, db: Session = Depends(get_db)):
    return complete_link(db, data, recovery=True)


def deliver_reset(email, token):
    url = escape(settings.frontend_url.rstrip("/") + "/employee/reset-password#token=" + token)
    try:
        send_email(to_email=email, subject="Reset your PlanWise employee password",
                   html_content=f'<p><a href="{url}">Reset employee password</a></p>'
                                '<p>This single-use link expires in 30 minutes. If you did not request it, ignore this email.</p>')
    except Exception:
        logger.error("Employee password recovery email could not be delivered.")


@router.post("/forgot-password", status_code=202)
def forgot(data: EmailInput, background: BackgroundTasks, db: Session = Depends(get_db)):
    response = {"message": "If this work email has an active employee account, a reset link will arrive shortly."}
    user = db.scalar(select(User).join(Employee).where(
        User.email == data.email.lower(), User.role == "employee", User.status == "active",
        User.password_hash.is_not(None)).with_for_update())
    if not user:
        return response
    now = datetime.utcnow()
    if db.scalar(select(Link.id).where(Link.user_id == user.id, Link.used_at.is_(None),
                                       Link.created_at > now - timedelta(minutes=1))):
        return response
    revoke_links(db, user.id)
    token = "reset." + secrets.token_urlsafe(32)
    db.add(Link(user_id=user.id, token_hash=hash_setup_token(token), expires_at=now + timedelta(minutes=30)))
    db.commit()
    background.add_task(deliver_reset, user.email, token)
    return response


@router.post("/change-password")
def change(data: ChangePassword, employee: Employee = Depends(active_employee), db: Session = Depends(get_db)):
    user = db.get(User, employee.user_id, with_for_update=True, populate_existing=True)
    if user.status != "active" or user.role != "employee":
        raise HTTPException(401, "Employee access has been revoked.")
    if not user.password_hash or not verify_password(data.current, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    db.refresh(employee, with_for_update=True)
    finish_password(db, user, employee, data.password)
    return issue(employee)
