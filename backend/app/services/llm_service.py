import json
import re
from abc import ABC, abstractmethod

from openai import APIConnectionError, APIError, APITimeoutError, AuthenticationError, OpenAI
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.models.enums import ComplaintPriority, ComplaintSentiment
from app.schemas.ai import ComplaintAnalysisSchema
from app.services.gemini_http import GeminiProviderError, post_gemini_generate_content

logger = get_logger(__name__)

# Severe safety, legal, or critical disruption indicators that always require human escalation
URGENT_SAFETY_PATTERN = re.compile(
    r"\b(fire|smoke|burn|burned|burning|shock|electrocut\w*|explosion|exploded|injury|injured|"
    r"hospital|threat\w*|lawsuit|unsafe|hazard\w*|toxic|bleeding|medical\s+emergency|"
    r"complete\s+outage|data\s+breach|unauthorized\s+charge)\b",
    re.IGNORECASE,
)


class AnalysisError(Exception):
    """Safe, client-presentable LLM analysis failure."""


class LLMAnalysisProvider(ABC):
    """Abstract structured complaint analysis provider."""

    @abstractmethod
    def analyze(
        self,
        transcript: str,
        categories: list[str],
        detected_language: str | None = None,
    ) -> ComplaintAnalysisSchema:
        """Analyze a complaint transcript and return validated structured fields."""

    def translate_content(
        self,
        *,
        transcript: str | None,
        summary: str | None,
        target_language: str,
        source_language: str | None = None,
    ) -> tuple[str | None, str | None]:
        """Optionally translate transcript and summary without modifying persisted fields."""
        raise AnalysisError("Optional transcript translation is not supported by this provider.")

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
        """Generate a suggested customer reply email subject and body (never auto-sent)."""
        raise AnalysisError("Customer reply drafting is not supported by this provider.")


def _build_translation_prompt(
    *,
    transcript: str | None,
    summary: str | None,
    target_language: str,
    source_language: str | None = None,
) -> str:
    return (
        f"Translate the following complaint text faithfully into {target_language}. "
        f"Source language hint: {source_language or 'auto-detected'}. "
        "Preserve facts, tone, product names, numbers, and timestamps accurately without inventing details. "
        "Return strict JSON with keys 'translated_transcript' (string or null) and "
        "'translated_summary' (string or null).\n\n"
        f"Summary:\n{summary or ''}\n\n"
        f"Transcript:\n{transcript or ''}"
    )


def _build_reply_prompt(
    *,
    customer_name: str,
    product: str | None,
    category: str | None,
    complaint_status: str,
    summary: str | None,
    resolution_notes: str | None = None,
    language: str | None = None,
) -> str:
    return (
        "Draft a polite, empathetic, factual customer support email reply.\n"
        "Never include internal staff notes unless summarized safely via Resolution Notes.\n"
        "Never promise unauthorized refunds or fabricate technical steps.\n"
        "Return strict JSON with keys 'subject' and 'body'.\n\n"
        f"Customer Name: {customer_name}\n"
        f"Preferred/Complaint Language: {language or 'English'}\n"
        f"Product: {product or 'N/A'}\n"
        f"Category: {category or 'General'}\n"
        f"Current Status: {complaint_status}\n"
        f"Complaint Summary: {summary or 'Customer complaint received.'}\n"
        f"Admin Resolution Notes: {resolution_notes or 'None provided yet.'}"
    )


def _build_system_prompt(categories: list[str]) -> str:
    return (
        "You are a factual multilingual customer complaint triage analyst. "
        "The complaint transcript may be spoken or written in English, Hindi, Marathi, Hinglish "
        "(code-switched Hindi/English), Spanish, French, or other languages. "
        "Extract structured complaint details strictly from the provided transcript. "
        "Rules:\n"
        "1. product: Identify the specific product explicitly named in the transcript. "
        "If none is explicitly mentioned, return 'Unknown' or null. Never invent a product.\n"
        f"2. category: Map accurately to one of these English system categories regardless of input language: {', '.join(categories)}.\n"
        "3. summary: Concise, factual 1-3 sentence English summary grounded strictly in the transcript.\n"
        "4. priority: One of Low, Medium, High, Urgent.\n"
        "5. priority_reason: Concise factual explanation of why this priority was chosen.\n"
        "6. sentiment: One of Positive, Neutral, Negative.\n"
        "7. sentiment_score: Numeric score from -1.0 (very negative) to 1.0 (very positive).\n"
        "8. evidence_quote: Exact verbatim short quote from the transcript supporting the triage decision.\n"
        "9. language: Detected complaint language (e.g., English, Hindi, Marathi, Hinglish, Spanish, French).\n"
        "10. confidence: Numeric confidence between 0.0 and 1.0.\n"
        "11. needs_human_review: true if transcript is unclear, missing key details, "
        "safety/legal risk is present in any language, or confidence is low.\n"
        "Return valid JSON only."
    )


class OpenAIAnalysisProvider(LLMAnalysisProvider):
    """Structured JSON complaint analysis via OpenAI Chat Completions JSON Schema."""

    def __init__(self, api_key: str, model: str, timeout_seconds: int) -> None:
        if not api_key or api_key.startswith("sk-your-"):
            raise AnalysisError(
                "LLM provider is not configured. Set OPENAI_API_KEY or GEMINI_API_KEY on the backend."
            )
        self.client = OpenAI(api_key=api_key, timeout=timeout_seconds)
        self.model = model

    def analyze(
        self,
        transcript: str,
        categories: list[str],
        detected_language: str | None = None,
    ) -> ComplaintAnalysisSchema:
        json_schema = {
            "name": "complaint_analysis",
            "strict": True,
            "schema": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "product",
                    "category",
                    "summary",
                    "priority",
                    "priority_reason",
                    "sentiment",
                    "sentiment_score",
                    "evidence_quote",
                    "language",
                    "confidence",
                    "needs_human_review",
                ],
                "properties": {
                    "product": {"type": ["string", "null"]},
                    "category": {"type": "string", "enum": categories},
                    "summary": {"type": "string"},
                    "priority": {"type": "string", "enum": ["Low", "Medium", "High", "Urgent"]},
                    "priority_reason": {"type": ["string", "null"]},
                    "sentiment": {"type": "string", "enum": ["Positive", "Neutral", "Negative"]},
                    "sentiment_score": {"type": ["number", "null"], "minimum": -1.0, "maximum": 1.0},
                    "evidence_quote": {"type": ["string", "null"]},
                    "language": {"type": "string"},
                    "confidence": {"type": "number", "minimum": 0.0, "maximum": 1.0},
                    "needs_human_review": {"type": "boolean"},
                },
            },
        }

        user_prompt = (
            f"Detected audio language hint: {detected_language or 'unknown'}\n\n"
            f"Transcript:\n{transcript}"
        )

        try:
            completion = self.client.chat.completions.create(
                model=self.model,
                temperature=0.1,
                messages=[
                    {"role": "system", "content": _build_system_prompt(categories)},
                    {"role": "user", "content": user_prompt},
                ],
                response_format={"type": "json_schema", "json_schema": json_schema},
            )
            raw_content = completion.choices[0].message.content
        except APITimeoutError as exc:
            logger.warning("LLM analysis request timed out")
            raise AnalysisError("AI analysis service timed out. Please retry.") from exc
        except AuthenticationError as exc:
            logger.error("LLM provider authentication failed")
            raise AnalysisError("AI analysis provider authentication error.") from exc
        except (APIConnectionError, APIError) as exc:
            logger.warning("LLM provider API failure: %s", type(exc).__name__)
            raise AnalysisError("AI analysis provider failed to evaluate the transcript.") from exc
        except Exception as exc:
            logger.warning("Unexpected LLM error: %s", type(exc).__name__)
            raise AnalysisError("AI analysis failed due to an unexpected error.") from exc

        if not raw_content:
            raise AnalysisError("AI analysis returned an empty response.")

        return parse_and_validate_analysis(raw_content)

    def translate_content(
        self,
        *,
        transcript: str | None,
        summary: str | None,
        target_language: str,
        source_language: str | None = None,
    ) -> tuple[str | None, str | None]:
        if not transcript and not summary:
            return None, None
        schema = {
            "name": "complaint_translation",
            "strict": True,
            "schema": {
                "type": "object",
                "additionalProperties": False,
                "required": ["translated_transcript", "translated_summary"],
                "properties": {
                    "translated_transcript": {"type": ["string", "null"]},
                    "translated_summary": {"type": ["string", "null"]},
                },
            },
        }
        prompt = _build_translation_prompt(
            transcript=transcript,
            summary=summary,
            target_language=target_language,
            source_language=source_language,
        )
        try:
            completion = self.client.chat.completions.create(
                model=self.model,
                temperature=0.1,
                messages=[
                    {
                        "role": "system",
                        "content": "You are a precise translator for customer complaint transcripts and summaries.",
                    },
                    {"role": "user", "content": prompt},
                ],
                response_format={"type": "json_schema", "json_schema": schema},
            )
            raw_content = completion.choices[0].message.content
        except APITimeoutError as exc:
            raise AnalysisError("Translation service timed out. Please retry.") from exc
        except AuthenticationError as exc:
            raise AnalysisError("AI translation provider authentication error.") from exc
        except (APIConnectionError, APIError) as exc:
            raise AnalysisError("AI translation provider failed to process request.") from exc
        if not raw_content:
            raise AnalysisError("Translation service returned an empty response.")
        try:
            parsed = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            raise AnalysisError("AI translation returned invalid JSON.") from exc
        return (
            parsed.get("translated_transcript") if transcript else None,
            parsed.get("translated_summary") if summary else None,
        )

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
        schema = {
            "name": "customer_reply_draft",
            "strict": True,
            "schema": {
                "type": "object",
                "additionalProperties": False,
                "required": ["subject", "body"],
                "properties": {
                    "subject": {"type": "string"},
                    "body": {"type": "string"},
                },
            },
        }
        prompt = _build_reply_prompt(
            customer_name=customer_name,
            product=product,
            category=category,
            complaint_status=complaint_status,
            summary=summary,
            resolution_notes=resolution_notes,
            language=language,
        )
        try:
            completion = self.client.chat.completions.create(
                model=self.model,
                temperature=0.2,
                messages=[
                    {"role": "system", "content": "You draft accurate customer support replies."},
                    {"role": "user", "content": prompt},
                ],
                response_format={"type": "json_schema", "json_schema": schema},
            )
            raw_content = completion.choices[0].message.content
        except APITimeoutError as exc:
            raise AnalysisError("Reply drafting timed out. Please retry.") from exc
        except AuthenticationError as exc:
            raise AnalysisError("AI reply provider authentication error.") from exc
        except (APIConnectionError, APIError) as exc:
            raise AnalysisError("AI reply provider failed to generate a draft.") from exc
        if not raw_content:
            raise AnalysisError("Reply drafting returned an empty response.")
        try:
            parsed = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            raise AnalysisError("AI reply draft returned invalid JSON.") from exc
        return str(parsed.get("subject", "Update on your complaint")), str(
            parsed.get("body", "")
        )


class GeminiAnalysisProvider(LLMAnalysisProvider):
    """Structured JSON complaint analysis via Google Gemini REST API."""

    def __init__(self, api_key: str, model: str, timeout_seconds: int) -> None:
        if not api_key:
            raise AnalysisError("GEMINI_API_KEY is not configured on the backend.")
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

    def analyze(
        self,
        transcript: str,
        categories: list[str],
        detected_language: str | None = None,
    ) -> ComplaintAnalysisSchema:
        user_prompt = (
            f"Detected audio language hint: {detected_language or 'unknown'}\n\n"
            f"Transcript:\n{transcript}"
        )
        payload = {
            "system_instruction": {"parts": [{"text": _build_system_prompt(categories)}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "required": [
                        "product",
                        "category",
                        "summary",
                        "priority",
                        "priority_reason",
                        "sentiment",
                        "sentiment_score",
                        "evidence_quote",
                        "language",
                        "confidence",
                        "needs_human_review",
                    ],
                    "properties": {
                        "product": {"type": "STRING", "nullable": True},
                        "category": {"type": "STRING", "enum": categories},
                        "summary": {"type": "STRING"},
                        "priority": {"type": "STRING", "enum": ["Low", "Medium", "High", "Urgent"]},
                        "priority_reason": {"type": "STRING", "nullable": True},
                        "sentiment": {"type": "STRING", "enum": ["Positive", "Neutral", "Negative"]},
                        "sentiment_score": {"type": "NUMBER", "nullable": True},
                        "evidence_quote": {"type": "STRING", "nullable": True},
                        "language": {"type": "STRING"},
                        "confidence": {"type": "NUMBER"},
                        "needs_human_review": {"type": "BOOLEAN"},
                    },
                },
            },
        }
        try:
            data = post_gemini_generate_content(
                api_key=self.api_key,
                model=self.model,
                payload=payload,
                timeout_seconds=self.timeout_seconds,
            )
        except GeminiProviderError as exc:
            if exc.kind == "timeout":
                raise AnalysisError("AI analysis service timed out. Please retry.") from exc
            if exc.kind == "auth":
                raise AnalysisError("AI analysis provider authentication error.") from exc
            raise AnalysisError("AI analysis provider failed to evaluate the transcript.") from exc

        try:
            raw_content = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AnalysisError("AI analysis returned an unreadable response.") from exc

        return parse_and_validate_analysis(raw_content)

    def translate_content(
        self,
        *,
        transcript: str | None,
        summary: str | None,
        target_language: str,
        source_language: str | None = None,
    ) -> tuple[str | None, str | None]:
        if not transcript and not summary:
            return None, None
        prompt = _build_translation_prompt(
            transcript=transcript,
            summary=summary,
            target_language=target_language,
            source_language=source_language,
        )
        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "required": ["translated_transcript", "translated_summary"],
                    "properties": {
                        "translated_transcript": {"type": "STRING", "nullable": True},
                        "translated_summary": {"type": "STRING", "nullable": True},
                    },
                },
            },
        }
        try:
            data = post_gemini_generate_content(
                api_key=self.api_key,
                model=self.model,
                payload=payload,
                timeout_seconds=self.timeout_seconds,
            )
            raw_content = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_content)
        except GeminiProviderError as exc:
            if exc.kind == "timeout":
                raise AnalysisError("Translation service timed out. Please retry.") from exc
            if exc.kind == "auth":
                raise AnalysisError("AI translation provider authentication error.") from exc
            raise AnalysisError("AI translation provider failed to evaluate text.") from exc
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
            raise AnalysisError("AI translation returned an unreadable response.") from exc
        return (
            parsed.get("translated_transcript") if transcript else None,
            parsed.get("translated_summary") if summary else None,
        )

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
        prompt = _build_reply_prompt(
            customer_name=customer_name,
            product=product,
            category=category,
            complaint_status=complaint_status,
            summary=summary,
            resolution_notes=resolution_notes,
            language=language,
        )
        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "required": ["subject", "body"],
                    "properties": {
                        "subject": {"type": "STRING"},
                        "body": {"type": "STRING"},
                    },
                },
            },
        }
        try:
            data = post_gemini_generate_content(
                api_key=self.api_key,
                model=self.model,
                payload=payload,
                timeout_seconds=self.timeout_seconds,
            )
            raw_content = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_content)
        except GeminiProviderError as exc:
            if exc.kind == "timeout":
                raise AnalysisError("Reply drafting timed out. Please retry.") from exc
            if exc.kind == "auth":
                raise AnalysisError("AI reply provider authentication error.") from exc
            raise AnalysisError("AI reply provider failed to generate a draft.") from exc
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
            raise AnalysisError("AI reply draft returned an unreadable response.") from exc
        return str(parsed.get("subject", "Update on your complaint")), str(
            parsed.get("body", "")
        )


class DevMockLLMAnalysisProvider(LLMAnalysisProvider):
    """Explicit opt-in development-only mock LLM provider when AI_DEV_MOCK_MODE=true."""

    def analyze(
        self,
        transcript: str,
        categories: list[str],
        detected_language: str | None = None,
    ) -> ComplaintAnalysisSchema:
        return ComplaintAnalysisSchema(
            product="Unknown",
            category="Other" if "Other" in categories else categories[0],
            summary="[DEV MOCK ANALYSIS] Generated in local development mock mode. Configure OPENAI_API_KEY or GEMINI_API_KEY for real LLM extraction.",
            priority=ComplaintPriority.MEDIUM,
            priority_reason="Assigned Medium priority by local development mock rules.",
            sentiment=ComplaintSentiment.NEUTRAL,
            sentiment_score=0.0,
            evidence_quote=transcript[:180] if transcript else None,
            language=detected_language or "English",
            confidence=0.50,
            needs_human_review=True,
        )

    def translate_content(
        self,
        *,
        transcript: str | None,
        summary: str | None,
        target_language: str,
        source_language: str | None = None,
    ) -> tuple[str | None, str | None]:
        t_out = f"[{target_language} dev preview] {transcript}" if transcript else None
        s_out = f"[{target_language} dev preview] {summary}" if summary else None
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
        subject = f"Update on your {product or category or 'support'} complaint ({complaint_status})"
        lines = [
            f"Hello {customer_name},",
            "",
            f"Thank you for reaching out regarding your {product or 'reported issue'}.",
            f"Current status: {complaint_status}.",
        ]
        if summary:
            lines.extend(["", f"Summary reviewed by our team: {summary}"])
        if resolution_notes:
            lines.extend(["", f"Resolution details: {resolution_notes}"])
        lines.extend(["", "Please let us know if you need any further assistance.", "", "Best regards,", "Customer Support Team"])
        return subject, "\n".join(lines)


def parse_and_validate_analysis(raw_payload: str | dict) -> ComplaintAnalysisSchema:
    """Parse JSON (if string) and strictly validate against ComplaintAnalysisSchema."""
    try:
        data = json.loads(raw_payload) if isinstance(raw_payload, str) else raw_payload
    except json.JSONDecodeError as exc:
        raise AnalysisError("AI analysis returned invalid JSON.") from exc

    try:
        return ComplaintAnalysisSchema.model_validate(data)
    except ValidationError as exc:
        raise AnalysisError("AI analysis output failed schema validation.") from exc


def apply_post_analysis_rules(
    analysis: ComplaintAnalysisSchema,
    transcript: str,
    settings: Settings,
    *,
    allowed_categories: list[str] | None = None,
    confidence_threshold: float | None = None,
    urgent_keywords: list[str] | None = None,
) -> ComplaintAnalysisSchema:
    """Enforce configurable category list, confidence threshold, and safety review rules."""
    cats = allowed_categories or settings.categories_list
    threshold = (
        confidence_threshold
        if confidence_threshold is not None
        else settings.HUMAN_REVIEW_CONFIDENCE_THRESHOLD
    )
    allowed_map = {cat.lower(): cat for cat in cats}
    normalized_cat = allowed_map.get(analysis.category.strip().lower())
    if normalized_cat is None:
        raise AnalysisError("AI analysis returned an unsupported complaint category.")

    needs_review = analysis.needs_human_review
    priority = analysis.priority
    product = analysis.product if analysis.product else "Unknown"

    if analysis.confidence < threshold:
        needs_review = True

    if product == "Unknown" or len(transcript.strip()) < 15:
        needs_review = True

    if urgent_keywords is not None:
        escaped = [re.escape(k.strip()) for k in urgent_keywords if k.strip()]
        keyword_hit = bool(
            escaped and re.search(rf"\b(?:{'|'.join(escaped)})\w*\b", transcript, re.IGNORECASE)
        )
    else:
        keyword_hit = bool(URGENT_SAFETY_PATTERN.search(transcript))

    priority_reason = analysis.priority_reason
    if keyword_hit:
        priority = ComplaintPriority.URGENT
        needs_review = True
        priority_reason = (
            priority_reason
            or "Escalated to Urgent due to safety, legal, or critical disruption keywords in transcript."
        )
    elif not priority_reason:
        priority_reason = f"Assigned {priority.value} priority based on severity indicators and category context."

    if priority == ComplaintPriority.URGENT:
        needs_review = True

    sentiment_score = analysis.sentiment_score
    if sentiment_score is None:
        if analysis.sentiment == ComplaintSentiment.NEGATIVE:
            sentiment_score = -0.75
        elif analysis.sentiment == ComplaintSentiment.POSITIVE:
            sentiment_score = 0.75
        else:
            sentiment_score = 0.0

    evidence_quote = analysis.evidence_quote
    if not evidence_quote and transcript.strip():
        first_sentence = re.split(r"(?<=[.!?])\s+", transcript.strip())[0]
        evidence_quote = first_sentence[:240] if first_sentence else None

    return ComplaintAnalysisSchema(
        product=product,
        category=normalized_cat,
        summary=analysis.summary,
        priority=priority,
        priority_reason=priority_reason,
        sentiment=analysis.sentiment,
        sentiment_score=round(sentiment_score, 3),
        evidence_quote=evidence_quote,
        language=analysis.language,
        confidence=round(analysis.confidence, 4),
        needs_human_review=needs_review,
    )


def get_llm_provider() -> LLMAnalysisProvider:
    settings = get_settings()
    provider = settings.effective_llm_provider
    if provider == "gemini":
        if not settings.GEMINI_API_KEY.strip() and settings.is_dev_mock_enabled:
            logger.warning("Using DevMockLLMAnalysisProvider because AI_DEV_MOCK_MODE=true")
            return DevMockLLMAnalysisProvider()
        return GeminiAnalysisProvider(
            api_key=settings.GEMINI_API_KEY.strip(),
            model=settings.GEMINI_MODEL.strip() or "gemini-flash-lite-latest",
            timeout_seconds=settings.AI_TIMEOUT_SECONDS,
        )
    if provider == "openai":
        if (
            not settings.OPENAI_API_KEY
            or settings.OPENAI_API_KEY.startswith("sk-your-")
        ) and settings.is_dev_mock_enabled:
            logger.warning("Using DevMockLLMAnalysisProvider because AI_DEV_MOCK_MODE=true")
            return DevMockLLMAnalysisProvider()
        return OpenAIAnalysisProvider(
            api_key=settings.OPENAI_API_KEY,
            model=settings.effective_llm_model,
            timeout_seconds=settings.AI_TIMEOUT_SECONDS,
        )
    raise AnalysisError(f"Unsupported LLM provider: {settings.LLM_PROVIDER}")
