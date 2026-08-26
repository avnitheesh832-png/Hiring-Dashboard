"""Self-contained role store. All data lives in DATA_DIR/roles.json — no external
services. Writes are atomic (temp file + os.replace) and guarded by a lock."""
import json, os, re, threading
from datetime import datetime
import config

_lock = threading.Lock()


def _path():
    os.makedirs(config.DATA_DIR, exist_ok=True)
    return os.path.join(config.DATA_DIR, "roles.json")


def _read_raw():
    p = _path()
    if not os.path.exists(p):
        return []
    try:
        with open(p, encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception:
        return []


def _write_raw(roles):
    p = _path()
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(roles, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)


def enrich(r):
    """Add derived fields (rag / stage / priority band / budget) on read, so mapping
    tweaks in config.py apply without migrating stored data."""
    r = dict(r)
    status = r.get("status") or ("Requested" if not r.get("approvedBy") else "Sourcing")
    r["status"] = status
    disp, aed, cur = config.parse_budget(r.get("budget", ""))
    r["budgetDisplay"], r["budgetAED"], r["currency"] = disp, aed, cur
    unapproved = not r.get("approvedBy") and status.strip().lower() in ("requested", "")
    r["rag"] = "a" if unapproved else config.status_rag(status)
    r["stage"] = config.status_stage(status)
    r["prioBand"] = config.priority_band(r.get("prio", ""))
    r["source"] = "app"
    r["section"] = "APP"
    return r


def get_roles():
    return [enrich(r) for r in _read_raw()]


def _next_ref(raw):
    n = 0
    for r in raw:
        m = re.search(r"(\d+)$", r.get("ref", ""))
        if m:
            n = max(n, int(m.group(1)))
    return f"NEW-{n + 1:03d}"


def add_role(form):
    with _lock:
        raw = _read_raw()
        ref = _next_ref(raw)
        status = form.get("stage") or ("Requested" if not form.get("approvedBy") else "Sourcing")
        rec = {
            "ref": ref,
            "createdAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "role": form.get("role", "").strip(),
            "brand": form.get("brand", "").strip(),
            "location": form.get("location", "").strip(),
            "func": form.get("func", "").strip(),
            "level": form.get("level", "").strip(),
            "budget": form.get("budget", "").strip(),
            "prio": form.get("prio", "").strip(),
            "requestedBy": form.get("requestedBy", "").strip(),
            "approvedBy": form.get("approvedBy", "").strip(),
            "status": status,
            "target": form.get("target", "").strip(),
            "jd": form.get("jd", "").strip(),
            "updateHR": form.get("notes", "").strip(),
        }
        raw.insert(0, rec)
        _write_raw(raw)
    return enrich(rec)


def update_role(ref, form):
    """Update editable fields of an existing role; ref and createdAt are preserved."""
    fields = ("role", "brand", "location", "func", "level", "budget", "prio",
              "requestedBy", "approvedBy", "target", "jd")
    with _lock:
        raw = _read_raw()
        for r in raw:
            if r.get("ref") == ref:
                for k in fields:
                    if k in form:
                        r[k] = form.get(k, "").strip()
                if form.get("stage"):
                    r["status"] = form.get("stage")
                if "notes" in form:
                    r["updateHR"] = form.get("notes", "").strip()
                _write_raw(raw)
                return enrich(r)
    return None


def delete_role(ref):
    with _lock:
        raw = _read_raw()
        new = [r for r in raw if r.get("ref") != ref]
        removed = len(raw) - len(new)
        if removed:
            _write_raw(new)
    return removed > 0


def replace_all(roles):
    """Overwrite the whole store (used by restore-from-backup). Keeps only known
    fields so an enriched snapshot round-trips cleanly."""
    keep = ("ref", "createdAt", "role", "brand", "location", "func", "level", "budget",
            "prio", "requestedBy", "approvedBy", "status", "target", "jd", "updateHR")
    clean = [{k: r.get(k, "") for k in keep} for r in roles if isinstance(r, dict) and r.get("role")]
    with _lock:
        _write_raw(clean)
    return len(clean)
