import csv
import io
import json
import math
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import String, case, cast, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.config import get_settings
from app.core.database import SessionLocal, get_db
from app.core.logging import get_logger
from app.core.rate_limit import rate_limit_dependency
from app.models.complaint import (
    AuditLog,
    Complaint,
    ComplaintEmailLog,
    ComplaintNote,
    ComplaintStatusHistory,
    ComplaintTranscriptEdit,
    Notification,
)
from app.models.enums import (
    ComplaintPriority,
    ComplaintSentiment,
    ComplaintStatus,
    ProcessingState,
    UserRole,
)
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.complaint import (
    AiSnapshotOut,
    AssignComplaintRequest,
    AuditLogOut,
    ComplaintAnalysisOut,
    ComplaintDetailOut,
    ComplaintSummaryOut,
    ComplaintTranslateOut,
    ComplaintTranslateRequest,
    CustomerComplaintUpdateRequest,
    CustomerReplyDraftOut,
    CustomerReplySendRequest,
    EmailDispatchOut,
    EmailLogOut,
    NoteCreateRequest,
    NoteOut,
    ProcessingStatusOut,
    StaffReviewRequest,
    StatusHistoryOut,
    StatusUpdateRequest,
    TranscriptEditOut,
    TranscriptEditRequest,
    TranscriptSegmentOut,
    TranscriptShareEmailRequest,
)
from app.services.audio_validation import read_and_validate_audio
from app.services.email_service import send_custom_email
from app.services.llm_service import AnalysisError, LLMAnalysisProvider, get_llm_provider
from app.services.processor import process_complaint_pipeline, reanalyze_complaint_from_transcript
from app.services.settings_service import EffectiveSystemSettings, get_effective_system_settings
from app.services.sla import compute_sla_metrics
from app.services.storage import AudioStorageBackend, get_audio_storage

router = APIRouter(prefix="/complaints", tags=["Complaints"])
logger = get_logger(__name__)


def get_pipeline_runner() -> Callable[[uuid.UUID], None]:
    """Dependency returning the background processing callable (overridable in tests)."""

    def _runner(complaint_id: uuid.UUID) -> None:
        process_complaint_pipeline(complaint_id, session_factory=SessionLocal)

    return _runner


def get_translation_provider() -> LLMAnalysisProvider:
    """Dependency returning the configured LLM provider for non-destructive transcript translation."""
    return get_llm_provider()


def _get_authorized_complaint(
    db: Session,
    complaint_id: uuid.UUID,
    current_user: User,
    *,
    with_details: bool = False,
) -> Complaint:
    stmt = select(Complaint).where(Complaint.id == complaint_id)
    if with_details:
        stmt = stmt.options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
            joinedload(Complaint.status_history).joinedload(ComplaintStatusHistory.changed_by_user),
            joinedload(Complaint.notes).joinedload(ComplaintNote.author),
            joinedload(Complaint.audit_logs).joinedload(AuditLog.actor_user),
            joinedload(Complaint.transcript_edits).joinedload(ComplaintTranscriptEdit.editor),
            joinedload(Complaint.email_logs).joinedload(ComplaintEmailLog.sender),
        )
    else:
        stmt = stmt.options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
        )

    complaint = db.scalar(stmt)
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    if current_user.role == UserRole.CUSTOMER.value and complaint.customer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this complaint.",
        )

    if (
        current_user.role == UserRole.SUPPORT_AGENT.value
        and complaint.assigned_agent_id != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This complaint is not assigned to you.",
        )

    return complaint


def _parse_ai_snapshot(raw_json: str | None) -> AiSnapshotOut | None:
    if not raw_json:
        return None
    try:
        data = json.loads(raw_json)
        return AiSnapshotOut.model_validate(data)
    except Exception:
        return None


def _parse_transcript_segments(raw_json: str | None) -> list[TranscriptSegmentOut] | None:
    if not raw_json:
        return None
    try:
        items = json.loads(raw_json)
        if not isinstance(items, list):
            return None
        parsed = [TranscriptSegmentOut.model_validate(item) for item in items]
        return parsed or None
    except Exception:
        return None


def _to_summary(
    complaint: Complaint, effective: EffectiveSystemSettings | None = None
) -> ComplaintSummaryOut:
    age_hours, sla_due_at, is_overdue, remaining_hours = compute_sla_metrics(
        complaint.created_at, complaint.priority, complaint.complaint_status, effective
    )
    return ComplaintSummaryOut(
        id=complaint.id,
        customer_id=complaint.customer_id,
        customer_name=complaint.customer.name if complaint.customer else "Unknown",
        customer_email=complaint.customer.email if complaint.customer else "",
        assigned_agent_id=complaint.assigned_agent_id,
        assigned_agent_name=complaint.assigned_agent.name if complaint.assigned_agent else None,
        original_filename=complaint.original_filename,
        customer_note=complaint.customer_note,
        product=complaint.product,
        category=complaint.category,
        summary=complaint.summary,
        priority=ComplaintPriority(complaint.priority) if complaint.priority else None,
        sentiment=ComplaintSentiment(complaint.sentiment) if complaint.sentiment else None,
        sentiment_score=complaint.sentiment_score,
        language=complaint.language,
        confidence=complaint.confidence,
        needs_human_review=complaint.needs_human_review,
        reviewed_by_user_id=complaint.reviewed_by_user_id,
        reviewed_by_name=complaint.reviewed_by_user.name if complaint.reviewed_by_user else None,
        reviewed_at=complaint.reviewed_at,
        processing_state=ProcessingState(complaint.processing_state),
        processing_error=complaint.processing_error,
        complaint_status=ComplaintStatus(complaint.complaint_status),
        age_hours=age_hours,
        time_remaining_hours=remaining_hours,
        sla_due_at=sla_due_at,
        is_overdue=is_overdue,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
    )


def _to_detail(
    complaint: Complaint,
    include_staff_fields: bool,
    effective: EffectiveSystemSettings | None = None,
    customer_complaints: list[ComplaintSummaryOut] | None = None,
) -> ComplaintDetailOut:
    summary = _to_summary(complaint, effective)
    history = [
        StatusHistoryOut(
            id=item.id,
            complaint_id=item.complaint_id,
            changed_by_user_id=item.changed_by_user_id,
            changed_by_name=item.changed_by_user.name if item.changed_by_user else "System",
            previous_status=item.previous_status,
            new_status=item.new_status,
            note=item.note,
            created_at=item.created_at,
        )
        for item in sorted(complaint.status_history, key=lambda h: h.created_at)
    ]

    notes: list[NoteOut] | None = None
    audits: list[AuditLogOut] | None = None
    transcript_edits: list[TranscriptEditOut] | None = None
    email_logs: list[EmailLogOut] | None = None
    if include_staff_fields:
        notes = [
            NoteOut(
                id=n.id,
                complaint_id=n.complaint_id,
                author_id=n.author_id,
                author_name=n.author.name if n.author else "Staff",
                content=n.content,
                created_at=n.created_at,
            )
            for n in sorted(complaint.notes, key=lambda n: n.created_at, reverse=True)
        ]
        audits = [
            AuditLogOut(
                id=a.id,
                actor_user_id=a.actor_user_id,
                actor_name=a.actor_user.name if a.actor_user else "AI Pipeline",
                complaint_id=a.complaint_id,
                action=a.action,
                details=a.details,
                created_at=a.created_at,
            )
            for a in sorted(complaint.audit_logs, key=lambda a: a.created_at, reverse=True)
        ]
        transcript_edits = [
            TranscriptEditOut(
                id=te.id,
                complaint_id=te.complaint_id,
                editor_user_id=te.editor_user_id,
                editor_name=te.editor.name if te.editor else "Admin",
                version_number=te.version_number,
                previous_transcript=te.previous_transcript,
                new_transcript=te.new_transcript,
                edit_reason=te.edit_reason,
                created_at=te.created_at,
            )
            for te in sorted(
                complaint.transcript_edits, key=lambda item: item.version_number, reverse=True
            )
        ]
        email_logs = [
            EmailLogOut(
                id=el.id,
                complaint_id=el.complaint_id,
                sender_user_id=el.sender_user_id,
                sender_name=el.sender.name if el.sender else "Admin",
                recipient_email=el.recipient_email,
                email_kind=el.email_kind,
                subject=el.subject,
                body=el.body,
                included_sections=json.loads(el.included_sections_json)
                if el.included_sections_json
                else None,
                status=el.status,
                error_message=el.error_message,
                created_at=el.created_at,
            )
            for el in sorted(complaint.email_logs, key=lambda item: item.created_at, reverse=True)
        ]

    t_ver = complaint.transcript_version or 1
    a_ver = complaint.analyzed_transcript_version or 1
    is_outdated = bool(complaint.transcript and complaint.ai_analyzed_at and t_ver != a_ver)

    return ComplaintDetailOut(
        **summary.model_dump(),
        audio_mime_type=complaint.audio_mime_type,
        audio_size_bytes=complaint.audio_size_bytes,
        transcript=complaint.transcript,
        original_transcript=complaint.original_transcript or complaint.transcript,
        english_translation=complaint.english_translation,
        transcript_segments=_parse_transcript_segments(complaint.transcript_segments_json),
        transcript_version=t_ver,
        analyzed_transcript_version=a_ver,
        is_analysis_outdated=is_outdated,
        priority_reason=complaint.priority_reason,
        evidence_quote=complaint.evidence_quote,
        correction_reason=complaint.correction_reason,
        resolution_notes=complaint.resolution_notes,
        resolution_outcome=complaint.resolution_outcome,
        ai_analyzed_at=complaint.ai_analyzed_at,
        original_ai_analysis=_parse_ai_snapshot(complaint.ai_snapshot_json),
        status_history=history,
        internal_notes=notes,
        audit_logs=audits,
        transcript_edits=transcript_edits,
        email_logs=email_logs,
        customer_complaints=customer_complaints if include_staff_fields else None,
    )


def _apply_filters_and_sort(
    *,
    current_user: User,
    q: str | None,
    product: str | None,
    category: str | None,
    priority: ComplaintPriority | None,
    sentiment: ComplaintSentiment | None,
    language: str | None,
    status_filter: ComplaintStatus | None,
    processing_state: ProcessingState | None,
    needs_human_review: bool | None,
    assigned_agent_id: str | None,
    date_from: date | None,
    date_to: date | None,
    sort_by: Literal["created_at", "priority", "product", "status"],
    sort_dir: Literal["asc", "desc"],
):
    base_stmt = select(Complaint)

    if current_user.role == UserRole.CUSTOMER.value:
        base_stmt = base_stmt.where(Complaint.customer_id == current_user.id)
    elif current_user.role == UserRole.SUPPORT_AGENT.value:
        base_stmt = base_stmt.where(Complaint.assigned_agent_id == current_user.id)

    if q and q.strip():
        term = f"%{q.strip()}%"
        base_stmt = base_stmt.join(User, Complaint.customer_id == User.id).where(
            or_(
                cast(Complaint.id, String).ilike(term),
                Complaint.product.ilike(term),
                Complaint.summary.ilike(term),
                Complaint.customer_note.ilike(term),
                User.name.ilike(term),
                User.email.ilike(term),
            )
        )

    if product and product.strip():
        base_stmt = base_stmt.where(Complaint.product.ilike(f"%{product.strip()}%"))
    if category and category.strip():
        base_stmt = base_stmt.where(Complaint.category == category.strip())
    if priority is not None:
        base_stmt = base_stmt.where(Complaint.priority == priority.value)
    if sentiment is not None:
        base_stmt = base_stmt.where(Complaint.sentiment == sentiment.value)
    if language and language.strip():
        base_stmt = base_stmt.where(Complaint.language.ilike(language.strip()))
    if status_filter is not None:
        base_stmt = base_stmt.where(Complaint.complaint_status == status_filter.value)
    if processing_state is not None:
        base_stmt = base_stmt.where(Complaint.processing_state == processing_state.value)
    if needs_human_review is not None:
        base_stmt = base_stmt.where(Complaint.needs_human_review.is_(needs_human_review))
    if assigned_agent_id and assigned_agent_id.strip():
        val = assigned_agent_id.strip()
        if val == "unassigned":
            base_stmt = base_stmt.where(Complaint.assigned_agent_id.is_(None))
        else:
            try:
                parsed_agent_id = uuid.UUID(val)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid assigned_agent_id filter.",
                ) from exc
            base_stmt = base_stmt.where(Complaint.assigned_agent_id == parsed_agent_id)
    if date_from is not None:
        start_dt = datetime.combine(date_from, time.min, tzinfo=UTC)
        base_stmt = base_stmt.where(Complaint.created_at >= start_dt)
    if date_to is not None:
        end_dt = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=UTC)
        base_stmt = base_stmt.where(Complaint.created_at < end_dt)

    priority_rank = case(
        (Complaint.priority == ComplaintPriority.URGENT.value, 4),
        (Complaint.priority == ComplaintPriority.HIGH.value, 3),
        (Complaint.priority == ComplaintPriority.MEDIUM.value, 2),
        (Complaint.priority == ComplaintPriority.LOW.value, 1),
        else_=0,
    )
    status_rank = case(
        (Complaint.complaint_status == ComplaintStatus.NEW.value, 1),
        (Complaint.complaint_status == ComplaintStatus.PENDING.value, 2),
        (Complaint.complaint_status == ComplaintStatus.IN_PROGRESS.value, 3),
        (Complaint.complaint_status == ComplaintStatus.WAITING_FOR_CUSTOMER.value, 4),
        (Complaint.complaint_status == ComplaintStatus.RESOLVED.value, 5),
        (Complaint.complaint_status == ComplaintStatus.CLOSED.value, 6),
        else_=0,
    )

    if sort_by == "priority":
        order_col = priority_rank
    elif sort_by == "product":
        order_col = func.coalesce(Complaint.product, "")
    elif sort_by == "status":
        order_col = status_rank
    else:
        order_col = Complaint.created_at

    order_expr = order_col.asc() if sort_dir == "asc" else order_col.desc()
    return base_stmt, order_expr


def _safe_csv_cell(value: object) -> str:
    if value is None:
        return ""
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _load_customer_recent_complaints(
    db: Session, customer_id: uuid.UUID, exclude_id: uuid.UUID, effective: EffectiveSystemSettings
) -> list[ComplaintSummaryOut]:
    rows = (
        db.scalars(
            select(Complaint)
            .options(
                joinedload(Complaint.customer),
                joinedload(Complaint.assigned_agent),
                joinedload(Complaint.reviewed_by_user),
            )
            .where(Complaint.customer_id == customer_id, Complaint.id != exclude_id)
            .order_by(Complaint.created_at.desc())
            .limit(5)
        )
        .unique()
        .all()
    )
    return [_to_summary(row, effective) for row in rows]


@router.post("", response_model=ComplaintDetailOut, status_code=status.HTTP_201_CREATED)
async def upload_complaint(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    customer_note: str | None = Form(default=None, max_length=2000),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: AudioStorageBackend = Depends(get_audio_storage),
    pipeline_runner: Callable[[uuid.UUID], None] = Depends(get_pipeline_runner),
    _: None = Depends(
        rate_limit_dependency("upload", "RATE_LIMIT_UPLOAD_MAX", "RATE_LIMIT_UPLOAD_WINDOW_SECONDS")
    ),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    validated = await read_and_validate_audio(file, max_bytes_override=effective.max_audio_size_bytes)
    complaint_id = uuid.uuid4()
    storage_key = f"complaints/{complaint_id.hex}{validated.extension}"
    cleaned_note = customer_note.strip() if customer_note and customer_note.strip() else None

    storage.save(storage_key, validated.data, validated.canonical_mime)
    try:
        complaint = Complaint(
            id=complaint_id,
            customer_id=current_user.id,
            audio_storage_key=storage_key,
            original_filename=validated.safe_original_filename,
            audio_mime_type=validated.canonical_mime,
            audio_size_bytes=validated.size_bytes,
            customer_note=cleaned_note,
            processing_state=ProcessingState.QUEUED.value,
            complaint_status=ComplaintStatus.PENDING.value,
            needs_human_review=False,
        )
        db.add(complaint)
        db.add(
            ComplaintStatusHistory(
                complaint_id=complaint_id,
                changed_by_user_id=current_user.id,
                previous_status=None,
                new_status=ComplaintStatus.PENDING.value,
                note="Complaint audio submitted.",
            )
        )
        db.add(
            AuditLog(
                actor_user_id=current_user.id,
                complaint_id=complaint_id,
                action="complaint.submitted",
                details=f"Audio uploaded ({validated.canonical_mime}, {validated.size_bytes} bytes).",
            )
        )

        if effective.notify_on_new_complaint:
            admin_ids = db.scalars(
                select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
            ).all()
            for admin_id in admin_ids:
                if admin_id != current_user.id:
                    db.add(
                        Notification(
                            user_id=admin_id,
                            complaint_id=complaint_id,
                            title="New complaint submitted",
                            message=f"{current_user.name} submitted audio complaint {str(complaint_id)[:8]}.",
                            kind="info",
                        )
                    )

        db.commit()
    except Exception:
        storage.delete(storage_key)
        db.rollback()
        raise

    logger.info("Created complaint_id=%s customer_id=%s", complaint_id, current_user.id)
    background_tasks.add_task(pipeline_runner, complaint_id)

    loaded = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    include_staff = current_user.role != UserRole.CUSTOMER.value
    return _to_detail(loaded, include_staff_fields=include_staff, effective=effective)


@router.get("", response_model=PaginatedResponse[ComplaintSummaryOut])
def list_complaints(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    q: str | None = Query(default=None, max_length=120),
    product: str | None = Query(default=None, max_length=150),
    category: str | None = Query(default=None, max_length=64),
    priority: ComplaintPriority | None = Query(default=None),
    sentiment: ComplaintSentiment | None = Query(default=None),
    language: str | None = Query(default=None, max_length=32),
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    processing_state: ProcessingState | None = Query(default=None),
    needs_human_review: bool | None = Query(default=None),
    assigned_agent_id: str | None = Query(default=None, max_length=64),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    sort_by: Literal["created_at", "priority", "product", "status"] = Query(default="created_at"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaginatedResponse[ComplaintSummaryOut]:
    effective = get_effective_system_settings(db)
    base_stmt, order_expr = _apply_filters_and_sort(
        current_user=current_user,
        q=q,
        product=product,
        category=category,
        priority=priority,
        sentiment=sentiment,
        language=language,
        status_filter=status_filter,
        processing_state=processing_state,
        needs_human_review=needs_human_review,
        assigned_agent_id=assigned_agent_id,
        date_from=date_from,
        date_to=date_to,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )

    total = db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    rows_stmt = (
        base_stmt.options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
        )
        .order_by(order_expr, Complaint.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    items = db.scalars(rows_stmt).unique().all()

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse[ComplaintSummaryOut](
        items=[_to_summary(item, effective) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/export")
def export_complaints_csv(
    q: str | None = Query(default=None, max_length=120),
    product: str | None = Query(default=None, max_length=150),
    category: str | None = Query(default=None, max_length=64),
    priority: ComplaintPriority | None = Query(default=None),
    sentiment: ComplaintSentiment | None = Query(default=None),
    language: str | None = Query(default=None, max_length=32),
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    processing_state: ProcessingState | None = Query(default=None),
    needs_human_review: bool | None = Query(default=None),
    assigned_agent_id: str | None = Query(default=None, max_length=64),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    sort_by: Literal["created_at", "priority", "product", "status"] = Query(default="created_at"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPPORT_AGENT, UserRole.ADMIN)),
) -> Response:
    effective = get_effective_system_settings(db)
    base_stmt, order_expr = _apply_filters_and_sort(
        current_user=current_user,
        q=q,
        product=product,
        category=category,
        priority=priority,
        sentiment=sentiment,
        language=language,
        status_filter=status_filter,
        processing_state=processing_state,
        needs_human_review=needs_human_review,
        assigned_agent_id=assigned_agent_id,
        date_from=date_from,
        date_to=date_to,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    rows = (
        db.scalars(
            base_stmt.options(
                joinedload(Complaint.customer),
                joinedload(Complaint.assigned_agent),
                joinedload(Complaint.reviewed_by_user),
            )
            .order_by(order_expr, Complaint.created_at.desc())
            .limit(5000)
        )
        .unique()
        .all()
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "ID",
            "Customer Name",
            "Customer Email",
            "Assigned Agent",
            "Product",
            "Category",
            "Priority",
            "Sentiment",
            "Status",
            "Processing State",
            "Needs Human Review",
            "Reviewed By",
            "Overdue SLA",
            "Age Hours",
            "Summary",
            "Created At",
            "Updated At",
        ]
    )
    for row in rows:
        summary = _to_summary(row, effective)
        writer.writerow(
            [
                _safe_csv_cell(summary.id),
                _safe_csv_cell(summary.customer_name),
                _safe_csv_cell(summary.customer_email),
                _safe_csv_cell(summary.assigned_agent_name or "Unassigned"),
                _safe_csv_cell(summary.product),
                _safe_csv_cell(summary.category),
                _safe_csv_cell(summary.priority.value if summary.priority else ""),
                _safe_csv_cell(summary.sentiment.value if summary.sentiment else ""),
                _safe_csv_cell(summary.complaint_status.value),
                _safe_csv_cell(summary.processing_state.value),
                _safe_csv_cell(summary.needs_human_review),
                _safe_csv_cell(summary.reviewed_by_name or ""),
                _safe_csv_cell(summary.is_overdue),
                _safe_csv_cell(summary.age_hours),
                _safe_csv_cell(summary.summary),
                _safe_csv_cell(summary.created_at.isoformat()),
                _safe_csv_cell(summary.updated_at.isoformat()),
            ]
        )

    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=None,
            action="complaints.exported_csv",
            details=f"Exported {len(rows)} complaint row(s) to CSV.",
        )
    )
    db.commit()

    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="complaints-export.csv"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{complaint_id}", response_model=ComplaintDetailOut)
def get_complaint_detail(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    include_staff = current_user.role != UserRole.CUSTOMER.value
    history_items = (
        _load_customer_recent_complaints(db, complaint.customer_id, complaint.id, effective)
        if current_user.role == UserRole.ADMIN.value
        else None
    )
    return _to_detail(
        complaint,
        include_staff_fields=include_staff,
        effective=effective,
        customer_complaints=history_items,
    )


@router.patch("/{complaint_id}", response_model=ComplaintDetailOut)
def update_customer_complaint(
    complaint_id: uuid.UUID,
    payload: CustomerComplaintUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    if (
        current_user.role == UserRole.CUSTOMER.value
        and complaint.complaint_status != ComplaintStatus.PENDING.value
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaints can only be edited while Pending.",
        )
    if current_user.role == UserRole.SUPPORT_AGENT.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Support agents should use the staff review endpoint.",
        )

    old_note = complaint.customer_note or ""
    new_note = (
        payload.customer_note.strip()
        if payload.customer_note and payload.customer_note.strip()
        else None
    )
    complaint.customer_note = new_note
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=complaint.id,
            action="complaint.edited",
            details=f"customer_note: '{old_note[:40]}' -> '{(new_note or '')[:40]}'",
        )
    )
    db.commit()
    db.expire_all()
    refreshed = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    return _to_detail(
        refreshed,
        include_staff_fields=current_user.role != UserRole.CUSTOMER.value,
        effective=effective,
    )


@router.delete("/{complaint_id}", status_code=status.HTTP_200_OK)
def cancel_complaint(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: AudioStorageBackend = Depends(get_audio_storage),
) -> dict[str, str]:
    complaint = _get_authorized_complaint(db, complaint_id, current_user)
    if current_user.role == UserRole.SUPPORT_AGENT.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Support agents cannot delete complaints.",
        )
    if complaint.complaint_status != ComplaintStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only Pending complaints can be cancelled.",
        )
    if complaint.assigned_agent_id is not None and current_user.role != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Assigned complaints cannot be cancelled by the customer.",
        )

    storage_key = complaint.audio_storage_key
    db.delete(complaint)
    db.commit()
    storage.delete(storage_key)
    logger.info("Cancelled complaint_id=%s actor_id=%s", complaint_id, current_user.id)
    return {"detail": "Complaint cancelled and removed."}


@router.get("/{complaint_id}/audio")
def stream_complaint_audio(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: AudioStorageBackend = Depends(get_audio_storage),
) -> StreamingResponse:
    complaint = _get_authorized_complaint(db, complaint_id, current_user)
    if not storage.exists(complaint.audio_storage_key):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file not found.")

    return StreamingResponse(
        storage.open_stream(complaint.audio_storage_key),
        media_type=complaint.audio_mime_type,
        headers={
            "Content-Disposition": f'inline; filename="{complaint.original_filename}"',
            "Content-Length": str(complaint.audio_size_bytes),
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{complaint_id}/processing-status", response_model=ProcessingStatusOut)
def get_complaint_processing_status(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProcessingStatusOut:
    complaint = _get_authorized_complaint(db, complaint_id, current_user)
    return ProcessingStatusOut(
        complaint_id=complaint.id,
        processing_state=ProcessingState(complaint.processing_state),
        processing_error=complaint.processing_error,
        complaint_status=ComplaintStatus(complaint.complaint_status),
        ai_analyzed_at=complaint.ai_analyzed_at,
    )


@router.get("/{complaint_id}/analysis", response_model=ComplaintAnalysisOut)
def get_complaint_analysis(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ComplaintAnalysisOut:
    complaint = _get_authorized_complaint(db, complaint_id, current_user)
    return ComplaintAnalysisOut(
        complaint_id=complaint.id,
        processing_state=ProcessingState(complaint.processing_state),
        processing_error=complaint.processing_error,
        transcript=complaint.transcript,
        product=complaint.product,
        category=complaint.category,
        summary=complaint.summary,
        priority=ComplaintPriority(complaint.priority) if complaint.priority else None,
        sentiment=ComplaintSentiment(complaint.sentiment) if complaint.sentiment else None,
        language=complaint.language,
        confidence=complaint.confidence,
        needs_human_review=complaint.needs_human_review,
        ai_analyzed_at=complaint.ai_analyzed_at,
        reviewed_by_name=complaint.reviewed_by_user.name if complaint.reviewed_by_user else None,
        reviewed_at=complaint.reviewed_at,
    )


@router.patch("/{complaint_id}/review", response_model=ComplaintDetailOut)
def review_ai_extraction(
    complaint_id: uuid.UUID,
    payload: StaffReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPPORT_AGENT, UserRole.ADMIN)),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)

    allowed_map = {cat.lower(): cat for cat in effective.categories}
    normalized_cat = allowed_map.get(payload.category.strip().lower())
    if normalized_cat is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Category must be one of: {', '.join(effective.categories)}.",
        )

    # Preserve original AI output in ai_snapshot_json if not already captured
    if not complaint.ai_snapshot_json and complaint.ai_analyzed_at is not None:
        complaint.ai_snapshot_json = json.dumps(
            {
                "product": complaint.product,
                "category": complaint.category,
                "summary": complaint.summary,
                "priority": complaint.priority,
                "sentiment": complaint.sentiment,
                "sentiment_score": complaint.sentiment_score,
                "priority_reason": complaint.priority_reason,
                "evidence_quote": complaint.evidence_quote,
                "english_translation": complaint.english_translation,
                "language": complaint.language,
                "confidence": complaint.confidence,
                "needs_human_review": complaint.needs_human_review,
                "analyzed_transcript_version": complaint.analyzed_transcript_version,
            }
        )

    diffs: list[str] = []
    if (complaint.product or "") != payload.product.strip():
        diffs.append(f"product: '{complaint.product}' -> '{payload.product.strip()}'")
    if (complaint.category or "") != normalized_cat:
        diffs.append(f"category: '{complaint.category}' -> '{normalized_cat}'")
    if (complaint.priority or "") != payload.priority.value:
        diffs.append(f"priority: '{complaint.priority}' -> '{payload.priority.value}'")
    if (complaint.sentiment or "") != payload.sentiment.value:
        diffs.append(f"sentiment: '{complaint.sentiment}' -> '{payload.sentiment.value}'")
    if (complaint.language or "") != payload.language.strip():
        diffs.append(f"language: '{complaint.language}' -> '{payload.language.strip()}'")
    if (complaint.summary or "") != payload.summary.strip():
        diffs.append("summary updated")

    prior_priority = complaint.priority
    complaint.product = payload.product.strip()
    complaint.category = normalized_cat
    complaint.summary = payload.summary.strip()
    complaint.priority = payload.priority.value
    complaint.sentiment = payload.sentiment.value
    complaint.language = payload.language.strip()
    complaint.needs_human_review = payload.needs_human_review
    reason_text = (
        payload.correction_reason.strip()
        if payload.correction_reason and payload.correction_reason.strip()
        else (payload.note.strip() if payload.note and payload.note.strip() else None)
    )
    if reason_text is not None:
        complaint.correction_reason = reason_text
    if payload.resolution_notes is not None:
        complaint.resolution_notes = payload.resolution_notes.strip() or None
    if payload.resolution_outcome is not None:
        complaint.resolution_outcome = payload.resolution_outcome.strip() or None
    complaint.reviewed_by_user_id = current_user.id
    complaint.reviewed_at = datetime.now(UTC)

    diff_str = "; ".join(diffs) if diffs else "Confirmed AI values without changes"
    details = f"Staff verified/corrected AI fields ({diff_str})."
    if reason_text:
        details = f"{details} Reason: {reason_text}"
    if payload.note and payload.note.strip() and payload.note.strip() != reason_text:
        details = f"{details} Note: {payload.note.strip()}"

    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=complaint.id,
            action="complaint.ai_reviewed",
            details=details,
        )
    )

    if (
        payload.priority == ComplaintPriority.URGENT
        and prior_priority != ComplaintPriority.URGENT.value
        and effective.notify_on_urgent
    ):
        admin_ids = db.scalars(
            select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
        ).all()
        for uid in admin_ids:
            if uid != current_user.id:
                db.add(
                    Notification(
                        user_id=uid,
                        complaint_id=complaint.id,
                        title="Complaint escalated to Urgent",
                        message=f"Complaint {str(complaint.id)[:8]} ({complaint.product}) marked Urgent by {current_user.name}.",
                        kind="error",
                    )
                )

    db.commit()
    db.expire_all()
    refreshed = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    history_items = (
        _load_customer_recent_complaints(db, refreshed.customer_id, refreshed.id, effective)
        if current_user.role == UserRole.ADMIN.value
        else None
    )
    return _to_detail(
        refreshed,
        include_staff_fields=True,
        effective=effective,
        customer_complaints=history_items,
    )


@router.patch("/{complaint_id}/status", response_model=ComplaintDetailOut)
def update_complaint_status(
    complaint_id: uuid.UUID,
    payload: StatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPPORT_AGENT, UserRole.ADMIN)),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    previous_status = complaint.complaint_status
    new_status = payload.status.value

    if (
        previous_status == new_status
        and not (payload.note and payload.note.strip())
        and payload.resolution_notes is None
        and payload.resolution_outcome is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Complaint is already in the requested status.",
        )

    cleaned_note = payload.note.strip() if payload.note and payload.note.strip() else None
    complaint.complaint_status = new_status
    if payload.resolution_notes is not None:
        complaint.resolution_notes = payload.resolution_notes.strip() or None
    if payload.resolution_outcome is not None:
        complaint.resolution_outcome = payload.resolution_outcome.strip() or None
    db.add(
        ComplaintStatusHistory(
            complaint_id=complaint.id,
            changed_by_user_id=current_user.id,
            previous_status=previous_status,
            new_status=new_status,
            note=cleaned_note,
        )
    )
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=complaint.id,
            action="complaint.status_updated",
            details=f"status: {previous_status} -> {new_status}"
            + (f" ({cleaned_note})" if cleaned_note else ""),
        )
    )
    db.add(
        Notification(
            user_id=complaint.customer_id,
            complaint_id=complaint.id,
            title=f"Complaint status updated to {new_status}",
            message=f"Complaint {str(complaint.id)[:8]} changed from {previous_status} to {new_status}.",
            kind="success" if new_status == ComplaintStatus.RESOLVED.value else "info",
        )
    )
    db.commit()
    db.expire_all()

    refreshed = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    history_items = (
        _load_customer_recent_complaints(db, refreshed.customer_id, refreshed.id, effective)
        if current_user.role == UserRole.ADMIN.value
        else None
    )
    return _to_detail(
        refreshed,
        include_staff_fields=True,
        effective=effective,
        customer_complaints=history_items,
    )


@router.patch("/{complaint_id}/assign", response_model=ComplaintDetailOut)
def assign_complaint(
    complaint_id: uuid.UUID,
    payload: AssignComplaintRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    previous_agent_name = complaint.assigned_agent.name if complaint.assigned_agent else "Unassigned"

    target_agent: User | None = None
    if payload.assigned_agent_id is not None:
        target_agent = db.get(User, payload.assigned_agent_id)
        if target_agent is None or not target_agent.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected support agent was not found or is inactive.",
            )
        if target_agent.role not in {UserRole.SUPPORT_AGENT.value, UserRole.ADMIN.value}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Complaints can only be assigned to support agents or admins.",
            )

    new_agent_name = target_agent.name if target_agent else "Unassigned"
    complaint.assigned_agent_id = target_agent.id if target_agent else None
    note_msg = f"Assignment: {previous_agent_name} -> {new_agent_name}."
    if payload.note and payload.note.strip():
        note_msg = f"{note_msg} Note: {payload.note.strip()}"

    db.add(
        ComplaintNote(
            complaint_id=complaint.id,
            author_id=current_admin.id,
            content=note_msg,
        )
    )
    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.assigned",
            details=note_msg,
        )
    )
    if target_agent is not None:
        db.add(
            Notification(
                user_id=target_agent.id,
                complaint_id=complaint.id,
                title="Complaint assigned to you",
                message=f"Complaint {str(complaint.id)[:8]} ({complaint.product or 'Audio'}) was assigned to you.",
                kind="info",
            )
        )
    db.commit()
    db.expire_all()

    refreshed = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    history_items = _load_customer_recent_complaints(
        db, refreshed.customer_id, refreshed.id, effective
    )
    return _to_detail(
        refreshed,
        include_staff_fields=True,
        effective=effective,
        customer_complaints=history_items,
    )


@router.post("/{complaint_id}/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def add_internal_note(
    complaint_id: uuid.UUID,
    payload: NoteCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPPORT_AGENT, UserRole.ADMIN)),
) -> NoteOut:
    complaint = _get_authorized_complaint(db, complaint_id, current_user)
    cleaned = payload.content.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Note content cannot be empty.",
        )

    note = ComplaintNote(
        complaint_id=complaint.id,
        author_id=current_user.id,
        content=cleaned,
    )
    db.add(note)
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=complaint.id,
            action="complaint.note_added",
            details="Staff added an internal note.",
        )
    )
    db.commit()
    db.refresh(note)

    return NoteOut(
        id=note.id,
        complaint_id=note.complaint_id,
        author_id=note.author_id,
        author_name=current_user.name,
        content=note.content,
        created_at=note.created_at,
    )


@router.get("/{complaint_id}/history", response_model=list[StatusHistoryOut])
def get_complaint_history(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[StatusHistoryOut]:
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    return [
        StatusHistoryOut(
            id=item.id,
            complaint_id=item.complaint_id,
            changed_by_user_id=item.changed_by_user_id,
            changed_by_name=item.changed_by_user.name if item.changed_by_user else "System",
            previous_status=item.previous_status,
            new_status=item.new_status,
            note=item.note,
            created_at=item.created_at,
        )
        for item in sorted(complaint.status_history, key=lambda h: h.created_at)
    ]


@router.post("/{complaint_id}/retry", response_model=ComplaintDetailOut)
def retry_complaint_processing(
    complaint_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    pipeline_runner: Callable[[uuid.UUID], None] = Depends(get_pipeline_runner),
) -> ComplaintDetailOut:
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    if complaint.processing_state != ProcessingState.FAILED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only complaints with Failed processing state can be retried.",
        )

    complaint.processing_state = ProcessingState.QUEUED.value
    complaint.processing_error = None
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            complaint_id=complaint.id,
            action="complaint.retried",
            details="Re-queued failed AI processing job.",
        )
    )
    db.commit()
    db.expire_all()

    background_tasks.add_task(pipeline_runner, complaint.id)
    refreshed = _get_authorized_complaint(db, complaint_id, current_user, with_details=True)
    include_staff = current_user.role != UserRole.CUSTOMER.value
    return _to_detail(refreshed, include_staff_fields=include_staff, effective=effective)


@router.post("/{complaint_id}/translate", response_model=ComplaintTranslateOut)
def translate_complaint_transcript(
    complaint_id: uuid.UUID,
    payload: ComplaintTranslateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    llm_provider: LLMAnalysisProvider = Depends(get_translation_provider),
) -> ComplaintTranslateOut:
    """Return an optional non-destructive translation of transcript and summary without mutating saved data."""
    complaint = _get_authorized_complaint(db, complaint_id, current_user, with_details=False)
    if not complaint.transcript and not complaint.summary:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript is not available yet for translation.",
        )

    target_lang = payload.target_language.strip()
    try:
        translated_transcript, translated_summary = llm_provider.translate_content(
            transcript=complaint.transcript,
            summary=complaint.summary,
            target_language=target_lang,
            source_language=complaint.language,
        )
    except AnalysisError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    return ComplaintTranslateOut(
        complaint_id=complaint.id,
        source_language=complaint.language,
        target_language=target_lang,
        translated_transcript=translated_transcript,
        translated_summary=translated_summary,
    )


def _to_email_log_out(el: ComplaintEmailLog, fallback_sender_name: str = "Admin") -> EmailLogOut:
    return EmailLogOut(
        id=el.id,
        complaint_id=el.complaint_id,
        sender_user_id=el.sender_user_id,
        sender_name=el.sender.name if el.sender else fallback_sender_name,
        recipient_email=el.recipient_email,
        email_kind=el.email_kind,
        subject=el.subject,
        body=el.body,
        included_sections=json.loads(el.included_sections_json)
        if el.included_sections_json
        else None,
        status=el.status,
        error_message=el.error_message,
        created_at=el.created_at,
    )


def _build_simple_pdf(lines: list[str]) -> bytes:
    """Build a valid multi-line PDF 1.4 document with zero external dependencies."""
    wrapped: list[str] = []
    for raw in lines:
        safe = raw.encode("latin-1", errors="replace").decode("latin-1")
        while len(safe) > 88:
            wrapped.append(safe[:88])
            safe = safe[88:]
        wrapped.append(safe)

    if not wrapped:
        wrapped = ["Complaint Transcript Export"]

    per_page = 48
    pages = [wrapped[i : i + per_page] for i in range(0, len(wrapped), per_page)]
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages, 3: Font Helvetica
    font_obj_num = 3
    page_obj_nums: list[int] = []
    next_obj_num = 4
    page_entries: list[tuple[int, int, bytes]] = []
    for page_lines in pages:
        page_num = next_obj_num
        content_num = next_obj_num + 1
        next_obj_num += 2
        page_obj_nums.append(page_num)

        stream_cmds = ["BT", "/F1 10 Tf", "48 760 Td", "14 TL"]
        for line in page_lines:
            escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            stream_cmds.append(f"({escaped}) Tj T*")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")
        page_entries.append((page_num, content_num, stream_bytes))

    kids_ref = " ".join(f"{num} 0 R" for num in page_obj_nums)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(page_obj_nums)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    for page_num, content_num, stream_bytes in page_entries:
        objects.append(
            (
                f"{page_num} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 {font_obj_num} 0 R >> >> /Contents {content_num} 0 R >>\nendobj\n"
            ).encode("ascii")
        )
        objects.append(
            f"{content_num} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return bytes(out)


@router.patch("/{complaint_id}/transcript", response_model=ComplaintDetailOut)
def edit_complaint_transcript(
    complaint_id: uuid.UUID,
    payload: TranscriptEditRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> ComplaintDetailOut:
    """Allow an admin to correct transcript text while preserving original transcript and edit history."""
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    new_text = payload.transcript.strip()
    if not new_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transcript text cannot be empty.",
        )

    previous_text = complaint.transcript or ""
    if previous_text == new_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transcript is unchanged.",
        )

    if not complaint.original_transcript and previous_text:
        complaint.original_transcript = previous_text

    next_version = (complaint.transcript_version or 1) + 1
    complaint.transcript = new_text
    complaint.transcript_version = next_version

    reason = payload.edit_reason.strip() if payload.edit_reason and payload.edit_reason.strip() else None
    db.add(
        ComplaintTranscriptEdit(
            complaint_id=complaint.id,
            editor_user_id=current_admin.id,
            version_number=next_version,
            previous_transcript=previous_text,
            new_transcript=new_text,
            edit_reason=reason,
        )
    )
    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.transcript_edited",
            details=f"Transcript updated to v{next_version}" + (f" (Reason: {reason})" if reason else ""),
        )
    )
    db.commit()
    db.expire_all()
    refreshed = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    history_items = _load_customer_recent_complaints(
        db, refreshed.customer_id, refreshed.id, effective
    )
    return _to_detail(
        refreshed,
        include_staff_fields=True,
        effective=effective,
        customer_complaints=history_items,
    )


@router.post("/{complaint_id}/reanalyze", response_model=ComplaintDetailOut)
def reanalyze_complaint(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    llm_provider: LLMAnalysisProvider = Depends(get_translation_provider),
) -> ComplaintDetailOut:
    """Re-run optional English translation and AI analysis from the current canonical transcript."""
    effective = get_effective_system_settings(db)
    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    if not complaint.transcript or not complaint.transcript.strip():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript is required before re-running AI analysis.",
        )

    try:
        reanalyze_complaint_from_transcript(db, complaint, llm_provider=llm_provider)
    except AnalysisError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.ai_reanalyzed",
            details=f"Re-ran translation & AI analysis for transcript v{complaint.transcript_version}.",
        )
    )
    db.commit()
    db.expire_all()
    refreshed = _get_authorized_complaint(db, complaint_id, current_admin, with_details=True)
    history_items = _load_customer_recent_complaints(
        db, refreshed.customer_id, refreshed.id, effective
    )
    return _to_detail(
        refreshed,
        include_staff_fields=True,
        effective=effective,
        customer_complaints=history_items,
    )


@router.post("/{complaint_id}/draft-reply", response_model=CustomerReplyDraftOut)
def draft_customer_reply(
    complaint_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    llm_provider: LLMAnalysisProvider = Depends(get_translation_provider),
) -> CustomerReplyDraftOut:
    """Generate an editable AI-suggested customer reply without auto-sending."""
    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=False)
    try:
        subject, body = llm_provider.draft_customer_reply(
            customer_name=complaint.customer.name if complaint.customer else "Customer",
            product=complaint.product,
            category=complaint.category,
            complaint_status=complaint.complaint_status,
            summary=complaint.summary,
            resolution_notes=complaint.resolution_notes,
            language=complaint.language,
        )
    except AnalysisError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.reply_drafted",
            details="Admin generated an AI-assisted customer reply draft.",
        )
    )
    db.commit()
    return CustomerReplyDraftOut(complaint_id=complaint.id, subject=subject, body=body)


@router.post("/{complaint_id}/send-reply", response_model=EmailDispatchOut)
def send_customer_reply(
    complaint_id: uuid.UUID,
    payload: CustomerReplySendRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> EmailDispatchOut:
    """Send an admin-reviewed customer reply via configured SMTP and record audit + email logs."""
    if not payload.confirm_send:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation is required before sending a customer reply.",
        )

    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=False)
    settings = get_settings()
    recipient = str(payload.recipient_email).strip()
    subject = payload.subject.strip()
    body = payload.body.strip()

    if not settings.is_smtp_configured:
        dispatch_status: Literal["sent", "failed", "smtp_not_configured"] = "smtp_not_configured"
        err_msg = (
            "SMTP is not configured on backend. Configure SMTP_HOST and SMTP_FROM_EMAIL in backend .env, "
            "or use Copy / Open in Email Draft."
        )
        detail = err_msg
    else:
        ok, err_msg = send_custom_email(recipient, subject, body)
        dispatch_status = "sent" if ok else "failed"
        detail = (
            f"Customer reply emailed to {recipient}."
            if ok
            else (err_msg or "Failed to send email via SMTP.")
        )

    email_log = ComplaintEmailLog(
        complaint_id=complaint.id,
        sender_user_id=current_admin.id,
        recipient_email=recipient,
        email_kind="customer_reply",
        subject=subject,
        body=body,
        included_sections_json=json.dumps(["customer_reply"]),
        status=dispatch_status,
        error_message=err_msg,
    )
    db.add(email_log)
    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.reply_emailed",
            details=f"recipient={recipient}; status={dispatch_status}",
        )
    )
    db.commit()
    db.refresh(email_log)

    return EmailDispatchOut(
        status=dispatch_status,
        detail=detail,
        smtp_configured=settings.is_smtp_configured,
        log=_to_email_log_out(email_log, current_admin.name),
    )


@router.post("/{complaint_id}/share-transcript", response_model=EmailDispatchOut)
def share_complaint_transcript(
    complaint_id: uuid.UUID,
    payload: TranscriptShareEmailRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> EmailDispatchOut:
    """Securely email selected transcript/analysis sections after explicit PII authorization confirmation."""
    if not payload.confirm_sensitive_disclosure:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must confirm the recipient is authorized to receive sensitive transcript data.",
        )

    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=False)
    settings = get_settings()
    recipient = str(payload.recipient_email).strip()
    subject = payload.subject.strip()
    body = payload.body.strip()
    sections = [payload.content_mode]
    if payload.include_summary:
        sections.append("summary")
    if payload.include_analysis:
        sections.append("ai_analysis")

    if not settings.is_smtp_configured:
        dispatch_status: Literal["sent", "failed", "smtp_not_configured"] = "smtp_not_configured"
        err_msg = (
            "SMTP is not configured on backend. Configure SMTP_HOST and SMTP_FROM_EMAIL in backend .env, "
            "or download/copy the transcript."
        )
        detail = err_msg
    else:
        ok, err_msg = send_custom_email(recipient, subject, body)
        dispatch_status = "sent" if ok else "failed"
        detail = (
            f"Transcript shared via email to {recipient}."
            if ok
            else (err_msg or "Failed to send transcript email via SMTP.")
        )

    email_log = ComplaintEmailLog(
        complaint_id=complaint.id,
        sender_user_id=current_admin.id,
        recipient_email=recipient,
        email_kind="transcript_share",
        subject=subject,
        body=body,
        included_sections_json=json.dumps(sections),
        status=dispatch_status,
        error_message=err_msg,
    )
    db.add(email_log)
    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.transcript_shared",
            details=f"recipient={recipient}; sections={','.join(sections)}; status={dispatch_status}",
        )
    )
    db.commit()
    db.refresh(email_log)

    return EmailDispatchOut(
        status=dispatch_status,
        detail=detail,
        smtp_configured=settings.is_smtp_configured,
        log=_to_email_log_out(email_log, current_admin.name),
    )


@router.get("/{complaint_id}/export-transcript")
def export_complaint_transcript(
    complaint_id: uuid.UUID,
    format: Literal["txt", "pdf"] = Query(default="txt"),
    version: Literal["original", "english", "both"] = Query(default="both"),
    include_summary: bool = Query(default=True),
    include_analysis: bool = Query(default=True),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> Response:
    """Download complaint transcript and selected non-internal sections as TXT or PDF."""
    complaint = _get_authorized_complaint(db, complaint_id, current_admin, with_details=False)

    lines = [
        f"Complaint Transcript Export (#{str(complaint.id)[:8]})",
        f"Submitted: {complaint.created_at.isoformat()}",
        f"Language: {complaint.language or 'Unknown'}",
        f"Status: {complaint.complaint_status}",
        "",
    ]
    if include_summary and complaint.summary:
        lines.extend(["=== AI Summary ===", complaint.summary, ""])
    if include_analysis:
        lines.extend(
            [
                "=== Structured Analysis ===",
                f"Product: {complaint.product or 'Unknown'}",
                f"Category: {complaint.category or 'Uncategorized'}",
                f"Priority: {complaint.priority or 'Unassigned'}",
                f"Sentiment: {complaint.sentiment or 'Unknown'}",
                f"Confidence: {round(complaint.confidence * 100)}%"
                if complaint.confidence is not None
                else "Confidence: N/A",
            ]
        )
        if complaint.priority_reason:
            lines.append(f"Priority Reason: {complaint.priority_reason}")
        if complaint.evidence_quote:
            lines.append(f"Evidence Quote: {complaint.evidence_quote}")
        lines.append("")

    if version in {"original", "both"}:
        lines.extend(
            [
                "=== Transcript (Current / Original Language) ===",
                complaint.transcript or "(Transcript unavailable)",
                "",
            ]
        )
    if version in {"english", "both"} and complaint.english_translation:
        lines.extend(
            [
                "=== English Translation ===",
                complaint.english_translation,
                "",
            ]
        )

    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=complaint.id,
            action="complaint.transcript_exported",
            details=f"format={format}; version={version}; summary={include_summary}; analysis={include_analysis}",
        )
    )
    db.commit()

    short_id = str(complaint.id)[:8]
    if format == "pdf":
        pdf_bytes = _build_simple_pdf(lines)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="complaint-{short_id}-transcript.pdf"',
                "Cache-Control": "private, no-store",
            },
        )

    txt_content = "\n".join(lines)
    return Response(
        content=txt_content.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="complaint-{short_id}-transcript.txt"',
            "Cache-Control": "private, no-store",
        },
    )
