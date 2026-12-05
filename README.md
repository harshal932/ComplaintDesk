# ComplaintDesk — AI-Powered Complaint Management Portal

An enterprise complaint management portal for receiving audio complaints, transcribing them with speech-to-text, extracting structured triage metadata via an LLM, and supporting role-based staff review workflows.

## Architecture & Workflow

```
audio upload → FastAPI (/api/v1/complaints)
  → magic-byte & size validation → private storage (LocalAudioStorage / S3AudioStorage)
  → background task (duplicate-execution guarded):
      1. app/services/transcription_service.py (Whisper API or Gemini STT) → transcript saved to DB
      2. app/services/llm_service.py (OpenAI or Gemini structured JSON) → ComplaintAnalysisSchema validation
  → PostgreSQL (SQLAlchemy + Alembic)
  → Next.js App Router frontend (in-memory JWT + HttpOnly refresh cookie + CSRF)
```

### Frontend Routes (`frontend/src/app/`)
- `/login` — Email/password login + Google OAuth sign-in
- `/signup` & `/register` — Customer sign-up with validation + Google OAuth
- `/forgot-password` & `/reset-password` — Expiring token-based password reset
- `/settings` — Profile management, password updates, and persisted light/dark theme preference
- `/dashboard` — Customer dashboard showing own complaint counts, processing status, and recent submissions
- `/submit` — Audio complaint upload with validation, real upload progress, optional note, and live backend processing polling
- `/complaints` — Customer complaint list with search, filters, sorting, and pagination
- `/complaints/[id]` — Customer detail view (authorized audio playback, transcript, AI analysis, status history, edit/cancel while `Pending`, retry when `Failed`)
- `/admin` — Staff/Admin analytics dashboard (real DB KPIs, SLA overdue counts, trend chart, category/priority/recurring-product charts, processing failures)
- `/admin/complaints` — Staff/Admin complaint queue with filters, inline assignment, and CSV export
- `/admin/complaints/[id]` — Staff review screen with audio playback, human review field verification/correction, status updates, assignment, internal notes, and audit trail
- `/admin/users` — Admin-only user and role management

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the database schema and API contracts.

---

## Setup Instructions

### 1. Environment Variables (Backend Only for Secrets)

All AI provider keys, OAuth client secrets, and SMTP credentials live strictly on the FastAPI backend—never in `NEXT_PUBLIC_*` variables or browser requests.

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Generate a `JWT_SECRET_KEY`:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Key backend environment variables (`backend/.env`):
- `DATABASE_URL` — PostgreSQL connection string (`postgresql+psycopg://...`)
- `JWT_SECRET_KEY` — Signing key for JWT access tokens and OAuth state tokens
- `FRONTEND_ORIGIN` — Allowed frontend origin for CORS and OAuth redirects (`http://localhost:3000`)
- `OPENAI_API_KEY` / `OPENAI_MODEL` — OpenAI LLM key & model (`gpt-4o-mini`)
- `WHISPER_API_KEY` / `WHISPER_API_BASE_URL` — Whisper STT key & optional custom base URL (`WHISPER_API_KEY` falls back to `OPENAI_API_KEY` when both use OpenAI)
- `GEMINI_API_KEY` / `GEMINI_MODEL` — Alternative Google Gemini key & model (`gemini-flash-lite-latest`) for multimodal STT + structured JSON analysis
- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` / `GOOGLE_OAUTH_REDIRECT_URI` — Google OAuth 2.0 / OIDC configuration
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` — Optional SMTP config for password reset & verification emails
- `SLA_URGENT_HOURS` (`4`), `SLA_HIGH_HOURS` (`12`), `SLA_MEDIUM_HOURS` (`24`), `SLA_LOW_HOURS` (`48`) — Configurable SLA overdue rules
- `AI_DEV_MOCK_MODE` — Optional `true` in non-production development only to enable explicitly labeled `[DEV MOCK]` output when keys are absent (`false` by default)

### 2. Google OAuth Configuration

1. In Google Cloud Console, create an **OAuth 2.0 Client ID** (Web application).
2. Add Authorized Redirect URI: `http://localhost:3000/api/v1/auth/oauth/google/callback` (proxied cleanly via Next.js rewrite so cookies stay same-origin).
3. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in `backend/.env`.
4. When unconfigured, the Google button cleanly explains that backend OAuth credentials are missing and never fakes login.

### 3. Backend, Migrations & Seed

```bash
cd backend
uv sync --all-groups
alembic upgrade head
# Optional development demo seed:
python -m app.scripts.seed
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend

```bash
cd frontend
npm install
npm run dev
```

Visit `http://localhost:3000` (API OpenAPI docs at `http://localhost:8000/docs`).

---

## Docker Deployment

```bash
cp .env.example .env
# Populate JWT_SECRET_KEY and your AI provider key in .env
docker compose up --build
```

---

## Processing States, Statuses & Audit Features

- **AI Processing States**: `Queued` → `Transcribing` → `Analyzing` → `Completed` (or `Failed`, retryable via `POST /api/v1/complaints/{id}/retry`)
- **Complaint Statuses (Staff Controlled)**: `Pending`, `In Progress`, `Resolved`
- **Human Review Workflow**: Staff can verify or correct AI-extracted `product`, `category`, `summary`, and `priority` (`PATCH /api/v1/complaints/{id}/review`), stamping `reviewed_by_user_id` and `reviewed_at` so unverified AI output is always distinguished from staff-reviewed data.
- **Audit Trail & Notifications**: Every submission, status transition, assignment, human review, retry, edit, and role update writes to `audit_logs`, and users receive real-time DB notifications on AI completion/failure, status changes, and agent assignments.
- **CSV Export**: Authorized staff (`support_agent` and `admin`) can export filtered complaint data as sanitized CSV via `GET /api/v1/complaints/export`.
- **Light / Dark Theme**: Zero-FOUC theme initialization using CSS variables + Tailwind `.dark` mode, respecting OS preference on first visit and persisting both locally and to `users.theme_preference`.

---

## Testing

```bash
# Backend Pytest suite (auth, OAuth, password reset, RBAC/IDOR, AI validation, SLA, CSV export)
cd backend
pytest -v

# Frontend TypeScript check, Vitest suite, and Next.js build
cd frontend
npm run typecheck
npm test
npm run build
```
