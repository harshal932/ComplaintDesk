import hmac
import secrets
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.core.rate_limit import rate_limit_dependency
from app.core.security import (
    TokenValidationError,
    create_access_token,
    create_oauth_state_token,
    decode_oauth_state_token,
    generate_csrf_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    verify_csrf_tokens,
    verify_password,
)
from app.models.complaint import AuditLog
from app.models.enums import UserRole
from app.models.user import (
    EmailVerificationToken,
    OAuthAccount,
    PasswordResetToken,
    RefreshToken,
    User,
)
from app.schemas.auth import (
    AdminRegisterRequest,
    AdminRegisterResponse,
    AuthTokenResponse,
    ChangePasswordRequest,
    EmailVerificationRequest,
    ForgotPasswordRequest,
    GoogleOAuthStatusOut,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
)
from app.services.email_service import send_password_reset_email, send_verification_email
from app.services.oauth_service import (
    GoogleIdentity,
    OAuthProviderError,
    build_google_authorize_url,
    exchange_google_code,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = get_logger(__name__)

REFRESH_COOKIE_NAME = "refresh_token"
CSRF_COOKIE_NAME = "csrf_token"
OAUTH_STATE_COOKIE_NAME = "oauth_state"


def get_google_code_exchanger() -> Callable[[str, str], GoogleIdentity]:
    """Dependency returning Google code-to-identity exchanger (overridable in tests)."""
    return exchange_google_code


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _set_auth_cookies(response: Response, raw_refresh: str, csrf_token: str) -> None:
    settings = get_settings()
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    is_secure = settings.COOKIE_SECURE or settings.effective_frontend_origin.startswith("https://")
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh,
        httponly=True,
        secure=is_secure,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path=f"{settings.API_V1_PREFIX}/auth",
        max_age=max_age,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=is_secure,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path="/",
        max_age=max_age,
    )


def _clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        domain=settings.COOKIE_DOMAIN,
        path=f"{settings.API_V1_PREFIX}/auth",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        domain=settings.COOKIE_DOMAIN,
        path="/",
    )


def _issue_session(db: Session, response: Response, user: User) -> AuthTokenResponse:
    access_token, expires_in = create_access_token(user.id, user.role)
    raw_refresh, token_hash, jti, expires_at = generate_refresh_token()
    csrf_token = generate_csrf_token()

    db.add(
        RefreshToken(
            user_id=user.id,
            jti=jti,
            token_hash=token_hash,
            expires_at=expires_at,
        )
    )
    db.commit()
    loaded = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == user.id)
    )
    _set_auth_cookies(response, raw_refresh, csrf_token)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        csrf_token=csrf_token,
        user=UserOut.from_user(loaded or user),
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_dependency("register", "RATE_LIMIT_LOGIN_MAX", "RATE_LIMIT_LOGIN_WINDOW_SECONDS")
    ),
) -> AuthTokenResponse:
    settings = get_settings()
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        name=payload.name.strip(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=UserRole.CUSTOMER.value,
        is_active=True,
        email_verified=False,
        theme_preference="system",
    )
    db.add(user)
    db.flush()

    if settings.is_smtp_configured:
        raw_verify = secrets.token_urlsafe(32)
        db.add(
            EmailVerificationToken(
                user_id=user.id,
                token_hash=hash_token(raw_verify),
                expires_at=datetime.now(UTC)
                + timedelta(hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS),
            )
        )
        send_verification_email(user.email, raw_verify)

    logger.info("Registered new customer user_id=%s", user.id)
    return _issue_session(db, response, user)


@router.post("/register-admin", response_model=AdminRegisterResponse, status_code=status.HTTP_201_CREATED)
def register_admin(
    payload: AdminRegisterRequest,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_dependency(
            "register_admin", "RATE_LIMIT_LOGIN_MAX", "RATE_LIMIT_LOGIN_WINDOW_SECONDS"
        )
    ),
) -> AdminRegisterResponse:
    settings = get_settings()
    configured_code = settings.ADMIN_REGISTRATION_CODE.strip()
    if not configured_code:
        logger.warning("Rejected admin registration attempt because ADMIN_REGISTRATION_CODE is not configured")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin registration is not configured on the backend (missing ADMIN_REGISTRATION_CODE).",
        )

    submitted_code = payload.admin_code.strip()
    if not submitted_code or not hmac.compare_digest(
        submitted_code.encode("utf-8"),
        configured_code.encode("utf-8"),
    ):
        logger.warning("Rejected admin registration attempt with invalid registration code")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin registration code.",
        )

    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        name=payload.name.strip(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=UserRole.ADMIN.value,
        is_active=True,
        email_verified=False,
        theme_preference="system",
    )
    db.add(user)
    db.flush()
    db.add(
        AuditLog(
            actor_user_id=user.id,
            complaint_id=None,
            action="auth.admin_registered",
            details=f"Admin account created via registration code for {user.email}.",
        )
    )
    db.commit()

    loaded = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == user.id)
    )
    logger.info("Registered new admin user_id=%s", user.id)
    return AdminRegisterResponse(
        detail="Admin account created. Please sign in through Admin Login.",
        user=UserOut.from_user(loaded or user),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_dependency("login", "RATE_LIMIT_LOGIN_MAX", "RATE_LIMIT_LOGIN_WINDOW_SECONDS")
    ),
) -> AuthTokenResponse:
    normalized_email = payload.email.strip().lower()
    user = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.email == normalized_email)
    )
    if user is None:
        logger.warning("Failed login attempt")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This account uses Google Sign-In. Sign in with Google or reset your password.",
        )
    if not verify_password(payload.password, user.password_hash):
        logger.warning("Failed login attempt")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled.",
        )

    if payload.portal == "admin" and user.role not in {
        UserRole.ADMIN.value,
        UserRole.SUPPORT_AGENT.value,
    }:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is registered as a customer. Please use Customer Login.",
        )

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    logger.info("User logged in user_id=%s role=%s", user.id, user.role)
    return _issue_session(db, response, user)


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    csrf_cookie: str | None = Cookie(default=None, alias=CSRF_COOKIE_NAME),
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
) -> AuthTokenResponse:
    if not verify_csrf_tokens(csrf_cookie, x_csrf_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF verification failed.",
        )
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token cookie is missing.",
        )

    token_hash = hash_token(refresh_token)
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if stored is None:
        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    now = datetime.now(UTC)
    if stored.revoked_at is not None:
        db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == stored.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        db.commit()
        _clear_auth_cookies(response)
        logger.warning("Refresh token reuse detected for user_id=%s", stored.user_id)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked due to token reuse.",
        )

    if _ensure_utc(stored.expires_at) <= now:
        stored.revoked_at = now
        db.commit()
        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired.",
        )

    user = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == stored.user_id)
    )
    if user is None or not user.is_active:
        stored.revoked_at = now
        db.commit()
        _clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is unavailable.",
        )

    access_token, expires_in = create_access_token(user.id, user.role)
    raw_refresh, new_hash, new_jti, new_expires_at = generate_refresh_token()
    csrf_token = generate_csrf_token()

    stored.revoked_at = now
    stored.replaced_by_jti = new_jti
    db.add(
        RefreshToken(
            user_id=user.id,
            jti=new_jti,
            token_hash=new_hash,
            expires_at=new_expires_at,
        )
    )
    db.commit()
    _set_auth_cookies(response, raw_refresh, csrf_token)

    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        csrf_token=csrf_token,
        user=UserOut.from_user(user),
    )


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    csrf_cookie: str | None = Cookie(default=None, alias=CSRF_COOKIE_NAME),
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
) -> dict[str, str]:
    if refresh_token is not None:
        if not verify_csrf_tokens(csrf_cookie, x_csrf_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF verification failed.",
            )
        token_hash = hash_token(refresh_token)
        stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
        if stored is not None and stored.revoked_at is None:
            stored.revoked_at = datetime.now(UTC)
            db.commit()

    _clear_auth_cookies(response)
    return {"detail": "Logged out successfully."}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    loaded = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == current_user.id)
    )
    return UserOut.from_user(loaded or current_user)


@router.patch("/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    user = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == current_user.id)
    )
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if payload.name is not None:
        cleaned = payload.name.strip()
        if len(cleaned) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Name must be at least 2 characters.",
            )
        user.name = cleaned

    if payload.theme_preference is not None:
        user.theme_preference = payload.theme_preference

    db.commit()
    db.refresh(user)
    return UserOut.from_user(user)


@router.post("/change-password", response_model=AuthTokenResponse)
def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    user = db.get(User, current_user.id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.password_hash:
        if not payload.current_password or not verify_password(
            payload.current_password, user.password_hash
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )

    now = datetime.now(UTC)
    user.password_hash = hash_password(payload.new_password)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.flush()
    logger.info("Password updated for user_id=%s", user.id)
    return _issue_session(db, response, user)


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_dependency(
            "forgot_pw", "RATE_LIMIT_LOGIN_MAX", "RATE_LIMIT_LOGIN_WINDOW_SECONDS"
        )
    ),
) -> dict[str, str]:
    settings = get_settings()
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    now = datetime.now(UTC)

    if user is not None and user.is_active:
        db.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .values(used_at=now)
        )
        raw_token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES),
            )
        )
        db.commit()
        send_password_reset_email(user.email, raw_token)
        logger.info("Password reset token generated for user_id=%s", user.id)

    return {
        "detail": "If an account exists for that email, password reset instructions have been sent."
    }


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_dependency(
            "reset_pw", "RATE_LIMIT_LOGIN_MAX", "RATE_LIMIT_LOGIN_WINDOW_SECONDS"
        )
    ),
) -> dict[str, str]:
    token_hash = hash_token(payload.token.strip())
    record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )
    now = datetime.now(UTC)

    if record is None or record.used_at is not None or _ensure_utc(record.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user = db.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Associated user account is unavailable.",
        )

    user.password_hash = hash_password(payload.new_password)
    record.used_at = now
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.commit()
    logger.info("Completed password reset for user_id=%s", user.id)
    return {"detail": "Password has been reset successfully. You may now sign in."}


@router.post("/verify-email")
def verify_email(
    payload: EmailVerificationRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    token_hash = hash_token(payload.token.strip())
    record = db.scalar(
        select(EmailVerificationToken).where(EmailVerificationToken.token_hash == token_hash)
    )
    now = datetime.now(UTC)
    if record is None or record.used_at is not None or _ensure_utc(record.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification token.",
        )
    user = db.get(User, record.user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not found.")
    user.email_verified = True
    record.used_at = now
    db.commit()
    return {"detail": "Email verified successfully."}


@router.get("/oauth/google/status", response_model=GoogleOAuthStatusOut)
def google_oauth_status() -> GoogleOAuthStatusOut:
    settings = get_settings()
    return GoogleOAuthStatusOut(configured=settings.is_google_oauth_configured)


@router.get("/oauth/google/login")
def google_oauth_login() -> RedirectResponse:
    settings = get_settings()
    frontend_login = f"{settings.effective_frontend_origin}/login"
    if not settings.is_google_oauth_configured:
        qs = urlencode({"oauth_error": "oauth_not_configured"})
        return RedirectResponse(url=f"{frontend_login}?{qs}", status_code=status.HTTP_302_FOUND)

    nonce = secrets.token_urlsafe(24)
    state_id = secrets.token_urlsafe(24)
    state_token = create_oauth_state_token(nonce=nonce, state_id=state_id)
    auth_url = build_google_authorize_url(state_token=state_token, nonce=nonce)

    is_secure = settings.COOKIE_SECURE or settings.effective_frontend_origin.startswith("https://")
    resp = RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)
    resp.set_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        value=state_id,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        domain=settings.COOKIE_DOMAIN,
        path=f"{settings.API_V1_PREFIX}/auth",
        max_age=600,
    )
    return resp


@router.get("/oauth/google/callback")
def google_oauth_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    oauth_state_cookie: str | None = Cookie(default=None, alias=OAUTH_STATE_COOKIE_NAME),
    db: Session = Depends(get_db),
    code_exchanger: Callable[[str, str], GoogleIdentity] = Depends(get_google_code_exchanger),
) -> RedirectResponse:
    settings = get_settings()
    frontend_login = f"{settings.effective_frontend_origin}/login"

    def _error_redirect(err_code: str) -> RedirectResponse:
        qs = urlencode({"oauth_error": err_code})
        r = RedirectResponse(url=f"{frontend_login}?{qs}", status_code=status.HTTP_302_FOUND)
        r.delete_cookie(
            key=OAUTH_STATE_COOKIE_NAME,
            domain=settings.COOKIE_DOMAIN,
            path=f"{settings.API_V1_PREFIX}/auth",
        )
        return r

    if error:
        err_code = "oauth_cancelled" if error == "access_denied" else "oauth_provider_error"
        return _error_redirect(err_code)

    if not code or not state or not oauth_state_cookie:
        return _error_redirect("oauth_invalid_state")

    try:
        state_claims = decode_oauth_state_token(state)
    except TokenValidationError:
        return _error_redirect("oauth_invalid_state")

    if not hmac.compare_digest(str(state_claims.get("state_id", "")), oauth_state_cookie):
        return _error_redirect("oauth_invalid_state")

    try:
        identity = code_exchanger(code, str(state_claims["nonce"]))
    except OAuthProviderError as exc:
        return _error_redirect(exc.code)

    # 1. Check existing OAuth account link
    oauth_acc = db.scalar(
        select(OAuthAccount).where(
            OAuthAccount.provider == "google",
            OAuthAccount.provider_user_id == identity.sub,
        )
    )
    if oauth_acc is not None:
        user = db.get(User, oauth_acc.user_id)
        if user is None or not user.is_active:
            return _error_redirect("account_disabled")
    else:
        # 2. Safe email linking only when Google verified the email
        existing_user = db.scalar(select(User).where(User.email == identity.email))
        if existing_user is not None:
            if not existing_user.is_active:
                return _error_redirect("account_disabled")
            if not identity.email_verified:
                return _error_redirect("oauth_email_unverified")
            existing_user.email_verified = True
            user = existing_user
        else:
            user = User(
                name=identity.name,
                email=identity.email,
                password_hash=None,
                role=UserRole.CUSTOMER.value,
                is_active=True,
                email_verified=True,
                theme_preference="system",
            )
            db.add(user)
            db.flush()

        db.add(
            OAuthAccount(
                user_id=user.id,
                provider="google",
                provider_user_id=identity.sub,
                provider_email=identity.email,
            )
        )
        db.flush()

    redirect_resp = RedirectResponse(
        url=f"{frontend_login}?oauth=success", status_code=status.HTTP_302_FOUND
    )
    redirect_resp.delete_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        domain=settings.COOKIE_DOMAIN,
        path=f"{settings.API_V1_PREFIX}/auth",
    )
    _issue_session(db, redirect_resp, user)
    logger.info("Completed Google OAuth sign-in for user_id=%s", user.id)
    return redirect_resp
