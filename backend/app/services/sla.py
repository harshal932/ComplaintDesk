from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.complaint import Complaint, Notification
from app.models.enums import ComplaintPriority, ComplaintStatus, UserRole
from app.models.user import User
from app.services.settings_service import EffectiveSystemSettings, get_effective_system_settings


def compute_sla_metrics(
    created_at: datetime,
    priority: str | None,
    complaint_status: str,
    effective: EffectiveSystemSettings | None = None,
) -> tuple[float, datetime, bool, float]:
    """Return (age_hours, sla_due_at, is_overdue, time_remaining_hours)."""
    created_utc = (
        created_at.replace(tzinfo=UTC) if created_at.tzinfo is None else created_at.astimezone(UTC)
    )
    now = datetime.now(UTC)

    if effective is not None:
        urgent_h = effective.sla_urgent_hours
        high_h = effective.sla_high_hours
        medium_h = effective.sla_medium_hours
        low_h = effective.sla_low_hours
    else:
        settings = get_settings()
        urgent_h = settings.SLA_URGENT_HOURS
        high_h = settings.SLA_HIGH_HOURS
        medium_h = settings.SLA_MEDIUM_HOURS
        low_h = settings.SLA_LOW_HOURS

    if priority == ComplaintPriority.URGENT.value:
        sla_hours = urgent_h
    elif priority == ComplaintPriority.HIGH.value:
        sla_hours = high_h
    elif priority == ComplaintPriority.MEDIUM.value:
        sla_hours = medium_h
    else:
        sla_hours = low_h

    sla_due_at = created_utc + timedelta(hours=sla_hours)
    age_hours = max(0.0, round((now - created_utc).total_seconds() / 3600.0, 1))
    remaining_hours = round((sla_due_at - now).total_seconds() / 3600.0, 1)
    is_overdue = (
        complaint_status not in {ComplaintStatus.RESOLVED.value, ComplaintStatus.CLOSED.value}
        and now > sla_due_at
    )
    return age_hours, sla_due_at, is_overdue, remaining_hours


def emit_sla_notifications_if_due(db: Session) -> None:
    """Create deduplicated in-app notifications for approaching or overdue SLA complaints."""
    effective = get_effective_system_settings(db)
    if not effective.notify_on_sla_breach:
        return

    unresolved = db.scalars(
        select(Complaint).where(
            Complaint.complaint_status.not_in(
                [ComplaintStatus.RESOLVED.value, ComplaintStatus.CLOSED.value]
            )
        )
    ).all()
    if not unresolved:
        return

    active_admins = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
    ).all()
    if not active_admins:
        return

    existing_sla_keys = set(
        db.execute(
            select(Notification.user_id, Notification.complaint_id, Notification.title).where(
                Notification.complaint_id.is_not(None),
                Notification.title.in_(["SLA overdue", "SLA deadline approaching"]),
            )
        ).all()
    )

    added = False
    for c in unresolved:
        _, _, is_overdue, remaining_hours = compute_sla_metrics(
            c.created_at, c.priority, c.complaint_status, effective
        )
        if is_overdue:
            title = "SLA overdue"
            kind = "error"
            msg = f"Complaint {str(c.id)[:8]} ({c.product or 'Audio'}) exceeded its SLA deadline."
        elif 0.0 <= remaining_hours <= 1.0:
            title = "SLA deadline approaching"
            kind = "warning"
            msg = f"Complaint {str(c.id)[:8]} has {remaining_hours}h remaining before SLA breach."
        else:
            continue

        recipients = list(active_admins)
        if c.assigned_agent_id and c.assigned_agent_id not in recipients:
            recipients.append(c.assigned_agent_id)

        for uid in recipients:
            if (uid, c.id, title) not in existing_sla_keys:
                db.add(
                    Notification(
                        user_id=uid,
                        complaint_id=c.id,
                        title=title,
                        message=msg,
                        kind=kind,
                    )
                )
                existing_sla_keys.add((uid, c.id, title))
                added = True

    if added:
        db.commit()
