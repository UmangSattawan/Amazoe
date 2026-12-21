"""Background download worker orchestrating the Antra engine and yt-dlp fallback."""

import gc
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

from amazoe.cache import (
    DOWNLOAD_LOCK,
    JOBS,
    JOBS_LOCK,
    append_log,
    cleanup_old_cache,
    resolve_job_dir,
    update_eta,
)
from amazoe.config import (
    AUDIO_EXTENSIONS,
    BASE_DIR,
    CACHE_DIR,
    ETA_RE,
    PCT_RE,
    PYTHON_BIN,
    SUPPORTED_DOMAINS,
    low_ram_env,
)
from amazoe.health import get_system_health


def _set_job_fields(job: dict[str, Any], **fields: Any) -> None:
    with JOBS_LOCK:
        job.update(fields)


def run_antra_engine(job: dict[str, Any], job_dir: Path, url: str, fmt: str) -> None:
    """Execute the bundled Antra JSON CLI for supported streaming platforms."""
    cfg_path = job_dir / "_config.json"
    cfg = {
        "download_path": str(job_dir),
        "output_format": fmt,
        "soulseek_enabled": False,
        "sources_enabled": [],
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
    try:
        if proc.stdout is not None:
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line:
                    continue
                _handle_engine_line(job, line)
        proc.wait()
    finally:
        cfg_path.unlink(missing_ok=True)


def _handle_engine_line(job: dict[str, Any], line: str) -> None:
    try:
        event = json.loads(line)
    except json.JSONDecodeError:
        append_log(job, line)
        return

    event_type = event.get("type")
    if event_type == "log":
        msg = event.get("message", "")
        if not msg:
            return
        append_log(job, msg)
        if "[Resolver]" in msg:
            _set_job_fields(job, stage="Searching lossless sources...")
            update_eta(job, max(job["progress"], 35))
        elif "[Downloading]" in msg:
            _set_job_fields(job, stage="Downloading audio...")
            update_eta(job, max(job["progress"], 65))
    elif event_type == "playlist_loaded":
        title = event.get("title", "")
        artist = event.get("artists_string", "")
        artwork_url = event.get("artwork_url", "")
        _set_job_fields(
            job,
            title=title,
            artist=artist,
            artwork_url=artwork_url,
            stage=f"Loaded: {title}",
        )
        update_eta(job, 22)
        append_log(job, f"[Loaded] {title} — {artist}")
    elif event_type == "event":
        name = event.get("name")
        payload = event.get("payload") or {}
        if name == "track_completed":
            updates: dict[str, Any] = {
                "quality_label": payload.get("quality_label", ""),
                "source": payload.get("source", ""),
                "stage": "Tagging & finalizing...",
            }
            track_data = payload.get("track_data") or {}
            if track_data.get("artwork_url"):
                updates["artwork_url"] = track_data["artwork_url"]
            _set_job_fields(job, **updates)
            update_eta(job, 95)
            append_log(
                job,
                f"[Complete] {payload.get('track', '')} ({updates['quality_label']})",
            )
        elif name == "track_failed":
            append_log(
                job,
                f"[Failed] {payload.get('track', '')}: {payload.get('error', '')}",
            )
    elif event_type == "error":
        append_log(job, f"[Error] {event.get('message', '')}")


def run_ytdlp_fallback(job: dict[str, Any], job_dir: Path, url: str, fmt: str) -> None:
    """Download audio via yt-dlp when a URL is outside Antra's supported domains."""
    yt_fmt = (
        "flac"
        if fmt in ("lossless-24", "lossless-16", "alac-24", "alac-16", "source")
        else fmt
    )
    _set_job_fields(job, stage=f"Downloading ({yt_fmt.upper()})...")
    update_eta(job, 15)
    append_log(job, f"[Fallback] Downloading audio ({yt_fmt})...")

    cmd = [
        PYTHON_BIN,
        "-m",
        "yt_dlp",
        "--newline",
        "-x",
        "--audio-format",
        yt_fmt,
        "--audio-quality",
        "0",
        "--embed-thumbnail",
        "--add-metadata",
        "-o",
        str(job_dir / "%(title)s.%(ext)s"),
        url,
    ]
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
    if proc.stdout is not None:
        for line in proc.stdout:
            clean = line.strip()
            if not clean:
                continue
            pct_match = PCT_RE.search(clean)
            if pct_match and "[download]" in clean:
                val = float(pct_match.group(1))
                progress = min(90, max(15, int(15 + val * 0.75)))
                eta_match = ETA_RE.search(clean)
                if eta_match:
                    _set_job_fields(job, progress=progress, eta=eta_match.group(1))
                else:
                    update_eta(job, progress)
            elif "[ExtractAudio]" in clean or "[EmbedThumbnail]" in clean:
                _set_job_fields(
                    job,
                    stage="Converting & embedding art...",
                    progress=95,
                    eta="00:03",
                )
            append_log(job, clean)
    proc.wait()


def _collect_audio_files(job_dir: Path) -> list[Path]:
    return [
        path
        for path in job_dir.rglob("*")
        if path.is_file() and path.suffix.lower() in AUDIO_EXTENSIONS
    ]


def run_download_job(job_id: str, url: str, fmt: str, base_url: str) -> None:
    """Serialized worker executing a single download job end-to-end."""
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if job is None:
        return

    job_dir = resolve_job_dir(job_id)
    with DOWNLOAD_LOCK:
        cleanup_old_cache()
        job_dir.mkdir(parents=True, exist_ok=True)
        try:
            use_engine = any(domain in url.lower() for domain in SUPPORTED_DOMAINS)
            if use_engine:
                _set_job_fields(job, stage="Resolving link...")
                update_eta(job, 10)
                append_log(job, f"Fetching ({fmt})...")
                run_antra_engine(job, job_dir, url, fmt)

            files = _collect_audio_files(job_dir)
            if not files and not use_engine:
                run_ytdlp_fallback(job, job_dir, url, fmt)
                files = _collect_audio_files(job_dir)

            if files:
                file_entries = [
                    {
                        "name": path.name,
                        "size_mb": round(path.stat().st_size / (1024 * 1024), 2),
                        "direct_url": f"/files/{path.relative_to(CACHE_DIR).as_posix()}",
                        "full_url": f"{base_url.rstrip('/')}/files/{path.relative_to(CACHE_DIR).as_posix()}",
                    }
                    for path in files
                ]
                _set_job_fields(
                    job,
                    files=file_entries,
                    progress=100,
                    eta="00:00",
                    stage="Done",
                    status="done",
                )
                append_log(job, "Done! Ready to download.")
            else:
                health = get_system_health()
                _set_job_fields(job, status="error", stage="Failed", eta="--")
                append_log(
                    job,
                    f"Failed: No audio produced. "
                    f"(RAM: {health['ram_used_mb']}/{health['ram_total_mb']} MB, "
                    f"CPU: {health['cpu_percent']}%)",
                )
                shutil.rmtree(job_dir, ignore_errors=True)
        except Exception as exc:
            health = get_system_health()
            _set_job_fields(job, status="error", stage="Failed", eta="--")
            append_log(
                job,
                f"Error: {exc} "
                f"(RAM: {health['ram_used_mb']}/{health['ram_total_mb']} MB)",
            )
            shutil.rmtree(job_dir, ignore_errors=True)
        finally:
            gc.collect()
