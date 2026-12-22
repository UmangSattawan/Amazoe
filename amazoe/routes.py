"""Flask HTTP routes for Amazoe (Amazon Music Lossless Studio)."""

import mimetypes
import re
import threading
import urllib.parse

import requests
from flask import Blueprint, Response, jsonify, request, send_from_directory, stream_with_context

from amazoe import __app_name__, __author__, __version__
from amazoe.cache import (
    create_job,
    get_cached_result,
    get_job,
    get_job_queue_position,
    get_queue_stats,
    remove_job_dir,
)
from amazoe.config import (
    CACHE_DIR,
    DEFAULT_FORMAT,
    FORMATS,
    TMPFILES_ENABLED,
    TMPFILES_EXPIRE_SECONDS,
    VALID_FORMAT_IDS,
    WEB_DIST_DIR,
    is_amazon_music_url,
)
from amazoe.health import get_system_health
from amazoe.preview import fetch_url_preview
from amazoe.probe import probe_amazon_formats
from amazoe.search import search_amazon_music_page
from amazoe.uploader import extract_tmpfiles_download_url
from amazoe.worker import run_download_job

bp = Blueprint("amazoe", __name__)


@bp.route("/api/formats", methods=["GET", "POST", "OPTIONS"])
def api_formats():
    if request.method == "OPTIONS":
        return ("", 204)
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        url = (data.get("url") or "").strip()
    else:
        url = (request.args.get("url") or "").strip()
    if not url or not is_amazon_music_url(url):
        return jsonify({"ok": False, "error": "Provide a valid Amazon Music URL."}), 400
    return jsonify(probe_amazon_formats(url))


@bp.route("/api/search", methods=["GET", "OPTIONS"])
def api_search():
    if request.method == "OPTIONS":
        return ("", 204)
    query = (request.args.get("q") or "").strip()
    if len(query) < 2:
        return jsonify({"ok": False, "error": "Enter at least 2 characters to search.", "results": [], "has_more": False}), 400
    try:
        page = max(1, min(6, int(request.args.get("page") or 1)))
    except ValueError:
        page = 1
    try:
        limit = max(1, min(20, int(request.args.get("limit") or 14)))
    except ValueError:
        limit = 14
    try:
        data = search_amazon_music_page(query, page=page, limit=limit)
        return jsonify(
            {
                "ok": True,
                "query": query,
                "page": data["page"],
                "has_more": data["has_more"],
                "results": data["results"],
            }
        )
    except Exception:
        return jsonify({"ok": False, "error": "Search temporarily unavailable.", "results": [], "has_more": False}), 502


@bp.route("/api/preview", methods=["POST", "OPTIONS"])
def api_preview():
    if request.method == "OPTIONS":
        return ("", 204)
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    if not url:
        return jsonify({"ok": False, "error": "Missing url"}), 400
    if not is_amazon_music_url(url):
        return (
            jsonify(
                {
                    "ok": False,
                    "platform": "Amazon Music",
                    "error": "Amazoe supports Amazon Music links only.",
                }
            ),
            400,
        )
    return jsonify(fetch_url_preview(url))


@bp.route("/api/health", methods=["GET", "OPTIONS"])
def api_health():
    health = get_system_health()
    return jsonify(
        {
            "status": "ok",
            "app": __app_name__,
            "platform": "Amazon Music",
            "version": __version__,
            "author": __author__,
            "formats": FORMATS,
            "temp_storage": {
                "enabled": TMPFILES_ENABLED,
                "provider": "tmpfiles.org" if TMPFILES_ENABLED else "server",
                "expire_minutes": TMPFILES_EXPIRE_SECONDS // 60,
            },
            "queue": get_queue_stats(),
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
        return jsonify({"error": "Please paste an Amazon Music link."}), 400
    if not is_amazon_music_url(url):
        return (
            jsonify(
                {
                    "error": "Amazoe supports Amazon Music links only (music.amazon.*)."
                }
            ),
            400,
        )
    if fmt not in VALID_FORMAT_IDS:
        fmt = DEFAULT_FORMAT

    # Instant cache hit (0 MB disk, 0 CPU, serves active 48h tmpfiles link immediately)
    cached = get_cached_result(url, fmt)
    if cached:
        job = create_job()
        job.update(
            {
                "status": "done",
                "progress": 100,
                "eta": "00:00",
                "stage": "Ready (cached)",
                "title": cached.get("title", ""),
                "artist": cached.get("artist", ""),
                "artwork_url": cached.get("artwork_url", ""),
                "source": cached.get("source", "Amazon Music"),
                "files": cached.get("files", []),
                "quality_label": cached.get("quality_label", ""),
                "requested_label": cached.get("requested_label", ""),
                "quality_mismatch": cached.get("quality_mismatch", False),
                "quality_note": cached.get("quality_note", ""),
                "storage_mode": cached.get("storage_mode", "tmpfiles"),
                "expires_at": cached.get("expires_at"),
                "cache_hit": True,
                "logs": "[Cache] Instant hit — returning active temporary link (zero server load).\n",
            }
        )
        base_url = request.host_url.rstrip("/")
        return jsonify(
            {
                "job_id": job["job_id"],
                "cache_hit": True,
                "status_url": f"{base_url}/api/status/{job['job_id']}",
            }
        )

    job = create_job()
    job_id = job["job_id"]
    base_url = request.host_url.rstrip("/")

    threading.Thread(
        target=run_download_job,
        args=(job_id, url, fmt, base_url),
        daemon=True,
    ).start()

    return jsonify(
        {
            "job_id": job_id,
            "queue": get_queue_stats(),
            "queue_position": get_job_queue_position(job_id),
            "status_url": f"{base_url}/api/status/{job_id}",
        }
    )


@bp.route("/api/status/<job_id>", methods=["GET", "OPTIONS"])
def api_status(job_id: str):
    job = get_job(job_id)
    if not job:
        return jsonify({"error": "Job not found"}), 404
    queue_pos = get_job_queue_position(job_id) if job.get("in_queue") else 0
    if queue_pos > 0:
        job["stage"] = f"Waiting in queue (#{queue_pos})..."
    return jsonify(
        {
            **job,
            "queue_position": queue_pos,
            "queue": get_queue_stats(),
            "health": get_system_health(),
        }
    )


@bp.route("/api/save", methods=["GET"])
def api_save():
    """Zero-disk streaming proxy that resolves fresh tmpfiles.org tokens & preserves exact filenames."""
    src_url = (request.args.get("url") or "").strip()
    raw_name = (request.args.get("name") or "track.flac").strip()

    parsed = urllib.parse.urlparse(src_url)
    if (
        parsed.scheme != "https"
        or parsed.netloc.lower() != "tmpfiles.org"
        or not parsed.path.strip("/")
    ):
        return jsonify({"error": "Invalid download source"}), 400

    # Sanitize header filename while preserving spaces, case, and parentheses
    safe_name = re.sub(r'[\\/:*?"<>|\r\n\x00-\x1f]', " ", raw_name)
    safe_name = re.sub(r"\s{2,}", " ", safe_name).strip(" .") or "track.flac"
    ascii_name = safe_name.encode("ascii", "ignore").decode("ascii").strip() or "track.flac"
    utf8_name = urllib.parse.quote(safe_name, safe="")

    session = requests.Session()
    req_headers = {"User-Agent": "Mozilla/5.0"}
    upstream = None

    try:
        current_url = src_url
        for _ in range(3):
            upstream = session.get(
                current_url,
                stream=True,
                timeout=(15, 180),
                headers=req_headers,
                allow_redirects=True,
            )
            upstream.raise_for_status()
            ctype = (upstream.headers.get("Content-Type") or "").lower()

            # tmpfiles.org returns an HTML page when given a page URL OR an expired /dl/ token.
            # Extract the fresh signed download URL and re-request using the same session cookies.
            if "text/html" in ctype:
                page_html = upstream.text
                upstream.close()
                upstream = None
                next_url = extract_tmpfiles_download_url(page_html)
                if not next_url or next_url == current_url:
                    return (
                        jsonify({"error": "Temporary file link expired or unavailable."}),
                        410,
                    )
                req_headers["Referer"] = current_url
                current_url = next_url
                continue
            break

        if upstream is None:
            return jsonify({"error": "Could not resolve direct audio stream."}), 502
    except Exception:
        if upstream is not None:
            upstream.close()
        session.close()
        return jsonify({"error": "Could not fetch temporary file."}), 502

    guessed_mime = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    upstream_ctype = (upstream.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    final_ctype = (
        upstream_ctype
        if upstream_ctype and upstream_ctype not in ("text/html", "application/octet-stream")
        else guessed_mime
    )

    headers = {
        "Content-Type": final_ctype,
        "Content-Disposition": f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{utf8_name}',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    }
    content_len = upstream.headers.get("Content-Length")
    if content_len:
        headers["Content-Length"] = content_len

    def _generate():
        try:
            for chunk in upstream.iter_content(chunk_size=65536):
                if chunk:
                    yield chunk
        finally:
            upstream.close()
            session.close()

    return Response(stream_with_context(_generate()), headers=headers)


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
