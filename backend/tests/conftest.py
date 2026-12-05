import os
import struct
import tempfile
import uuid
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

# Configure test environment before importing app modules
_TEST_STORAGE_DIR = tempfile.mkdtemp(prefix="complaint_portal_test_audio_")
os.environ["ENVIRONMENT"] = "test"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-at-least-32-characters-long-12345"
os.environ["LOCAL_AUDIO_STORAGE_DIR"] = _TEST_STORAGE_DIR
os.environ["RATE_LIMIT_ENABLED"] = "false"

from app.api.routes.complaints import get_pipeline_runner, get_translation_provider
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.main import app
from app.models.enums import ComplaintPriority, ComplaintSentiment, UserRole
from app.models.user import User
from app.schemas.ai import ComplaintAnalysisSchema
from app.services.llm_service import LLMAnalysisProvider
from app.services.processor import process_complaint_pipeline
from app.services.storage import LocalAudioStorage, get_audio_storage
from app.services.transcription_service import SpeechToTextProvider, TranscriptionResult


class FakeSTTProvider(SpeechToTextProvider):
    def __init__(self, text: str = "My AeroMax headphones stopped charging after two days.") -> None:
        self.text = text
        self.calls = 0

    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        self.calls += 1
        return TranscriptionResult(text=self.text, language="English")


class FakeLLMProvider(LLMAnalysisProvider):
    def __init__(self, schema: ComplaintAnalysisSchema | None = None) -> None:
        self.schema = schema or ComplaintAnalysisSchema(
            product="AeroMax headphones",
            category="Product Quality",
            summary="Customer reports AeroMax headphones stopped charging after two days.",
            priority=ComplaintPriority.HIGH,
            sentiment=ComplaintSentiment.NEGATIVE,
            language="English",
            confidence=0.92,
            needs_human_review=False,
        )
        self.calls = 0

    def analyze(
        self, transcript: str, categories: list[str], detected_language: str | None = None
    ) -> ComplaintAnalysisSchema:
        self.calls += 1
        return self.schema

    def translate_content(
        self,
        *,
        transcript: str | None,
        summary: str | None,
        target_language: str,
        source_language: str | None = None,
    ) -> tuple[str | None, str | None]:
        t_out = f"[{target_language}] {transcript}" if transcript else None
        s_out = f"[{target_language}] {summary}" if summary else None
        return t_out, s_out

    def draft_customer_reply(
        self,
        *,
        customer_name: str,
        product: str | None,
        category: str | None,
        complaint_status: str,
        summary: str | None,
        resolution_notes: str | None = None,
        language: str | None = None,
    ) -> tuple[str, str]:
        subject = f"Update on your {product or 'complaint'} ({complaint_status})"
        body = (
            f"Hello {customer_name},\nStatus: {complaint_status}.\n"
            f"Summary: {summary or ''}\nResolution: {resolution_notes or 'In review'}"
        )
        return subject, body


def make_valid_wav(payload_bytes: int = 128) -> bytes:
    """Create a minimal valid RIFF/WAVE payload (> 44 bytes)."""
    data = b"\x01\x00" * (payload_bytes // 2)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(data),
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        8000,
        16000,
        2,
        16,
        b"data",
        len(data),
    )
    return header + data


@pytest.fixture()
def test_db_path(tmp_path: Path) -> Path:
    return tmp_path / "test_portal.db"


@pytest.fixture()
def test_session_factory(test_db_path: Path) -> Generator[sessionmaker, None, None]:
    engine = create_engine(
        f"sqlite:///{test_db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    try:
        yield TestingSessionLocal
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def test_storage(tmp_path: Path) -> LocalAudioStorage:
    return LocalAudioStorage(str(tmp_path / "audio"))


@pytest.fixture()
def ai_providers() -> dict[str, object]:
    return {
        "stt": FakeSTTProvider(),
        "llm": FakeLLMProvider(),
    }


@pytest.fixture()
def client(
    test_session_factory: sessionmaker,
    test_storage: LocalAudioStorage,
    ai_providers: dict[str, object],
) -> Generator[TestClient, None, None]:
    get_settings.cache_clear()
    rate_limiter.reset()

    def override_get_db() -> Generator[Session, None, None]:
        db = test_session_factory()
        try:
            yield db
        finally:
            db.close()

    def override_pipeline_runner():
        def _runner(complaint_id: uuid.UUID) -> None:
            process_complaint_pipeline(
                complaint_id=complaint_id,
                session_factory=test_session_factory,
                storage=test_storage,
                stt_provider=ai_providers["stt"],  # type: ignore[arg-type]
                llm_provider=ai_providers["llm"],  # type: ignore[arg-type]
            )

        return _runner

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_audio_storage] = lambda: test_storage
    app.dependency_overrides[get_pipeline_runner] = override_pipeline_runner
    app.dependency_overrides[get_translation_provider] = lambda: ai_providers["llm"]

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


@pytest.fixture()
def db_session(test_session_factory: sessionmaker) -> Generator[Session, None, None]:
    db = test_session_factory()
    try:
        yield db
    finally:
        db.close()


def create_user_in_db(
    db: Session,
    email: str,
    password: str = "StrongPass123!",
    role: UserRole = UserRole.CUSTOMER,
    name: str = "Test User",
) -> User:
    user = User(
        name=name,
        email=email,
        password_hash=hash_password(password),
        role=role.value,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def login_and_get_headers(client: TestClient, email: str, password: str = "StrongPass123!") -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
