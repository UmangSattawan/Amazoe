"""Temporary file uploader using tmpfiles.org so server storage stays near zero."""

import html
import mimetypes
import re
from pathlib import Path
from typing import Any

import requests

from amazoe.config import (
    TMPFILES_EXPIRE_SECONDS,
    TMPFILES_MAX_BYTES,
    TMPFILES_UPLOAD_URL,
)

# Match either class="download"...href="..." or any href pointing to /dl/<ts>.<hash>/...
_DL_LINK_RE = re.compile(
    r'<a[^>]+class=["\'][^"\']*download[^"\']*["\'][^>]+href=["\']([^"\']+)["\']'
    r'|<a[^>]+href=["\']([^"\']+)["\'][^>]+class=["\'][^"\']*download[^"\']*["\']'
    r'|href=["\'](https?://tmpfiles\.org/dl/[^"\']+)["\']',
    re.I,
)


def extract_tmpfiles_download_url(page_html: str) -> str | None:
    """Extract the fresh signed direct download URL from a tmpfiles.org HTML page."""
    if not page_html:
        return None
    for match in _DL_LINK_RE.finditer(page_html):
        raw_href = next((g for g in match.groups() if g), "")
        if not raw_href:
            continue
        href = html.unescape(raw_href.strip())
        if href.startswith("/dl/"):
            return f"https://tmpfiles.org{href}"
        if href.startswith("http") and "/dl/" in href:
            return href
    return None


def to_direct_tmpfiles_url(page_url: str) -> str:
    """Fallback conversion: https://tmpfiles.org/<id>/<file> -> /dl/<id>/<file>."""
    cleaned = page_url.strip()
    if "tmpfiles.org/dl/" in cleaned:
        return cleaned
    for prefix in ("https://tmpfiles.org/", "http://tmpfiles.org/"):
        if cleaned.startswith(prefix):
            rest = cleaned[len(prefix):].lstrip("/")
            return f"https://tmpfiles.org/dl/{rest}"
    return cleaned


def resolve_signed_tmpfiles_dl_url(
    page_url: str,
    timeout_sec: int = 12,
    session: requests.Session | None = None,
) -> str:
    """Fetch the tmpfiles.org landing page and extract the fresh signed direct URL."""
    client = session or requests
    try:
        resp = client.get(
            page_url,
            timeout=timeout_sec,
            headers={"User-Agent": "Mozilla/5.0"},
        )
        if resp.ok:
            found = extract_tmpfiles_download_url(resp.text)
            if found:
                return found
    except Exception:
        pass
    return to_direct_tmpfiles_url(page_url)


def upload_to_tmpfiles(
    file_path: Path,
    expire_sec: int = TMPFILES_EXPIRE_SECONDS,
    timeout_sec: int = 180,
) -> dict[str, Any]:
    """Stream-upload a file to tmpfiles.org and return direct download metadata.

    Raises ValueError if file exceeds the host limit or response is invalid.
    """
    if not file_path.is_file():
        raise FileNotFoundError(f"File not found: {file_path}")

    size_bytes = file_path.stat().st_size
    if size_bytes > TMPFILES_MAX_BYTES:
        mb = round(size_bytes / (1024 * 1024), 1)
        raise ValueError(f"File is {mb} MB (exceeds tmpfiles.org 100 MB limit)")

    mime_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    expire_val = str(max(60, min(172800, int(expire_sec))))

    with file_path.open("rb") as fh:
        resp = requests.post(
            TMPFILES_UPLOAD_URL,
            files={"file": (file_path.name, fh, mime_type)},
            data={"expire": expire_val},
            timeout=(15, timeout_sec),
        )
    resp.raise_for_status()
    payload = resp.json()

    if payload.get("status") != "success":
        raise ValueError(f"tmpfiles.org returned status: {payload.get('status')}")

    page_url = ((payload.get("data") or {}).get("url") or "").strip()
    if not page_url or "tmpfiles.org/" not in page_url:
        raise ValueError("tmpfiles.org did not return a valid URL")

    direct_url = resolve_signed_tmpfiles_dl_url(page_url)
    return {
        "storage": "tmpfiles",
        "page_url": page_url,
        "direct_url": direct_url,
        "full_url": direct_url,
        "expires_in_sec": int(expire_val),
    }
