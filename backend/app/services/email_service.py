import smtplib
import ssl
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
    msg["From"] = settings.SMTP_FROM_EMAIL.strip()
    msg["To"] = to_email.strip()
    msg.set_content(body)

    protocol = settings.effective_smtp_protocol
    ssl_context = ssl.create_default_context()

    try:
        if protocol == "ssl":
            with smtplib.SMTP_SSL(
                settings.SMTP_HOST.strip(),
                settings.SMTP_PORT,
                timeout=15,
                context=ssl_context,
            ) as client:
                client.ehlo()
                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    client.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                client.send_message(msg)
        else:
            with smtplib.SMTP(settings.SMTP_HOST.strip(), settings.SMTP_PORT, timeout=15) as client:
                client.ehlo()
                if protocol == "starttls":
                    client.starttls(context=ssl_context)
                    client.ehlo()
                if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                    client.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                client.send_message(msg)
        return True, None
    except Exception as exc:
        logger.warning(
            "Failed to send custom email via SMTP (%s): %s", protocol, type(exc).__name__
        )
        return False, f"SMTP ({protocol.upper()}) delivery failed ({type(exc).__name__})."


def _send_email(to_email: str, subject: str, body: str) -> bool:
    """Send an email via SMTP when configured; returns True if dispatched."""
    ok, _ = send_custom_email(to_email, subject, body)
    return ok


def send_password_reset_email(to_email: str, reset_token: str) -> bool:
    settings = get_settings()
    reset_url = f"{settings.effective_frontend_origin}/reset-password?token={reset_token}"
    body = (
        "You requested a password reset for your ComplaintDesk account.\n\n"
        f"Use this link within {settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES} minutes:\n"
        f"{reset_url}\n\n"
        "If you did not request this reset, you can safely ignore this message."
    )
    return _send_email(to_email, "ComplaintDesk Password Reset", body)


def send_verification_email(to_email: str, verify_token: str) -> bool:
    settings = get_settings()
    verify_url = f"{settings.effective_frontend_origin}/login?verify_token={verify_token}"
    body = (
        "Verify your ComplaintDesk email address.\n\n"
        f"Verification link (expires in {settings.EMAIL_VERIFICATION_EXPIRE_HOURS} hours):\n"
        f"{verify_url}\n"
    )
    return _send_email(to_email, "Verify your ComplaintDesk Email", body)
