from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ComplaintPriority, ComplaintSentiment


class ComplaintAnalysisSchema(BaseModel):
    """Strict schema for validating structured JSON returned by the LLM."""

    model_config = ConfigDict(extra="forbid")

    product: str | None = Field(default=None, max_length=150)
    category: str = Field(min_length=1, max_length=64)
    summary: str = Field(min_length=5, max_length=1500)
    priority: ComplaintPriority
    sentiment: ComplaintSentiment
    sentiment_score: float | None = Field(default=None, ge=-1.0, le=1.0)
    priority_reason: str | None = Field(default=None, max_length=600)
    evidence_quote: str | None = Field(default=None, max_length=600)
    language: str = Field(min_length=2, max_length=32)
    confidence: float = Field(ge=0.0, le=1.0)
    needs_human_review: bool

    @field_validator("priority_reason", "evidence_quote", mode="before")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = str(value).strip()
        return cleaned[:600] if cleaned else None

    @field_validator("product", mode="before")
    @classmethod
    def normalize_product(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = str(value).strip()
        if not cleaned or cleaned.lower() in {"none", "n/a", "null", "unknown"}:
            return "Unknown"
        return cleaned[:150]

    @field_validator("summary", "language", "category", mode="before")
    @classmethod
    def strip_text(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Expected string value.")
        return value.strip()
