"""Lightweight track preview fetcher using oEmbed with OpenGraph fallback."""

import html
import json
import re
import urllib.parse
import urllib.request
from typing import Any

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 Chrome/126.0 Safari/537.36"
)


def detect_platform(url: str) -> str:
    """Identify the streaming platform label from a music URL or URI."""
    low = url.lower()
    if "spotify" in low:
        return "Spotify"
    if "apple.com" in low:
        return "Apple Music"
    if "amazon." in low:
        return "Amazon Music"
    if "tidal.com" in low:
        return "Tidal"
    if "qobuz.com" in low:
        return "Qobuz"
    if "deezer." in low:
        return "Deezer"
    if "youtube.com" in low or "youtu.be" in low:
        return "YouTube"
    return "Music Link"


def _normalize_preview_url(url: str) -> str:
    """Convert spotify: URIs to open.spotify.com URLs when possible."""
    raw = url.strip()
    if raw.lower().startswith("spotify:"):
        parts = raw.split(":")
        if len(parts) >= 3 and parts[1] in ("track", "album", "playlist", "episode"):
            return f"https://open.spotify.com/{parts[1]}/{parts[2]}"
    return raw


def _is_http_url(url: str) -> bool:
    parsed = urllib.parse.urlparse(url)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def _extract_og_meta(chunk: str, prop: str) -> str:
    match = re.search(
        rf'<meta[^>]+(?:property|name)=["\']{prop}["\'][^>]+content=["\']([^"\']+)["\']',
        chunk,
        re.I,
    )
    if not match:
        match = re.search(
            rf'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']{prop}["\']',
            chunk,
            re.I,
        )
    return html.unescape(match.group(1).strip()) if match else ""


def _oembed_endpoint(url: str) -> str | None:
    low = url.lower()
    encoded = urllib.parse.quote(url, safe="")
    if "spotify.com" in low:
        return f"https://open.spotify.com/oembed?url={encoded}"
    if "youtube.com" in low or "youtu.be" in low:
        return f"https://www.youtube.com/oembed?format=json&url={encoded}"
    if "deezer.com" in low:
        return f"https://api.deezer.com/oembed?url={encoded}"
    return None


def fetch_url_preview(url: str) -> dict[str, Any]:
    """Fetch poster art, title, and artist with minimal memory overhead."""
    platform = detect_platform(url)
    target_url = _normalize_preview_url(url)
    if not _is_http_url(target_url):
        return {"ok": False, "platform": platform}

    headers = {
        "User-Agent": USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
    }

    oembed_url = _oembed_endpoint(target_url)
    if oembed_url:
        try:
            req = urllib.request.Request(oembed_url, headers=headers)
            with urllib.request.urlopen(req, timeout=4.5) as resp:
                data = json.loads(resp.read(65536).decode("utf-8", errors="ignore"))
                return {
                    "ok": True,
                    "title": data.get("title", ""),
                    "artist": data.get("author_name", "") or f"{platform} Track",
                    "artwork_url": data.get("thumbnail_url", ""),
                    "platform": platform,
                }
        except Exception:
            pass

    try:
        req = urllib.request.Request(target_url, headers=headers)
        with urllib.request.urlopen(req, timeout=5) as resp:
            chunk = resp.read(120000).decode("utf-8", errors="ignore")

        title = _extract_og_meta(chunk, "og:title")
        if not title:
            title_match = re.search(r"<title[^>]*>(.*?)</title>", chunk, re.I | re.S)
            title = html.unescape(title_match.group(1).strip()) if title_match else ""
        artwork = _extract_og_meta(chunk, "og:image")
        desc = _extract_og_meta(chunk, "og:description")
        if title or artwork:
            return {
                "ok": True,
                "title": title or f"{platform} Track",
                "artist": desc[:90] if desc else f"{platform} Audio",
                "artwork_url": artwork,
                "platform": platform,
            }
    except Exception:
        pass

    return {"ok": False, "platform": platform}
