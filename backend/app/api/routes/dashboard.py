from collections import Counter
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.api.routes.complaints import _to_summary
from app.core.config import get_settings
from app.core.database import get_db
from app.models.complaint import AuditLog, Complaint, ComplaintStatusHistory
from app.models.enums import (
    ComplaintPriority,
    ComplaintSentiment,
    ComplaintStatus,
    ProcessingState,
    UserRole,
)
from app.models.user import User
from app.schemas.complaint import (
    AdminSettingsOut,
    AdminSettingsUpdateRequest,
    AuditLogOut,
    CategoryCount,
    CustomerDashboardOut,
    DashboardStatsOut,
    LanguageCount,
    PriorityCount,
    ProductCount,
    RecentActivityItem,
    SentimentCount,
    SentimentTrendPoint,
    StatusCount,
    ThemeCount,
    TimeSeriesPoint,
)
from app.services.settings_service import get_effective_system_settings, save_system_settings
from app.services.sla import compute_sla_metrics, emit_sla_notifications_if_due

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


@router.get("/customer", response_model=CustomerDashboardOut)
def get_customer_dashboard(
    q: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CustomerDashboardOut:
    effective = get_effective_system_settings(db)
    base_stmt = (
        select(Complaint)
        .where(Complaint.customer_id == current_user.id)
        .options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
        )
        .order_by(Complaint.created_at.desc())
    )
    all_complaints = db.scalars(base_stmt).unique().all()

    if q and q.strip():
        term = f"%{q.strip()}%"
        filtered_stmt = base_stmt.where(
            or_(
                cast(Complaint.id, String).ilike(term),
                Complaint.product.ilike(term),
                Complaint.category.ilike(term),
                Complaint.summary.ilike(term),
                Complaint.customer_note.ilike(term),
            )
        )
        recent_rows = db.scalars(filtered_stmt).unique().all()[:10]
    else:
        recent_rows = all_complaints[:5]

    in_flight_states = {
        ProcessingState.QUEUED.value,
        ProcessingState.TRANSCRIBING.value,
        ProcessingState.ANALYZING.value,
    }
    return CustomerDashboardOut(
        total_complaints=len(all_complaints),
        pending_complaints=sum(
            1 for c in all_complaints if c.complaint_status == ComplaintStatus.PENDING.value
        ),
        in_progress_complaints=sum(
            1 for c in all_complaints if c.complaint_status == ComplaintStatus.IN_PROGRESS.value
        ),
        resolved_complaints=sum(
            1 for c in all_complaints if c.complaint_status == ComplaintStatus.RESOLVED.value
        ),
        processing_in_flight=sum(
            1 for c in all_complaints if c.processing_state in in_flight_states
        ),
        processing_failed=sum(
            1 for c in all_complaints if c.processing_state == ProcessingState.FAILED.value
        ),
        recent_complaints=[_to_summary(item, effective) for item in recent_rows],
    )


def _bucket_key(day_val: date, granularity: str) -> str:
    if granularity == "weekly":
        iso_year, iso_week, _ = day_val.isocalendar()
        return f"{iso_year}-W{iso_week:02d}"
    if granularity == "monthly":
        return f"{day_val.year:04d}-{day_val.month:02d}"
    return day_val.isoformat()


@router.get("/stats", response_model=DashboardStatsOut)
def get_dashboard_stats(
    days: int = Query(default=14, ge=7, le=365),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    granularity: Literal["daily", "weekly", "monthly"] = Query(default="daily"),
    product: str | None = Query(default=None, max_length=150),
    category: str | None = Query(default=None, max_length=64),
    priority: ComplaintPriority | None = Query(default=None),
    sentiment: ComplaintSentiment | None = Query(default=None),
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    language: str | None = Query(default=None, max_length=32),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPPORT_AGENT, UserRole.ADMIN)),
) -> DashboardStatsOut:
    emit_sla_notifications_if_due(db)
    effective = get_effective_system_settings(db)

    complaint_stmt = (
        select(Complaint)
        .options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
            joinedload(Complaint.status_history),
        )
        .order_by(Complaint.created_at.desc())
    )
    if current_user.role == UserRole.SUPPORT_AGENT.value:
        complaint_stmt = complaint_stmt.where(Complaint.assigned_agent_id == current_user.id)

    if date_from is not None:
        complaint_stmt = complaint_stmt.where(
            Complaint.created_at >= datetime.combine(date_from, time.min, tzinfo=UTC)
        )
    if date_to is not None:
        complaint_stmt = complaint_stmt.where(
            Complaint.created_at < datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=UTC)
        )
    if product and product.strip():
        complaint_stmt = complaint_stmt.where(Complaint.product.ilike(f"%{product.strip()}%"))
    if category and category.strip():
        complaint_stmt = complaint_stmt.where(Complaint.category == category.strip())
    if priority is not None:
        complaint_stmt = complaint_stmt.where(Complaint.priority == priority.value)
    if sentiment is not None:
        complaint_stmt = complaint_stmt.where(Complaint.sentiment == sentiment.value)
    if status_filter is not None:
        complaint_stmt = complaint_stmt.where(Complaint.complaint_status == status_filter.value)
    if language and language.strip():
        complaint_stmt = complaint_stmt.where(Complaint.language.ilike(language.strip()))

    complaints = db.scalars(complaint_stmt).unique().all()
    today = datetime.now(UTC).date()

    total_complaints = len(complaints)
    open_complaints = sum(
        1
        for c in complaints
        if c.complaint_status not in {ComplaintStatus.RESOLVED.value, ComplaintStatus.CLOSED.value}
    )
    new_complaints_today = sum(
        1 for c in complaints if _ensure_utc(c.created_at).date() == today
    )
    pending_complaints = sum(
        1
        for c in complaints
        if c.complaint_status in {ComplaintStatus.PENDING.value, ComplaintStatus.NEW.value}
    )
    in_progress_complaints = sum(
        1 for c in complaints if c.complaint_status == ComplaintStatus.IN_PROGRESS.value
    )
    resolved_complaints = sum(
        1 for c in complaints if c.complaint_status == ComplaintStatus.RESOLVED.value
    )
    urgent_and_high_complaints = sum(
        1
        for c in complaints
        if c.priority in {ComplaintPriority.URGENT.value, ComplaintPriority.HIGH.value}
    )
    needs_human_review_complaints = sum(1 for c in complaints if c.needs_human_review)
    failed_processing_complaints = sum(
        1 for c in complaints if c.processing_state == ProcessingState.FAILED.value
    )
    overdue_complaints = sum(
        1
        for c in complaints
        if compute_sla_metrics(c.created_at, c.priority, c.complaint_status, effective)[2]
    )

    # Real average resolution time (hours) from created_at to resolution timestamp
    resolution_durations: list[float] = []
    for c in complaints:
        if c.complaint_status in {ComplaintStatus.RESOLVED.value, ComplaintStatus.CLOSED.value}:
            resolved_events = [
                h.created_at
                for h in c.status_history
                if h.new_status in {ComplaintStatus.RESOLVED.value, ComplaintStatus.CLOSED.value}
            ]
            resolved_at = max(resolved_events) if resolved_events else c.updated_at
            delta_hours = (
                _ensure_utc(resolved_at) - _ensure_utc(c.created_at)
            ).total_seconds() / 3600.0
            resolution_durations.append(max(0.0, delta_hours))
    avg_resolution_hours = (
        round(sum(resolution_durations) / len(resolution_durations), 1)
        if resolution_durations
        else None
    )

    score_values = [c.sentiment_score for c in complaints if c.sentiment_score is not None]
    avg_sentiment_score = (
        round(sum(score_values) / len(score_values), 2) if score_values else None
    )

    end_day = date_to or today
    start_day = date_from or (end_day - timedelta(days=days - 1))
    span_days = max(1, min(365, (end_day - start_day).days + 1))

    ordered_buckets: list[str] = []
    seen_buckets: set[str] = set()
    for offset in range(span_days):
        key = _bucket_key(start_day + timedelta(days=offset), granularity)
        if key not in seen_buckets:
            seen_buckets.add(key)
            ordered_buckets.append(key)

    bucket_counts: Counter[str] = Counter()
    sentiment_buckets: dict[str, dict[str, int]] = {
        b: {"Positive": 0, "Neutral": 0, "Negative": 0} for b in ordered_buckets
    }
    for c in complaints:
        created_date = _ensure_utc(c.created_at).date()
        if start_day <= created_date <= end_day:
            bkey = _bucket_key(created_date, granularity)
            bucket_counts[bkey] += 1
            if bkey in sentiment_buckets and c.sentiment in {"Positive", "Neutral", "Negative"}:
                sentiment_buckets[bkey][c.sentiment] += 1

    complaints_over_time = [
        TimeSeriesPoint(date=bkey, count=bucket_counts.get(bkey, 0))
        for bkey in ordered_buckets
    ]
    sentiment_over_time = [
        SentimentTrendPoint(
            date=bkey,
            positive=sentiment_buckets[bkey]["Positive"],
            neutral=sentiment_buckets[bkey]["Neutral"],
            negative=sentiment_buckets[bkey]["Negative"],
        )
        for bkey in ordered_buckets
    ]

    cat_counter = Counter(c.category or "Uncategorized" for c in complaints)
    by_category = [
        CategoryCount(category=cat, count=cnt)
        for cat, cnt in sorted(cat_counter.items(), key=lambda x: (-x[1], x[0]))
    ]

    priority_order = [
        ComplaintPriority.URGENT.value,
        ComplaintPriority.HIGH.value,
        ComplaintPriority.MEDIUM.value,
        ComplaintPriority.LOW.value,
        "Unassigned",
    ]
    prio_counter = Counter(c.priority or "Unassigned" for c in complaints)
    by_priority = [
        PriorityCount(priority=prio, count=prio_counter.get(prio, 0))
        for prio in priority_order
        if prio_counter.get(prio, 0) > 0 or prio != "Unassigned"
    ]

    sent_counter = Counter(c.sentiment for c in complaints if c.sentiment)
    by_sentiment = [
        SentimentCount(sentiment=sent, count=sent_counter.get(sent, 0))
        for sent in (
            ComplaintSentiment.NEGATIVE.value,
            ComplaintSentiment.NEUTRAL.value,
            ComplaintSentiment.POSITIVE.value,
        )
    ]

    status_counter = Counter(c.complaint_status for c in complaints)
    by_status = [
        StatusCount(status=s, count=status_counter.get(s, 0))
        for s in [
            ComplaintStatus.PENDING.value,
            ComplaintStatus.NEW.value,
            ComplaintStatus.IN_PROGRESS.value,
            ComplaintStatus.WAITING_FOR_CUSTOMER.value,
            ComplaintStatus.RESOLVED.value,
            ComplaintStatus.CLOSED.value,
        ]
        if status_counter.get(s, 0) > 0
        or s
        in {
            ComplaintStatus.PENDING.value,
            ComplaintStatus.IN_PROGRESS.value,
            ComplaintStatus.RESOLVED.value,
        }
    ]

    prod_counter = Counter(
        c.product for c in complaints if c.product and c.product.strip() and c.product != "Unknown"
    )
    by_product = [
        ProductCount(product=prod, count=cnt)
        for prod, cnt in sorted(prod_counter.items(), key=lambda x: (-x[1], x[0]))[:8]
    ]

    lang_counter = Counter(c.language.strip() for c in complaints if c.language and c.language.strip())
    by_language = [
        LanguageCount(language=lang, count=cnt)
        for lang, cnt in sorted(lang_counter.items(), key=lambda x: (-x[1], x[0]))
    ]

    theme_counter = Counter(
        f"{c.category} · {c.product}"
        if c.category and c.product and c.product != "Unknown"
        else (c.category or c.product or "General Issue")
        for c in complaints
        if c.category or (c.product and c.product != "Unknown")
    )
    top_themes = [
        ThemeCount(theme=theme, count=cnt)
        for theme, cnt in sorted(theme_counter.items(), key=lambda x: (-x[1], x[0]))[:8]
    ]

    history_stmt = (
        select(ComplaintStatusHistory)
        .join(Complaint, ComplaintStatusHistory.complaint_id == Complaint.id)
        .options(
            joinedload(ComplaintStatusHistory.changed_by_user),
            joinedload(ComplaintStatusHistory.complaint),
        )
        .order_by(ComplaintStatusHistory.created_at.desc())
        .limit(10)
    )
    if current_user.role == UserRole.SUPPORT_AGENT.value:
        history_stmt = history_stmt.where(Complaint.assigned_agent_id == current_user.id)

    recent_rows = db.scalars(history_stmt).all()
    recent_activity = [
        RecentActivityItem(
            complaint_id=row.complaint_id,
            previous_status=row.previous_status,
            new_status=row.new_status,
            changed_by_name=row.changed_by_user.name if row.changed_by_user else "System",
            note=row.note,
            product=row.complaint.product if row.complaint else None,
            created_at=row.created_at,
        )
        for row in recent_rows
    ]

    recent_submissions = [_to_summary(c, effective) for c in complaints[:5]]
    recent_failures = [
        _to_summary(c, effective)
        for c in complaints
        if c.processing_state == ProcessingState.FAILED.value
    ][:5]

    return DashboardStatsOut(
        total_complaints=total_complaints,
        open_complaints=open_complaints,
        new_complaints_today=new_complaints_today,
        pending_complaints=pending_complaints,
        in_progress_complaints=in_progress_complaints,
        resolved_complaints=resolved_complaints,
        urgent_and_high_complaints=urgent_and_high_complaints,
        needs_human_review_complaints=needs_human_review_complaints,
        failed_processing_complaints=failed_processing_complaints,
        overdue_complaints=overdue_complaints,
        avg_resolution_hours=avg_resolution_hours,
        avg_sentiment_score=avg_sentiment_score,
        complaints_over_time=complaints_over_time,
        sentiment_over_time=sentiment_over_time,
        by_category=by_category,
        by_priority=by_priority,
        by_sentiment=by_sentiment,
        by_status=by_status,
        by_product=by_product,
        by_language=by_language,
        top_themes=top_themes,
        recent_activity=recent_activity,
        recent_submissions=recent_submissions,
        recent_failures=recent_failures,
    )


@router.get("/audit-logs", response_model=list[AuditLogOut])
def get_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    action: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AuditLogOut]:
    stmt = (
        select(AuditLog)
        .options(joinedload(AuditLog.actor_user))
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
    )
    if action and action.strip():
        stmt = stmt.where(AuditLog.action.ilike(f"%{action.strip()}%"))
    rows = db.scalars(stmt).all()
    return [
        AuditLogOut(
            id=row.id,
            actor_user_id=row.actor_user_id,
            actor_name=row.actor_user.name if row.actor_user else "AI Pipeline",
            complaint_id=row.complaint_id,
            action=row.action,
            details=row.details,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.get("/settings", response_model=AdminSettingsOut)
def get_admin_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminSettingsOut:
    effective = get_effective_system_settings(db)
    env = get_settings()
    ai_configured = bool(
        (env.effective_llm_provider == "gemini" and env.GEMINI_API_KEY.strip())
        or (env.effective_llm_provider == "openai" and env.OPENAI_API_KEY.strip())
    )
    return AdminSettingsOut(
        categories=effective.categories,
        urgent_keywords=effective.urgent_keywords,
        sla_urgent_hours=effective.sla_urgent_hours,
        sla_high_hours=effective.sla_high_hours,
        sla_medium_hours=effective.sla_medium_hours,
        sla_low_hours=effective.sla_low_hours,
        max_audio_size_bytes=effective.max_audio_size_bytes,
        human_review_confidence_threshold=effective.human_review_confidence_threshold,
        notify_on_new_complaint=effective.notify_on_new_complaint,
        notify_on_urgent=effective.notify_on_urgent,
        notify_on_ai_failure=effective.notify_on_ai_failure,
        notify_on_human_review=effective.notify_on_human_review,
        notify_on_sla_breach=effective.notify_on_sla_breach,
        stt_provider=env.effective_stt_provider,
        llm_provider=env.effective_llm_provider,
        ai_credentials_configured=ai_configured,
        smtp_configured=env.is_smtp_configured,
        smtp_protocol=env.effective_smtp_protocol,
        google_oauth_configured=env.is_google_oauth_configured,
        updated_at=effective.updated_at,
    )


@router.put("/settings", response_model=AdminSettingsOut)
def update_admin_settings(
    payload: AdminSettingsUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminSettingsOut:
    updated = save_system_settings(
        db,
        categories=payload.categories,
        urgent_keywords=payload.urgent_keywords,
        sla_urgent_hours=payload.sla_urgent_hours,
        sla_high_hours=payload.sla_high_hours,
        sla_medium_hours=payload.sla_medium_hours,
        sla_low_hours=payload.sla_low_hours,
        max_audio_size_bytes=payload.max_audio_size_bytes,
        human_review_confidence_threshold=payload.human_review_confidence_threshold,
        notify_on_new_complaint=payload.notify_on_new_complaint,
        notify_on_urgent=payload.notify_on_urgent,
        notify_on_ai_failure=payload.notify_on_ai_failure,
        notify_on_human_review=payload.notify_on_human_review,
        notify_on_sla_breach=payload.notify_on_sla_breach,
        admin_user=current_admin,
    )
    env = get_settings()
    ai_configured = bool(
        (env.effective_llm_provider == "gemini" and env.GEMINI_API_KEY.strip())
        or (env.effective_llm_provider == "openai" and env.OPENAI_API_KEY.strip())
    )
    return AdminSettingsOut(
        categories=updated.categories,
        urgent_keywords=updated.urgent_keywords,
        sla_urgent_hours=updated.sla_urgent_hours,
        sla_high_hours=updated.sla_high_hours,
        sla_medium_hours=updated.sla_medium_hours,
        sla_low_hours=updated.sla_low_hours,
        max_audio_size_bytes=updated.max_audio_size_bytes,
        human_review_confidence_threshold=updated.human_review_confidence_threshold,
        notify_on_new_complaint=updated.notify_on_new_complaint,
        notify_on_urgent=updated.notify_on_urgent,
        notify_on_ai_failure=updated.notify_on_ai_failure,
        notify_on_human_review=updated.notify_on_human_review,
        notify_on_sla_breach=updated.notify_on_sla_breach,
        stt_provider=env.effective_stt_provider,
        llm_provider=env.effective_llm_provider,
        ai_credentials_configured=ai_configured,
        smtp_configured=env.is_smtp_configured,
        smtp_protocol=env.effective_smtp_protocol,
        google_oauth_configured=env.is_google_oauth_configured,
        updated_at=updated.updated_at,
    )
