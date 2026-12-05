from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.enums import ComplaintPriority, ComplaintSentiment, UserRole
from app.schemas.ai import ComplaintAnalysisSchema
from app.services.transcription_service import (
    SpeechToTextProvider,
    TranscriptSegment,
    TranscriptionResult,
)
from tests.conftest import (
    FakeLLMProvider,
    create_user_in_db,
    login_and_get_headers,
    make_valid_wav,
)


class TimestampedHindiSTTProvider(SpeechToTextProvider):
    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        return TranscriptionResult(
            text="मेरा AeroPay पेमेंट दो बार कट गया है। कृपया रिफंड करें।",
            language="Hindi",
            segments=[
                TranscriptSegment(id=0, start=0.0, end=2.4, text="मेरा AeroPay पेमेंट दो बार कट गया है।"),
                TranscriptSegment(id=1, start=2.4, end=4.8, text="कृपया रिफंड करें।"),
            ],
        )


def test_canonical_hindi_translation_explainability_and_transcript_edit_workflow(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    ai_providers["stt"] = TimestampedHindiSTTProvider()
    ai_providers["llm"] = FakeLLMProvider(
        ComplaintAnalysisSchema(
            product="AeroPay",
            category="Payment",
            summary="Duplicate charge on AeroPay order requiring refund.",
            priority=ComplaintPriority.HIGH,
            priority_reason="Financial impact due to duplicate payment deduction.",
            sentiment=ComplaintSentiment.NEGATIVE,
            sentiment_score=-0.82,
            evidence_quote="AeroPay payment deducted twice",
            language="Hindi",
            confidence=0.91,
            needs_human_review=False,
        )
    )

    create_user_in_db(db_session, "hindi.cust@example.com", role=UserRole.CUSTOMER)
    create_user_in_db(db_session, "ops.admin@example.com", role=UserRole.ADMIN)
    cust_headers = login_and_get_headers(client, "hindi.cust@example.com")
    admin_headers = login_and_get_headers(client, "ops.admin@example.com")

    created = client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("hindi-call.wav", make_valid_wav(), "audio/wav")},
        data={"customer_note": "Order #1123"},
    )
    assert created.status_code == 201
    cid = created.json()["id"]

    # Both customer and admin view the exact same canonical complaint record & explainable fields
    cust_detail = client.get(f"/api/v1/complaints/{cid}", headers=cust_headers).json()
    admin_detail = client.get(f"/api/v1/complaints/{cid}", headers=admin_headers).json()

    assert cust_detail["transcript"] == admin_detail["transcript"]
    assert cust_detail["english_translation"] == admin_detail["english_translation"]
    assert cust_detail["english_translation"] is not None
    assert "[English]" in cust_detail["english_translation"]
    assert cust_detail["summary"] == admin_detail["summary"]
    assert cust_detail["priority_reason"] == "Financial impact due to duplicate payment deduction."
    assert cust_detail["evidence_quote"] == "AeroPay payment deducted twice"
    assert cust_detail["sentiment_score"] == -0.82
    assert len(cust_detail["transcript_segments"]) == 2
    assert cust_detail["transcript_edits"] is None
    assert cust_detail["email_logs"] is None

    # Customer cannot invoke admin transcript editing or reanalyze endpoints
    forbidden_edit = client.patch(
        f"/api/v1/complaints/{cid}/transcript",
        headers=cust_headers,
        json={"transcript": "Tampered", "edit_reason": "hack"},
    )
    assert forbidden_edit.status_code == 403

    # Admin edits transcript -> preserves original_transcript, records edit history, flags outdated
    edited = client.patch(
        f"/api/v1/complaints/{cid}/transcript",
        headers=admin_headers,
        json={
            "transcript": "मेरा AeroPay पेमेंट तीन बार कट गया है। कृपया रिफंड करें।",
            "edit_reason": "Corrected number of deductions heard on audio",
        },
    )
    assert edited.status_code == 200
    edited_json = edited.json()
    assert edited_json["original_transcript"] == "मेरा AeroPay पेमेंट दो बार कट गया है। कृपया रिफंड करें।"
    assert edited_json["transcript"] == "मेरा AeroPay पेमेंट तीन बार कट गया है। कृपया रिफंड करें।"
    assert edited_json["transcript_version"] == 2
    assert edited_json["analyzed_transcript_version"] == 1
    assert edited_json["is_analysis_outdated"] is True
    assert len(edited_json["transcript_edits"]) == 1
    assert edited_json["transcript_edits"][0]["edit_reason"] == "Corrected number of deductions heard on audio"

    # Admin re-runs translation & AI analysis -> updates analyzed_transcript_version without duplicating complaint
    reanalyzed = client.post(f"/api/v1/complaints/{cid}/reanalyze", headers=admin_headers)
    assert reanalyzed.status_code == 200
    reanalyzed_json = reanalyzed.json()
    assert reanalyzed_json["is_analysis_outdated"] is False
    assert reanalyzed_json["analyzed_transcript_version"] == 2
    assert reanalyzed_json["id"] == cid

    # Admin saves review with correction_reason, resolution_notes & new statuses
    reviewed = client.patch(
        f"/api/v1/complaints/{cid}/review",
        headers=admin_headers,
        json={
            "product": "AeroPay Wallet",
            "category": "Refund",
            "summary": "Triple deduction on AeroPay wallet verified by support.",
            "priority": "Urgent",
            "sentiment": "Negative",
            "language": "Hindi",
            "needs_human_review": False,
            "correction_reason": "Clarified product line and triple charge severity",
            "resolution_notes": "Issued refund reference REF-9901",
            "resolution_outcome": "Refund Issued",
        },
    )
    assert reviewed.status_code == 200
    rev_json = reviewed.json()
    assert rev_json["correction_reason"] == "Clarified product line and triple charge severity"
    assert rev_json["resolution_notes"] == "Issued refund reference REF-9901"
    assert rev_json["original_ai_analysis"]["product"] == "AeroPay"
    assert rev_json["product"] == "AeroPay Wallet"

    # New workflow statuses supported cleanly
    waiting = client.patch(
        f"/api/v1/complaints/{cid}/status",
        headers=admin_headers,
        json={"status": "Waiting for Customer", "note": "Requested bank UTR verification"},
    )
    assert waiting.status_code == 200
    assert waiting.json()["complaint_status"] == "Waiting for Customer"


def test_ai_reply_draft_send_share_transcript_and_exports(
    client: TestClient, db_session: Session, monkeypatch
):
    create_user_in_db(db_session, "reply.cust@example.com", role=UserRole.CUSTOMER)
    create_user_in_db(db_session, "reply.admin@example.com", role=UserRole.ADMIN)
    cust_headers = login_and_get_headers(client, "reply.cust@example.com")
    admin_headers = login_and_get_headers(client, "reply.admin@example.com")

    created = client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("order.wav", make_valid_wav(), "audio/wav")},
    )
    cid = created.json()["id"]

    # Customer cannot draft, send, share, or export
    assert client.post(f"/api/v1/complaints/{cid}/draft-reply", headers=cust_headers).status_code == 403
    assert (
        client.get(f"/api/v1/complaints/{cid}/export-transcript", headers=cust_headers).status_code
        == 403
    )

    # Admin drafts customer reply (never auto-sent)
    draft = client.post(f"/api/v1/complaints/{cid}/draft-reply", headers=admin_headers)
    assert draft.status_code == 200
    draft_json = draft.json()
    assert "subject" in draft_json and "Hello" in draft_json["body"]

    # Send requires explicit confirm_send=True
    unconfirmed = client.post(
        f"/api/v1/complaints/{cid}/send-reply",
        headers=admin_headers,
        json={
            "recipient_email": "reply.cust@example.com",
            "subject": draft_json["subject"],
            "body": draft_json["body"],
            "confirm_send": False,
        },
    )
    assert unconfirmed.status_code == 400

    # Without SMTP configured -> returns explicit setup message, not fake success
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "")
    get_settings.cache_clear()
    no_smtp = client.post(
        f"/api/v1/complaints/{cid}/send-reply",
        headers=admin_headers,
        json={
            "recipient_email": "reply.cust@example.com",
            "subject": draft_json["subject"],
            "body": draft_json["body"],
            "confirm_send": True,
        },
    )
    assert no_smtp.status_code == 200
    assert no_smtp.json()["status"] == "smtp_not_configured"
    assert no_smtp.json()["smtp_configured"] is False

    # Share transcript requires confirm_sensitive_disclosure=True
    unauth_share = client.post(
        f"/api/v1/complaints/{cid}/share-transcript",
        headers=admin_headers,
        json={
            "recipient_email": "escalation@partner.example",
            "content_mode": "both",
            "include_summary": True,
            "include_analysis": True,
            "subject": "Shared complaint transcript",
            "body": "Transcript body",
            "confirm_sensitive_disclosure": False,
        },
    )
    assert unauth_share.status_code == 400

    # With SMTP configured + mocked dispatch, records sent email & audit entry
    monkeypatch.setenv("SMTP_HOST", "smtp.example.local")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "support@example.local")
    get_settings.cache_clear()
    monkeypatch.setattr(
        "app.api.routes.complaints.send_custom_email",
        lambda to_email, subject, body: (True, None),
    )

    shared = client.post(
        f"/api/v1/complaints/{cid}/share-transcript",
        headers=admin_headers,
        json={
            "recipient_email": "escalation@partner.example",
            "content_mode": "both",
            "include_summary": True,
            "include_analysis": True,
            "subject": "Shared complaint transcript",
            "body": "Transcript content attached.",
            "confirm_sensitive_disclosure": True,
        },
    )
    assert shared.status_code == 200
    assert shared.json()["status"] == "sent"
    assert shared.json()["log"]["email_kind"] == "transcript_share"

    # Export TXT & PDF without leaking internal notes
    client.post(
        f"/api/v1/complaints/{cid}/notes",
        headers=admin_headers,
        json={"content": "SECRET INTERNAL STAFF NOTE"},
    )
    txt_res = client.get(
        f"/api/v1/complaints/{cid}/export-transcript?format=txt",
        headers=admin_headers,
    )
    assert txt_res.status_code == 200
    assert "text/plain" in txt_res.headers["content-type"]
    assert "SECRET INTERNAL STAFF NOTE" not in txt_res.text

    pdf_res = client.get(
        f"/api/v1/complaints/{cid}/export-transcript?format=pdf",
        headers=admin_headers,
    )
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content.startswith(b"%PDF-1.4")

    # Reset settings cache cleanly
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_FROM_EMAIL", raising=False)
    get_settings.cache_clear()


def test_platform_analytics_filters_sentiment_language_and_granularity(
    client: TestClient, db_session: Session
):
    create_user_in_db(db_session, "analytics.cust@example.com", role=UserRole.CUSTOMER)
    create_user_in_db(db_session, "analytics.admin@example.com", role=UserRole.ADMIN)
    cust_headers = login_and_get_headers(client, "analytics.cust@example.com")
    admin_headers = login_and_get_headers(client, "analytics.admin@example.com")

    client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("a.wav", make_valid_wav(), "audio/wav")},
    )

    weekly_stats = client.get(
        "/api/v1/dashboard/stats?granularity=weekly&sentiment=Negative",
        headers=admin_headers,
    )
    assert weekly_stats.status_code == 200
    body = weekly_stats.json()
    assert body["total_complaints"] == 1
    assert body["open_complaints"] == 1
    assert len(body["by_sentiment"]) == 3
    assert len(body["sentiment_over_time"]) >= 1
    assert "-W" in body["complaints_over_time"][0]["date"]
    assert len(body["by_language"]) >= 1
    assert len(body["top_themes"]) >= 1

    filtered_list = client.get(
        "/api/v1/complaints?sentiment=Negative&language=English",
        headers=admin_headers,
    )
    assert filtered_list.status_code == 200
    assert filtered_list.json()["total"] == 1


def test_smtp_protocols_and_vercel_origin_resolution(monkeypatch):
    from app.services import email_service

    monkeypatch.setenv("SMTP_HOST", "smtp.example.local")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "support@example.local")
    monkeypatch.setenv("SMTP_USERNAME", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")

    calls: list[tuple[str, str, int, bool]] = []

    class FakeSmtpClient:
        def __init__(self, kind: str, host: str, port: int, **kwargs):
            self.kind = kind
            self.host = host
            self.port = port
            self.tls_started = False

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return None

        def starttls(self, context=None):
            self.tls_started = True

        def login(self, user, password):
            return None

        def send_message(self, msg):
            calls.append((self.kind, self.host, self.port, self.tls_started))

    monkeypatch.setattr(
        email_service.smtplib,
        "SMTP",
        lambda host, port, timeout=15: FakeSmtpClient("smtp", host, port),
    )
    monkeypatch.setattr(
        email_service.smtplib,
        "SMTP_SSL",
        lambda host, port, timeout=15, context=None: FakeSmtpClient("smtp_ssl", host, port),
    )

    # 1. STARTTLS protocol
    monkeypatch.setenv("SMTP_PROTOCOL", "starttls")
    monkeypatch.setenv("SMTP_PORT", "587")
    get_settings.cache_clear()
    ok, err = email_service.send_custom_email("user@example.com", "Test", "Body")
    assert ok is True and err is None
    assert calls[-1] == ("smtp", "smtp.example.local", 587, True)

    # 2. SSL (SMTPS) protocol
    monkeypatch.setenv("SMTP_PROTOCOL", "ssl")
    monkeypatch.setenv("SMTP_PORT", "465")
    get_settings.cache_clear()
    ok, err = email_service.send_custom_email("user@example.com", "Test", "Body")
    assert ok is True and err is None
    assert calls[-1] == ("smtp_ssl", "smtp.example.local", 465, False)

    # 3. Plain SMTP protocol
    monkeypatch.setenv("SMTP_PROTOCOL", "plain")
    monkeypatch.setenv("SMTP_PORT", "25")
    get_settings.cache_clear()
    ok, err = email_service.send_custom_email("user@example.com", "Test", "Body")
    assert ok is True and err is None
    assert calls[-1] == ("smtp", "smtp.example.local", 25, False)

    # 4. Vercel origin and storage auto-resolution
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "shoption-app.vercel.app")
    monkeypatch.setenv("FRONTEND_ORIGIN", "http://localhost:3000")
    monkeypatch.setenv("LOCAL_AUDIO_STORAGE_DIR", "./storage/audio")
    get_settings.cache_clear()
    s = get_settings()
    assert s.effective_frontend_origin == "https://shoption-app.vercel.app"
    assert (
        s.effective_google_oauth_redirect_uri
        == "https://shoption-app.vercel.app/api/v1/auth/oauth/google/callback"
    )
    assert s.effective_local_audio_dir == "/tmp/storage/audio"
    assert "https://shoption-app.vercel.app" in s.cors_origins_list

    for key in (
        "SMTP_HOST",
        "SMTP_FROM_EMAIL",
        "SMTP_USERNAME",
        "SMTP_PASSWORD",
        "SMTP_PROTOCOL",
        "SMTP_PORT",
        "VERCEL",
        "VERCEL_PROJECT_PRODUCTION_URL",
        "FRONTEND_ORIGIN",
        "LOCAL_AUDIO_STORAGE_DIR",
    ):
        monkeypatch.delenv(key, raising=False)
    get_settings.cache_clear()


def test_cors_allows_deployed_vercel_and_localhost_only(client: TestClient):
    s = get_settings()
    assert "https://app-zeta-two-72.vercel.app" in s.cors_origins_list
    assert "https://complaint-desk-ata.vercel.app" in s.cors_origins_list
    assert "http://localhost:3000" in s.cors_origins_list
    assert "*" not in s.cors_origins_list

    zeta_res = client.get(
        "/api/v1/health",
        headers={"Origin": "https://app-zeta-two-72.vercel.app"},
    )
    assert zeta_res.status_code == 200
    assert zeta_res.headers.get("access-control-allow-origin") == "https://app-zeta-two-72.vercel.app"
    assert zeta_res.headers.get("access-control-allow-credentials") == "true"

    preflight = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://complaint-desk-ata.vercel.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type, X-CSRF-Token",
        },
    )
    assert preflight.status_code == 200
    assert (
        preflight.headers.get("access-control-allow-origin")
        == "https://complaint-desk-ata.vercel.app"
    )
    assert preflight.headers.get("access-control-allow-credentials") == "true"

    local_res = client.get(
        "/api/v1/health",
        headers={"Origin": "http://localhost:3000"},
    )
    assert local_res.status_code == 200
    assert local_res.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert local_res.headers.get("access-control-allow-credentials") == "true"

    git_main_res = client.get(
        "/api/v1/health",
        headers={"Origin": "https://app-git-main-complaint-desk.vercel.app"},
    )
    assert git_main_res.status_code == 200
    assert (
        git_main_res.headers.get("access-control-allow-origin")
        == "https://app-git-main-complaint-desk.vercel.app"
    )
    assert git_main_res.headers.get("access-control-allow-credentials") == "true"

    blocked_res = client.get(
        "/api/v1/health",
        headers={"Origin": "https://untrusted.example.com"},
    )
    assert blocked_res.headers.get("access-control-allow-origin") is None
