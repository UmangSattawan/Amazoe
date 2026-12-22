"""In-memory job state, ASIN-normalized 48h link cache, bounded logs, and cleanup."""

import gc
import re
import shutil
import threading
import time
import urllib.parse
import uuid
from pathlib import Path
from typing import Any

from amazoe.config import (
    CACHE_DIR,
    CACHE_MAX_AGE_SECONDS,
    MAX_LOG_CHARS,
    MAX_TRACKED_JOBS,
)

JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()
DOWNLOAD_LOCK = threading.Semaphore(1)  # 1 active job protects low-RAM environments

# Lightweight metadata-only cache of active tmpfiles.org links (0 bytes on disk)
LINK_CACHE: dict[str, dict[str, Any]] = {}
LINK_CACHE_LOCK = threading.Lock()
MAX_CACHED_LINKS = 250
MAX_JOB_RUNTIME_SEC = 180.0

_ASIN_PATH_RE = re.compile(r"/(?:tracks|albums)/(B[0-9A-Z]{9})", re.I)
_APPLE_ID_RE = re.compile(r"/(\d{6,})(?:$|[/?])")


def _extract_track_identity(url: str) -> str:
    """Normalize Amazon Music (ASIN) & Apple Music (track ID) URLs for shared caching."""
    raw = (url or "").strip()
    if not raw:
        return ""
    parsed = urllib.parse.urlparse(raw)
    host = parsed.netloc.lower()
    qs = urllib.parse.parse_qs(parsed.query)
    if "music.apple.com" in host:
        i_param = (qs.get("i") or [""])[0].strip()
        if i_param.isdigit():
            return f"apple:{i_param}"
        m_apple = _APPLE_ID_RE.search(parsed.path)
        if m_apple:
            return f"apple:{m_apple.group(1)}"
    track_asin = (qs.get("trackAsin") or [""])[0].strip().upper()
    if re.fullmatch(r"B[0-9A-Z]{9}", track_asin):
        return f"asin:{track_asin}"
    m = _ASIN_PATH_RE.search(parsed.path)
    if m:
        return f"asin:{m.group(1).upper()}"
    return raw.split("?", 1)[0].rstrip("/").lower()


def _cache_key(url: str, fmt: str) -> str:
    ident = _extract_track_identity(url)
    return f"{ident}|{(fmt or '').strip().lower()}"


def get_cached_result(url: str, fmt: str) -> dict[str, Any] | None:
    """Return a fresh cached tmpfiles.org result for (url, fmt), or None if expired."""
    key = _cache_key(url, fmt)
    now = time.time()
    with LINK_CACHE_LOCK:
        entry = LINK_CACHE.get(key)
        if not entry:
            return None
        if entry.get("expires_at", 0) <= now + 60:
            LINK_CACHE.pop(key, None)
            return None
        return dict(entry)


def get_cached_formats(url: str) -> dict[str, float]:
    """Return {fmt_id: expires_at} for every active cached format matching this track."""
    ident = _extract_track_identity(url)
    if not ident:
        return {}
    prefix = f"{ident}|"
    now = time.time()
    found: dict[str, float] = {}
    with LINK_CACHE_LOCK:
        expired_keys: list[str] = []
        for k, v in LINK_CACHE.items():
            exp = v.get("expires_at", 0)
            if exp <= now + 60:
                expired_keys.append(k)
                continue
            if k.startswith(prefix):
                fmt_id = k[len(prefix):]
                if fmt_id:
                    found[fmt_id] = exp
        for k in expired_keys:
            LINK_CACHE.pop(k, None)
    return found


def set_cached_result(
    url: str,
    fmt: str,
    payload: dict[str, Any],
    ttl_sec: int,
) -> None:
    """Cache a completed tmpfiles.org download metadata record until expiry."""
    if not payload.get("files") or ttl_sec <= 60:
        return
    key = _cache_key(url, fmt)
    now = time.time()
    record = {
        **payload,
        "cached_at": now,
        "expires_at": now + ttl_sec,
    }
    with LINK_CACHE_LOCK:
        expired = [k for k, v in LINK_CACHE.items() if v.get("expires_at", 0) <= now]
        for k in expired:
            LINK_CACHE.pop(k, None)
        while len(LINK_CACHE) >= MAX_CACHED_LINKS:
            oldest = next(iter(LINK_CACHE))
            LINK_CACHE.pop(oldest, None)
        LINK_CACHE[key] = record


def _expire_stale_jobs_locked(now: float) -> None:
    """Mark orphaned/stuck running jobs as error so the queue count never freezes."""
    for j in JOBS.values():
        if j.get("status") == "running" and (now - j.get("started_at", now)) > MAX_JOB_RUNTIME_SEC:
            j["status"] = "error"
            j["in_queue"] = False
            j["stage"] = "Timed out"


def get_queue_stats() -> dict[str, int]:
    """Return live count of currently active and queued download jobs."""
    now = time.time()
    with JOBS_LOCK:
        _expire_stale_jobs_locked(now)
        running = sum(1 for j in JOBS.values() if j.get("status") == "running")
        queued = sum(
            1
            for j in JOBS.values()
            if j.get("status") == "running" and j.get("in_queue")
        )
    active = max(0, running - queued)
    return {
        "active": active,
        "queued": queued,
        "total": running,
    }


def get_job_queue_position(job_id: str) -> int:
    """Return 1-based queue position for a waiting job, or 0 if active/done."""
    now = time.time()
    with JOBS_LOCK:
        _expire_stale_jobs_locked(now)
        waiting = [
            j
            for j in JOBS.values()
            if j.get("status") == "running" and j.get("in_queue")
        ]
        waiting.sort(key=lambda item: item.get("started_at", 0.0))
        for idx, item in enumerate(waiting, start=1):
            if item.get("job_id") == job_id:
                return idx
    return 0


def create_job() -> dict[str, Any]:
    """Allocate and register a fresh queued download job."""
    job_id = uuid.uuid4().hex[:8]
    job: dict[str, Any] = {
        "job_id": job_id,
        "status": "running",
        "in_queue": True,
        "progress": 5,
        "eta": "--",
        "stage": "Queued...",
        "title": "",
        "artist": "",
        "artwork_url": "",
        "quality_label": "",
        "requested_label": "",
        "quality_mismatch": False,
        "quality_note": "",
        "source": "",
        "logs": "",
        "files": [],
        "storage_mode": "",
        "cache_hit": False,
        "started_at": time.time(),
        "expires_at": None,
    }
    with JOBS_LOCK:
        JOBS[job_id] = job
    return job


def get_job(job_id: str) -> dict[str, Any] | None:
    """Return a shallow snapshot of a job dict, or None if not found."""
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        return dict(job) if job is not None else None


def remove_job_dir(job_id: str, drop_job_record: bool = False) -> None:
    """Safely remove a job's cache directory (strictly confined inside CACHE_DIR)."""
    if not job_id or "/" in job_id or "\\" in job_id or ".." in job_id:
        return
    try:
        cache_root = CACHE_DIR.resolve()
        target = (cache_root / job_id).resolve()
        if target.parent == cache_root and target.exists() and target.is_dir():
            shutil.rmtree(target, ignore_errors=True)
    except Exception:
        pass
    if drop_job_record:
        with JOBS_LOCK:
            JOBS.pop(job_id, None)
    gc.collect()


def cleanup_old_cache(max_age_sec: int = CACHE_MAX_AGE_SECONDS) -> None:
    """Delete expired temp job folders and prune older tracked job entries."""
    now = time.time()
    for path in CACHE_DIR.iterdir():
        try:
            if path.is_dir() and (now - path.stat().st_mtime) > max_age_sec:
                shutil.rmtree(path, ignore_errors=True)
        except Exception:
            pass

    with JOBS_LOCK:
        if len(JOBS) > MAX_TRACKED_JOBS:
            for old_id in list(JOBS.keys())[:-MAX_TRACKED_JOBS]:
                JOBS.pop(old_id, None)


def append_log(job: dict[str, Any], line: str) -> None:
    """Append a line to the bounded job log buffer."""
    with JOBS_LOCK:
        job["logs"] = (job["logs"] + line + "\n")[-MAX_LOG_CHARS:]


def update_eta(job: dict[str, Any], pct: float) -> None:
    """Update job progress percentage and estimated remaining time."""
    clamped = max(0.0, min(99.0, float(pct)))
    with JOBS_LOCK:
        job["progress"] = round(clamped, 1)
        elapsed = max(0.5, time.time() - job.get("started_at", time.time()))
        if clamped >= 5:
            remaining = int((elapsed / clamped) * (100.0 - clamped))
            mins, secs = divmod(max(1, remaining), 60)
            job["eta"] = f"{mins:02d}:{secs:02d}"


def resolve_job_dir(job_id: str) -> Path:
    """Return the working directory path for a specific download job."""
    return CACHE_DIR / job_id
