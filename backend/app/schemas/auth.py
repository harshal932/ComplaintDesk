import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import UserRole

ThemePreference = Literal["system", "light", "dark"]


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class AdminRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    admin_code: str = Field(min_length=1, max_length=256)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    portal: Literal["customer", "admin"] | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool
    email_verified: bool
    theme_preference: ThemePreference
    has_password: bool = False
    oauth_providers: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_user(cls, user) -> "UserOut":
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            role=UserRole(user.role),
            is_active=user.is_active,
            email_verified=bool(getattr(user, "email_verified", False)),
            theme_preference=getattr(user, "theme_preference", "system") or "system",
            has_password=bool(user.password_hash),
            oauth_providers=[acc.provider for acc in getattr(user, "oauth_accounts", [])],
            created_at=user.created_at,
            updated_at=user.updated_at,
        )


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    csrf_token: str
    user: UserOut


class AdminRegisterResponse(BaseModel):
    detail: str
    user: UserOut


class UserRoleUpdateRequest(BaseModel):
    role: UserRole | None = None
    is_active: bool | None = None


class CreateAgentRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class AdminUserOut(UserOut):
    complaint_count: int = 0
    assigned_count: int = 0


class AgentWorkloadOut(BaseModel):
    id: uuid.UUID
    name: str
    email: EmailStr
    is_active: bool
    assigned_count: int
    pending_count: int
    in_progress_count: int
    overdue_count: int
    resolved_count: int


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    theme_preference: ThemePreference | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str | None = Field(default=None, min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class EmailVerificationRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class GoogleOAuthStatusOut(BaseModel):
    configured: bool
