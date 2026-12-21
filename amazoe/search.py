"""Fast Amazon Music catalog search using Amazon's public Digital Music storefront."""

import html
import re
import threading
import time
import urllib.parse
from typing import Any

import requests

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

_ASIN_START_RE = re.compile(r'data-asin="(B[0-9A-Z]{9})"')
_IMAGE_RE = re.compile(
    r'<img[^>]+class="s-image"[^>]+src="([^"]+)"'
    r'|src="(https://m\.media-amazon\.com/images/I/[^"]+)"'
)
_H2_RE = re.compile(r"<h2[^>]*>(.*?)</h2>", re.S)
_TAG_RE = re.compile(r"<[^>]+>")
_ARTIST_BY_RE = re.compile(
    r"\b(?:by|von)\s+([^<|]{2,70}?)(?:\s+\d[.,]\d\b|\s+MP3\b|\s+Listen\b|"
    r"\s+Streaming\b|\s+Or\b|\s+Add\b|\s+\$|\s*€|\s*\||\s*<)",
    re.I,
)
_SKIP_PHYSICAL_RE = re.compile(
    r"\b(vinyl|audio cd|cassette|paperback|hardcover|kindle|blu-ray|dvd|schallplatte)\b",
    re.I,
)

_STOREFRONTS = (
    ("www.amazon.com", "music.amazon.com"),
    ("www.amazon.de", "music.amazon.de"),
)

_CACHE_LOCK = threading.Lock()
_SEARCH_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}
_CACHE_TTL_SEC = 180.0
_MAX_CACHE_ENTRIES = 80


def _clean_artist(raw: str) -> str:
    txt = html.unescape(raw or "").strip()
    txt = re.sub(r"\s+\d(?:[.,]\d)?(?:\s+\d(?:[.,]\d)?)?\.?\s*$", "", txt).strip()
    txt = re.sub(r"\s+out\s+of\s+5.*$", "", txt, flags=re.I).strip()
    txt = re.sub(r"\s{2,}", " ", txt).strip(" -|,&")
    return txt or "Amazon Music"


def _fetch_amazon_digital_music(query: str, host: str, music_host: str) -> list[dict[str, Any]]:
    encoded = urllib.parse.quote(query, safe="")
    url = f"https://{host}/s?k={encoded}&i=digital-music"
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Upgrade-Insecure-Requests": "1",
    }
    resp = requests.get(url, headers=headers, timeout=10)
    if resp.status_code != 200:
        return []
    body = resp.text[:750000]

    low = body.lower()
    if "robot check" in low or "validatecaptcha" in low:
        return []

    starts = [m.start() for m in _ASIN_START_RE.finditer(body)]
    items: list[dict[str, Any]] = []
    seen_asins: set[str] = set()
    seen_titles: set[str] = set()

    for idx, pos in enumerate(starts):
        end = starts[idx + 1] if idx + 1 < len(starts) else pos + 14000
        chunk = body[pos : min(end, pos + 12000)]
        asin_match = _ASIN_START_RE.match(chunk)
        if not asin_match:
            continue
        asin = asin_match.group(1)
        if asin in seen_asins:
            continue

        h2_match = _H2_RE.search(chunk)
        im_match = _IMAGE_RE.search(chunk)
        if not h2_match or not im_match:
            continue

        title = html.unescape(_TAG_RE.sub("", h2_match.group(1))).strip()
        if not title:
            continue

        art = html.unescape(im_match.group(1) or im_match.group(2) or "").strip()
        after_raw = chunk[h2_match.end() : h2_match.end() + 1400]
        after_txt = re.sub(r"\s+", " ", html.unescape(_TAG_RE.sub(" ", after_raw))).strip()

        if _SKIP_PHYSICAL_RE.search(after_txt[:200]):
            continue

        artist_match = _ARTIST_BY_RE.search(after_txt[:260])
        artist = _clean_artist(artist_match.group(1)) if artist_match else "Amazon Music"

        is_album = bool(re.search(r"\b(?:mp3\s+album|digital\s+album)\b", after_txt[:220], re.I))
        kind = "Album" if is_album else "Track"

        dedupe_key = f"{title.lower()}|{artist.lower()}|{kind}"
        if dedupe_key in seen_titles:
            continue
        seen_asins.add(asin)
        seen_titles.add(dedupe_key)

        target_path = "albums" if is_album else "tracks"
        items.append(
            {
                "asin": asin,
                "type": kind,
                "title": title,
                "artist": artist,
                "artwork_url": art,
                "url": f"https://{music_host}/{target_path}/{asin}",
            }
        )

    return items


def search_amazon_music(query: str, limit: int = 8) -> list[dict[str, Any]]:
    """Search Amazon Music catalog directly and return clean track/album cards."""
    clean_q = re.sub(r"\s+", " ", (query or "")).strip()
    if len(clean_q) < 2:
        return []

    cache_key = clean_q.lower()
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _SEARCH_CACHE.get(cache_key)
        if cached and (now - cached[0]) < _CACHE_TTL_SEC:
            return [dict(item) for item in cached[1][:limit]]

    results: list[dict[str, Any]] = []
    for host, music_host in _STOREFRONTS:
        try:
            hits = _fetch_amazon_digital_music(clean_q, host, music_host)
            if hits:
                results = hits
                break
        except Exception:
            continue

    top = results[: max(1, min(12, limit))]

    if top:
        with _CACHE_LOCK:
            while len(_SEARCH_CACHE) >= _MAX_CACHE_ENTRIES:
                oldest = next(iter(_SEARCH_CACHE))
                _SEARCH_CACHE.pop(oldest, None)
            _SEARCH_CACHE[cache_key] = (now, [dict(x) for x in top])

    return top
