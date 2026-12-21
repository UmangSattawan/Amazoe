"""In-memory job state, bounded log buffers, ETA estimator, and cache cleanup."""

import gc
import shutil
import threading
import time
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


def create_job() -> dict[str, Any]:
    """Allocate and register a fresh queued download job."""
    job_id = uuid.uuid4().hex[:8]
    job: dict[str, Any] = {
        "job_id": job_id,
        "status": "running",
        "progress": 5,
        "eta": "--",
        "stage": "Queued...",
        "title": "",
        "artist": "",
        "artwork_url": "",
        "quality_label": "",
        "source": "",
        "logs": "",
        "files": [],
        "storage_mode": "",
        "started_at": time.time(),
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
    """Safely remove a job's cache directory (strictly confined inside CACHE_DIR).

    Keeps the in-memory status record by default so late status polls don't
    falsely return 404 right after a file finishes downloading.
    """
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
