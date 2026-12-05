from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AI Complaint Portal API"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/complaint_portal"

    # JWT & Auth
    JWT_SECRET_KEY: str = "dev-only-change-me-in-production-at-least-32-chars-long"
    JWT_ALGORITHM: str = "HS256"
    JWT_ISSUER: str = "complaint-portal-api"
    JWT_AUDIENCE: str = "complaint-portal-web"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    ADMIN_REGISTRATION_CODE: str = ""

    # Cookie & CORS
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    COOKIE_DOMAIN: str | None = None
    FRONTEND_ORIGIN: str = "http://localhost:3000"
    CORS_ORIGINS: str = ""

    # Google OAuth (Backend only — never expose client secret to frontend)
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    GOOGLE_OAUTH_CLIENT_SECRET: str = ""
    GOOGLE_OAUTH_REDIRECT_URI: str = "http://localhost:3000/api/v1/auth/oauth/google/callback"

    # Password Reset & Optional Email Delivery (SMTP)
    PASSWORD_RESET_TOKEN_EXPIRE_MINUTES: int = 30
    EMAIL_VERIFICATION_EXPIRE_HOURS: int = 24
    SMTP_PROTOCOL: str = ""  # "", "starttls", "ssl" (or "smtps"), "plain" (or "smtp")
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    # Vercel runtime environment (populated automatically by Vercel)
    VERCEL: str = ""
    VERCEL_URL: str = ""
    VERCEL_PROJECT_PRODUCTION_URL: str = ""

    # SLA Thresholds (Hours from submission before an unresolved complaint is overdue)
    SLA_URGENT_HOURS: int = 4
    SLA_HIGH_HOURS: int = 12
    SLA_MEDIUM_HOURS: int = 24
    SLA_LOW_HOURS: int = 48

    # Rate Limiting
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_LOGIN_MAX: int = 10
    RATE_LIMIT_LOGIN_WINDOW_SECONDS: int = 60
    RATE_LIMIT_UPLOAD_MAX: int = 10
    RATE_LIMIT_UPLOAD_WINDOW_SECONDS: int = 60

    # Audio Upload & Storage
    MAX_AUDIO_SIZE_BYTES: int = 26_214_400  # 25 MB
    AUDIO_STORAGE_BACKEND: Literal["local", "s3"] = "local"
    LOCAL_AUDIO_STORAGE_DIR: str = "./storage/audio"

    S3_BUCKET_NAME: str = ""
    S3_REGION: str = "us-east-1"
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""

    # AI Providers (Backend only — never expose to frontend)
    STT_PROVIDER: str = "openai"
    LLM_PROVIDER: str = "openai"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = ""
    OPENAI_LLM_MODEL: str = "gpt-4o-mini"
    WHISPER_API_KEY: str = ""
    WHISPER_API_BASE_URL: str = ""
    OPENAI_WHISPER_MODEL: str = "whisper-1"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-flash-lite-latest"
    AI_TIMEOUT_SECONDS: int = 45

    # Explicit opt-in development mock mode (ignored when ENVIRONMENT=production)
    AI_DEV_MOCK_MODE: bool = False

    # Analysis Rules
    COMPLAINT_CATEGORIES: str = (
        "Delivery,Payment,Product Quality,Technical Issue,Refund,Account,Other"
    )
    HUMAN_REVIEW_CONFIDENCE_THRESHOLD: float = 0.70

    @field_validator("COOKIE_DOMAIN", mode="before")
    @classmethod
    def empty_str_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str) and value.strip() == "":
            return None
        return value

    @field_validator("SMTP_PROTOCOL", mode="before")
    @classmethod
    def normalize_smtp_protocol(cls, value: str | None) -> str:
        if value is None:
            return ""
        cleaned = str(value).strip().lower()
        allowed = {"", "smtp", "smtps", "starttls", "tls", "ssl", "plain", "none"}
        if cleaned not in allowed:
            raise ValueError(
                "SMTP_PROTOCOL must be one of: starttls, ssl, smtps, plain, smtp, or empty."
            )
        return cleaned

    @property
    def effective_frontend_origin(self) -> str:
        configured = self.FRONTEND_ORIGIN.strip().rstrip("/")
        if configured and configured != "http://localhost:3000":
            return configured
        if self.VERCEL_PROJECT_PRODUCTION_URL.strip():
            return f"https://{self.VERCEL_PROJECT_PRODUCTION_URL.strip().rstrip('/')}"
        if self.VERCEL_URL.strip():
            return f"https://{self.VERCEL_URL.strip().rstrip('/')}"
        return configured or "http://localhost:3000"

    @property
    def effective_google_oauth_redirect_uri(self) -> str:
        configured = self.GOOGLE_OAUTH_REDIRECT_URI.strip()
        default_local = "http://localhost:3000/api/v1/auth/oauth/google/callback"
        if self.VERCEL.strip() and (not configured or configured == default_local):
            return f"{self.effective_frontend_origin}{self.API_V1_PREFIX}/auth/oauth/google/callback"
        return configured or f"{self.effective_frontend_origin}{self.API_V1_PREFIX}/auth/oauth/google/callback"

    @property
    def effective_local_audio_dir(self) -> str:
        configured = self.LOCAL_AUDIO_STORAGE_DIR.strip()
        if self.VERCEL.strip() and configured in {"", "./storage/audio"}:
            return "/tmp/storage/audio"
        return configured or "./storage/audio"

    @property
    def cors_origins_list(self) -> list[str]:
        combined = [
            "https://app-zeta-two-72.vercel.app",
            "https://complaint-desk-ata.vercel.app",
            "http://localhost:3000",
        ]
        if self.effective_frontend_origin:
            combined.append(self.effective_frontend_origin)
        if self.FRONTEND_ORIGIN.strip():
            combined.append(self.FRONTEND_ORIGIN.strip().rstrip("/"))
        if self.VERCEL_PROJECT_PRODUCTION_URL.strip():
            combined.append(f"https://{self.VERCEL_PROJECT_PRODUCTION_URL.strip().rstrip('/')}")
        if self.VERCEL_URL.strip():
            combined.append(f"https://{self.VERCEL_URL.strip().rstrip('/')}")
        if self.CORS_ORIGINS.strip():
            combined.extend(
                item.strip().rstrip("/") for item in self.CORS_ORIGINS.split(",") if item.strip()
            )
        # Deduplicate while preserving order and blocking wildcard origins
        seen: set[str] = set()
        result: list[str] = []
        for origin in combined:
            if origin != "*" and origin not in seen:
                seen.add(origin)
                result.append(origin)
        return result

    @property
    def categories_list(self) -> list[str]:
        cats = [item.strip() for item in self.COMPLAINT_CATEGORIES.split(",") if item.strip()]
        return cats or ["Other"]

    @property
    def effective_llm_model(self) -> str:
        return self.OPENAI_MODEL.strip() or self.OPENAI_LLM_MODEL.strip() or "gpt-4o-mini"

    @property
    def effective_whisper_api_key(self) -> str:
        return self.WHISPER_API_KEY.strip() or self.OPENAI_API_KEY.strip()

    @property
    def effective_stt_provider(self) -> str:
        if self.STT_PROVIDER.strip().lower() == "openai" and not self.effective_whisper_api_key and self.GEMINI_API_KEY.strip():
            return "gemini"
        return self.STT_PROVIDER.strip().lower()

    @property
    def effective_llm_provider(self) -> str:
        if self.LLM_PROVIDER.strip().lower() == "openai" and not self.OPENAI_API_KEY.strip() and self.GEMINI_API_KEY.strip():
            return "gemini"
        return self.LLM_PROVIDER.strip().lower()

    @property
    def is_dev_mock_enabled(self) -> bool:
        return self.AI_DEV_MOCK_MODE and self.ENVIRONMENT.lower() != "production"

    @property
    def is_google_oauth_configured(self) -> bool:
        return bool(
            self.GOOGLE_OAUTH_CLIENT_ID.strip() and self.GOOGLE_OAUTH_CLIENT_SECRET.strip()
        )

    @property
    def is_smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST.strip() and self.SMTP_FROM_EMAIL.strip())

    @property
    def effective_smtp_protocol(self) -> Literal["starttls", "ssl", "plain"]:
        proto = self.SMTP_PROTOCOL.strip().lower()
        if proto in {"ssl", "smtps"}:
            return "ssl"
        if proto in {"starttls", "tls"}:
            return "starttls"
        if proto in {"plain", "smtp", "none"}:
            return "plain"
        if self.SMTP_PORT == 465:
            return "ssl"
        return "starttls" if self.SMTP_USE_TLS else "plain"


@lru_cache
def get_settings() -> Settings:
    return Settings()
