import base64
import json
import struct
from abc import ABC, abstractmethod
from dataclasses import dataclass
from io import BytesIO

from openai import APIConnectionError, APIError, APITimeoutError, AuthenticationError, OpenAI

from app.core.config import get_settings
from app.core.logging import get_logger
from app.services.gemini_http import GeminiProviderError, post_gemini_generate_content

logger = get_logger(__name__)


class TranscriptionError(Exception):
    """Safe, client-presentable transcription failure."""


@dataclass(frozen=True)
class TranscriptSegment:
    id: int
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class TranscriptionResult:
    text: str
    language: str | None = None
    segments: list[TranscriptSegment] | None = None


class SpeechToTextProvider(ABC):
    """Abstract speech-to-text interface."""

    @abstractmethod
    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        """Transcribe audio bytes to text."""


class OpenAIWhisperProvider(SpeechToTextProvider):
    """Speech-to-text provider backed by Whisper API or an OpenAI-compatible endpoint."""

    def __init__(
        self,
        api_key: str,
        model: str,
        timeout_seconds: int,
        base_url: str = "",
    ) -> None:
        if not api_key or api_key.startswith("sk-your-"):
            raise TranscriptionError(
                "Speech-to-text provider is not configured. Set WHISPER_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY on the backend."
            )
        client_kwargs: dict[str, object] = {"api_key": api_key, "timeout": timeout_seconds}
        if base_url.strip():
            client_kwargs["base_url"] = base_url.strip()
        self.client = OpenAI(**client_kwargs)  # type: ignore[arg-type]
        self.model = model

    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        buffer = BytesIO(audio_bytes)
        buffer.name = filename
        try:
            try:
                response = self.client.audio.transcriptions.create(
                    model=self.model,
                    file=(filename, buffer, mime_type),
                    response_format="verbose_json",
                    timestamp_granularities=["segment"],
                )
            except APIError:
                buffer.seek(0)
                response = self.client.audio.transcriptions.create(
                    model=self.model,
                    file=(filename, buffer, mime_type),
                    response_format="verbose_json",
                )
        except APITimeoutError as exc:
            logger.warning("Speech-to-text request timed out")
            raise TranscriptionError("Speech-to-text service timed out. Please retry.") from exc
        except AuthenticationError as exc:
            logger.error("Speech-to-text authentication failed")
            raise TranscriptionError("Speech-to-text provider authentication error.") from exc
        except (APIConnectionError, APIError) as exc:
            logger.warning("Speech-to-text provider API failure: %s", type(exc).__name__)
            raise TranscriptionError("Speech-to-text provider failed to process audio.") from exc
        except Exception as exc:
            logger.warning("Unexpected transcription error: %s", type(exc).__name__)
            raise TranscriptionError("Transcription failed due to an unexpected error.") from exc

        text = getattr(response, "text", None)
        language = getattr(response, "language", None)
        if not isinstance(text, str) or not text.strip():
            raise TranscriptionError("No intelligible speech was detected in the recording.")

        parsed_segments: list[TranscriptSegment] = []
        raw_segments = getattr(response, "segments", None) or []
        for idx, seg in enumerate(raw_segments):
            seg_text = str(
                seg.get("text", "") if isinstance(seg, dict) else getattr(seg, "text", "")
            ).strip()
            if not seg_text:
                continue
            try:
                start_val = float(
                    seg.get("start", 0.0) if isinstance(seg, dict) else getattr(seg, "start", 0.0)
                )
                end_val = float(
                    seg.get("end", start_val)
                    if isinstance(seg, dict)
                    else getattr(seg, "end", start_val)
                )
            except (TypeError, ValueError):
                continue
            parsed_segments.append(
                TranscriptSegment(
                    id=idx,
                    start=round(max(0.0, start_val), 2),
                    end=round(max(start_val, end_val), 2),
                    text=seg_text,
                )
            )

        return TranscriptionResult(
            text=text.strip(),
            language=language,
            segments=parsed_segments or None,
        )


class GeminiSpeechToTextProvider(SpeechToTextProvider):
    """Speech-to-text provider backed by Google Gemini multimodal audio transcription."""

    def __init__(self, api_key: str, model: str, timeout_seconds: int) -> None:
        if not api_key:
            raise TranscriptionError("GEMINI_API_KEY is not configured on the backend.")
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        encoded_audio = base64.b64encode(audio_bytes).decode("ascii")
        payload = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": (
                                "Transcribe the spoken words in this audio recording verbatim in the original spoken language "
                                "(supports English, Hindi, Marathi, Hinglish code-switched speech, or other languages). "
                                "Do not translate, invent words, or summarize. If there is no intelligible speech, "
                                "return an empty string for transcript. Return JSON with fields "
                                "'transcript' and 'language' (e.g., English, Hindi, Marathi, Hinglish)."
                            )
                        },
                        {
                            "inline_data": {
                                "mime_type": mime_type,
                                "data": encoded_audio,
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.0,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "required": ["transcript", "language"],
                    "properties": {
                        "transcript": {"type": "STRING"},
                        "language": {"type": "STRING"},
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
                raise TranscriptionError("Speech-to-text service timed out. Please retry.") from exc
            if exc.kind == "auth":
                raise TranscriptionError("Speech-to-text provider authentication error.") from exc
            raise TranscriptionError("Speech-to-text provider failed to process audio.") from exc

        try:
            raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw_text)
            transcript = str(parsed.get("transcript", "")).strip()
            language = str(parsed.get("language", "")).strip() or None
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
            raise TranscriptionError("Speech-to-text provider returned an unreadable response.") from exc

        if not transcript:
            raise TranscriptionError("No intelligible speech was detected in the recording.")

        return TranscriptionResult(text=transcript, language=language)


def _measure_wav_duration_seconds(audio_bytes: bytes) -> float | None:
    if len(audio_bytes) < 44 or audio_bytes[:4] != b"RIFF" or audio_bytes[8:12] != b"WAVE":
        return None
    try:
        byte_rate = struct.unpack_from("<I", audio_bytes, 28)[0]
        data_bytes = len(audio_bytes) - 44
        if byte_rate <= 0 or data_bytes <= 0:
            return None
        return round(data_bytes / byte_rate, 2)
    except Exception:
        return None


class DevMockSpeechToTextProvider(SpeechToTextProvider):
    """Explicit opt-in development-only mock provider when AI_DEV_MOCK_MODE=true."""

    def transcribe(self, audio_bytes: bytes, filename: str, mime_type: str) -> TranscriptionResult:
        seg1 = f"[DEV MOCK TRANSCRIPT for {filename} ({len(audio_bytes)} bytes, {mime_type})]"
        seg2 = "Customer submitted an audio complaint recording while AI_DEV_MOCK_MODE is enabled."
        dur = _measure_wav_duration_seconds(audio_bytes)
        segments: list[TranscriptSegment] | None = None
        if dur is not None and dur >= 0.05:
            mid = round(dur / 2.0, 2)
            segments = [
                TranscriptSegment(id=0, start=0.0, end=mid, text=seg1),
                TranscriptSegment(id=1, start=mid, end=dur, text=seg2),
            ]
        return TranscriptionResult(
            text=f"{seg1} {seg2}",
            language="English",
            segments=segments,
        )


def get_stt_provider() -> SpeechToTextProvider:
    settings = get_settings()
    provider = settings.effective_stt_provider
    if provider == "gemini":
        if not settings.GEMINI_API_KEY.strip() and settings.is_dev_mock_enabled:
            logger.warning("Using DevMockSpeechToTextProvider because AI_DEV_MOCK_MODE=true")
            return DevMockSpeechToTextProvider()
        return GeminiSpeechToTextProvider(
            api_key=settings.GEMINI_API_KEY.strip(),
            model=settings.GEMINI_MODEL.strip() or "gemini-flash-lite-latest",
            timeout_seconds=settings.AI_TIMEOUT_SECONDS,
        )
    if provider == "openai":
        api_key = settings.effective_whisper_api_key
        if (not api_key or api_key.startswith("sk-your-")) and settings.is_dev_mock_enabled:
            logger.warning("Using DevMockSpeechToTextProvider because AI_DEV_MOCK_MODE=true")
            return DevMockSpeechToTextProvider()
        return OpenAIWhisperProvider(
            api_key=api_key,
            model=settings.OPENAI_WHISPER_MODEL,
            timeout_seconds=settings.AI_TIMEOUT_SECONDS,
            base_url=settings.WHISPER_API_BASE_URL,
        )
    raise TranscriptionError(f"Unsupported STT provider: {settings.STT_PROVIDER}")
