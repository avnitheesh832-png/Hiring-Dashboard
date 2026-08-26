"""Daily JSON snapshot of the app's own data. Saved inside the app (DATA_DIR/backups)
and emailed as an attachment. Restore reads a snapshot back into the store."""
import json, os, smtplib, glob
from datetime import datetime
from email.message import EmailMessage
import config, store


def build_snapshot():
    roles = store.get_roles()
    active = [r for r in roles if r["status"].strip().lower()
              not in (config.FILLED_STATUSES | config.DEAD_STATUSES)]
    pipeline = [r for r in roles if r["stage"] in ("Sourcing", "Interviewing", "Offer")]
    summary = {
        "total_roles": len(roles),
        "active_roles": len(active),
        "in_pipeline": len(pipeline),
        "on_hold": sum(1 for r in roles if r["stage"] == "Holding"),
        "joined": sum(1 for r in roles if r["status"].strip().lower() in config.FILLED_STATUSES),
        "awaiting_approval": sum(1 for r in roles if not r["approvedBy"]),
        "by_brand": _count(active, "brand"),
        "by_function": _count(active, "func"),
        "by_rag": _count(active, "rag"),
    }
    return {
        "app": "Sumwon Hiring Dashboard 2026",
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "summary": summary,
        "roles": roles,
    }


def _count(rows, key):
    out = {}
    for r in rows:
        k = r.get(key) or "—"
        out[k] = out.get(k, 0) + 1
    return out


def save_to_disk(snapshot):
    os.makedirs(config.BACKUP_DIR, exist_ok=True)
    fname = f"hiring-backup-{datetime.now().strftime('%Y%m%d-%H%M')}.json"
    path = os.path.join(config.BACKUP_DIR, fname)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
    _rotate()
    return path


def _rotate():
    files = sorted(glob.glob(os.path.join(config.BACKUP_DIR, "hiring-backup-*.json")))
    for old in files[:-config.BACKUP_KEEP]:
        try:
            os.remove(old)
        except OSError:
            pass


def list_backups():
    files = sorted(glob.glob(os.path.join(config.BACKUP_DIR, "hiring-backup-*.json")),
                   reverse=True)
    out = []
    for p in files:
        st = os.stat(p)
        out.append({"name": os.path.basename(p),
                    "size_kb": round(st.st_size / 1024, 1),
                    "modified": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M")})
    return out


def email_snapshot(snapshot):
    if not (config.SMTP_USER and config.SMTP_PASS and config.BACKUP_EMAIL):
        return False, "SMTP or recipient not configured"
    s = snapshot["summary"]
    msg = EmailMessage()
    msg["Subject"] = f"Hiring Dashboard backup — {datetime.now().strftime('%d %b %Y')}"
    msg["From"] = config.SMTP_USER
    msg["To"] = ", ".join(config.BACKUP_EMAIL)
    msg.set_content(
        f"Automated daily backup of your Hiring Dashboard.\n\n"
        f"Total roles: {s['total_roles']}\nActive: {s['active_roles']}\n"
        f"In pipeline: {s['in_pipeline']}\nOn hold: {s['on_hold']}\n"
        f"Joined: {s['joined']}\nAwaiting approval: {s['awaiting_approval']}\n\n"
        f"The full dataset is attached as JSON. If the app data is ever lost, upload "
        f"this file on the Backups page to restore everything.\n")
    payload = json.dumps(snapshot, ensure_ascii=False, indent=2).encode("utf-8")
    fname = f"hiring-backup-{datetime.now().strftime('%Y%m%d')}.json"
    msg.add_attachment(payload, maintype="application", subtype="json", filename=fname)
    with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT) as smtp:
        smtp.starttls()
        smtp.login(config.SMTP_USER, config.SMTP_PASS)
        smtp.send_message(msg)
    return True, "sent"


def run_backup(email=True):
    snap = build_snapshot()
    try:
        path = save_to_disk(snap)
    except Exception as e:
        path = f"(disk save failed: {e})"
    emailed = None
    if email:
        try:
            emailed, _ = email_snapshot(snap)
        except Exception as e:
            emailed = f"(email failed: {e})"
    return {"generated_at": snap["generated_at"], "path": path,
            "emailed": emailed, "summary": snap["summary"]}


# ---- restore ----
def restore_from_dict(d):
    roles = d.get("roles") if isinstance(d, dict) else d
    if not isinstance(roles, list):
        raise ValueError("Backup file has no 'roles' list")
    return store.replace_all(roles)


def restore_from_file(name):
    if "/" in name or ".." in name or not name.endswith(".json"):
        raise ValueError("bad name")
    path = os.path.join(config.BACKUP_DIR, name)
    with open(path, encoding="utf-8") as f:
        return restore_from_dict(json.load(f))
