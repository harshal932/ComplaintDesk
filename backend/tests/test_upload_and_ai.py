import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.enums import ComplaintPriority, ComplaintSentiment, UserRole
from app.schemas.ai import ComplaintAnalysisSchema
from app.services.llm_service import (
    AnalysisError,
    DevMockLLMAnalysisProvider,
    LLMAnalysisProvider,
    apply_post_analysis_rules,
    get_llm_provider,
    parse_and_validate_analysis,
)
from app.services.transcription_service import (
    DevMockSpeechToTextProvider,
    SpeechToTextProvider,
    TranscriptionError,
    TranscriptionResult,
    get_stt_provider,
)
from tests.conftest import FakeLLMProvider, FakeSTTProvider, create_user_in_db, login_and_get_headers, make_valid_wav


def test_file_type_and_size_validation(client: TestClient, db_session: Session, monkeypatch):
    create_user_in_db(db_session, "upload@example.com", role=UserRole.CUSTOMER)
    headers = login_and_get_headers(client, "upload@example.com")

    # Spoofed extension (.wav containing plain text) -> 415 Unsupported Media Type
    spoofed = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("fake.wav", b"this is actually plain text not audio", "audio/wav")},
    )
    assert spoofed.status_code == 415

    # Empty file -> 400
    empty = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("empty.wav", b"", "audio/wav")},
    )
    assert empty.status_code == 400

    # Oversized file -> 413
    monkeypatch.setenv("MAX_AUDIO_SIZE_BYTES", "100")
    get_settings.cache_clear()
    too_big = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("big.wav", make_valid_wav(payload_bytes=200), "audio/wav")},
    )
    assert too_big.status_code == 413
    monkeypatch.delenv("MAX_AUDIO_SIZE_BYTES", raising=False)
    get_settings.cache_clear()


def test_successful_complaint_creation_and_authorized_audio_stream(
    client: TestClient, db_session: Session
):
    create_user_in_db(db_session, "owner@example.com", role=UserRole.CUSTOMER)
    headers = login_and_get_headers(client, "owner@example.com")
    wav = make_valid_wav()

    resp = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("../../etc/passwd.wav", wav, "audio/wav")},
    )
    assert resp.status_code == 201
    cid = resp.json()["id"]

    # After BackgroundTasks completes in TestClient, AI fields are populated and status remains Pending
    detail = client.get(f"/api/v1/complaints/{cid}", headers=headers)
    assert detail.status_code == 200
    body = detail.json()
    assert body["processing_state"] == "Completed"
    assert body["complaint_status"] == "Pending"
    assert body["product"] == "AeroMax headphones"
    assert body["transcript"] is not None

    # Audio is accessible through protected endpoint
    audio_resp = client.get(f"/api/v1/complaints/{cid}/audio", headers=headers)
    assert audio_resp.status_code == 200
    assert audio_resp.content == wav


def test_transcription_failure_and_retry_flow(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    class FailingSTT(SpeechToTextProvider):
        def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
            raise TranscriptionError("Speech-to-text service timed out. Please retry.")

    ai_providers["stt"] = FailingSTT()
    create_user_in_db(db_session, "retry@example.com", role=UserRole.CUSTOMER)
    headers = login_and_get_headers(client, "retry@example.com")

    upload = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("clip.wav", make_valid_wav(), "audio/wav")},
    )
    assert upload.status_code == 201
    cid = upload.json()["id"]

    failed_detail = client.get(f"/api/v1/complaints/{cid}", headers=headers).json()
    assert failed_detail["processing_state"] == "Failed"
    assert failed_detail["needs_human_review"] is True
    assert failed_detail["complaint_status"] == "Pending"

    # Now restore working STT and retry
    ai_providers["stt"] = FakeSTTProvider("Refund for order 123 has not arrived.")
    retry_resp = client.post(f"/api/v1/complaints/{cid}/retry", headers=headers)
    assert retry_resp.status_code == 200

    completed = client.get(f"/api/v1/complaints/{cid}", headers=headers).json()
    assert completed["processing_state"] == "Completed"
    assert completed["transcript"] == "Refund for order 123 has not arrived."

    # Retrying a Completed complaint returns 409 Conflict
    second_retry = client.post(f"/api/v1/complaints/{cid}/retry", headers=headers)
    assert second_retry.status_code == 409


def test_llm_failure_and_invalid_output_validation(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    class InvalidLLM(LLMAnalysisProvider):
        def analyze(
            self, transcript: str, categories: list[str], detected_language: str | None = None
        ) -> ComplaintAnalysisSchema:
            return parse_and_validate_analysis('{"product": "X", "confidence": 1.8}')

    ai_providers["llm"] = InvalidLLM()
    create_user_in_db(db_session, "llmfail@example.com", role=UserRole.CUSTOMER)
    headers = login_and_get_headers(client, "llmfail@example.com")

    upload = client.post(
        "/api/v1/complaints",
        headers=headers,
        files={"file": ("clip.wav", make_valid_wav(), "audio/wav")},
    )
    cid = upload.json()["id"]

    detail = client.get(f"/api/v1/complaints/{cid}", headers=headers).json()
    assert detail["processing_state"] == "Failed"
    # Transcript from STT was preserved even though LLM failed
    assert detail["transcript"] is not None
    assert detail["needs_human_review"] is True

    # Also test safety rule escalation directly
    settings = get_settings()
    low_prio = ComplaintAnalysisSchema(
        product="Toaster X",
        category="Product Quality",
        summary="Device emitted smoke and burned the counter.",
        priority=ComplaintPriority.MEDIUM,
        sentiment=ComplaintSentiment.NEGATIVE,
        language="English",
        confidence=0.95,
        needs_human_review=False,
    )
    enforced = apply_post_analysis_rules(
        low_prio, "The Toaster X emitted smoke and burned my counter.", settings
    )
    assert enforced.priority == ComplaintPriority.URGENT
    assert enforced.needs_human_review is True


def test_missing_api_keys_fail_unless_dev_mock_explicitly_enabled(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("WHISPER_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("STT_PROVIDER", "openai")
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("AI_DEV_MOCK_MODE", "false")
    monkeypatch.setenv("ENVIRONMENT", "development")
    get_settings.cache_clear()

    with pytest.raises(TranscriptionError, match="not configured"):
        get_stt_provider()
    with pytest.raises(AnalysisError, match="not configured"):
        get_llm_provider()

    # Explicitly enabling AI_DEV_MOCK_MODE in development provides labeled dev mocks
    monkeypatch.setenv("AI_DEV_MOCK_MODE", "true")
    get_settings.cache_clear()
    assert isinstance(get_stt_provider(), DevMockSpeechToTextProvider)
    assert isinstance(get_llm_provider(), DevMockLLMAnalysisProvider)

    # Never allowed when ENVIRONMENT=production
    monkeypatch.setenv("ENVIRONMENT", "production")
    get_settings.cache_clear()
    with pytest.raises(TranscriptionError, match="not configured"):
        get_stt_provider()

    for key in (
        "OPENAI_API_KEY",
        "WHISPER_API_KEY",
        "GEMINI_API_KEY",
        "STT_PROVIDER",
        "LLM_PROVIDER",
        "AI_DEV_MOCK_MODE",
    ):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("ENVIRONMENT", "test")
    get_settings.cache_clear()


def test_non_destructive_transcript_translation_preserves_original_and_enforces_rbac(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    ai_providers["stt"] = FakeSTTProvider("मेरा ऑर्डर देर से आया है।")
    create_user_in_db(db_session, "owner-lang@example.com", role=UserRole.CUSTOMER)
    create_user_in_db(db_session, "other-lang@example.com", role=UserRole.CUSTOMER)
    owner_headers = login_and_get_headers(client, "owner-lang@example.com")
    other_headers = login_and_get_headers(client, "other-lang@example.com")

    created = client.post(
        "/api/v1/complaints",
        headers=owner_headers,
        files={"file": ("voice.wav", make_valid_wav(), "audio/wav")},
    )
    assert created.status_code == 201
    cid = created.json()["id"]

    # Another customer cannot translate this complaint
    forbidden = client.post(
        f"/api/v1/complaints/{cid}/translate",
        headers=other_headers,
        json={"target_language": "Marathi"},
    )
    assert forbidden.status_code == 403

    # Owner translates cleanly without overwriting saved transcript/summary
    translated = client.post(
        f"/api/v1/complaints/{cid}/translate",
        headers=owner_headers,
        json={"target_language": "Marathi"},
    )
    assert translated.status_code == 200
    t_body = translated.json()
    assert t_body["target_language"] == "Marathi"
    assert "[Marathi] मेरा ऑर्डर देर से आया है।" == t_body["translated_transcript"]

    detail = client.get(f"/api/v1/complaints/{cid}", headers=owner_headers).json()
    assert detail["transcript"] == "मेरा ऑर्डर देर से आया है।"
