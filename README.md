# HCL Capital Employee Portal (v3) — AI handbook assistant

React + TypeScript frontend, FastAPI backend, JWT + role-based access (Admin / HR / Employee), policy upload with
versioning and acknowledgements, audit log, and a handbook Q&A assistant powered by **any hosted LLM through an API key**
(no Ollama, no local model, no GPU). Includes browser voice input / spoken answers.

It runs as **one service** (FastAPI also serves the built React app), so local and cloud deployment is one URL, one container.

> Demo / portfolio project. Handbook and employee data are samples, not real policy or records. Not an official HCL product.

---

## 1. Run on localhost (2 minutes)

Needs **Python 3.10+**. Node 20+ is only needed if you change the frontend (a prebuilt UI is included).

```bash
# macOS / Linux
./run-local.sh
# Windows
run-local.bat
```

First run creates `.env` — open it, paste ONE free API key (next section), save, run the script again.
Then open **http://localhost:8000**

Demo login: `admin@hclcapital.local` / `Admin@123` (other demo users use `Welcome@123`, e.g. `aarav.sharma@example.com`).
API docs: http://localhost:8000/docs

Prefer Docker? `docker compose up --build` → http://localhost:8000

**Frontend development** (hot reload): run the backend as above, then in another terminal
`cd frontend && npm install && npm run dev` → http://localhost:5173 (it proxies `/api` to port 8000).
After frontend changes, `./run-local.sh --rebuild` refreshes the bundled UI.

## 2. Get a free AI key (pick one, 1 minute)

| Provider | Free tier | Get key | `.env` variable |
|---|---|---|---|
| Google Gemini | yes, no card | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | yes, no card | https://console.groq.com/keys | `GROQ_API_KEY` |
| OpenRouter | `:free` models | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |
| OpenAI | paid | https://platform.openai.com/api-keys | `OPENAI_API_KEY` |

The provider is auto-detected from whichever key you set. Any other OpenAI-compatible API works via
`LLM_PROVIDER=custom`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.
**Free tiers, quotas and model names change.** If you see a "model not found" message, set `LLM_MODEL` in `.env`
to a model your provider currently lists.

**No key set?** The app still works: the assistant returns the best-matching handbook passages and says why.
Check status any time at `/api/health` or on the Dashboard.

## 3. Deploy for free

### Option A — Render (easiest, Docker) + Neon (free Postgres, optional)
1. Push this folder to a GitHub repo (`.env` is git-ignored, never commit keys).
2. Render → **New → Blueprint** → select the repo. It reads `render.yaml`.
3. When prompted enter `ADMIN_PASSWORD` (choose a strong one) and `GEMINI_API_KEY`. Deploy.
4. Open the `https://….onrender.com` URL.

Free-tier things to know (check current terms on the provider's site):
- Render free services sleep after ~15 min idle; the first request afterwards takes about a minute.
- Their free disk is ephemeral, so with the default SQLite DB, **data you add (uploads, new users, acknowledgements) is lost on restart**. The sample handbook and demo employees are re-seeded automatically, so the demo always works.
- For permanent data: create a free database at https://neon.tech, copy its connection string, and add it in Render → Environment as `DATABASE_URL`. Tables are created automatically. (`postgres://` and `postgresql://` URLs are both accepted.)

### Option B — any Docker host (Koyeb, Railway, Fly.io, a VPS…)
Build from the root `Dockerfile`. Set env vars `ADMIN_PASSWORD`, `SECRET_KEY` (long random string) and one AI key.
The container listens on `$PORT` (default 8000).

**Before making it public:** set `ADMIN_PASSWORD`; consider `SEED_DEMO_EMPLOYEES=false` (removes the known `Welcome@123` accounts); keep real keys only in the host's environment settings.

## 4. Configuration reference

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `OPENAI_API_KEY` | AI provider key (first one found is used) | none |
| `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_API_KEY` | force provider / model, or custom endpoint | auto |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | admin account (env value is applied on every start) | `admin@hclcapital.local` / `Admin@123` |
| `SECRET_KEY` | JWT signing key | auto-generated and saved in `backend/data` |
| `SEED_DEMO_EMPLOYEES` | import the 8 sample employees | `true` |
| `DATABASE_URL` | Postgres URL; empty = SQLite file | SQLite |
| `CORS_ORIGINS` | only if the UI is hosted on another domain | localhost:5173 |
| `MAX_UPLOAD_MB`, `TOKEN_HOURS` | upload size cap, login lifetime | 5, 12 |

## 5. Features
- Login with bcrypt-hashed passwords + JWT; brute-force lockout on repeated failures; change-password screen
- Roles: **Admin** (everything), **HR** (employees, uploads; cannot touch admin accounts), **Employee** (read, ask, acknowledge)
- **Employee management screen**: search, add, edit, deactivate / reactivate (the original only had API endpoints)
- Handbook upload (PDF / TXT / MD), automatic text extraction, version numbers, in-app reader, acknowledgements, admin delete
- AI assistant: BM25 retrieval over the *latest* version of each document → LLM answers only from excerpts, cites section names, remembers the last few turns, falls back gracefully on any API error
- Voice: microphone input and spoken answers via browser Web Speech (Chrome / Edge best)
- Dashboard with pending acknowledgements, department summary, AI status; audit log for Admin / HR

## 6. What was wrong in the original zip and what changed

| Problem in the original | Fix |
|---|---|
| Needed Ollama (`host.docker.internal`) by default; no hosted free option | API-key providers only (Gemini / Groq / OpenRouter / OpenAI / custom); works with no key too |
| Needed Docker + Postgres even to try it | SQLite by default; Postgres only when `DATABASE_URL` is set |
| Cloud deploy impossible: handbook/CSV only arrived via docker volumes; 3 separate services | Seed data ships inside the image; one container serves API + UI |
| `PUT /employees/{id}` required a password every time | Partial updates; password optional |
| Demo CSV import ran only if exactly one user existed | Idempotent seeding by email on every start |
| `EmailStr` rejected the `.local` admin domain on create/update | Own lenient validator; emails normalised to lowercase (login was case-sensitive vs stored) |
| `python-jose` / `passlib` (unmaintained, break on Python 3.13 / new bcrypt) | `PyJWT` + `bcrypt` directly |
| Deprecated `on_event`, `utcnow`; one 200-line `main.py` | Lifespan, modular `app/` package, 11 automated tests |
| Hard-coded demo password in the login page, default secret key | Demo creds shown only while the default admin password is in use; random secret generated |
| Frontend: stale `user?.role` meant Audit Logs never loaded, missing keys, unused MUI/Tailwind deps, no employee CRUD screen | Rewritten TypeScript app, 3 runtime deps, full employee screen, toasts, hash navigation |
| Alembic folder with no migrations | Removed; tables auto-create (add Alembic later if you need schema changes) |
| Uploaded files lived on disk (lost on cloud restart); Postgres NUL-byte crash risk | Extracted text stored in the DB; NUL bytes stripped; size/type limits; clear error for scanned PDFs |

## 7. Tests
```bash
cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt && python -m pytest -q
```

## 8. Limitations / next steps
- Scanned (image-only) PDFs need OCR before upload.
- Retrieval is keyword (BM25) based, which suits a handbook; for very large corpora add embeddings.
- Login rate-limiting is in-memory (single instance). Add email-based password reset, HTTPS-only cookies and a formal security review before using real employee data.
