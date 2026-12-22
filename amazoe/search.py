"""Clean, fast, zero-spam song search via iTunes Search API with pagination & live cache flags."""

import re
import threading
import time
import urllib.parse
from typing import Any

import requests

from amazoe.cache import get_cached_formats

_CACHE_LOCK = threading.Lock()
_SEARCH_CACHE: dict[str, tuple[float, list[dict[str, Any]], bool]] = {}
_CACHE_TTL_SEC = 240.0
_MAX_CACHE_ENTRIES = 120


def _upgrade_art(url: str) -> str:
    if not url:
        return ""
    return re.sub(r"/\d+x\d+bb\.", "/600x600bb.", url)


def _fetch_itunes(query: str, country: str, limit: int, offset: int) -> tuple[list[dict[str, Any]], bool]:
    params = {
        "term": query,
        "entity": "song",
        "media": "music",
        "country": country,
        "limit": str(limit + 1),  # fetch 1 extra to accurately detect has_more
        "offset": str(max(0, offset)),
    }
    url = "https://itunes.apple.com/search?" + urllib.parse.urlencode(params)
    resp = requests.get(
        url,
        timeout=8,
        headers={"User-Agent": "Mozilla/5.0"},
    )
    resp.raise_for_status()
    raw_items = (resp.json() or {}).get("results") or []

    has_more = len(raw_items) > limit
    items: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for row in raw_items[:limit]:
        track_id = str(row.get("trackId") or "").strip()
        title = str(row.get("trackName") or "").strip()
        artist = str(row.get("artistName") or "").strip()
        track_url = str(row.get("trackViewUrl") or "").strip()
        if not track_id or not title or not track_url or track_id in seen_ids:
            continue
        seen_ids.add(track_id)

        # Strip tracking query param (&uo=4) while preserving ?i=trackId
        if "&uo=" in track_url:
            track_url = track_url.split("&uo=", 1)[0]

        release_date = str(row.get("releaseDate") or "")
        year = int(release_date[:4]) if len(release_date) >= 4 and release_date[:4].isdigit() else None
        art = _upgrade_art(str(row.get("artworkUrl100") or row.get("artworkUrl60") or ""))
        album = str(row.get("collectionName") or "").strip()
        duration_ms = row.get("trackTimeMillis")

        items.append(
            {
                "asin": f"ap-{track_id}",
                "track_id": track_id,
                "type": "Track",
                "title": title,
                "artist": artist or "Unknown Artist",
                "album": album,
                "artwork_url": art,
                "url": track_url,
                "year": year,
                "duration_ms": duration_ms,
                "source": "catalog",
            }
        )

    return items, has_more


def _attach_cache_flags(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    enriched: list[dict[str, Any]] = []
    for item in items:
        copy = dict(item)
        cached_map = get_cached_formats(copy["url"])
        copy["cached_formats"] = sorted(cached_map.keys())
        copy["has_cached"] = len(cached_map) > 0
        enriched.append(copy)
    return enriched


def search_amazon_music_page(
    query: str,
    page: int = 1,
    limit: int = 14,
) -> dict[str, Any]:
    """Return real, licensed, spam-free song results (IN catalog + US fallback) with pagination."""
    clean_q = re.sub(r"\s+", " ", (query or "")).strip()
    page_num = max(1, min(8, int(page or 1)))
    cap = max(1, min(25, int(limit or 14)))
    offset = (page_num - 1) * cap

    if len(clean_q) < 2:
        return {"results": [], "page": page_num, "has_more": False}

    cache_key = f"{clean_q.lower()}|p{page_num}|l{cap}"
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _SEARCH_CACHE.get(cache_key)
        if cached and (now - cached[0]) < _CACHE_TTL_SEC:
            return {
                "results": _attach_cache_flags(cached[1]),
                "page": page_num,
                "has_more": cached[2],
            }

    results: list[dict[str, Any]] = []
    has_more = False

    # IN storefront returns Bollywood, Punjabi, Tamil, Telugu AND global hits cleanly
    try:
        results, has_more = _fetch_itunes(clean_q, "IN", cap, offset)
    except Exception:
        results, has_more = [], False

    # Fallback / supplement from US storefront if query returned too few results
    if page_num == 1 and len(results) < 4:
        try:
            us_items, us_more = _fetch_itunes(clean_q, "US", cap, 0)
            seen = {f"{x['title'].lower()}|{x['artist'].lower()}" for x in results}
            for item in us_items:
                sig = f"{item['title'].lower()}|{item['artist'].lower()}"
                if sig not in seen:
                    results.append(item)
                    seen.add(sig)
            has_more = has_more or us_more
        except Exception:
            pass

    if results:
        with _CACHE_LOCK:
            while len(_SEARCH_CACHE) >= _MAX_CACHE_ENTRIES:
                oldest = next(iter(_SEARCH_CACHE))
                _SEARCH_CACHE.pop(oldest, None)
            _SEARCH_CACHE[cache_key] = (now, [dict(x) for x in results], has_more)

    return {
        "results": _attach_cache_flags(results),
        "page": page_num,
        "has_more": has_more,
    }


def search_amazon_music(query: str, limit: int = 12) -> list[dict[str, Any]]:
    return search_amazon_music_page(query, page=1, limit=limit)["results"]
