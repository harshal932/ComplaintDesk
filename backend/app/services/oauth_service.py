from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
import jwt

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}

_jwks_client = jwt.PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True)


class OAuthProviderError(Exception):
    """Safe, user-presentable OAuth failure with machine-readable code."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool
    name: str


def build_google_authorize_url(state_token: str, nonce: str) -> str:
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise OAuthProviderError(
            "oauth_not_configured",
            "Google OAuth credentials are not configured on the backend.",
        )

    params = {
        "client_id": settings.GOOGLE_OAUTH_CLIENT_ID.strip(),
        "redirect_uri": settings.effective_google_oauth_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state_token,
        "nonce": nonce,
        "access_type": "online",
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def exchange_google_code(code: str, expected_nonce: str) -> GoogleIdentity:
    """Exchange authorization code for tokens and cryptographically verify Google ID token."""
    settings = get_settings()
    if not settings.is_google_oauth_configured:
        raise OAuthProviderError(
            "oauth_not_configured",
            "Google OAuth credentials are not configured on the backend.",
        )

    try:
        token_resp = httpx.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.GOOGLE_OAUTH_CLIENT_ID.strip(),
                "client_secret": settings.GOOGLE_OAUTH_CLIENT_SECRET.strip(),
                "redirect_uri": settings.effective_google_oauth_redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=15,
        )
    except httpx.HTTPError as exc:
        logger.warning("Google OAuth token exchange network error: %s", type(exc).__name__)
        raise OAuthProviderError(
            "oauth_exchange_failed", "Failed to communicate with Google OAuth."
        ) from exc

    if token_resp.status_code >= 400:
        logger.warning("Google OAuth token exchange returned status=%s", token_resp.status_code)
        raise OAuthProviderError("oauth_exchange_failed", "Google authorization code exchange failed.")

    token_data = token_resp.json()
    raw_id_token = token_data.get("id_token")
    if not isinstance(raw_id_token, str) or not raw_id_token:
        raise OAuthProviderError("oauth_invalid_token", "Google did not return an ID token.")

    return verify_google_id_token(raw_id_token, expected_nonce)


def verify_google_id_token(raw_id_token: str, expected_nonce: str) -> GoogleIdentity:
    """Verify Google OIDC ID token signature via Google JWKS, audience, issuer, and nonce."""
    settings = get_settings()
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(raw_id_token)
        claims = jwt.decode(
            raw_id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.GOOGLE_OAUTH_CLIENT_ID.strip(),
            options={"require": ["sub", "email", "iss", "aud", "exp"]},
        )
    except Exception as exc:
        logger.warning("Google ID token validation failed: %s", type(exc).__name__)
        raise OAuthProviderError("oauth_invalid_token", "Invalid Google identity token.") from exc

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise OAuthProviderError("oauth_invalid_token", "Unexpected Google token issuer.")

    if claims.get("nonce") != expected_nonce:
        raise OAuthProviderError("oauth_invalid_state", "Google token nonce mismatch.")

    email_verified = bool(claims.get("email_verified", False))
    if not email_verified:
        raise OAuthProviderError(
            "oauth_email_unverified",
            "Google account email must be verified before linking.",
        )

    email = str(claims.get("email", "")).strip().lower()
    sub = str(claims.get("sub", "")).strip()
    name = str(claims.get("name", "")).strip() or email.split("@")[0]

    if not sub or not email:
        raise OAuthProviderError("oauth_invalid_token", "Missing required Google identity claims.")

    return GoogleIdentity(sub=sub, email=email, email_verified=email_verified, name=name[:120])
