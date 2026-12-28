"""Optional account alerts. Do not include project details or chat text in email."""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings
from app.models.user import User
from app.models.workspace import WorkspaceProfile

logger = logging.getLogger(__name__)


def queue_alert(tasks, db, owner_id, subject):
    profile = db.get(WorkspaceProfile, owner_id)
    if not profile or not profile.preferences.get("email_alerts"):
        return
    user = db.get(User, owner_id)
    if user and user.status == "active" and user.role == "user":
        tasks.add_task(send_alert, user.email, subject)


def send_alert(address, subject):
    try:
        message = EmailMessage()
        message["From"] = settings.smtp_email
        message["To"] = address
        message["Subject"] = "PlanWise AI · " + subject
        message.set_content("Sign in to PlanWise AI to read your update under Notifications. "
                            "You can turn off these emails in Settings.")
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=12) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(settings.smtp_email, settings.smtp_app_password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException, ValueError):
        logger.warning("Workspace notification email could not be delivered.")
