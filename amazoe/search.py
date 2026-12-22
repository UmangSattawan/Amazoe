"""Amazon Music catalog search with popularity/recency ranking, pagination & cache badges."""

import html
import math
import re
import threading
import time
import urllib.parse
from typing import Any

import requests

from amazoe.cache import get_cached_formats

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
_RATING_RE = re.compile(r"(\d\.\d)\s+out\s+of\s+5", re.I)
_REVIEW_COUNT_RE = re.compile(
    r'aria-label="([\d,]+)\s+ratings?"'
    r'|out\s+of\s+5\s+stars\s*\(?\s*([\d,]+(?:\.\d+)?[KkMm]?)\s*\)?',
    re.I,
)
_YEAR_RE = re.compile(r"\b(20\d{2}|19\d{2})\b")
_SKIP_PHYSICAL_RE = re.compile(
    r"\b(vinyl|audio cd|cassette|paperback|hardcover|kindle|blu-ray|dvd|schallplatte)\b",
    re.I,
)

_STOREFRONTS = (
    ("www.amazon.com", "music.amazon.com"),
    ("www.amazon.de", "music.amazon.de"),
)

_CACHE_LOCK = threading.Lock()
_SEARCH_CACHE: dict[str, tuple[float, list[dict[str, Any]], bool]] = {}
_CACHE_TTL_SEC = 180.0
_MAX_CACHE_ENTRIES = 100


def _clean_artist(raw: str) -> str:
    txt = html.unescape(raw or "").strip()
    txt = re.sub(r"\s+\d(?:[.,]\d)?(?:\s+\d(?:[.,]\d)?)?\.?\s*$", "", txt).strip()
    txt = re.sub(r"\s+out\s+of\s+5.*$", "", txt, flags=re.I).strip()
    txt = re.sub(r"\s{2,}", " ", txt).strip(" -|,&")
    return txt or "Amazon Music"


def _parse_review_count(text: str) -> int:
    m = _REVIEW_COUNT_RE.search(text)
    if not m:
        return 0
    raw = (m.group(1) or m.group(2) or "").replace(",", "").strip().lower()
    if not raw:
        return 0
    try:
        if raw.endswith("k"):
            return int(float(raw[:-1]) * 1000)
        if raw.endswith("m"):
            return int(float(raw[:-1]) * 1_000_000)
        return int(float(raw))
    except ValueError:
        return 0


def _rank_item(item: dict[str, Any], query: str, original_idx: int) -> float:
    """Rank tracks by relevance, popularity (ratings/reviews), recency, and Amazon order."""
    q_low = query.lower().strip()
    q_tokens = [t for t in re.split(r"[^a-z0-9]+", q_low) if len(t) > 1]
    t_low = item["title"].lower()
    a_low = item["artist"].lower()
    combined = f"{t_low} {a_low}"

    score = 0.0
    # 1. Title & query relevance
    if t_low == q_low:
        score += 60.0
    elif t_low.startswith(q_low):
        score += 42.0
    elif q_low in t_low:
        score += 28.0
    if q_tokens:
        matched = sum(1 for tok in q_tokens if tok in combined)
        score += (matched / len(q_tokens)) * 22.0

    # 2. Popularity / viral signal (real Amazon review counts + rating)
    reviews = item.get("review_count", 0)
    if reviews > 0:
        score += min(28.0, math.log10(1 + reviews) * 7.5)
    rating = item.get("rating", 0.0)
    if rating >= 4.0:
        score += (rating - 3.5) * 4.0

    # 3. Recency boost for newer releases (2023-2026)
    year = item.get("year")
    if year and year >= 2023:
        score += min(12.0, (year - 2022) * 3.0)

    # 4. Prefer single Track cards slightly over Album wrappers on song searches
    if item.get("type") == "Track":
        score += 4.0

    # 5. Preserve Amazon's own top viral order gently as tie-breaker
    score += max(0.0, 10.0 - original_idx * 0.55)
    return score


def _fetch_amazon_page(
    query: str,
    host: str,
    music_host: str,
    page: int = 1,
) -> tuple[list[dict[str, Any]], bool]:
    encoded = urllib.parse.quote(query, safe="")
    url = f"https://{host}/s?k={encoded}&i=digital-music&page={max(1, page)}"
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Upgrade-Insecure-Requests": "1",
    }
    resp = requests.get(url, headers=headers, timeout=10)
    if resp.status_code != 200:
        return [], False
    body = resp.text[:750000]

    low = body.lower()
    if "robot check" in low or "validatecaptcha" in low:
        return [], False

    has_next = bool(re.search(r"s-pagination-next(?!.*s-pagination-disabled)", body[:750000], re.I)) or (
        f"page={page + 1}" in body
    )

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
        after_raw = chunk[h2_match.end() : h2_match.end() + 2000]
        after_txt = re.sub(r"\s+", " ", html.unescape(_TAG_RE.sub(" ", after_raw))).strip()

        if _SKIP_PHYSICAL_RE.search(after_txt[:220]):
            continue

        artist_match = _ARTIST_BY_RE.search(after_txt[:280])
        artist = _clean_artist(artist_match.group(1)) if artist_match else "Amazon Music"

        is_album = bool(re.search(r"\b(?:mp3\s+album|digital\s+album)\b", after_txt[:240], re.I))
        kind = "Album" if is_album else "Track"

        dedupe_key = f"{title.lower()}|{artist.lower()}|{kind}"
        if dedupe_key in seen_titles:
            continue
        seen_asins.add(asin)
        seen_titles.add(dedupe_key)

        rating_m = _RATING_RE.search(after_txt)
        rating = float(rating_m.group(1)) if rating_m else 0.0
        review_count = _parse_review_count(after_raw + " " + after_txt)
        year_matches = [int(y) for y in _YEAR_RE.findall(after_txt[:360]) if 1950 <= int(y) <= 2027]
        year = max(year_matches) if year_matches else None

        target_path = "albums" if is_album else "tracks"
        item: dict[str, Any] = {
            "asin": asin,
            "type": kind,
            "title": title,
            "artist": artist,
            "artwork_url": art,
            "url": f"https://{music_host}/{target_path}/{asin}",
            "year": year,
            "rating": rating,
            "review_count": review_count,
        }
        item["_rank"] = _rank_item(item, query, idx)
        items.append(item)

    items.sort(key=lambda x: x["_rank"], reverse=True)
    for item in items:
        item.pop("_rank", None)

    return items, has_next


def _attach_cache_flags(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach live cached_formats list so UI can render instant ✓ badges."""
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
    """Search Amazon Music catalog with pagination, viral/recency ranking, and live cache flags."""
    clean_q = re.sub(r"\s+", " ", (query or "")).strip()
    page_num = max(1, min(6, int(page or 1)))
    cap = max(1, min(20, int(limit or 14)))

    if len(clean_q) < 2:
        return {"results": [], "page": page_num, "has_more": False}

    cache_key = f"{clean_q.lower()}|p{page_num}"
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _SEARCH_CACHE.get(cache_key)
        if cached and (now - cached[0]) < _CACHE_TTL_SEC:
            return {
                "results": _attach_cache_flags(cached[1][:cap]),
                "page": page_num,
                "has_more": cached[2],
            }

    results: list[dict[str, Any]] = []
    has_more = False
    for host, music_host in _STOREFRONTS:
        try:
            hits, store_has_more = _fetch_amazon_page(clean_q, host, music_host, page=page_num)
            if hits:
                results = hits
                has_more = store_has_more and page_num < 6
                break
        except Exception:
            continue

    if results:
        with _CACHE_LOCK:
            while len(_SEARCH_CACHE) >= _MAX_CACHE_ENTRIES:
                oldest = next(iter(_SEARCH_CACHE))
                _SEARCH_CACHE.pop(oldest, None)
            _SEARCH_CACHE[cache_key] = (now, [dict(x) for x in results], has_more)

    return {
        "results": _attach_cache_flags(results[:cap]),
        "page": page_num,
        "has_more": has_more,
    }


def search_amazon_music(query: str, limit: int = 12) -> list[dict[str, Any]]:
    """Convenience helper returning just the ranked result list for page 1."""
    return search_amazon_music_page(query, page=1, limit=limit)["results"]
