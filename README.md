# MAS Interior Factory · Accounts (FastAPI + PostgreSQL)

A multi-user accounts app: job-work invoices (sq.ft or item), GST / non-GST, proforma invoices, payments,
WhatsApp sharing and payment reminders, targets (admin only), revenue and expense analysis.
All data is stored in PostgreSQL, so it is safe, shared by every user and survives browser changes.

```
Browser (React UI)  ──HTTP/JSON + JWT──▶  FastAPI  ──SQLAlchemy──▶  PostgreSQL
                                           (this folder: backend/)
```

## Quick start (Docker, recommended)

1. Install Docker Desktop (Windows / Mac) or Docker Engine (Linux).
2. Copy `.env.example` to `.env` and set `DB_PASSWORD`, `JWT_SECRET`, `ADMIN_PASSWORD`.
3. Run `docker compose up -d --build`.
4. Open your address and sign in as `admin` with your `ADMIN_PASSWORD`. You are asked to choose a new password.
   The address is the `DOMAIN` line in `.env`:
   - On a public server: `DOMAIN=mas.cloudpointsolution.com`. Caddy gets the HTTPS certificate by itself. Follow **[DEPLOY.md](DEPLOY.md)**.
   - Trying it on this computer: `DOMAIN=http://localhost`, then open http://localhost.
   - Office network without a domain: `DOMAIN=:80`; other computers and phones use `http://<this-computer's-IP>`.

This starts four containers: **db** (Postgres, data in a Docker volume), **api** (FastAPI and the web UI, reachable only through Caddy),
**caddy** (HTTPS on ports 80 and 443) and **backup** (a daily `pg_dump` into `./backups`, 30 days kept).

## Running without Docker

```
cd backend
python -m venv .venv && .venv\Scripts\activate        # Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env                               # then edit it (DATABASE_URL points at your Postgres)
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
Create the database first: `createdb mas_accounts` (and a user). Tables are created automatically on the first start.
Without `DATABASE_URL` the app falls back to a local SQLite file. That is only for a quick try-out for one user.
Do not use SQLite for real work because it cannot issue invoice numbers safely for several users at once.

## Moving your data from the old single-file app

Old app: Settings → Download backup. New app (as admin): Settings → Restore from backup. Invoices, payments, expenses,
targets, price list and numbering carry over.

## Excel upload and export (admin)

Settings → Excel · upload past records & export.

- **Download template**: sheets Invoices, Payments, Expenses and Price List with frozen header rows, plus Instructions.
- **Upload Excel**: shows a preview first. It only adds records; bill numbers already in the app are skipped. If any row is wrong, nothing is imported.
- **Export to Excel**: the same layout with all data, plus a Summary sheet (totals, paid, balance). Use the JSON backup, not this, for a full restore.

`samples/` has a blank template and a filled example.

## Invoice columns (admin)

Settings → Invoice columns. Add up to 6 extra columns (text or number) that appear in the invoice form, and up to 3 of them on the printed bill.
Product description, Size and Sq.ft can be hidden. Bills already made keep the columns they were made with, even if the columns change later.
The Excel template, export and upload include the extra columns.

## Roles

| | Admin | Staff |
|---|---|---|
| Create invoices, record payments, add expenses, send WhatsApp | yes | yes |
| Delete invoices / expenses | yes | no |
| Set targets, edit price list and settings, manage users, backups | yes | no |

Every change to money or settings is written to an activity log (Settings → Activity log).

## What is handled for you

- **Invoice numbers** are issued by the database under a row lock, so two people saving at once never get the same number.
- **Live sync**: the UI checks a tiny `/api/version` every 20 seconds (and when you return to the tab) and reloads only if someone changed data.
- **Passwords** are bcrypt-hashed, sessions are JWTs (72 h), repeated wrong logins are throttled.
- **Speed**: tested with 5,000 invoices (about 3 years): full load ≈ 120 KB compressed / 0.5 s, saving an invoice ≈ 20 ms.
- **Backups**: daily database dump plus the manual JSON backup in Settings. See `restore_backup.md`.

## Good to know

- WhatsApp: on a computer the PDF downloads and WhatsApp opens with the message ready (drag the PDF into the chat); on a phone the PDF is shared directly.
  Sending automatically with the PDF attached needs the WhatsApp Business Cloud API, which can be added to the backend later.
- Use HTTPS if the app is reachable from the internet (put Caddy or nginx in front, port 8000 behind it). On an office network plain HTTP is fine.
- Set a fixed `JWT_SECRET`, otherwise everyone is signed out whenever the server restarts.
- Optional demo data: `docker compose exec api python -m app.seed_demo`.

## Developing

- Backend tests: `cd backend && pytest` (set `DATABASE_URL` to a Postgres to test against Postgres).
- Interactive API docs: http://localhost:8000/api/docs
- UI source: `frontend/src/*.jsx`. Rebuild with `cd frontend && npm install && node build.mjs` (writes `backend/app/static/index.html`).

## Invoice template, payment modes and terms

Admin, Settings, **Invoice template**:

- Put the invoice columns in any order with the up and down arrows (for example Description, Qty, Size, your own column, Rate). Description, Qty, Rate and Amount can be moved but not hidden. Bills already made keep the order they were made with.
- **Payment modes** is a list you edit, one per line (up to 12): Cash, GPay, PhonePe, UPI, Net banking, Cash on delivery and so on. The mode (and an optional reference number) is chosen when an advance or a payment is recorded, shown in the invoice panel, printed on the bill as "Paid by", and included in the Excel Payments sheet (optional `Mode` and `Reference` columns) and in backups.
- **Terms & conditions** is printed at the bottom of every invoice.


## Customize the dashboard

On the Dashboard, **Customize** lets each person choose which sections to show and add charts without any setup: Revenue vs expenses, Sales vs money collected, Revenue vs target, Where the money goes (expenses by category) and Top customers. Each chart can be drawn as a line, bar, pie or donut where that makes sense, and given its own title. The layout is saved on the server per person, so it follows them to any device and does not change anyone else's dashboard. "Reset to standard" brings back the original dashboard.
