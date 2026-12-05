# Sample Raw Data for ComplaintDesk

This directory contains ready-to-use raw complaint datasets and valid RIFF/WAV audio files for manual upload testing on the `/submit` page or analytics/demo workflows.

## Contents

- **`audio/`** — 5 valid 16-bit PCM WAV files (under 50 KB each, compatible with both Vercel and Render upload limits):
  - `urgent-charger-smoke.wav`
  - `duplicate-payment-hindi.wav`
  - `delivery-delay-marathi.wav`
  - `login-crash-windows.wav`
  - `refund-status-inquiry.wav`
- **`raw_complaints.json`** — 10 structured multilingual raw complaint records (English, Hindi, Marathi, Hinglish, Spanish, French) across all categories and priorities.
- **`raw_complaints.csv`** — CSV representation of the same raw complaint records.

## Seeding Development Database

For local non-production environments (`ENVIRONMENT != "production"`), run:

```bash
cd backend
alembic upgrade head
python -m app.scripts.seed
```
