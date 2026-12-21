"""Audio quality probing and requested-vs-delivered mismatch explanations."""

import re
from pathlib import Path
from typing import Any

REQUESTED_LABELS: dict[str, str] = {
    "lossless-24": "FLAC 24-bit (Hi-Res)",
    "lossless-16": "FLAC 16-bit (CD)",
    "alac-24": "ALAC 24-bit (Hi-Res)",
    "alac-16": "ALAC 16-bit (Lossless)",
    "mp3": "MP3 320 kbps",
    "aac": "AAC",
    "source": "Best Original Source",
}

_BIT_RE = re.compile(r"(\d{2})\s*-?\s*bit", re.I)
_KHZ_RE = re.compile(r"(\d+(?:\.\d+)?)\s*k\s*hz", re.I)


def probe_audio_quality(file_path: Path | None) -> dict[str, Any]:
    """Read real codec, bit depth, sample rate, and bitrate via mutagen if available."""
    info: dict[str, Any] = {
        "ext": file_path.suffix.lower() if file_path else "",
        "bit_depth": None,
        "sample_rate_hz": None,
        "bitrate_kbps": None,
        "label": "",
    }
    if file_path is None or not file_path.is_file():
        return info

    ext = info["ext"]
    try:
        from mutagen import File as MutagenFile  # type: ignore

        audio = MutagenFile(str(file_path))
        if audio is not None and getattr(audio, "info", None) is not None:
            ai = audio.info
            bps = getattr(ai, "bits_per_sample", None)
            sr = getattr(ai, "sample_rate", None)
            br = getattr(ai, "bitrate", None)
            if isinstance(bps, int) and bps > 0:
                info["bit_depth"] = bps
            if isinstance(sr, int) and sr > 0:
                info["sample_rate_hz"] = sr
            if isinstance(br, (int, float)) and br > 0:
                info["bitrate_kbps"] = round(br / 1000)
    except Exception:
        pass

    sr_str = ""
    if info["sample_rate_hz"]:
        khz = info["sample_rate_hz"] / 1000.0
        sr_str = f"{khz:g}kHz"

    if ext == ".flac":
        bits = f"{info['bit_depth']}-bit" if info["bit_depth"] else "Lossless"
        info["label"] = f"FLAC {bits}/{sr_str}" if sr_str else f"FLAC {bits}"
    elif ext == ".m4a":
        if info["bit_depth"]:
            info["label"] = (
                f"ALAC {info['bit_depth']}-bit/{sr_str}"
                if sr_str
                else f"ALAC {info['bit_depth']}-bit"
            )
        elif info["bitrate_kbps"]:
            info["label"] = f"AAC {info['bitrate_kbps']} kbps"
        else:
            info["label"] = "M4A Audio"
    elif ext == ".mp3":
        info["label"] = (
            f"MP3 {info['bitrate_kbps']} kbps" if info["bitrate_kbps"] else "MP3 Audio"
        )
    elif ext == ".aac":
        info["label"] = (
            f"AAC {info['bitrate_kbps']} kbps" if info["bitrate_kbps"] else "AAC Audio"
        )
    elif ext == ".opus":
        info["label"] = (
            f"Opus {info['bitrate_kbps']} kbps" if info["bitrate_kbps"] else "Opus Audio"
        )
    elif ext == ".wav":
        bits = f"{info['bit_depth']}-bit" if info["bit_depth"] else "Lossless"
        info["label"] = f"WAV {bits}/{sr_str}" if sr_str else f"WAV {bits}"

    return info


def _parse_bit_depth(label: str) -> int | None:
    m = _BIT_RE.search(label or "")
    return int(m.group(1)) if m else None


def _is_lossless_label(label: str, ext: str) -> bool:
    low = (label or "").lower()
    if any(tok in low for tok in ("flac", "alac", "wav", "lossless", "hi-res")):
        return True
    if ext in (".flac", ".wav"):
        return True
    return False


def evaluate_quality_match(
    requested_fmt: str,
    engine_label: str = "",
    file_path: Path | None = None,
    is_fallback: bool = False,
) -> dict[str, Any]:
    """Compare requested format with actual delivered file and build a clear English notice."""
    req_fmt = (requested_fmt or "lossless-16").strip().lower()
    req_label = REQUESTED_LABELS.get(req_fmt, req_fmt.upper())

    probed = probe_audio_quality(file_path)
    ext = probed["ext"]

    actual = (probed["label"] or "").strip() or (engine_label or "").strip()
    if not actual or "?bit" in actual.lower():
        actual = (probed["label"] or "").strip() or (engine_label or "").strip() or "Original Audio"
    # Clean leftover placeholder tokens like "?Hz"
    actual = re.sub(r"/\?k?Hz", "", actual, flags=re.I).strip()

    bit_depth = probed["bit_depth"] or _parse_bit_depth(engine_label) or _parse_bit_depth(actual)
    lossless = _is_lossless_label(actual, ext) or _is_lossless_label(engine_label, ext)

    mismatch = False
    note = ""

    if req_fmt == "lossless-24":
        if is_fallback or not lossless:
            mismatch = True
            note = (
                f"Requested quality ({req_label}) was not available for this track. "
                f"Delivered the best available audio quality: {actual}."
            )
        elif bit_depth is not None and bit_depth < 24:
            mismatch = True
            note = (
                f"Requested quality ({req_label}) was not available for this track. "
                f"Delivered its original available quality: {actual}."
            )
    elif req_fmt == "alac-24":
        if is_fallback or not lossless:
            mismatch = True
            note = (
                f"Requested quality ({req_label}) was not available for this track. "
                f"Delivered the best available audio quality: {actual}."
            )
        elif bit_depth is not None and bit_depth < 24:
            mismatch = True
            note = (
                f"Requested quality ({req_label}) was not available for this track. "
                f"Delivered its original available quality: {actual}."
            )
    elif req_fmt == "lossless-16":
        if is_fallback or not lossless:
            mismatch = True
            note = (
                f"Requested lossless quality ({req_label}) was not available for this track. "
                f"Delivered the best available audio quality: {actual}."
            )
    elif req_fmt == "alac-16":
        if is_fallback or not lossless:
            mismatch = True
            note = (
                f"Requested lossless quality ({req_label}) was not available for this track. "
                f"Delivered the best available audio quality: {actual}."
            )
        elif ext == ".flac":
            mismatch = True
            note = (
                f"Requested format ({req_label}) was not available directly. "
                f"Delivered equivalent lossless quality: {actual}."
            )
    elif req_fmt == "mp3" and ext not in (".mp3", ""):
        mismatch = True
        note = (
            f"Requested format ({req_label}) could not be produced directly. "
            f"Delivered available quality: {actual}."
        )
    elif req_fmt == "aac" and ext not in (".m4a", ".aac", ""):
        mismatch = True
        note = (
            f"Requested format ({req_label}) could not be produced directly. "
            f"Delivered available quality: {actual}."
        )

    return {
        "requested_format": req_fmt,
        "requested_label": req_label,
        "actual_quality": actual,
        "quality_mismatch": mismatch,
        "quality_note": note,
        "is_fallback": is_fallback,
    }
