from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.complaint import AuditLog, SystemSettings
from app.models.user import User

DEFAULT_URGENT_KEYWORDS = (
    "fire,smoke,burn,burned,burning,shock,electrocut,explosion,exploded,injury,injured,"
    "hospital,threat,lawsuit,unsafe,hazard,toxic,bleeding,medical emergency,complete outage,"
    "data breach,unauthorized charge"
)


@dataclass(frozen=True)
class EffectiveSystemSettings:
    categories: list[str]
    urgent_keywords: list[str]
    sla_urgent_hours: int
    sla_high_hours: int
    sla_medium_hours: int
    sla_low_hours: int
    max_audio_size_bytes: int
    human_review_confidence_threshold: float
    notify_on_new_complaint: bool
    notify_on_urgent: bool
    notify_on_ai_failure: bool
    notify_on_human_review: bool
    notify_on_sla_breach: bool
    updated_at: datetime | None = None


def _parse_csv_list(raw: str, fallback: list[str]) -> list[str]:
    items = [part.strip() for part in raw.split(",") if part.strip()]
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        low = item.lower()
        if low not in seen:
            seen.add(low)
            result.append(item)
    return result or fallback


def get_effective_system_settings(db: Session) -> EffectiveSystemSettings:
    """Load singleton DB settings if present, falling back to environment defaults."""
    env = get_settings()
    row = db.scalar(select(SystemSettings).where(SystemSettings.id == 1))
    if row is None:
        return EffectiveSystemSettings(
            categories=env.categories_list,
            urgent_keywords=_parse_csv_list(DEFAULT_URGENT_KEYWORDS, ["fire", "unsafe", "injury"]),
            sla_urgent_hours=env.SLA_URGENT_HOURS,
            sla_high_hours=env.SLA_HIGH_HOURS,
            sla_medium_hours=env.SLA_MEDIUM_HOURS,
            sla_low_hours=env.SLA_LOW_HOURS,
            max_audio_size_bytes=env.MAX_AUDIO_SIZE_BYTES,
            human_review_confidence_threshold=env.HUMAN_REVIEW_CONFIDENCE_THRESHOLD,
            notify_on_new_complaint=True,
            notify_on_urgent=True,
            notify_on_ai_failure=True,
            notify_on_human_review=True,
            notify_on_sla_breach=True,
            updated_at=None,
        )

    return EffectiveSystemSettings(
        categories=_parse_csv_list(row.complaint_categories, env.categories_list),
        urgent_keywords=_parse_csv_list(row.urgent_keywords, []),
        sla_urgent_hours=row.sla_urgent_hours,
        sla_high_hours=row.sla_high_hours,
        sla_medium_hours=row.sla_medium_hours,
        sla_low_hours=row.sla_low_hours,
        max_audio_size_bytes=row.max_audio_size_bytes,
        human_review_confidence_threshold=row.human_review_confidence_threshold,
        notify_on_new_complaint=row.notify_on_new_complaint,
        notify_on_urgent=row.notify_on_urgent,
        notify_on_ai_failure=row.notify_on_ai_failure,
        notify_on_human_review=row.notify_on_human_review,
        notify_on_sla_breach=row.notify_on_sla_breach,
        updated_at=row.updated_at,
    )


def save_system_settings(
    db: Session,
    *,
    categories: list[str],
    urgent_keywords: list[str],
    sla_urgent_hours: int,
    sla_high_hours: int,
    sla_medium_hours: int,
    sla_low_hours: int,
    max_audio_size_bytes: int,
    human_review_confidence_threshold: float,
    notify_on_new_complaint: bool,
    notify_on_urgent: bool,
    notify_on_ai_failure: bool,
    notify_on_human_review: bool,
    notify_on_sla_breach: bool,
    admin_user: User,
) -> EffectiveSystemSettings:
    before = get_effective_system_settings(db)
    row = db.scalar(select(SystemSettings).where(SystemSettings.id == 1))
    clean_cats = _parse_csv_list(",".join(categories), ["Other"])
    clean_kw = _parse_csv_list(",".join(urgent_keywords), [])

    if row is None:
        row = SystemSettings(
            id=1,
            complaint_categories=",".join(clean_cats),
            urgent_keywords=",".join(clean_kw),
            sla_urgent_hours=sla_urgent_hours,
            sla_high_hours=sla_high_hours,
            sla_medium_hours=sla_medium_hours,
            sla_low_hours=sla_low_hours,
            max_audio_size_bytes=max_audio_size_bytes,
            human_review_confidence_threshold=human_review_confidence_threshold,
            notify_on_new_complaint=notify_on_new_complaint,
            notify_on_urgent=notify_on_urgent,
            notify_on_ai_failure=notify_on_ai_failure,
            notify_on_human_review=notify_on_human_review,
            notify_on_sla_breach=notify_on_sla_breach,
            updated_by_user_id=admin_user.id,
            updated_at=datetime.now(UTC),
        )
        db.add(row)
    else:
        row.complaint_categories = ",".join(clean_cats)
        row.urgent_keywords = ",".join(clean_kw)
        row.sla_urgent_hours = sla_urgent_hours
        row.sla_high_hours = sla_high_hours
        row.sla_medium_hours = sla_medium_hours
        row.sla_low_hours = sla_low_hours
        row.max_audio_size_bytes = max_audio_size_bytes
        row.human_review_confidence_threshold = human_review_confidence_threshold
        row.notify_on_new_complaint = notify_on_new_complaint
        row.notify_on_urgent = notify_on_urgent
        row.notify_on_ai_failure = notify_on_ai_failure
        row.notify_on_human_review = notify_on_human_review
        row.notify_on_sla_breach = notify_on_sla_breach
        row.updated_by_user_id = admin_user.id
        row.updated_at = datetime.now(UTC)

    db.add(
        AuditLog(
            actor_user_id=admin_user.id,
            complaint_id=None,
            action="settings.updated",
            details=(
                f"SLA(U/H/M/L): {before.sla_urgent_hours}/{before.sla_high_hours}/{before.sla_medium_hours}/{before.sla_low_hours}h "
                f"-> {sla_urgent_hours}/{sla_high_hours}/{sla_medium_hours}/{sla_low_hours}h; "
                f"threshold: {before.human_review_confidence_threshold} -> {human_review_confidence_threshold}; "
                f"max_upload: {before.max_audio_size_bytes} -> {max_audio_size_bytes}"
            ),
        )
    )
    db.commit()
    return get_effective_system_settings(db)
