import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import (
    ComplaintPriority,
    ComplaintSentiment,
    ComplaintStatus,
    ProcessingState,
)


class UserSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: str
    role: str


class StatusHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    complaint_id: uuid.UUID
    changed_by_user_id: uuid.UUID
    changed_by_name: str
    previous_status: str | None
    new_status: str
    note: str | None
    created_at: datetime


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    complaint_id: uuid.UUID
    author_id: uuid.UUID
    author_name: str
    content: str
    created_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: uuid.UUID | None
    actor_name: str
    complaint_id: uuid.UUID | None
    action: str
    details: str | None
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    complaint_id: uuid.UUID | None
    title: str
    message: str
    kind: str
    is_read: bool
    created_at: datetime


class NotificationsListOut(BaseModel):
    unread_count: int
    items: list[NotificationOut]


class NoteCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class StatusUpdateRequest(BaseModel):
    status: ComplaintStatus
    note: str | None = Field(default=None, max_length=1000)
    resolution_notes: str | None = Field(default=None, max_length=2000)
    resolution_outcome: str | None = Field(default=None, max_length=64)


class AssignComplaintRequest(BaseModel):
    assigned_agent_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=500)


class CustomerComplaintUpdateRequest(BaseModel):
    customer_note: str | None = Field(default=None, max_length=2000)


class StaffReviewRequest(BaseModel):
    product: str = Field(min_length=1, max_length=150)
    category: str = Field(min_length=1, max_length=64)
    summary: str = Field(min_length=5, max_length=1500)
    priority: ComplaintPriority
    sentiment: ComplaintSentiment = ComplaintSentiment.NEGATIVE
    language: str = Field(default="English", min_length=2, max_length=32)
    needs_human_review: bool = False
    note: str | None = Field(default=None, max_length=500)
    correction_reason: str | None = Field(default=None, max_length=600)
    resolution_notes: str | None = Field(default=None, max_length=2000)
    resolution_outcome: str | None = Field(default=None, max_length=64)


class AiSnapshotOut(BaseModel):
    product: str | None = None
    category: str | None = None
    summary: str | None = None
    priority: ComplaintPriority | None = None
    sentiment: ComplaintSentiment | None = None
    sentiment_score: float | None = None
    priority_reason: str | None = None
    evidence_quote: str | None = None
    english_translation: str | None = None
    language: str | None = None
    confidence: float | None = None
    needs_human_review: bool = False
    analyzed_transcript_version: int | None = None


class TranscriptSegmentOut(BaseModel):
    id: int
    start: float
    end: float
    text: str


class TranscriptEditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    complaint_id: uuid.UUID
    editor_user_id: uuid.UUID | None
    editor_name: str
    version_number: int
    previous_transcript: str
    new_transcript: str
    edit_reason: str | None
    created_at: datetime


class TranscriptEditRequest(BaseModel):
    transcript: str = Field(min_length=3, max_length=20000)
    edit_reason: str | None = Field(default=None, max_length=500)


class EmailLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    complaint_id: uuid.UUID
    sender_user_id: uuid.UUID | None
    sender_name: str
    recipient_email: str
    email_kind: str
    subject: str
    body: str
    included_sections: list[str] | None = None
    status: str
    error_message: str | None
    created_at: datetime


class CustomerReplyDraftOut(BaseModel):
    complaint_id: uuid.UUID
    subject: str
    body: str


class CustomerReplySendRequest(BaseModel):
    recipient_email: EmailStr
    subject: str = Field(min_length=2, max_length=255)
    body: str = Field(min_length=5, max_length=10000)
    confirm_send: bool


class TranscriptShareEmailRequest(BaseModel):
    recipient_email: EmailStr
    content_mode: Literal["original", "english", "both"] = "both"
    include_summary: bool = True
    include_analysis: bool = True
    subject: str = Field(min_length=2, max_length=255)
    body: str = Field(min_length=5, max_length=20000)
    confirm_sensitive_disclosure: bool


class EmailDispatchOut(BaseModel):
    status: Literal["sent", "failed", "smtp_not_configured"]
    detail: str
    smtp_configured: bool
    log: EmailLogOut


class ProcessingStatusOut(BaseModel):
    complaint_id: uuid.UUID
    processing_state: ProcessingState
    processing_error: str | None
    complaint_status: ComplaintStatus
    ai_analyzed_at: datetime | None


class ComplaintAnalysisOut(BaseModel):
    complaint_id: uuid.UUID
    processing_state: ProcessingState
    processing_error: str | None
    transcript: str | None
    product: str | None
    category: str | None
    summary: str | None
    priority: ComplaintPriority | None
    sentiment: ComplaintSentiment | None
    language: str | None
    confidence: float | None
    needs_human_review: bool
    ai_analyzed_at: datetime | None
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None


class ComplaintTranslateRequest(BaseModel):
    target_language: str = Field(min_length=2, max_length=32)


class ComplaintTranslateOut(BaseModel):
    complaint_id: uuid.UUID
    source_language: str | None = None
    target_language: str
    translated_transcript: str | None = None
    translated_summary: str | None = None


class ComplaintSummaryOut(BaseModel):
    id: uuid.UUID
    customer_id: uuid.UUID
    customer_name: str
    customer_email: str
    assigned_agent_id: uuid.UUID | None
    assigned_agent_name: str | None
    original_filename: str
    customer_note: str | None
    product: str | None
    category: str | None
    summary: str | None
    priority: ComplaintPriority | None
    sentiment: ComplaintSentiment | None
    sentiment_score: float | None = None
    language: str | None = None
    confidence: float | None
    needs_human_review: bool
    reviewed_by_user_id: uuid.UUID | None
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    processing_state: ProcessingState
    processing_error: str | None
    complaint_status: ComplaintStatus
    age_hours: float
    time_remaining_hours: float
    sla_due_at: datetime
    is_overdue: bool
    created_at: datetime
    updated_at: datetime


class ComplaintDetailOut(ComplaintSummaryOut):
    audio_mime_type: str
    audio_size_bytes: int
    transcript: str | None
    original_transcript: str | None = None
    english_translation: str | None = None
    transcript_segments: list[TranscriptSegmentOut] | None = None
    transcript_version: int = 1
    analyzed_transcript_version: int = 1
    is_analysis_outdated: bool = False
    language: str | None
    priority_reason: str | None = None
    evidence_quote: str | None = None
    correction_reason: str | None = None
    resolution_notes: str | None = None
    resolution_outcome: str | None = None
    ai_analyzed_at: datetime | None
    original_ai_analysis: AiSnapshotOut | None = None
    status_history: list[StatusHistoryOut]
    internal_notes: list[NoteOut] | None = None
    audit_logs: list[AuditLogOut] | None = None
    transcript_edits: list[TranscriptEditOut] | None = None
    email_logs: list[EmailLogOut] | None = None
    customer_complaints: list[ComplaintSummaryOut] | None = None


class TimeSeriesPoint(BaseModel):
    date: str
    count: int


class CategoryCount(BaseModel):
    category: str
    count: int


class PriorityCount(BaseModel):
    priority: str
    count: int


class StatusCount(BaseModel):
    status: str
    count: int


class ProductCount(BaseModel):
    product: str
    count: int


class SentimentCount(BaseModel):
    sentiment: str
    count: int


class SentimentTrendPoint(BaseModel):
    date: str
    positive: int
    neutral: int
    negative: int


class LanguageCount(BaseModel):
    language: str
    count: int


class ThemeCount(BaseModel):
    theme: str
    count: int


class RecentActivityItem(BaseModel):
    complaint_id: uuid.UUID
    previous_status: str | None
    new_status: str
    changed_by_name: str
    note: str | None
    product: str | None
    created_at: datetime


class DashboardStatsOut(BaseModel):
    total_complaints: int
    open_complaints: int = 0
    new_complaints_today: int
    pending_complaints: int
    in_progress_complaints: int
    resolved_complaints: int
    urgent_and_high_complaints: int
    needs_human_review_complaints: int
    failed_processing_complaints: int
    overdue_complaints: int
    avg_resolution_hours: float | None
    avg_sentiment_score: float | None = None
    complaints_over_time: list[TimeSeriesPoint]
    sentiment_over_time: list[SentimentTrendPoint] = Field(default_factory=list)
    by_category: list[CategoryCount]
    by_priority: list[PriorityCount]
    by_sentiment: list[SentimentCount] = Field(default_factory=list)
    by_status: list[StatusCount]
    by_product: list[ProductCount]
    by_language: list[LanguageCount] = Field(default_factory=list)
    top_themes: list[ThemeCount] = Field(default_factory=list)
    recent_activity: list[RecentActivityItem]
    recent_submissions: list[ComplaintSummaryOut]
    recent_failures: list[ComplaintSummaryOut]


class CustomerDashboardOut(BaseModel):
    total_complaints: int
    pending_complaints: int
    in_progress_complaints: int
    resolved_complaints: int
    processing_in_flight: int
    processing_failed: int
    recent_complaints: list[ComplaintSummaryOut]


class AdminSettingsOut(BaseModel):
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
    stt_provider: str
    llm_provider: str
    ai_credentials_configured: bool
    smtp_configured: bool
    smtp_protocol: str = "starttls"
    google_oauth_configured: bool
    updated_at: datetime | None = None


class AdminSettingsUpdateRequest(BaseModel):
    categories: list[str] = Field(min_length=1, max_length=30)
    urgent_keywords: list[str] = Field(default_factory=list, max_length=100)
    sla_urgent_hours: int = Field(ge=1, le=720)
    sla_high_hours: int = Field(ge=1, le=720)
    sla_medium_hours: int = Field(ge=1, le=720)
    sla_low_hours: int = Field(ge=1, le=720)
    max_audio_size_bytes: int = Field(ge=1_048_576, le=104_857_600)
    human_review_confidence_threshold: float = Field(ge=0.1, le=0.99)
    notify_on_new_complaint: bool = True
    notify_on_urgent: bool = True
    notify_on_ai_failure: bool = True
    notify_on_human_review: bool = True
    notify_on_sla_breach: bool = True
