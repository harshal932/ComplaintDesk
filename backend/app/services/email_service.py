import smtplib
from email.message import EmailMessage

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


def send_custom_email(to_email: str, subject: str, body: str) -> tuple[bool, str | None]:
    """Send an email via SMTP when configured; returns (sent_ok, error_detail)."""
    settings = get_settings()
    if not settings.is_smtp_configured:
        return (
            False,
            "SMTP is not configured on backend. Set SMTP_HOST and SMTP_FROM_EMAIL in backend .env.",
        )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body)

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as client:
            if settings.SMTP_USE_TLS:
                client.starttls()
            if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                client.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            client.send_message(msg)
        return True, None
    except Exception as exc:
        logger.warning("Failed to send custom email via SMTP: %s", type(exc).__name__)
        return False, f"SMTP delivery failed ({type(exc).__name__})."


def _send_email(to_email: str, subject: str, body: str) -> bool:
    """Send an email via SMTP when configured; returns True if dispatched."""
    ok, _ = send_custom_email(to_email, subject, body)
    return ok


def send_password_reset_email(to_email: str, reset_token: str) -> bool:
    settings = get_settings()
    reset_url = f"{settings.FRONTEND_ORIGIN.rstrip('/')}/reset-password?token={reset_token}"
    body = (
        "You requested a password reset for your ComplaintDesk account.\n\n"
        f"Use this link within {settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES} minutes:\n"
        f"{reset_url}\n\n"
        "If you did not request this reset, you can safely ignore this message."
    )
    return _send_email(to_email, "ComplaintDesk Password Reset", body)


def send_verification_email(to_email: str, verify_token: str) -> bool:
    settings = get_settings()
    verify_url = f"{settings.FRONTEND_ORIGIN.rstrip('/')}/login?verify_token={verify_token}"
    body = (
        "Verify your ComplaintDesk email address.\n\n"
        f"Verification link (expires in {settings.EMAIL_VERIFICATION_EXPIRE_HOURS} hours):\n"
        f"{verify_url}\n"
    )
    return _send_email(to_email, "Verify your ComplaintDesk Email", body)
