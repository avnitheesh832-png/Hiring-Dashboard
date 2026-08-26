# Sumwon · Hiring Dashboard 2026 (standalone)

A self-contained Flask app for tracking hiring — same couture interface, but **no Google
Sheets**. All data lives inside the app in a JSON store, you add/edit/delete roles in the
UI, and a **full JSON backup is emailed daily** to `avnitheesh832@gmail.com`.

Four views: **Summary**, **Requisitions**, **Add Role**, **Backups**.

## Where the data lives

- Roles are stored in `DATA_DIR/roles.json` (atomic writes).
- Ships **empty** — the dashboard, table, and charts all render a clean zero-state until
  you add your first requisition.
- Add Role writes straight to the store with **Requested by / Approved by** governance
  (a role with no approver shows a "Pending" pill). Rows can be deleted from the table.

## Backups & restore

- Daily at `BACKUP_HOUR` (`TIMEZONE`) a JSON snapshot is **emailed** to `BACKUP_EMAIL`
  and saved to `DATA_DIR/backups/` (last `BACKUP_KEEP` kept).
- **Backups view**: download an instant snapshot, trigger a run+email, or **restore** —
  either from a saved snapshot or by uploading the JSON that was emailed to you. Restore
  replaces all current data (with a confirm).

## ⚠ Persist your data on Railway

Railway's container disk is wiped on every redeploy. Because data now lives only in this
app, **add a Railway Volume** so you don't lose it:

1. Railway → your service → **Volumes** → add a volume mounted at `/app/data`.
2. Set `DATA_DIR=/app/data`.

Even without a volume, the **daily email backup** means you can always restore by
uploading the last JSON on the Backups page.

## Deploy to Railway

1. Push this folder to a GitHub repo.
2. Railway → *Deploy from GitHub repo* → pick it (auto-detects Python via `Procfile`).
3. Set variables (see `.env.example`): `SMTP_USER`, `SMTP_PASS`, `BACKUP_EMAIL`
   (already defaults to `avnitheesh832@gmail.com`), `TIMEZONE`, `BACKUP_HOUR`, and
   `DATA_DIR=/app/data` if you added a volume. Optionally `APP_PASSWORD` to gate access.
4. Open the URL — add a role, then check the Backups page.

### Gmail app password
`SMTP_PASS` is a Google **App Password** (Google Account → Security → 2-Step Verification →
App passwords), not your normal password.

## Run locally

```bash
pip install -r requirements.txt
DATA_DIR=data BACKUP_EMAIL=avnitheesh832@gmail.com python app.py   # http://localhost:5000
```

## Notes

- Gunicorn runs **1 worker + 8 threads** (`Procfile`) so the daily backup fires once.
- The budget KPI converts GBP→AED at `FX_GBP_AED` and is labelled approximate.
- Status → RAG / funnel-stage mapping lives in `config.py`.
