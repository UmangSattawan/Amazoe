"""Flask HTTP routes for Amazoe API, file delivery, and compiled React UI."""

import threading

from flask import Blueprint, jsonify, request, send_from_directory

from amazoe import __app_name__, __author__, __version__
from amazoe.cache import create_job, get_job, remove_job_dir
from amazoe.config import (
    CACHE_DIR,
    DEFAULT_FORMAT,
    FORMATS,
    TMPFILES_ENABLED,
    TMPFILES_EXPIRE_SECONDS,
    VALID_FORMAT_IDS,
    WEB_DIST_DIR,
)
from amazoe.health import get_system_health
from amazoe.preview import fetch_url_preview
from amazoe.worker import run_download_job

bp = Blueprint("amazoe", __name__)


def _is_supported_input_url(url: str) -> bool:
    low = url.lower()
    return low.startswith("http://") or low.startswith("https://") or low.startswith("spotify:")


@bp.route("/api/preview", methods=["POST", "OPTIONS"])
def api_preview():
    if request.method == "OPTIONS":
        return ("", 204)
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    if not url:
        return jsonify({"ok": False, "error": "Missing url"}), 400
    return jsonify(fetch_url_preview(url))


@bp.route("/api/health", methods=["GET", "OPTIONS"])
def api_health():
    health = get_system_health()
    return jsonify(
        {
            "status": "ok",
            "app": __app_name__,
            "version": __version__,
            "author": __author__,
            "formats": FORMATS,
            "temp_storage": {
                "enabled": TMPFILES_ENABLED,
                "provider": "tmpfiles.org" if TMPFILES_ENABLED else "server",
                "expire_minutes": TMPFILES_EXPIRE_SECONDS // 60,
            },
            **health,
        }
    )


@bp.route("/api/download", methods=["POST", "OPTIONS"])
def api_download():
    if request.method == "OPTIONS":
        return ("", 204)
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    fmt = (data.get("format") or DEFAULT_FORMAT).strip()

    if not url:
        return jsonify({"error": "Missing url"}), 400
    if not _is_supported_input_url(url):
        return jsonify({"error": "Unsupported URL scheme"}), 400
    if fmt not in VALID_FORMAT_IDS:
        fmt = DEFAULT_FORMAT

    job = create_job()
    job_id = job["job_id"]
    base_url = request.host_url.rstrip("/")

    threading.Thread(
        target=run_download_job,
        args=(job_id, url, fmt, base_url),
        daemon=True,
    ).start()

    return jsonify({"job_id": job_id, "status_url": f"{base_url}/api/status/{job_id}"})


@bp.route("/api/status/<job_id>", methods=["GET", "OPTIONS"])
def api_status(job_id: str):
    job = get_job(job_id)
    if not job:
        return jsonify({"error": "Job not found"}), 404
    return jsonify({**job, "health": get_system_health()})


@bp.route("/files/<path:filename>")
def serve_file(filename: str):
    resp = send_from_directory(str(CACHE_DIR), filename, as_attachment=True)
    job_id = filename.split("/", 1)[0]

    @resp.call_on_close
    def _cleanup() -> None:
        remove_job_dir(job_id)

    return resp


@bp.route("/", defaults={"path": ""})
@bp.route("/<path:path>")
def serve_spa(path: str):
    if path.startswith("api/") or path.startswith("files/"):
        return jsonify({"error": "Not found"}), 404

    if WEB_DIST_DIR.exists():
        candidate = (WEB_DIST_DIR / path).resolve()
        dist_root = WEB_DIST_DIR.resolve()
        if path and candidate.is_file() and dist_root in candidate.parents:
            return send_from_directory(str(dist_root), path)
        index_file = dist_root / "index.html"
        if index_file.is_file():
            return send_from_directory(str(dist_root), "index.html")

    return (
        jsonify(
            {
                "app": __app_name__,
                "status": "frontend_not_built",
                "message": "Run `cd web && pnpm install && pnpm build` to build the React UI.",
            }
        ),
        503,
    )
