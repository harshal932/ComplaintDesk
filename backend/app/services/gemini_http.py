import time
from typing import Any

import httpx

from app.core.logging import get_logger

logger = get_logger(__name__)

_TRANSIENT_STATUS_CODES = {429, 502, 503, 504}


class GeminiProviderError(Exception):
    """Error raised when a Gemini HTTP request fails, carrying a safe error kind."""

    def __init__(self, kind: str, message: str) -> None:
        super().__init__(message)
        self.kind = kind


def post_gemini_generate_content(
    *,
    api_key: str,
    model: str,
    payload: dict[str, Any],
    timeout_seconds: int,
    max_attempts: int = 3,
) -> dict[str, Any]:
    """Call Gemini generateContent with bounded backoff on transient 429/5xx responses."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    last_status: int | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            resp = httpx.post(url, headers=headers, json=payload, timeout=timeout_seconds)
        except httpx.TimeoutException as exc:
            if attempt < max_attempts:
                time.sleep(1.5 * attempt)
                continue
            raise GeminiProviderError("timeout", "Provider request timed out.") from exc
        except httpx.HTTPError as exc:
            if attempt < max_attempts:
                time.sleep(1.5 * attempt)
                continue
            raise GeminiProviderError("http", "Provider network error.") from exc

        if resp.status_code in {401, 403}:
            logger.error("Gemini authentication failed status=%s", resp.status_code)
            raise GeminiProviderError("auth", "Provider authentication failed.")

        if resp.status_code in _TRANSIENT_STATUS_CODES:
            last_status = resp.status_code
            logger.warning("Gemini transient status=%s (attempt %s/%s)", resp.status_code, attempt, max_attempts)
            if attempt < max_attempts:
                time.sleep(1.5 * attempt)
                continue
            raise GeminiProviderError("api", f"Provider returned transient status {last_status}.")

        if resp.status_code >= 400:
            logger.warning("Gemini request failed status=%s", resp.status_code)
            raise GeminiProviderError("api", f"Provider returned status {resp.status_code}.")

        try:
            return resp.json()
        except ValueError as exc:
            raise GeminiProviderError("parse", "Provider returned invalid JSON.") from exc

    raise GeminiProviderError("api", f"Provider failed with status {last_status}.")
