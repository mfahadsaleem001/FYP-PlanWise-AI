from datetime import datetime, timedelta
import hashlib
import hmac
import secrets
import smtplib
from email.message import EmailMessage

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, require_admin
from app.core.security import create_access_token, hash_password, verify_password
from app.database.connection import get_db
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
)
from app.services.activity_log_service import create_activity_log
from app.services.user_service import create_user, get_user_by_email


router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"],
)

# ============================================================
# OTP / RESET TOKEN STORE (IN-MEMORY, EXPIRY-BOUND)
# ============================================================

MAX_OTP_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 45

_RESET_OTPS: dict[str, dict] = {}
_VERIFIED_RESET_TOKENS: dict[str, dict] = {}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    role: str | None = None


class VerifyResetCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=4, max_length=6)
    role: str | None = None


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str | None = Field(default=None, min_length=4, max_length=6)
    reset_token: str | None = None
    new_password: str = Field(min_length=8, max_length=128)
    role: str | None = None


def _hash_code(code: str) -> str:
    secret = settings.jwt_secret_key
    return hashlib.sha256(f"{secret}:{code}".encode("utf-8")).hexdigest()


def _cleanup_expired_records(now: datetime) -> None:
    expired_otps = [
        key for key, val in _RESET_OTPS.items() if now > val["expires_at"]
    ]
    for key in expired_otps:
        _RESET_OTPS.pop(key, None)

    expired_tokens = [
        key for key, val in _VERIFIED_RESET_TOKENS.items() if now > val["expires_at"]
    ]
    for key in expired_tokens:
        _VERIFIED_RESET_TOKENS.pop(key, None)


def _validate_role_match(user: User, requested_role: str | None) -> None:
    if user.role == "employee":
        raise HTTPException(403, "Use Forgot Password on the employee sign-in page.")
    if requested_role and requested_role.strip().lower() == "admin" and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This email is not registered as an administrator account.",
        )


def _send_otp_email(recipient_email: str, otp_code: str, ttl_minutes: int) -> None:
    smtp_email = settings.smtp_email
    smtp_password = settings.smtp_app_password
    smtp_host = settings.smtp_host
    smtp_port = int(settings.smtp_port)

    if not smtp_email or not smtp_password:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is not configured on the server.",
        )

    msg = EmailMessage()
    msg["Subject"] = "PlanWise AI — Password Reset OTP"
    msg["From"] = smtp_email
    msg["To"] = recipient_email
    msg.set_content(
        f"Your PlanWise AI password reset OTP is: {otp_code}\n\n"
        f"This code expires in {ttl_minutes} minutes. "
        "If you did not request this reset, ignore this email."
    )

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_email, smtp_password)
        server.send_message(msg)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
)
def register(
    register_data: RegisterRequest,
    db: Session = Depends(get_db),
):
    existing_user = get_user_by_email(
        db,
        register_data.email,
    )

    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )

    user = create_user(
        db=db,
        name=register_data.name,
        email=register_data.email,
        password=register_data.password,
        role="user",
    )

    create_activity_log(
        db=db,
        user_id=user.id,
        action="user_registered",
        category="user",
        description=f"{user.name} created a new PlanWise account.",
    )

    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "status": user.status,
    }


@router.post(
    "/login",
    response_model=TokenResponse,
)
def login(
    login_data: LoginRequest,
    db: Session = Depends(get_db),
):
    user = get_user_by_email(
        db,
        login_data.email,
    )

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.role == "employee" or user.status != "active" or not user.password_hash:
        raise HTTPException(401, "Use the correct sign-in page for your active account.")

    if not verify_password(
        login_data.password,
        user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    user.last_login_at = datetime.utcnow()

    db.commit()
    db.refresh(user)

    create_activity_log(
        db=db,
        user_id=user.id,
        action="login",
        category="user",
        description=f"{user.name} signed in successfully.",
    )

    access_token = create_access_token(
        user_id=user.id,
        role=user.role,
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
    }


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    _cleanup_expired_records(now)

    normalized_email = payload.email.strip().lower()
    user = get_user_by_email(db, normalized_email)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with this email address.",
        )

    _validate_role_match(user, payload.role)

    existing = _RESET_OTPS.get(normalized_email)
    if existing and existing.get("sent_at"):
        elapsed = (now - existing["sent_at"]).total_seconds()
        if elapsed < RESEND_COOLDOWN_SECONDS:
            retry_after = int(RESEND_COOLDOWN_SECONDS - elapsed)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {retry_after} seconds before requesting another OTP.",
            )

    ttl_minutes = getattr(settings, "otp_expire_minutes", 10)
    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = now + timedelta(minutes=ttl_minutes)

    _RESET_OTPS[normalized_email] = {
        "code_hash": _hash_code(otp_code),
        "expires_at": expires_at,
        "sent_at": now,
        "attempts": 0,
    }

    _send_otp_email(normalized_email, otp_code, ttl_minutes)

    return {"message": "Verification OTP sent to your email."}


@router.post("/verify-reset-code")
def verify_reset_code(
    payload: VerifyResetCodeRequest,
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    _cleanup_expired_records(now)

    normalized_email = payload.email.strip().lower()
    user = get_user_by_email(db, normalized_email)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with this email address.",
        )

    _validate_role_match(user, payload.role)

    record = _RESET_OTPS.get(normalized_email)
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active OTP found. Please request a new code.",
        )

    if now > record["expires_at"]:
        _RESET_OTPS.pop(normalized_email, None)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP has expired. Please request a new code.",
        )

    if record["attempts"] >= MAX_OTP_ATTEMPTS:
        _RESET_OTPS.pop(normalized_email, None)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many invalid attempts. Please request a new OTP.",
        )

    if not hmac.compare_digest(
        record["code_hash"], _hash_code(payload.code.strip())
    ):
        record["attempts"] += 1
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification OTP.",
        )

    _RESET_OTPS.pop(normalized_email, None)

    token_ttl_minutes = getattr(settings, "reset_token_expire_minutes", 15)
    reset_token = secrets.token_urlsafe(32)
    _VERIFIED_RESET_TOKENS[reset_token] = {
        "email": normalized_email,
        "role": user.role,
        "expires_at": now + timedelta(minutes=token_ttl_minutes),
    }

    return {
        "verified": True,
        "reset_token": reset_token,
    }


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    _cleanup_expired_records(now)

    normalized_email = payload.email.strip().lower()
    user = get_user_by_email(db, normalized_email)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with this email address.",
        )

    _validate_role_match(user, payload.role)

    token_valid = False
    if payload.reset_token:
        token_record = _VERIFIED_RESET_TOKENS.get(payload.reset_token)
        if (
            token_record
            and token_record["email"] == normalized_email
            and token_record.get("role", user.role) == user.role
            and now <= token_record["expires_at"]
        ):
            token_valid = True
            _VERIFIED_RESET_TOKENS.pop(payload.reset_token, None)

    if not token_valid and payload.code:
        otp_record = _RESET_OTPS.get(normalized_email)
        if (
            otp_record
            and now <= otp_record["expires_at"]
            and hmac.compare_digest(
                otp_record["code_hash"], _hash_code(payload.code.strip())
            )
        ):
            token_valid = True
            _RESET_OTPS.pop(normalized_email, None)

    if not token_valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP verification is required before resetting password.",
        )

    user.password_hash = hash_password(payload.new_password)
    db.commit()

    create_activity_log(
        db=db,
        user_id=user.id,
        action="password_reset",
        category="user",
        description=f"{user.name} reset their account password via OTP.",
    )

    return {"message": "Password updated successfully."}


@router.get("/me")
def get_my_profile(
    current_user: User = Depends(get_current_user),
):
    return {
        "id": current_user.id,
        "name": current_user.name,
        "email": current_user.email,
        "role": current_user.role,
        "status": current_user.status,
    }


@router.get("/admin-test")
def admin_test(
    current_admin: User = Depends(require_admin),
):
    return {
        "message": "Admin authorization successful",
        "admin_id": current_admin.id,
        "role": current_admin.role,
    }
