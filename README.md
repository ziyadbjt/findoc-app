# Findoc

**AI-assisted bookkeeping for Moroccan accounting firms.**
Findoc turns supplier and client invoices into ready-to-post journal entries under the Moroccan chart of accounts (PCM), tracks payment delays under Law 69-21, and gives accountants a per-client finance cockpit.

![Dashboard](docs/screenshots/dashboard.png)

**[Live demo](https://findoc-app-ruddy.vercel.app)**: no sign-up, fictional data, runs entirely in your browser.

## Features

- **Invoice extraction**: upload a PDF or image. Text is read with `pdfplumber`, then Claude extracts the supplier, amounts, VAT, dates and invoice number, each with a confidence score.
- **Journal entry generation**: each invoice becomes balanced PCM entries (401100 / 344100 / 6xxx for purchases, 342100 / 342200 / 7xxx for sales). Foreign suppliers get the 10% withholding tax (RAS) automatically.
- **Explainable AI**: the invoice drawer shows why the model picked each account and VAT rate, and the accountant can correct it before validating.
- **Learning from corrections**: past corrections are embedded and retrieved (RAG) to steer later extractions.
- **Law 69-21 late-payment fines**: the due date is the invoice date + 60 days by default (a contractual date is capped at 120 days). An unpaid invoice past its due date is flagged and its fine computed as
  `TTC × (BAM rate + 0.85% × (months started − 1))`: the Bank Al-Maghrib rate for the first month, plus 0.85% for each further month or part of a month. Paid invoices are never flagged. The same rules live in `backend/services/loi6921.py` and `frontend/src/utils/loi6921.js`; the BAM rate is set with `TAUX_BAM` / `VITE_TAUX_BAM` (default 2.25).
- **Company onboarding from documents**: drop a company registration PDF, image or XML and the ICE, IF, RC, CNSS, capital, legal form and address are pre-filled with Claude Vision.
- **Finance cockpit**: a financial health score, VAT due, cash forecast, anomaly detection, customizable widgets and a monthly AI report.
- **Operations**: bank reconciliation, payment reminders, XLSX export, an in-app assistant (FinAI) and an admin console.

![Invoices](docs/screenshots/invoices.png)

## Architecture

```
┌──────────────────────┐      REST / JWT      ┌──────────────────────────┐
│  React 19 + Vite     │ ───────────────────▶ │  FastAPI  (backend/)     │──▶ Claude API
│  frontend/           │                      │  SQLAlchemy · SQLite     │    (extraction, entries,
│  Recharts, Router 7  │                      │  pdfplumber · openpyxl   │     chat, reports)
└──────────────────────┘                      └──────────────────────────┘
```

| Layer | Stack |
|-------|-------|
| Frontend | React 19, Vite, React Router 7, Recharts, Vitest |
| API | Python FastAPI, SQLAlchemy, JWT (python-jose + bcrypt) |
| AI | Anthropic Claude (Opus 5.5 by default, configurable via `ANTHROPIC_MODEL`), pdfplumber, ChromaDB for the RAG |
| Data | SQLite |
| Deploy | Vercel (frontend), Railway (FastAPI, Docker), Docker Compose for self-hosting. See [docs/deployment.md](docs/deployment.md) |

### Design choices

- **One backend.** All AI and accounting logic lives in the FastAPI service; the earlier Express fallback was removed so every fix and test applies to a single codebase.
- **Interactive demo with no server.** When the frontend is built without `VITE_API_URL` (or with `VITE_DEMO_MODE=true`), `src/api/demo/` answers every API call in the browser: fictional companies, dates relative to today, changes kept in `localStorage`, real text extraction from uploaded PDFs (pdf.js), bank matching and XLSX exports. The assistant and the monthly report are rule-based there; the full version uses Claude. No invoice leaves the visitor's browser.
- **Works without an API key, but never guesses.** Without `ANTHROPIC_API_KEY`, invoices are read from the PDF text with deterministic rules (HT, TVA, TTC, dates, number). Every invoice read this way, and every invoice whose HT + TVA does not match the TTC, is marked *à vérifier*. A document with no readable amount creates no journal entry.
- **Accounting rules live in code, not prompts.** Claude extracts and proposes entries. The PCM mapping, VAT, RAS and penalty maths are deterministic Python (`backend/services/export.py`, `backend/services/claude.py`).

## Getting started

Requirements: Node 20+, Python 3.11+.

```bash
# 1. API (Python)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env        # add your ANTHROPIC_API_KEY
uvicorn main:app --reload       # http://127.0.0.1:8000/docs

# 2. Frontend
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

A demo database with one company (**ATLAS INDUSTRIES SA**: 16 invoices, 52 journal entries, 4 overdue invoices) ships in `backend/findoc.db`. To regenerate it, run `python backend/scripts/seed_demo.py`.

Demo login: `ziyad` (or `ziyad@cabinetchami.ma`) / `password123`. The login page only shows and pre-fills these credentials in development, or when the frontend is built with `VITE_DEMO_LOGIN=true`.

### Security notes

- `SECRET_KEY` is required; generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- Accounts are created by an administrator (`POST /admin/users` or `POST /auth/register`, both admin-only). There is no public sign-up.
- `/admin` and `/admin/status` require an admin token.
- Uploads are capped at `MAX_UPLOAD_MB` (default 20).

### Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests
```

Docker: `docker compose up --build`.

## Project structure

```
backend/
  main.py              FastAPI app and startup migrations
  models/              SQLAlchemy models (User, Dossier, Facture, Ecriture, …)
  routers/             auth, dossiers, factures, reconciliation, relances, chat, learning, admin
  services/            Claude extraction, entry generation, RAG, bank AI, XLSX export
  scripts/seed_demo.py demo data
frontend/src/
  api/                 axios client and mock data
  pages/               Dossiers, Dashboard, Admin
  components/          Shell, invoice workspace, drawers, widgets
docs/                  deployment notes and screenshots
```

## Tests

```bash
cd frontend
npm test
```
