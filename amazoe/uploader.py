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

_DL_LINK_RE = re.compile(
    r'<a[^>]+class=["\'][^"\']*download[^"\']*["\'][^>]+href=["\']([^"\']+)["\']',
    re.I,
)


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


def resolve_signed_tmpfiles_dl_url(page_url: str, timeout_sec: int = 10) -> str:
    """Fetch the tmpfiles.org landing page and extract the signed direct download URL."""
    try:
        resp = requests.get(
            page_url,
            timeout=timeout_sec,
            headers={"User-Agent": "Mozilla/5.0"},
        )
        if resp.ok:
            match = _DL_LINK_RE.search(resp.text)
            if match:
                raw_href = html.unescape(match.group(1).strip())
                if raw_href.startswith("/"):
                    return f"https://tmpfiles.org{raw_href}"
                if raw_href.startswith("http"):
                    return raw_href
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
