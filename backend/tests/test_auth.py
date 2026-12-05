from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import jwt
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.auth import get_google_code_exchanger
from app.core.config import get_settings
from app.core.security import hash_token
from app.main import app
from app.models.enums import UserRole
from app.models.user import PasswordResetToken, User
from app.services.oauth_service import GoogleIdentity, OAuthProviderError
from tests.conftest import create_user_in_db, login_and_get_headers


def test_register_creates_customer_with_argon2id_hash(client: TestClient, db_session: Session):
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": "Alice Customer", "email": "alice@example.com", "password": "Password123!"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["user"]["role"] == "customer"
    assert "access_token" in data
    assert "csrf_token" in data
    assert "refresh_token" in resp.cookies

    user = db_session.scalar(select(User).where(User.email == "alice@example.com"))
    assert user is not None
    assert user.password_hash.startswith("$argon2id$")
    assert user.password_hash != "Password123!"


def test_login_refresh_rotation_and_logout_revocation(client: TestClient, db_session: Session):
    create_user_in_db(db_session, "bob@example.com", "Password123!", UserRole.CUSTOMER, "Bob")

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    csrf_1 = login_resp.json()["csrf_token"]
    refresh_1 = login_resp.cookies.get("refresh_token")
    assert refresh_1

    # Refresh without CSRF header must fail with 403
    bad_csrf = client.post("/api/v1/auth/refresh")
    assert bad_csrf.status_code == 403

    # Refresh with valid CSRF header rotates token
    refresh_resp = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf_1})
    assert refresh_resp.status_code == 200
    csrf_2 = refresh_resp.json()["csrf_token"]
    refresh_2 = refresh_resp.cookies.get("refresh_token")
    assert refresh_2 and refresh_2 != refresh_1

    # Reusing the old refresh token triggers reuse detection and fails
    client.cookies.set("refresh_token", refresh_1)
    client.cookies.set("csrf_token", csrf_1)
    reuse_resp = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf_1})
    assert reuse_resp.status_code == 401

    # Even the rotated refresh token is now revoked due to reuse detection
    client.cookies.set("refresh_token", refresh_2)
    client.cookies.set("csrf_token", csrf_2)
    after_reuse = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf_2})
    assert after_reuse.status_code == 401


def test_logout_revokes_session(client: TestClient, db_session: Session):
    create_user_in_db(db_session, "carol@example.com", "Password123!", UserRole.CUSTOMER, "Carol")
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "carol@example.com", "password": "Password123!"},
    )
    csrf = login_resp.json()["csrf_token"]
    old_refresh = login_resp.cookies.get("refresh_token")

    logout_resp = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert logout_resp.status_code == 200

    # Replaying logged-out refresh token fails
    client.cookies.set("refresh_token", old_refresh)
    client.cookies.set("csrf_token", csrf)
    refresh_resp = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert refresh_resp.status_code == 401


def test_invalid_and_expired_jwt_rejected(client: TestClient, db_session: Session):
    user = create_user_in_db(db_session, "dave@example.com", "Password123!")
    settings = get_settings()

    # Unauthenticated request
    assert client.get("/api/v1/auth/me").status_code == 401

    # Malformed token
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code
        == 401
    )

    # Expired token
    now = datetime.now(UTC)
    expired_payload = {
        "sub": str(user.id),
        "role": user.role,
        "type": "access",
        "jti": "expired-jti",
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "iat": int((now - timedelta(hours=2)).timestamp()),
        "exp": int((now - timedelta(hours=1)).timestamp()),
    }
    expired_token = jwt.encode(
        expired_payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )

    # Wrong audience
    wrong_aud_payload = {
        **expired_payload,
        "exp": int((now + timedelta(minutes=15)).timestamp()),
        "aud": "wrong-audience",
    }
    wrong_aud_token = jwt.encode(
        wrong_aud_payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {wrong_aud_token}"}).status_code
        == 401
    )


def test_profile_update_change_password_and_forgot_reset_flow(
    client: TestClient, db_session: Session, monkeypatch
):
    captured_tokens: list[str] = []
    monkeypatch.setattr(
        "app.api.routes.auth.send_password_reset_email",
        lambda email, tok: captured_tokens.append(tok) or True,
    )

    user = create_user_in_db(db_session, "eve@example.com", "OldPassword123!", UserRole.CUSTOMER, "Eve")
    headers = login_and_get_headers(client, "eve@example.com", "OldPassword123!")

    # Profile + theme preference update
    prof = client.patch(
        "/api/v1/auth/profile",
        headers=headers,
        json={"name": "Eve Updated", "theme_preference": "dark"},
    )
    assert prof.status_code == 200
    assert prof.json()["name"] == "Eve Updated"
    assert prof.json()["theme_preference"] == "dark"

    # Change password requires accurate current password
    bad_pw = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "WrongPassword", "new_password": "NewPassword123!"},
    )
    assert bad_pw.status_code == 400

    good_pw = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "OldPassword123!", "new_password": "NewPassword123!"},
    )
    assert good_pw.status_code == 200

    # Forgot password issues reset token & prevents user enumeration on unknown email
    unknown_forgot = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert unknown_forgot.status_code == 200
    assert len(captured_tokens) == 0

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "eve@example.com"})
    assert forgot.status_code == 200
    assert len(captured_tokens) == 1
    raw_reset = captured_tokens[0]

    # Reset password works once and invalidates token
    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_reset, "new_password": "ResetPassword123!"},
    )
    assert reset.status_code == 200

    reused_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_reset, "new_password": "AnotherPassword123!"},
    )
    assert reused_reset.status_code == 400

    # Login with new reset password succeeds
    new_headers = login_and_get_headers(client, "eve@example.com", "ResetPassword123!")
    assert client.get("/api/v1/auth/me", headers=new_headers).status_code == 200

    # Token stored hashed in DB
    stored = db_session.scalar(
        select(PasswordResetToken).where(PasswordResetToken.user_id == user.id)
    )
    assert stored is not None
    assert stored.token_hash == hash_token(raw_reset)


def test_google_oauth_flow_state_linking_and_cancellation(
    client: TestClient, db_session: Session, monkeypatch
):
    # Unconfigured by default
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "")
    get_settings.cache_clear()
    assert client.get("/api/v1/auth/oauth/google/status").json()["configured"] is False

    # Configured Google OAuth
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "test-google-client-id")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "test-google-client-secret")
    get_settings.cache_clear()
    assert client.get("/api/v1/auth/oauth/google/status").json()["configured"] is True

    start = client.get("/api/v1/auth/oauth/google/login", follow_redirects=False)
    assert start.status_code == 302
    loc = start.headers["location"]
    state_param = parse_qs(urlparse(loc).query)["state"][0]
    assert "oauth_state" in start.cookies

    # Cancelled login redirects safely
    cancelled = client.get(
        "/api/v1/auth/oauth/google/callback?error=access_denied", follow_redirects=False
    )
    assert cancelled.status_code == 302
    assert "oauth_error=oauth_cancelled" in cancelled.headers["location"]

    # State mismatch rejected (note: error redirect clears oauth_state cookie)
    bad_state = client.get(
        "/api/v1/auth/oauth/google/callback?code=abc&state=tampered", follow_redirects=False
    )
    assert bad_state.status_code == 302
    assert "oauth_error=oauth_invalid_state" in bad_state.headers["location"]

    # Re-initiate login to obtain fresh state + cookie, then run valid callback
    start2 = client.get("/api/v1/auth/oauth/google/login", follow_redirects=False)
    state_param2 = parse_qs(urlparse(start2.headers["location"]).query)["state"][0]

    app.dependency_overrides[get_google_code_exchanger] = lambda: (
        lambda code, nonce: GoogleIdentity(
            sub="google-sub-123",
            email="google.user@example.com",
            email_verified=True,
            name="Google User",
        )
    )
    callback = client.get(
        f"/api/v1/auth/oauth/google/callback?code=good-code&state={state_param2}",
        follow_redirects=False,
    )
    assert callback.status_code == 302
    assert "oauth=success" in callback.headers["location"]
    csrf = callback.cookies.get("csrf_token")
    assert csrf and callback.cookies.get("refresh_token")

    # Refresh completes session cleanly
    ref = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert ref.status_code == 200
    assert ref.json()["user"]["email"] == "google.user@example.com"
    assert ref.json()["user"]["email_verified"] is True
    assert ref.json()["user"]["oauth_providers"] == ["google"]
    assert ref.json()["user"]["has_password"] is False

    # Cleanup
    app.dependency_overrides.pop(get_google_code_exchanger, None)
    monkeypatch.delenv("GOOGLE_OAUTH_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_OAUTH_CLIENT_SECRET", raising=False)
    get_settings.cache_clear()


def test_hr_admin_registration_code_validation_login_and_rbac_isolation(
    client: TestClient, db_session: Session, monkeypatch
):
    secret_admin_code = "TEST-ONLY-ADMIN-CODE-9876"

    # 1. Attempting to inject role="admin" on regular customer register fails and never assigns admin
    role_inject = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Regular Customer",
            "email": "cust.normal@example.com",
            "password": "CustomerPass123!",
            "role": "admin",
        },
    )
    assert role_inject.status_code == 422

    # 2. Normal customer registration still works cleanly and assigns customer role
    cust_reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Regular Customer",
            "email": "cust.normal@example.com",
            "password": "CustomerPass123!",
        },
    )
    assert cust_reg.status_code == 201
    assert cust_reg.json()["user"]["role"] == "customer"
    cust_token = cust_reg.json()["access_token"]

    # 3. Admin registration returns 503 when ADMIN_REGISTRATION_CODE is blank/unconfigured
    monkeypatch.setenv("ADMIN_REGISTRATION_CODE", "")
    get_settings.cache_clear()
    unconfigured = client.post(
        "/api/v1/auth/register-admin",
        json={
            "name": "HR Lead",
            "email": "hr.lead@example.com",
            "password": "HrStrongPass123!",
            "admin_code": "anything",
        },
    )
    assert unconfigured.status_code == 503
    assert "ADMIN_REGISTRATION_CODE" in unconfigured.json()["detail"]

    # 4. Configure server-side admin registration code and verify invalid code rejection
    monkeypatch.setenv("ADMIN_REGISTRATION_CODE", secret_admin_code)
    get_settings.cache_clear()

    bad_code = client.post(
        "/api/v1/auth/register-admin",
        json={
            "name": "HR Lead",
            "email": "hr.lead@example.com",
            "password": "HrStrongPass123!",
            "admin_code": "wrong-code",
        },
    )
    assert bad_code.status_code == 403
    assert bad_code.json()["detail"] == "Invalid admin registration code."
    assert secret_admin_code not in bad_code.text
    assert db_session.scalar(select(User).where(User.email == "hr.lead@example.com")) is None

    # 5. Valid admin code creates admin user WITHOUT issuing a logged-in session yet (redirects to Admin Login)
    client.cookies.clear()
    ok_reg = client.post(
        "/api/v1/auth/register-admin",
        json={
            "name": "HR Lead",
            "email": "hr.lead@example.com",
            "password": "HrStrongPass123!",
            "admin_code": secret_admin_code,
        },
    )
    assert ok_reg.status_code == 201
    reg_body = ok_reg.json()
    assert reg_body["user"]["role"] == "admin"
    assert reg_body["user"]["email"] == "hr.lead@example.com"
    assert "access_token" not in reg_body
    assert "refresh_token" not in ok_reg.cookies
    assert secret_admin_code not in ok_reg.text

    # 6. Regular customers cannot sign in via Admin Login or call admin APIs
    cust_admin_login = client.post(
        "/api/v1/auth/login",
        json={
            "email": "cust.normal@example.com",
            "password": "CustomerPass123!",
            "portal": "admin",
        },
    )
    assert cust_admin_login.status_code == 403
    assert client.get(
        "/api/v1/dashboard/stats",
        headers={"Authorization": f"Bearer {cust_token}"},
    ).status_code == 403

    # 7. HR admin logs in via Admin Login and accesses /dashboard/stats + /dashboard/settings without exposing secret code
    hr_login = client.post(
        "/api/v1/auth/login",
        json={
            "email": "hr.lead@example.com",
            "password": "HrStrongPass123!",
            "portal": "admin",
        },
    )
    assert hr_login.status_code == 200
    assert hr_login.json()["user"]["role"] == "admin"
    hr_headers = {"Authorization": f"Bearer {hr_login.json()['access_token']}"}
    assert client.get("/api/v1/dashboard/stats", headers=hr_headers).status_code == 200
    assert client.get("/api/v1/users", headers=hr_headers).status_code == 200

    settings_resp = client.get("/api/v1/dashboard/settings", headers=hr_headers)
    assert settings_resp.status_code == 200
    assert secret_admin_code not in settings_resp.text
    assert secret_admin_code not in client.get("/api/v1/auth/oauth/google/status").text
    assert secret_admin_code not in client.get("/health").text

    monkeypatch.delenv("ADMIN_REGISTRATION_CODE", raising=False)
    get_settings.cache_clear()
