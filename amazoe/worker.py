"""Background download worker — fast Amazon Music lossless engine with smart fallback."""

import gc
import html
import json
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

from amazoe.cache import (
    DOWNLOAD_LOCK,
    JOBS,
    JOBS_LOCK,
    append_log,
    cleanup_old_cache,
    get_job_queue_position,
    remove_job_dir,
    resolve_job_dir,
    set_cached_result,
    update_eta,
)
from amazoe.config import (
    AUDIO_EXTENSIONS,
    BASE_DIR,
    CACHE_DIR,
    ENGINE_TIMEOUT_SECONDS,
    PYTHON_BIN,
    TMPFILES_ENABLED,
    TMPFILES_EXPIRE_SECONDS,
    low_ram_env,
)
from amazoe.health import get_system_health
from amazoe.quality import evaluate_quality_match
from amazoe.uploader import upload_to_tmpfiles

_TRACK_NUM_PREFIX_RE = re.compile(r"^\s*(?:\d{1,2}\s*[-._)]\s*|\d{1,2}\s+)+")
_INVALID_FS_CHARS_RE = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


def _clean_text(value: Any) -> str:
    return html.unescape(str(value or "")).strip()


def clean_track_filename(raw_name: str, ext: str, fallback_title: str = "") -> str:
    """Return a clean track filename with no leading '01 -' / '01-' track numbers."""
    stem = _clean_text(Path(raw_name).stem)
    # Strip leading track numbers (e.g. "01 - Song", "01-Song", "1. Song", "01 Song")
    stem = _TRACK_NUM_PREFIX_RE.sub("", stem).strip()
    if not stem and fallback_title:
        stem = _TRACK_NUM_PREFIX_RE.sub("", _clean_text(fallback_title)).strip()
    if not stem:
        stem = "Track"

    stem = _INVALID_FS_CHARS_RE.sub(" ", stem)
    stem = re.sub(r"\s{2,}", " ", stem).strip(" .-")
    if len(stem) > 120:
        stem = stem[:120].rstrip(" .-")
    return f"{stem}{ext.lower()}"


def _rename_clean_file(path: Path, fallback_title: str = "") -> Path:
    """Rename the audio file on disk to drop track-number prefixes without touching tags."""
    clean_name = clean_track_filename(path.name, path.suffix, fallback_title=fallback_title)
    target = path.with_name(clean_name)
    if target == path:
        return path
    if target.exists():
        # Avoid clobbering another track in the same album download
        idx = 2
        stem = target.stem
        while target.exists():
            target = path.with_name(f"{stem} ({idx}){target.suffix}")
            idx += 1
    try:
        path.rename(target)
        return target
    except OSError:
        return path


def _set_job_fields(job: dict[str, Any], **fields: Any) -> None:
    with JOBS_LOCK:
        job.update(fields)


def run_amazon_engine(
    job: dict[str, Any],
    job_dir: Path,
    url: str,
    fmt: str,
    sources_override: list[str] | None = None,
) -> None:
    """Execute Antra JSON CLI tuned for fastest native resolution per platform."""
    cfg_path = job_dir / "_config.json"
    is_apple = "music.apple.com" in (url or "").lower()
    if sources_override is not None:
        sources = list(sources_override)
    else:
        # Native source first = zero wasted cross-platform lookup time!
        sources = ["apple"] if is_apple else ["amazon"]
    cfg = {
        "download_path": str(job_dir),
        "output_format": fmt,
        "soulseek_enabled": False,
        "sources_enabled": sources,
    }
    cfg_path.write_text(json.dumps(cfg), encoding="utf-8")

    cmd = [PYTHON_BIN, "-m", "antra.json_cli", "--config", str(cfg_path), url]
    proc = subprocess.Popen(
        cmd,
        cwd=str(BASE_DIR),
        env=low_ram_env(),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    timed_out = threading.Event()

    def _kill_on_timeout() -> None:
        if proc.poll() is None:
            timed_out.set()
            try:
                proc.kill()
            except OSError:
                pass

    watchdog = threading.Timer(ENGINE_TIMEOUT_SECONDS, _kill_on_timeout)
    watchdog.daemon = True
    watchdog.start()

    try:
        if proc.stdout is not None:
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line:
                    continue
                _handle_engine_line(job, line)
        proc.wait()
        if timed_out.is_set():
            append_log(
                job,
                f"[Warning] Amazon Music request timed out after {ENGINE_TIMEOUT_SECONDS}s.",
            )
    finally:
        watchdog.cancel()
        cfg_path.unlink(missing_ok=True)


def _handle_engine_line(job: dict[str, Any], line: str) -> None:
    try:
        event = json.loads(line)
    except json.JSONDecodeError:
        append_log(job, _clean_text(line))
        return

    event_type = event.get("type")
    if event_type == "log":
        msg = _clean_text(event.get("message", ""))
        if not msg:
            return
        append_log(job, msg)
        if "[Resolver]" in msg:
            _set_job_fields(job, stage="Matching track on Amazon Music...")
            update_eta(job, max(job["progress"], 35))
        elif "[Downloading]" in msg:
            _set_job_fields(job, stage="Downloading from Amazon Music...")
            update_eta(job, max(job["progress"], 65))
    elif event_type == "playlist_loaded":
        title = _clean_text(event.get("title", ""))
        artist = _clean_text(event.get("artists_string", ""))
        artwork_url = (event.get("artwork_url") or "").strip()
        updates: dict[str, Any] = {"stage": f"Loaded: {title or 'Track'}"}
        if title and title.lower() != "unknown album":
            updates["title"] = title
        if artist:
            updates["artist"] = artist
        if artwork_url:
            updates["artwork_url"] = artwork_url
        _set_job_fields(job, **updates)
        update_eta(job, 22)
        append_log(job, f"[Loaded] {title} — {artist}")
    elif event_type == "event":
        name = event.get("name")
        payload = event.get("payload") or {}
        if name == "track_started":
            t_title = _clean_text(payload.get("track", ""))
            t_artist = _clean_text(payload.get("artist", ""))
            updates = {"stage": "Checking Amazon Music quality..."}
            if t_title:
                updates["title"] = t_title
            if t_artist:
                updates["artist"] = t_artist
            _set_job_fields(job, **updates)
            update_eta(job, max(job["progress"], 30))
        elif name == "track_resolved":
            _set_job_fields(job, source="Amazon Music", stage="Preparing Amazon stream...")
            update_eta(job, max(job["progress"], 52))
            append_log(job, f"[Resolved] {_clean_text(payload.get('message', 'Amazon Music'))}")
        elif name == "track_download_attempt":
            _set_job_fields(job, source="Amazon Music", stage="Downloading lossless audio...")
            update_eta(job, max(job["progress"], 64))
        elif name == "notice":
            notice_msg = _clean_text(payload.get("message", ""))
            if notice_msg:
                append_log(job, f"[Notice] {notice_msg}")
        elif name == "track_completed":
            updates = {
                "quality_label": _clean_text(payload.get("quality_label", "")),
                "source": "Amazon Music",
                "stage": "Finalizing metadata & artwork...",
            }
            track_data = payload.get("track_data") or {}
            if track_data.get("artwork_url"):
                updates["artwork_url"] = track_data["artwork_url"]
            _set_job_fields(job, **updates)
            update_eta(job, 90)
            append_log(
                job,
                f"[Complete] {_clean_text(payload.get('track', ''))} ({updates['quality_label']})",
            )
        elif name == "track_failed":
            append_log(
                job,
                f"[Failed] {_clean_text(payload.get('track', ''))}: {_clean_text(payload.get('error', ''))}",
            )
    elif event_type == "error":
        append_log(job, f"[Error] {_clean_text(event.get('message', ''))}")


def _collect_audio_files(job_dir: Path) -> list[Path]:
    return [
        path
        for path in sorted(job_dir.rglob("*"))
        if path.is_file() and path.suffix.lower() in AUDIO_EXTENSIONS
    ]


def _publish_files(
    job: dict[str, Any],
    files: list[Path],
    base_url: str,
    requested_fmt: str,
) -> tuple[list[dict[str, Any]], bool, dict[str, Any]]:
    """Rename tracks cleanly (no '01-' prefix), probe quality, and upload to tmpfiles.org."""
    entries: list[dict[str, Any]] = []
    all_offloaded = True
    engine_label = str(job.get("quality_label") or "")
    fallback_title = str(job.get("title") or "") if len(files) == 1 else ""

    cleaned_files = [_rename_clean_file(p, fallback_title=fallback_title) for p in files]

    primary_quality = evaluate_quality_match(
        requested_fmt=requested_fmt,
        engine_label=engine_label,
        file_path=cleaned_files[0] if cleaned_files else None,
        is_fallback=False,
    )
    if primary_quality["quality_mismatch"]:
        append_log(job, f"[Quality] {primary_quality['quality_note']}")

    if TMPFILES_ENABLED:
        _set_job_fields(job, stage="Creating temporary download link...", progress=95, eta="00:03")
        append_log(job, "[Upload] Sending clean audio to tmpfiles.org...")

    for path in cleaned_files:
        size_mb = round(path.stat().st_size / (1024 * 1024), 2)
        display_name = path.name
        rel = path.relative_to(CACHE_DIR).as_posix()
        local_direct = f"/files/{rel}"
        local_full = f"{base_url.rstrip('/')}{local_direct}"

        q_info = evaluate_quality_match(
            requested_fmt=requested_fmt,
            engine_label=engine_label,
            file_path=path,
            is_fallback=False,
        )

        if TMPFILES_ENABLED:
            try:
                uploaded = upload_to_tmpfiles(path, expire_sec=TMPFILES_EXPIRE_SECONDS)
                entries.append(
                    {
                        "name": display_name,
                        "size_mb": size_mb,
                        "storage": "tmpfiles",
                        "page_url": uploaded["page_url"],
                        "direct_url": uploaded["direct_url"],
                        "full_url": uploaded["full_url"],
                        "expires_in_sec": uploaded["expires_in_sec"],
                        "quality_label": q_info["actual_quality"],
                        "requested_label": q_info["requested_label"],
                        "quality_mismatch": q_info["quality_mismatch"],
                        "quality_note": q_info["quality_note"],
                        "is_fallback": q_info["is_fallback"],
                    }
                )
                append_log(
                    job,
                    f"[Upload] {display_name} ready on tmpfiles.org ({size_mb} MB, {uploaded['expires_in_sec'] // 60}m link).",
                )
                continue
            except Exception as exc:
                append_log(
                    job,
                    f"[Upload] tmpfiles.org unavailable ({exc}); using direct server link.",
                )

        all_offloaded = False
        entries.append(
            {
                "name": display_name,
                "size_mb": size_mb,
                "storage": "server",
                "page_url": local_full,
                "direct_url": local_direct,
                "full_url": local_full,
                "expires_in_sec": 600,
                "quality_label": q_info["actual_quality"],
                "requested_label": q_info["requested_label"],
                "quality_mismatch": q_info["quality_mismatch"],
                "quality_note": q_info["quality_note"],
                "is_fallback": q_info["is_fallback"],
            }
        )

    return entries, all_offloaded, primary_quality


def _quality_fallback_chain(requested_fmt: str) -> list[str]:
    """Step down gracefully from highest requested quality to lowest available on Amazon."""
    fmt = (requested_fmt or "lossless-16").lower()
    if fmt == "lossless-24":
        return ["lossless-24", "lossless-16", "source"]
    if fmt == "alac-24":
        return ["alac-24", "alac-16", "lossless-16", "source"]
    if fmt in ("lossless-16", "alac-16"):
        return [fmt, "source"]
    if fmt in ("mp3", "aac"):
        return [fmt, "source"]
    return ["source"]


def run_download_job(job_id: str, url: str, fmt: str, base_url: str) -> None:
    """Serialized worker executing a single Amazon Music download with quality fallback."""
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if job is None:
        return

    job_dir = resolve_job_dir(job_id)

    # Check if another user's download is already running and show queue position immediately
    acquired_immediately = DOWNLOAD_LOCK.acquire(blocking=False)
    if not acquired_immediately:
        pos = get_job_queue_position(job_id)
        _set_job_fields(
            job,
            in_queue=True,
            progress=4,
            eta="--",
            stage=f"Waiting in queue (#{pos or 1})...",
        )
        append_log(
            job,
            f"[Queue] Another download is running. Position #{pos or 1} — starting automatically next.",
        )
        DOWNLOAD_LOCK.acquire()

    _set_job_fields(job, in_queue=False)
    try:
        cleanup_old_cache()
        job_dir.mkdir(parents=True, exist_ok=True)
        try:
            files: list[Path] = []
            fmt_chain = _quality_fallback_chain(fmt)
            is_apple = "music.apple.com" in (url or "").lower()
            primary_label = "Apple Music" if is_apple else "Amazon Music"

            for idx, attempt_fmt in enumerate(fmt_chain):
                if idx == 0:
                    _set_job_fields(job, stage=f"Fetching from {primary_label}...")
                    update_eta(job, 12)
                    append_log(job, f"Fetching {primary_label} ({attempt_fmt})...")
                else:
                    _set_job_fields(
                        job,
                        stage=f"Trying next available quality ({attempt_fmt})...",
                    )
                    update_eta(job, max(job["progress"], 38))
                    append_log(
                        job,
                        f"[Quality] {fmt_chain[idx - 1]} not available — trying {attempt_fmt}...",
                    )
                run_amazon_engine(job, job_dir, url, attempt_fmt)
                files = _collect_audio_files(job_dir)
                if files:
                    break

            # If native Apple lookup missed, try Amazon as fast backup
            if not files and is_apple:
                _set_job_fields(job, stage="Trying Amazon Music backup...")
                update_eta(job, max(job["progress"], 48))
                append_log(job, "[Fallback] Trying Amazon Music lossless mirror...")
                run_amazon_engine(job, job_dir, url, "source", sources_override=["amazon"])
                files = _collect_audio_files(job_dir)

            if files:
                file_entries, all_offloaded, q_summary = _publish_files(
                    job,
                    files,
                    base_url,
                    requested_fmt=fmt,
                )
                if all_offloaded:
                    remove_job_dir(job_id, drop_job_record=False)
                    append_log(
                        job,
                        "[Cleanup] Local server temp file deleted (0 MB kept on server).",
                    )
                expires_in = (
                    int(file_entries[0].get("expires_in_sec") or TMPFILES_EXPIRE_SECONDS)
                    if all_offloaded
                    else 600
                )
                expires_at = time.time() + expires_in
                if all_offloaded:
                    set_cached_result(
                        url,
                        fmt,
                        {
                            "title": job.get("title", ""),
                            "artist": job.get("artist", ""),
                            "artwork_url": job.get("artwork_url", ""),
                            "source": job.get("source", "Amazon Music"),
                            "files": file_entries,
                            "quality_label": q_summary["actual_quality"],
                            "requested_label": q_summary["requested_label"],
                            "quality_mismatch": q_summary["quality_mismatch"],
                            "quality_note": q_summary["quality_note"],
                            "storage_mode": "tmpfiles",
                        },
                        ttl_sec=expires_in,
                    )
                _set_job_fields(
                    job,
                    files=file_entries,
                    storage_mode="tmpfiles" if all_offloaded else "server",
                    quality_label=q_summary["actual_quality"],
                    requested_label=q_summary["requested_label"],
                    quality_mismatch=q_summary["quality_mismatch"],
                    quality_note=q_summary["quality_note"],
                    expires_at=expires_at,
                    progress=100,
                    eta="00:00",
                    stage="Done",
                    status="done",
                    in_queue=False,
                )
                append_log(job, "Done! Ready to download.")
            else:
                health = get_system_health()
                _set_job_fields(job, status="error", in_queue=False, stage="Failed", eta="--")
                append_log(
                    job,
                    f"Failed: Track unavailable on Amazon Music. "
                    f"(RAM: {health['ram_used_mb']}/{health['ram_total_mb']} MB, "
                    f"CPU: {health['cpu_percent']}%)",
                )
                shutil.rmtree(job_dir, ignore_errors=True)
        except Exception as exc:
            health = get_system_health()
            _set_job_fields(job, status="error", in_queue=False, stage="Failed", eta="--")
            append_log(
                job,
                f"Error: {exc} "
                f"(RAM: {health['ram_used_mb']}/{health['ram_total_mb']} MB)",
            )
            shutil.rmtree(job_dir, ignore_errors=True)
        finally:
            gc.collect()
    finally:
        DOWNLOAD_LOCK.release()
