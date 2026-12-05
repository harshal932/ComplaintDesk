# AI-Powered Complaint Management Portal — Architecture & Contracts

## 1. System Architecture

The system follows a separated client-server architecture with strict backend authorization, asynchronous audio processing, and provider-agnostic AI interfaces:

- **Frontend (`frontend/`)**: Next.js (App Router), TypeScript (`strict: true`), Tailwind CSS. Access tokens are held strictly in memory (`AuthContext`); refresh tokens live in `HttpOnly`, `SameSite`, `Secure` cookies paired with a double-submit CSRF token (`X-CSRF-Token`).
- **Backend (`backend/`)**: FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic migrations. Enforces Argon2id password hashing, JWT validation (`iss`, `aud`, `exp`, `sub`, `role`, `type`, `jti`), RBAC, object-level ownership/assignment checks, rate limiting, and audio byte-header validation.
- **Database**: PostgreSQL 16 (with SQLAlchemy models and Alembic migrations).
- **Audio Storage**: `AudioStorageBackend` interface with `LocalAudioStorage` (UUID-keyed, path-traversal-safe, outside public web root) and `S3AudioStorage` adapter.
- **AI Pipeline**: Asynchronous background pipeline transitioning `Queued -> Transcribing -> Analyzing -> Completed | Failed` via `SpeechToTextProvider` (`transcription_service.py`) and `LLMAnalysisProvider` (`llm_service.py`), validated by strict Pydantic schemas and deterministic safety/priority rules.

## 2. Folder Structure

- `backend/app/core/`: config, database, security (Argon2id, JWT, CSRF), rate limiting, safe logging
- `backend/app/models/`: SQLAlchemy ORM models (`users`, `refresh_tokens`, `complaints`, `complaint_status_history`, `complaint_notes`)
- `backend/app/schemas/`: Pydantic request/response schemas and `ComplaintAnalysisSchema`
- `backend/app/api/routes/`: `health`, `auth`, `users`, `complaints`, `dashboard`
- `backend/app/services/`: `storage`, `audio_validation`, `transcription_service`, `llm_service`, `processor`
- `backend/alembic/`: Alembic migration environment and versioned migrations
- `backend/tests/`: Pytest suite with mocked AI providers
- `frontend/src/app/`: App Router pages (`login`, `register`, `dashboard`, `submit`, `complaints`, `complaints/[id]`, `admin`, `admin/complaints`, `admin/complaints/[id]`, `admin/users`)
- `frontend/src/components/`: Reusable enterprise UI, complaint workflow, and dashboard chart components
- `frontend/src/lib/`: API client with single-flight token refresh, AuthContext, strict TS types

## 3. Database Schema

### `users`
| Column | Type | Constraints |
|---|---|---|
| `id` | UUID | PK |
| `name` | VARCHAR(120) | NOT NULL |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL, INDEX |
| `password_hash` | VARCHAR(255) | NOT NULL (Argon2id) |
| `role` | VARCHAR(32) | NOT NULL (`customer`, `support_agent`, `admin`) |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE |
| `created_at` | TIMESTAMPTZ | NOT NULL |
| `updated_at` | TIMESTAMPTZ | NOT NULL |

### `refresh_tokens`
| Column | Type | Constraints |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK -> `users.id` ON DELETE CASCADE, INDEX |
| `jti` | VARCHAR(64) | UNIQUE, NOT NULL, INDEX |
| `token_hash` | VARCHAR(128) | UNIQUE, NOT NULL, INDEX |
| `expires_at` | TIMESTAMPTZ | NOT NULL |
| `revoked_at` | TIMESTAMPTZ | NULL |
| `replaced_by_jti` | VARCHAR(64) | NULL |
| `created_at` | TIMESTAMPTZ | NOT NULL |

### `complaints`
| Column | Type | Constraints |
|---|---|---|
| `id` | UUID | PK |
| `customer_id` | UUID | FK -> `users.id`, NOT NULL, INDEX |
| `assigned_agent_id` | UUID | FK -> `users.id`, NULL, INDEX |
| `audio_storage_key` | VARCHAR(255) | UNIQUE, NOT NULL |
| `original_filename` | VARCHAR(255) | NOT NULL |
| `audio_mime_type` | VARCHAR(100) | NOT NULL |
| `audio_size_bytes` | INTEGER | NOT NULL |
| `transcript` | TEXT | NULL |
| `product` | VARCHAR(150) | NULL, INDEX |
| `category` | VARCHAR(64) | NULL, INDEX |
| `summary` | TEXT | NULL |
| `priority` | VARCHAR(16) | NULL, INDEX |
| `sentiment` | VARCHAR(16) | NULL |
| `language` | VARCHAR(32) | NULL |
| `confidence` | FLOAT | NULL |
| `needs_human_review` | BOOLEAN | NOT NULL, DEFAULT FALSE, INDEX |
| `processing_state` | VARCHAR(24) | NOT NULL, DEFAULT `Queued`, INDEX |
| `processing_error` | VARCHAR(500) | NULL |
| `complaint_status` | VARCHAR(24) | NOT NULL, DEFAULT `Pending`, INDEX |
| `ai_analyzed_at` | TIMESTAMPTZ | NULL |
| `created_at` | TIMESTAMPTZ | NOT NULL, INDEX |
| `updated_at` | TIMESTAMPTZ | NOT NULL |

### `complaint_status_history`
| Column | Type | Constraints |
|---|---|---|
| `id` | UUID | PK |
| `complaint_id` | UUID | FK -> `complaints.id` ON DELETE CASCADE, INDEX |
| `changed_by_user_id` | UUID | FK -> `users.id`, NOT NULL |
| `previous_status` | VARCHAR(24) | NULL (NULL on initial creation) |
| `new_status` | VARCHAR(24) | NOT NULL |
| `note` | TEXT | NULL |
| `created_at` | TIMESTAMPTZ | NOT NULL, INDEX |

### `complaint_notes`
| Column | Type | Constraints |
|---|---|---|
| `id` | UUID | PK |
| `complaint_id` | UUID | FK -> `complaints.id` ON DELETE CASCADE, INDEX |
| `author_id` | UUID | FK -> `users.id`, NOT NULL |
| `content` | TEXT | NOT NULL |
| `created_at` | TIMESTAMPTZ | NOT NULL, INDEX |

## 4. API Contracts (`/api/v1`)

### Auth
- `POST /auth/register` — Create `customer` account; returns user profile + access token + CSRF token and sets `refresh_token` & `csrf_token` cookies.
- `POST /auth/login` — Rate-limited login; verifies Argon2id hash; returns access token + CSRF token + user and sets cookies.
- `POST /auth/refresh` — Requires `refresh_token` cookie + matching `X-CSRF-Token`; rotates refresh token and issues new access token.
- `POST /auth/logout` — Requires `X-CSRF-Token` (when cookie present); revokes refresh token and clears cookies.
- `GET /auth/me` — Returns authenticated user profile.

### Users (Admin)
- `GET /users` — Admin only: list users with role filter; also `GET /users/agents` (Admin only) to populate assignment dropdowns.
- `PATCH /users/{user_id}/role` — Admin only: update user role (`customer`, `support_agent`, `admin`) or active status.

### Complaints
- `POST /complaints` — Customer (or staff on behalf if needed; primary: authenticated user): rate-limited multipart upload (`file`), validates magic bytes & size, stores privately, creates `Pending` / `Queued` record + initial history, enqueues background STT+LLM pipeline.
- `GET /complaints` — Paginated (`page`, `page_size`), searchable (`q`), filterable (`category`, `priority`, `status`, `processing_state`, `date_from`, `date_to`, `needs_human_review`), sortable (`sort_by`: `created_at|priority|product`, `sort_dir`: `asc|desc`). Scoped by role: Customer -> own only; Support Agent -> assigned only; Admin -> all.
- `GET /complaints/{id}` — Object-level authorized complaint detail (`internal_notes` excluded for `customer`).
- `GET /complaints/{id}/audio` — Object-level authorized audio stream (`Content-Type`, `Content-Disposition: inline`, `Cache-Control: private, no-store`).
- `GET /complaints/{id}/analysis` — Object-level authorized transcript and AI analysis payload.
- `PATCH /complaints/{id}/status` — Support Agent (assigned) or Admin: updates `complaint_status` (`Pending`, `In Progress`, `Resolved`) + optional `note`, writes `complaint_status_history`.
- `PATCH /complaints/{id}/assign` — Admin only: assigns `assigned_agent_id` (must be an active `support_agent` or `admin`, or `null` to unassign).
- `POST /complaints/{id}/notes` — Support Agent (assigned) or Admin: adds internal staff note.
- `GET /complaints/{id}/history` — Object-level authorized status history timeline.
- `POST /complaints/{id}/retry` — Admin, assigned Support Agent, or owning Customer (only when `processing_state == "Failed"`): re-queues failed transcription/LLM job.

### Dashboard Analytics
- `GET /dashboard/stats` — Admin (all complaints) or Support Agent (assigned complaints): returns real DB counts (`total`, `pending`, `in_progress`, `resolved`, `urgent_and_high`, `needs_human_review`), `complaints_over_time`, `by_category`, `by_priority`, and `recent_activity`.
