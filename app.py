import io, json, os
from datetime import datetime
from flask import (Flask, render_template, jsonify, request, send_file,
                   Response, abort)
from flask_compress import Compress
import config, store, backup

app = Flask(__name__)
Compress(app)


# ----- optional password gate -----
@app.before_request
def _gate():
    if not config.APP_PASSWORD or request.path == "/healthz":
        return
    auth = request.authorization
    if not (auth and auth.password == config.APP_PASSWORD):
        return Response("Auth required", 401,
                        {"WWW-Authenticate": 'Basic realm="Hiring Dashboard"'})


# ----- pages -----
@app.route("/")
def index():
    return render_template("index.html", status_options=config.STATUS_OPTIONS)

@app.route("/healthz")
def healthz():
    return "ok", 200


# ----- roles -----
@app.route("/api/roles")
def api_roles():
    return jsonify({
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "fx_gbp_aed": config.FX_GBP_AED,
        "roles": store.get_roles(),
    })

@app.route("/api/roles", methods=["POST"])
def api_add_role():
    form = request.get_json(force=True, silent=True) or {}
    if not form.get("role") or not form.get("brand") or not form.get("requestedBy"):
        return jsonify({"error": "role, brand and requestedBy are required"}), 400
    rec = store.add_role(form)
    return jsonify({"ok": True, "ref": rec["ref"]})

@app.route("/api/roles/<ref>", methods=["DELETE"])
def api_delete_role(ref):
    return jsonify({"ok": store.delete_role(ref)})

@app.route("/api/roles/<ref>", methods=["PUT"])
def api_update_role(ref):
    form = request.get_json(force=True, silent=True) or {}
    if not form.get("role") or not form.get("brand") or not form.get("requestedBy"):
        return jsonify({"error": "role, brand and requestedBy are required"}), 400
    rec = store.update_role(ref, form)
    if not rec:
        return jsonify({"error": "not found"}), 404
    return jsonify({"ok": True, "ref": ref})


# ----- backups -----
@app.route("/api/backup/download")
def api_backup_download():
    snap = backup.build_snapshot()
    buf = io.BytesIO(json.dumps(snap, ensure_ascii=False, indent=2).encode("utf-8"))
    fname = f"hiring-backup-{datetime.now().strftime('%Y%m%d-%H%M')}.json"
    return send_file(buf, mimetype="application/json", as_attachment=True, download_name=fname)

@app.route("/api/backup/run", methods=["POST"])
def api_backup_run():
    return jsonify(backup.run_backup(email=True))

@app.route("/api/backups")
def api_backups():
    return jsonify({"backups": backup.list_backups(), "dir": config.BACKUP_DIR,
                    "email": config.BACKUP_EMAIL, "hour": config.BACKUP_HOUR,
                    "tz": config.TIMEZONE})

@app.route("/api/backups/<name>")
def api_backup_file(name):
    if "/" in name or ".." in name or not name.endswith(".json"):
        abort(404)
    path = os.path.join(config.BACKUP_DIR, name)
    if not os.path.exists(path):
        abort(404)
    return send_file(path, mimetype="application/json", as_attachment=True, download_name=name)


# ----- restore -----
@app.route("/api/restore", methods=["POST"])
def api_restore_upload():
    f = request.files.get("file")
    if not f:
        return jsonify({"error": "no file"}), 400
    try:
        n = backup.restore_from_dict(json.load(f.stream))
    except Exception as e:
        return jsonify({"error": str(e)}), 400
    return jsonify({"ok": True, "restored": n})

@app.route("/api/restore/<name>", methods=["POST"])
def api_restore_saved(name):
    try:
        n = backup.restore_from_file(name)
    except Exception as e:
        return jsonify({"error": str(e)}), 400
    return jsonify({"ok": True, "restored": n})


# ----- scheduler -----
def _start_scheduler():
    if not config.ENABLE_SCHEDULER:
        return
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        sched = BackgroundScheduler(timezone=config.TIMEZONE)
        sched.add_job(lambda: backup.run_backup(email=True), "cron",
                      hour=config.BACKUP_HOUR, minute=0, id="daily_backup", replace_existing=True)
        sched.start()
        app.logger.info("Scheduler started: daily backup %02d:00 %s", config.BACKUP_HOUR, config.TIMEZONE)
    except Exception as e:
        # Never let a scheduler problem take down the web process.
        app.logger.warning("Scheduler not started (%s). App runs; daily email backup is off "
                           "until fixed — manual backup/download still work.", e)

_start_scheduler()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)
