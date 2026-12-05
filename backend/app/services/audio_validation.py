import os
import re
from dataclasses import dataclass

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings

ALLOWED_AUDIO_TYPES = ("WAV", "MP3", "M4A", "WebM", "OGG")
_M4A_BRANDS = {b"M4A ", b"M4B ", b"mp42", b"isom", b"iso2", b"qt  "}


@dataclass(frozen=True)
class ValidatedAudio:
    data: bytes
    canonical_mime: str
    extension: str
    safe_original_filename: str
    size_bytes: int


def sanitize_filename(filename: str | None) -> str:
    base = os.path.basename(filename or "recording.bin")
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    if not cleaned:
        cleaned = "recording.bin"
    return cleaned[:200]


def detect_audio_format(data: bytes) -> tuple[str, str] | None:
    """Inspect magic bytes / container headers and return (canonical_mime, extension)."""
    if len(data) < 12:
        return None

    # WAV: RIFF....WAVE (reject header-only empty 44-byte WAV files)
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        if len(data) <= 44:
            return None
        return "audio/wav", ".wav"

    # MP3: ID3 tag or MPEG audio frame sync (11 set bits: 0xFFE0)
    if data[:3] == b"ID3" or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0):
        return "audio/mpeg", ".mp3"

    # M4A / MP4 ISO Base Media File Format: ....ftyp<brand>
    if data[4:8] == b"ftyp" and data[8:12] in _M4A_BRANDS:
        return "audio/mp4", ".m4a"

    # WebM / Matroska EBML header
    if data[:4] == b"\x1a\x45\xdf\xa3":
        return "audio/webm", ".webm"

    # OGG container
    if data[:4] == b"OggS":
        return "audio/ogg", ".ogg"

    return None


async def read_and_validate_audio(
    upload: UploadFile, max_bytes_override: int | None = None
) -> ValidatedAudio:
    """Stream-read an uploaded file with size limit and magic-byte validation."""
    settings = get_settings()
    max_bytes = max_bytes_override if max_bytes_override is not None else settings.MAX_AUDIO_SIZE_BYTES

    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024

    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Audio file exceeds maximum allowed size of {max_bytes} bytes.",
            )
        chunks.append(chunk)

    data = b"".join(chunks)
    if len(data) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded audio file is empty.",
        )

    detected = detect_audio_format(data)
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported or empty audio recording. Allowed formats: {', '.join(ALLOWED_AUDIO_TYPES)}.",
        )

    canonical_mime, extension = detected
    return ValidatedAudio(
        data=data,
        canonical_mime=canonical_mime,
        extension=extension,
        safe_original_filename=sanitize_filename(upload.filename),
        size_bytes=len(data),
    )
