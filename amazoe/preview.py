"""Lightweight Amazon Music track preview fetcher using OpenGraph metadata."""

import html
import re
import urllib.parse
import urllib.request
from typing import Any

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 Chrome/126.0 Safari/537.36"
)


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


def _clean_amazon_title(raw_title: str) -> str:
    """Trim trailing Amazon Music marketing suffixes from og:title."""
    cleaned = re.sub(
        r"\s+(?:on|by)\s+Amazon\s+Music.*$",
        "",
        raw_title.strip(),
        flags=re.I,
    )
    cleaned = re.sub(r"\s*\|\s*Amazon\s+Music.*$", "", cleaned, flags=re.I)
    return cleaned.strip()


def fetch_url_preview(url: str) -> dict[str, Any]:
    """Fetch cover art, title, and artist for an Amazon Music link."""
    target_url = (url or "").strip()
    if not _is_http_url(target_url):
        return {"ok": False, "platform": "Amazon Music"}

    headers = {
        "User-Agent": USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
    }

    try:
        req = urllib.request.Request(target_url, headers=headers)
        with urllib.request.urlopen(req, timeout=5.5) as resp:
            chunk = resp.read(140000).decode("utf-8", errors="ignore")

        raw_title = _extract_og_meta(chunk, "og:title")
        if not raw_title:
            title_match = re.search(r"<title[^>]*>(.*?)</title>", chunk, re.I | re.S)
            raw_title = html.unescape(title_match.group(1).strip()) if title_match else ""

        title = _clean_amazon_title(raw_title)
        artwork = _extract_og_meta(chunk, "og:image")
        desc = _extract_og_meta(chunk, "og:description")
        desc = re.sub(r"^Listen to\s+", "", desc, flags=re.I).strip()

        if title or artwork:
            return {
                "ok": True,
                "title": title or "Amazon Music Track",
                "artist": desc[:96] if desc else "Amazon Music",
                "artwork_url": artwork,
                "platform": "Amazon Music",
            }
    except Exception:
        pass

    return {"ok": False, "platform": "Amazon Music"}
