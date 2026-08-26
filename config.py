"""Configuration + the mapping rules that derive RAG / stage / priority from a role's
status. This build is fully self-contained: data lives in a local JSON store, not
Google Sheets."""
import os, re

# ---- storage ----
DATA_DIR   = os.environ.get("DATA_DIR", "data")               # roles.json lives here
BACKUP_DIR = os.environ.get("BACKUP_DIR") or os.path.join(DATA_DIR, "backups")

# ---- backups / email ----
ENABLE_SCHEDULER = os.environ.get("ENABLE_SCHEDULER", "1") == "1"
BACKUP_HOUR = int(os.environ.get("BACKUP_HOUR", "6"))
TIMEZONE    = os.environ.get("TIMEZONE", "Asia/Dubai")
BACKUP_KEEP = int(os.environ.get("BACKUP_KEEP", "30"))
BACKUP_EMAIL = [e.strip() for e in
                os.environ.get("BACKUP_EMAIL", "avnitheesh832@gmail.com").split(",") if e.strip()]

SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))

# ---- misc ----
APP_PASSWORD = os.environ.get("APP_PASSWORD", "")
FX_GBP_AED = float(os.environ.get("FX_GBP_AED", "4.70"))

# ---- controlled vocab (drives the Add Role stage dropdown) ----
STATUS_OPTIONS = ["Requested", "Sourcing", "Interviewing", "Offer",
                  "Offer Accepted", "Joined", "On Hold", "Closed"]

# Status -> RAG ('g' on track, 'a' attention, 'r' closed/dropped)
STATUS_RAG = {
    "sourcing": "g", "interviewing": "g", "offer": "g",
    "offer accepted": "g", "joined": "g",
    "requested": "a", "on hold": "a",
    "closed": "r",
    # legacy aliases (harmless)
    "joining completed": "g", "offer stage": "g", "hold": "a", "pipeline": "a",
    "position no longer required": "r",
}
# Status -> funnel bucket
STATUS_STAGE = {
    "requested": "Requested", "sourcing": "Sourcing", "interviewing": "Interviewing",
    "offer": "Offer", "offer accepted": "Offer", "joined": "Joined",
    "on hold": "Holding", "closed": "Closed",
    "joining completed": "Joined", "offer stage": "Offer", "hold": "Holding",
}
FUNNEL_ORDER = ["Sourcing", "Interviewing", "Offer", "Joined"]

FILLED_STATUSES = {"joined", "offer accepted", "joining completed"}
DEAD_STATUSES   = {"closed", "position no longer required"}


def status_rag(status):
    return STATUS_RAG.get((status or "").strip().lower(), "a")

def status_stage(status):
    return STATUS_STAGE.get((status or "").strip().lower(), "Requested")

def priority_band(p):
    p = (p or "").strip().lower().replace(" ", "")
    if p in ("p0", "p1"):
        return "High"
    if p == "p2":
        return "Medium"
    if p == "p3":
        return "Low"
    return "Medium"

def parse_budget(raw):
    """'dh30,000' / '£40,000' -> (display, aed_estimate, currency)."""
    raw = (raw or "").strip()
    if not raw:
        return "", None, None
    low = raw.lower()
    currency = "GBP" if ("£" in raw or "gbp" in low) else "AED"
    nums = re.findall(r"[\d,]+", raw)
    val = None
    if nums:
        try:
            val = float(nums[-1].replace(",", ""))
        except ValueError:
            val = None
    aed = (val * FX_GBP_AED if currency == "GBP" else val) if val is not None else None
    return raw, aed, currency
