"""Application configuration, constants, and environment helpers for Amazoe."""

import os
import re
import sys
import tempfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
WEB_DIST_DIR = BASE_DIR / "web" / "dist"
CACHE_DIR = Path(tempfile.gettempdir()) / "amazoe_music_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
PYTHON_BIN = sys.executable

CACHE_MAX_AGE_SECONDS = int(os.environ.get("AMAZOE_CACHE_MAX_AGE", "600"))
ENGINE_TIMEOUT_SECONDS = int(os.environ.get("AMAZOE_ENGINE_TIMEOUT", "110"))
MAX_TRACKED_JOBS = 12
MAX_LOG_CHARS = 4000

# External temporary file hosting (keeps container storage usage near zero)
TMPFILES_ENABLED = os.environ.get("AMAZOE_TMPFILES_ENABLED", "1").lower() not in (
    "0",
    "false",
    "no",
)
TMPFILES_UPLOAD_URL = "https://tmpfiles.org/api/v1/upload"
# Default to 48 hours (172800s — max supported by tmpfiles.org)
TMPFILES_EXPIRE_SECONDS = max(
    60, min(172800, int(os.environ.get("AMAZOE_TMPFILES_EXPIRE", "172800")))
)
TMPFILES_MAX_BYTES = 98 * 1024 * 1024  # Safe buffer below tmpfiles.org 100 MiB limit

AUDIO_EXTENSIONS = frozenset({".flac", ".mp3", ".m4a", ".aac", ".opus", ".wav"})

# Amazon Music direct links + Apple Music URLs produced by built-in song search
SUPPORTED_DOMAINS = (
    "music.amazon.",
    "amazon.",
    "music.apple.com",
)

FORMATS = [
    {"id": "lossless-24", "label": "FLAC 24-bit", "hint": "Hi-Res Studio"},
    {"id": "lossless-16", "label": "FLAC 16-bit", "hint": "CD Quality"},
    {"id": "alac-24", "label": "ALAC 24-bit", "hint": "Apple Hi-Res"},
    {"id": "alac-16", "label": "ALAC 16-bit", "hint": "Apple Lossless"},
    {"id": "mp3", "label": "MP3 320k", "hint": "Universal"},
    {"id": "aac", "label": "AAC", "hint": "Compact"},
    {"id": "source", "label": "Best Source", "hint": "Original"},
]

VALID_FORMAT_IDS = frozenset(item["id"] for item in FORMATS)
DEFAULT_FORMAT = "lossless-16"

PCT_RE = re.compile(r"(\d{1,3}(?:\.\d+)?)%")
ETA_RE = re.compile(r"ETA\s+([0-9:]+)")


def is_amazon_music_url(url: str) -> bool:
    """Return True only for Amazon Music HTTP(S) links."""
    low = (url or "").strip().lower()
    if not (low.startswith("http://") or low.startswith("https://")):
        return False
    return any(domain in low for domain in SUPPORTED_DOMAINS)


def low_ram_env() -> dict[str, str]:
    """Build subprocess environment tuned for 250-512 MB RAM containers."""
    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    env["MALLOC_ARENA_MAX"] = "2"
    env["OMP_NUM_THREADS"] = "1"
    env.setdefault("ANTRA_RESOLVE_GRACE_S", "4")
    return env
