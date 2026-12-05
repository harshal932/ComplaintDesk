import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import ComplaintStatus, ProcessingState
from app.models.user import User, utcnow


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    customer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    assigned_agent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Protected audio metadata (never store public path)
    audio_storage_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    audio_mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    audio_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    customer_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # AI-generated & canonical transcript fields (distinct from staff-confirmed workflow status)
    transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    english_translation: Mapped[str | None] = mapped_column(Text, nullable=True)
    transcript_segments_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    transcript_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    analyzed_transcript_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    product: Mapped[str | None] = mapped_column(String(150), nullable=True, index=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    sentiment: Mapped[str | None] = mapped_column(String(16), nullable=True)
    sentiment_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    priority_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_quote: Mapped[str | None] = mapped_column(Text, nullable=True)
    language: Mapped[str | None] = mapped_column(String(32), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    needs_human_review: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, index=True
    )

    # Human review & resolution metadata
    ai_snapshot_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    correction_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution_outcome: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Separate state machines: AI processing vs Staff complaint status
    processing_state: Mapped[str] = mapped_column(
        String(24), nullable=False, default=ProcessingState.QUEUED.value, index=True
    )
    processing_error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    complaint_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=ComplaintStatus.PENDING.value, index=True
    )
    ai_analyzed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    customer: Mapped["User"] = relationship(
        back_populates="submitted_complaints", foreign_keys=[customer_id]
    )
    assigned_agent: Mapped["User | None"] = relationship(
        back_populates="assigned_complaints", foreign_keys=[assigned_agent_id]
    )
    reviewed_by_user: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_user_id])
    status_history: Mapped[list["ComplaintStatusHistory"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintStatusHistory.created_at.asc()",
    )
    notes: Mapped[list["ComplaintNote"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintNote.created_at.desc()",
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="AuditLog.created_at.desc()",
    )
    transcript_edits: Mapped[list["ComplaintTranscriptEdit"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintTranscriptEdit.version_number.desc()",
    )
    email_logs: Mapped[list["ComplaintEmailLog"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintEmailLog.created_at.desc()",
    )


class ComplaintStatusHistory(Base):
    __tablename__ = "complaint_status_history"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    changed_by_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    previous_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    new_status: Mapped[str] = mapped_column(String(24), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    complaint: Mapped["Complaint"] = relationship(back_populates="status_history")
    changed_by_user: Mapped["User"] = relationship()


class ComplaintNote(Base):
    __tablename__ = "complaint_notes"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    complaint: Mapped["Complaint"] = relationship(back_populates="notes")
    author: Mapped["User"] = relationship()


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    complaint_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=True, index=True
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    actor_user: Mapped["User | None"] = relationship()
    complaint: Mapped["Complaint | None"] = relationship(back_populates="audit_logs")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    complaint_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(String(500), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False, default="info")
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    user: Mapped["User"] = relationship()


class SystemSettings(Base):
    """Singleton database-backed operational settings configurable by administrators."""

    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    complaint_categories: Mapped[str] = mapped_column(Text, nullable=False)
    urgent_keywords: Mapped[str] = mapped_column(Text, nullable=False)
    sla_urgent_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    sla_high_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    sla_medium_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    sla_low_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=48)
    max_audio_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=26_214_400)
    human_review_confidence_threshold: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.70
    )
    notify_on_new_complaint: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_on_urgent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_on_ai_failure: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_on_human_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notify_on_sla_breach: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    updated_by_user: Mapped["User | None"] = relationship()


class ComplaintTranscriptEdit(Base):
    __tablename__ = "complaint_transcript_edits"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    editor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    previous_transcript: Mapped[str] = mapped_column(Text, nullable=False)
    new_transcript: Mapped[str] = mapped_column(Text, nullable=False)
    edit_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    complaint: Mapped["Complaint"] = relationship(back_populates="transcript_edits")
    editor: Mapped["User | None"] = relationship()


class ComplaintEmailLog(Base):
    __tablename__ = "complaint_email_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    complaint_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sender_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    recipient_email: Mapped[str] = mapped_column(String(255), nullable=False)
    email_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    included_sections_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    complaint: Mapped["Complaint"] = relationship(back_populates="email_logs")
    sender: Mapped["User | None"] = relationship()
