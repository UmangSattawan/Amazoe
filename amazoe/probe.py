"""Probe exact available Amazon Music formats & merge live shared cache flags."""

import re
import threading
import time
import urllib.parse
from typing import Any

import requests

from amazoe.cache import get_cached_formats

MANIFEST_URL = (
    "https://gist.githubusercontent.com/anandprtp/fdc2c16b7bfdc2d337fbc86161b79371/raw"
)
_ASIN_URL_RE = re.compile(r"/(?:tracks|albums)/(B[0-9A-Z]{9})", re.I)

_LOCK = threading.Lock()
_MANIFEST_CACHE: tuple[float, str, str] | None = None  # (ts, amazon_base, api_key)
_PROBE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_MANIFEST_TTL = 600.0
_PROBE_TTL = 600.0


def extract_amazon_asin(url: str) -> str | None:
    """Extract track ASIN (preferring ?trackAsin=) from an Amazon Music URL."""
    raw = (url or "").strip()
    if not raw:
        return None
    parsed = urllib.parse.urlparse(raw)
    qs = urllib.parse.parse_qs(parsed.query)
    track_asin = (qs.get("trackAsin") or [""])[0].strip().upper()
    if re.fullmatch(r"B[0-9A-Z]{9}", track_asin):
        return track_asin
    m = _ASIN_URL_RE.search(parsed.path)
    return m.group(1).upper() if m else None


def _get_manifest_creds() -> tuple[str, str]:
    global _MANIFEST_CACHE
    now = time.monotonic()
    with _LOCK:
        if _MANIFEST_CACHE and (now - _MANIFEST_CACHE[0]) < _MANIFEST_TTL:
            return _MANIFEST_CACHE[1], _MANIFEST_CACHE[2]

    resp = requests.get(MANIFEST_URL, timeout=8, headers={"User-Agent": "Mozilla/5.0"})
    resp.raise_for_status()
    data = resp.json()
    amz_base = ((data.get("mirrors") or {}).get("amazon") or "").rstrip("/")
    api_key = (data.get("api_key") or "").strip()
    if not amz_base or not api_key:
        raise RuntimeError("Amazon mirror manifest missing credentials")

    with _LOCK:
        _MANIFEST_CACHE = (now, amz_base, api_key)
    return amz_base, api_key


def _fmt_khz(sample_rate: int | None) -> str:
    if not sample_rate:
        return ""
    khz = sample_rate / 1000.0
    return f"{khz:g}kHz"


def _attach_live_cache(url: str, result: dict[str, Any]) -> dict[str, Any]:
    """Overlay fresh server-side 48h cache status (✓) without polluting probe cache."""
    cached_map = get_cached_formats(url)
    formats: list[dict[str, Any]] = []
    for fmt in result.get("formats", []):
        copy = dict(fmt)
        exp = cached_map.get(copy["id"])
        copy["cached"] = exp is not None
        copy["cached_expires_at"] = exp
        formats.append(copy)

    best_fmt = next((f for f in formats if f.get("available", True)), None)
    best_id = best_fmt["id"] if best_fmt else None
    best_label = (
        f"{best_fmt['title']} · {best_fmt['detail'].split(' · ')[0]}"
        if best_fmt
        else ""
    )
    return {
        **result,
        "formats": formats,
        "best_format_id": best_id,
        "best_quality_label": best_label,
    }


def _fallback_formats() -> dict[str, Any]:
    return {
        "ok": True,
        "probed": False,
        "asin": None,
        "duration_ms": None,
        "has_atmos": False,
        "formats": [
            {
                "id": "lossless-16",
                "title": "FLAC 16-bit",
                "detail": "16-bit / 44.1kHz · Phone-safe",
                "tag": "CD",
                "sample_rate": 44100,
                "phone_locked": False,
            },
            {
                "id": "lossless-24",
                "title": "FLAC 24-bit",
                "detail": "Hi-Res (if available)",
                "tag": "Hi-Res",
                "sample_rate": None,
                "phone_locked": False,
            },
            {
                "id": "mp3",
                "title": "MP3 320k",
                "detail": "Universal · Small file",
                "tag": "320k",
                "sample_rate": 48000,
                "phone_locked": False,
            },
        ],
    }


def _apple_catalog_formats() -> dict[str, Any]:
    """Formats offered for verified search results (Amazon first, Apple Music lossless backup)."""
    return {
        "ok": True,
        "probed": True,
        "asin": None,
        "duration_ms": None,
        "has_atmos": False,
        "formats": [
            {
                "id": "lossless-16",
                "title": "FLAC 16-bit",
                "detail": "16-bit / 44.1kHz · Phone-safe",
                "tag": "CD",
                "sample_rate": 44100,
                "phone_locked": False,
            },
            {
                "id": "lossless-24",
                "title": "FLAC 24-bit",
                "detail": "Hi-Res Studio Master",
                "tag": "Hi-Res",
                "sample_rate": None,
                "phone_locked": False,
            },
            {
                "id": "mp3",
                "title": "MP3 320k",
                "detail": "Universal · Small file",
                "tag": "320k",
                "sample_rate": 48000,
                "phone_locked": False,
            },
            {
                "id": "aac",
                "title": "AAC",
                "detail": "Compact · Fast save",
                "tag": "Lite",
                "sample_rate": 48000,
                "phone_locked": False,
            },
        ],
    }


def probe_amazon_formats(url: str) -> dict[str, Any]:
    """Return real available download formats for an Amazon Music URL with live cache flags."""
    if "music.apple.com" in (url or "").lower():
        return _attach_live_cache(url, _apple_catalog_formats())

    asin = extract_amazon_asin(url)
    if not asin:
        return _attach_live_cache(url, _fallback_formats())

    now = time.monotonic()
    with _LOCK:
        cached = _PROBE_CACHE.get(asin)
        if cached and (now - cached[0]) < _PROBE_TTL:
            return _attach_live_cache(url, cached[1])

    try:
        amz_base, api_key = _get_manifest_creds()
        resp = requests.get(
            f"{amz_base}/api/probe/{asin}",
            headers={"X-API-Key": api_key, "User-Agent": "Mozilla/5.0"},
            timeout=10,
        )
        if resp.status_code != 200:
            return _attach_live_cache(url, _fallback_formats())
        payload = resp.json() or {}
    except Exception:
        return _attach_live_cache(url, _fallback_formats())

    raw_formats = [str(f).lower() for f in (payload.get("formats") or [])]
    quality_map = payload.get("quality") or {}
    if not raw_formats:
        return _attach_live_cache(url, _fallback_formats())

    options: list[dict[str, Any]] = []

    if "flac-24" in raw_formats:
        q24 = quality_map.get("flac-24") or {}
        sr24 = q24.get("sample_rate")
        sr_label = _fmt_khz(sr24)
        over_48 = bool(sr24 and sr24 > 48000)
        detail = f"24-bit / {sr_label}" if sr_label else "24-bit Hi-Res"
        if over_48:
            detail += " (>48kHz)"
        options.append(
            {
                "id": "lossless-24",
                "title": "FLAC 24-bit",
                "detail": detail,
                "tag": "Hi-Res" if not over_48 else f"{sr_label}",
                "sample_rate": sr24,
                "phone_locked": over_48,
                "available": True,
            }
        )
    else:
        options.append(
            {
                "id": "lossless-24",
                "title": "FLAC 24-bit",
                "detail": "Not available on track",
                "tag": "N/A",
                "sample_rate": None,
                "phone_locked": False,
                "available": False,
            }
        )

    if "flac-16" in raw_formats:
        q16 = quality_map.get("flac-16") or {}
        sr16 = q16.get("sample_rate") or 44100
        sr_label = _fmt_khz(sr16)
        options.append(
            {
                "id": "lossless-16",
                "title": "FLAC 16-bit",
                "detail": f"16-bit / {sr_label} · Phone-safe",
                "tag": "CD",
                "sample_rate": sr16,
                "phone_locked": False,
                "available": True,
            }
        )
    else:
        options.append(
            {
                "id": "lossless-16",
                "title": "FLAC 16-bit",
                "detail": "Not available on track",
                "tag": "N/A",
                "sample_rate": None,
                "phone_locked": False,
                "available": False,
            }
        )

    has_any_audio = any(f in raw_formats for f in ("flac-24", "flac-16", "opus", "opus-ld"))
    options.append(
        {
            "id": "mp3",
            "title": "MP3 320k",
            "detail": "Universal · Small file" if has_any_audio else "Not available",
            "tag": "320k" if has_any_audio else "N/A",
            "sample_rate": 48000 if has_any_audio else None,
            "phone_locked": False,
            "available": has_any_audio,
        }
    )
    options.append(
        {
            "id": "aac",
            "title": "AAC",
            "detail": "Compact · Fast save" if has_any_audio else "Not available",
            "tag": "Lite" if has_any_audio else "N/A",
            "sample_rate": 48000 if has_any_audio else None,
            "phone_locked": False,
            "available": has_any_audio,
        }
    )

    if not options:
        return _attach_live_cache(url, _fallback_formats())

    result = {
        "ok": True,
        "probed": True,
        "asin": asin,
        "duration_ms": payload.get("duration_ms"),
        "has_atmos": "atmos-amazon" in raw_formats,
        "formats": options,
    }
    with _LOCK:
        if len(_PROBE_CACHE) > 200:
            _PROBE_CACHE.pop(next(iter(_PROBE_CACHE)), None)
        _PROBE_CACHE[asin] = (now, dict(result))
    return _attach_live_cache(url, result)
