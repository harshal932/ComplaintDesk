import json
import re
import threading
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.models.complaint import AuditLog, Complaint, Notification
from app.models.enums import ComplaintPriority, ProcessingState, UserRole
from app.models.user import User
from app.services.llm_service import (
    AnalysisError,
    LLMAnalysisProvider,
    apply_post_analysis_rules,
    get_llm_provider,
)
from app.services.settings_service import EffectiveSystemSettings, get_effective_system_settings
from app.services.storage import AudioStorageBackend, AudioStorageError, get_audio_storage
from app.services.transcription_service import (
    SpeechToTextProvider,
    TranscriptionError,
    get_stt_provider,
)

logger = get_logger(__name__)

_in_flight_lock = threading.Lock()
_in_flight_ids: set[uuid.UUID] = set()


def _notify_active_admins(
    db,
    *,
    complaint: Complaint,
    title: str,
    message: str,
    kind: str,
) -> None:
    admin_ids = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
    ).all()
    recipients = list(admin_ids)
    if complaint.assigned_agent_id and complaint.assigned_agent_id not in recipients:
        recipients.append(complaint.assigned_agent_id)
    for uid in recipients:
        if uid != complaint.customer_id:
            db.add(
                Notification(
                    user_id=uid,
                    complaint_id=complaint.id,
                    title=title,
                    message=message,
                    kind=kind,
                )
            )


_DEVANAGARI_RE = re.compile(r"[\u0900-\u097f]")


def _is_non_english(text: str | None, language_hint: str | None) -> bool:
    if text and _DEVANAGARI_RE.search(text):
        return True
    if not language_hint:
        return False
    norm = language_hint.strip().lower()
    return bool(norm and norm not in {"english", "en", "eng", "unknown"})


def _apply_validated_analysis(
    complaint: Complaint,
    validated,
) -> None:
    complaint.product = validated.product
    complaint.category = validated.category
    complaint.summary = validated.summary
    complaint.priority = validated.priority.value
    complaint.sentiment = validated.sentiment.value
    complaint.sentiment_score = validated.sentiment_score
    complaint.priority_reason = validated.priority_reason
    complaint.evidence_quote = validated.evidence_quote
    complaint.language = validated.language
    complaint.confidence = validated.confidence
    complaint.needs_human_review = validated.needs_human_review
    complaint.analyzed_transcript_version = complaint.transcript_version or 1
    complaint.ai_analyzed_at = datetime.now(UTC)
    complaint.ai_snapshot_json = json.dumps(
        {
            "product": validated.product,
            "category": validated.category,
            "summary": validated.summary,
            "priority": validated.priority.value,
            "sentiment": validated.sentiment.value,
            "sentiment_score": validated.sentiment_score,
            "priority_reason": validated.priority_reason,
            "evidence_quote": validated.evidence_quote,
            "english_translation": complaint.english_translation,
            "language": validated.language,
            "confidence": validated.confidence,
            "needs_human_review": validated.needs_human_review,
            "analyzed_transcript_version": complaint.analyzed_transcript_version,
        }
    )
    complaint.processing_state = ProcessingState.COMPLETED.value
    complaint.processing_error = None


def process_complaint_pipeline(
    complaint_id: uuid.UUID,
    session_factory: sessionmaker = SessionLocal,
    storage: AudioStorageBackend | None = None,
    stt_provider: SpeechToTextProvider | None = None,
    llm_provider: LLMAnalysisProvider | None = None,
) -> None:
    """Run transcription, optional English translation, and structured LLM analysis.

    Pipeline states: Queued -> Transcribing -> Translating -> Analyzing -> Completed | Failed.
    Preserves original transcript and immutable AI output snapshot without overwriting.
    """
    with _in_flight_lock:
        if complaint_id in _in_flight_ids:
            logger.info("Skipping duplicate processing for complaint_id=%s", complaint_id)
            return
        _in_flight_ids.add(complaint_id)

    settings = get_settings()
    db = session_factory()
    try:
        complaint = db.get(Complaint, complaint_id)
        if complaint is None:
            logger.warning("Complaint %s not found for processing", complaint_id)
            return

        if complaint.processing_state in {
            ProcessingState.TRANSCRIBING.value,
            ProcessingState.TRANSLATING.value,
            ProcessingState.ANALYZING.value,
            ProcessingState.COMPLETED.value,
        }:
            logger.info(
                "Skipping processing for complaint_id=%s already in state=%s",
                complaint_id,
                complaint.processing_state,
            )
            return

        effective = get_effective_system_settings(db)
        active_storage = storage or get_audio_storage()
        try:
            audio_bytes = active_storage.read_bytes(complaint.audio_storage_key)
        except AudioStorageError as exc:
            _mark_failed(db, complaint, str(exc), effective)
            return

        # Step 1: Speech-to-text (skip if transcript already exists from a prior partial run)
        if not complaint.transcript:
            complaint.processing_state = ProcessingState.TRANSCRIBING.value
            complaint.processing_error = None
            db.commit()

            try:
                active_stt = stt_provider or get_stt_provider()
                stt_result = active_stt.transcribe(
                    audio_bytes=audio_bytes,
                    filename=complaint.original_filename,
                    mime_type=complaint.audio_mime_type,
                )
            except TranscriptionError as exc:
                _mark_failed(db, complaint, str(exc), effective)
                return
            except Exception as exc:
                logger.warning(
                    "Unexpected STT failure for complaint_id=%s: %s",
                    complaint_id,
                    type(exc).__name__,
                )
                _mark_failed(db, complaint, "Audio transcription failed.", effective)
                return

            complaint.transcript = stt_result.text
            if not complaint.original_transcript:
                complaint.original_transcript = stt_result.text
            if stt_result.segments:
                complaint.transcript_segments_json = json.dumps(
                    [
                        {
                            "id": seg.id,
                            "start": seg.start,
                            "end": seg.end,
                            "text": seg.text,
                        }
                        for seg in stt_result.segments
                    ]
                )
            if stt_result.language and not complaint.language:
                complaint.language = stt_result.language
            db.commit()
        elif not complaint.original_transcript:
            complaint.original_transcript = complaint.transcript
            db.commit()

        active_llm = None
        try:
            active_llm = llm_provider or get_llm_provider()
        except AnalysisError as exc:
            _mark_failed(db, complaint, str(exc), effective)
            return

        # Step 2: Optional English translation for Hindi/Marathi/Hinglish/non-English audio
        if _is_non_english(complaint.transcript, complaint.language) and not complaint.english_translation:
            complaint.processing_state = ProcessingState.TRANSLATING.value
            complaint.processing_error = None
            db.commit()
            try:
                translated_text, _ = active_llm.translate_content(
                    transcript=complaint.transcript,
                    summary=None,
                    target_language="English",
                    source_language=complaint.language,
                )
                if translated_text and translated_text.strip():
                    complaint.english_translation = translated_text.strip()
                    db.commit()
            except AnalysisError as exc:
                logger.warning(
                    "Non-fatal English translation step skipped for complaint_id=%s: %s",
                    complaint_id,
                    str(exc),
                )

        # Step 3: Structured LLM analysis + Pydantic validation
        complaint.processing_state = ProcessingState.ANALYZING.value
        complaint.processing_error = None
        db.commit()

        analysis_input = complaint.english_translation or complaint.transcript or ""
        try:
            raw_analysis = active_llm.analyze(
                transcript=analysis_input,
                categories=effective.categories,
                detected_language=complaint.language,
            )
            validated = apply_post_analysis_rules(
                raw_analysis,
                analysis_input,
                settings,
                allowed_categories=effective.categories,
                confidence_threshold=effective.human_review_confidence_threshold,
                urgent_keywords=effective.urgent_keywords,
            )
        except AnalysisError as exc:
            _mark_failed(db, complaint, str(exc), effective)
            return
        except Exception as exc:
            logger.warning(
                "Unexpected LLM failure for complaint_id=%s: %s",
                complaint_id,
                type(exc).__name__,
            )
            _mark_failed(db, complaint, "AI complaint analysis failed.", effective)
            return

        # Preserve STT-detected non-English language if transcript contained Hinglish/Hindi/Marathi
        if (
            validated.language
            and _is_non_english(complaint.transcript, validated.language)
            and not complaint.english_translation
        ):
            try:
                translated_text, _ = active_llm.translate_content(
                    transcript=complaint.transcript,
                    summary=None,
                    target_language="English",
                    source_language=validated.language,
                )
                if translated_text and translated_text.strip():
                    complaint.english_translation = translated_text.strip()
            except AnalysisError:
                pass

        _apply_validated_analysis(complaint, validated)

        db.add(
            AuditLog(
                actor_user_id=None,
                complaint_id=complaint.id,
                action="complaint.ai_completed",
                details=f"AI triage completed (category={validated.category}, priority={validated.priority.value}).",
            )
        )
        db.add(
            Notification(
                user_id=complaint.customer_id,
                complaint_id=complaint.id,
                title="Complaint analysis completed",
                message=f"Audio for complaint {str(complaint.id)[:8]} was transcribed and analyzed.",
                kind="success",
            )
        )

        if validated.priority == ComplaintPriority.URGENT and effective.notify_on_urgent:
            _notify_active_admins(
                db,
                complaint=complaint,
                title="Urgent complaint flagged",
                message=f"Complaint {str(complaint.id)[:8]} ({validated.product}) was classified Urgent.",
                kind="error",
            )
        elif validated.needs_human_review and effective.notify_on_human_review:
            _notify_active_admins(
                db,
                complaint=complaint,
                title="Human review requested",
                message=f"Complaint {str(complaint.id)[:8]} requires staff verification.",
                kind="warning",
            )

        db.commit()
        logger.info("Completed AI processing for complaint_id=%s", complaint_id)
    finally:
        db.close()
        with _in_flight_lock:
            _in_flight_ids.discard(complaint_id)


def _mark_failed(
    db,
    complaint: Complaint,
    message: str,
    effective: EffectiveSystemSettings | None = None,
) -> None:
    complaint.processing_state = ProcessingState.FAILED.value
    complaint.processing_error = message[:500]
    complaint.needs_human_review = True
    db.add(
        AuditLog(
            actor_user_id=None,
            complaint_id=complaint.id,
            action="complaint.ai_failed",
            details=message[:500],
        )
    )
    db.add(
        Notification(
            user_id=complaint.customer_id,
            complaint_id=complaint.id,
            title="Audio processing failed",
            message=f"Processing failed for complaint {str(complaint.id)[:8]}. Open the complaint to retry.",
            kind="error",
        )
    )
    if effective is None or effective.notify_on_ai_failure:
        _notify_active_admins(
            db,
            complaint=complaint,
            title="AI processing failed",
            message=f"Complaint {str(complaint.id)[:8]} failed transcription/analysis.",
            kind="error",
        )
    db.commit()
    logger.warning("Processing failed for complaint_id=%s", complaint.id)


def reanalyze_complaint_from_transcript(
    db,
    complaint: Complaint,
    *,
    llm_provider: LLMAnalysisProvider | None = None,
) -> None:
    """Re-run optional English translation and structured AI analysis on an edited transcript."""
    if not complaint.transcript or not complaint.transcript.strip():
        raise AnalysisError("Transcript text is required before running analysis.")

    settings = get_settings()
    effective = get_effective_system_settings(db)
    active_llm = llm_provider or get_llm_provider()

    if _is_non_english(complaint.transcript, complaint.language):
        try:
            translated_text, _ = active_llm.translate_content(
                transcript=complaint.transcript,
                summary=None,
                target_language="English",
                source_language=complaint.language,
            )
            if translated_text and translated_text.strip():
                complaint.english_translation = translated_text.strip()
        except AnalysisError as exc:
            logger.warning("Non-fatal translation refresh error on reanalyze: %s", str(exc))
    else:
        complaint.english_translation = None

    analysis_input = complaint.english_translation or complaint.transcript
    raw_analysis = active_llm.analyze(
        transcript=analysis_input,
        categories=effective.categories,
        detected_language=complaint.language,
    )
    validated = apply_post_analysis_rules(
        raw_analysis,
        analysis_input,
        settings,
        allowed_categories=effective.categories,
        confidence_threshold=effective.human_review_confidence_threshold,
        urgent_keywords=effective.urgent_keywords,
    )
    _apply_validated_analysis(complaint, validated)
