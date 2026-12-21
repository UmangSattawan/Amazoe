<div align="center">

<img src="assets/amazoe-logo.jpg" alt="Amazoe Logo" width="128" height="128" style="border-radius: 28px;" />

# Amazoe

**Dedicated Amazon Music Lossless Studio**

Dark Studio React UI &middot; Modular Flask API &middot; Clean Filenames &middot; Automatic Quality Fallback

![Python](https://img.shields.io/badge/Python-3.10%2B-09090B?style=flat-square&logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-09090B?style=flat-square&logo=react&logoColor=61DAFB)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-v4-09090B?style=flat-square&logo=tailwindcss&logoColor=38BDF8)
![Flask](https://img.shields.io/badge/Flask-3.x-09090B?style=flat-square&logo=flask&logoColor=white)
![Platform](https://img.shields.io/badge/Source-Amazon%20Music-0284C7?style=flat-square)

<br />

<img src="assets/amazoe-hero-poster.jpg" alt="Amazoe Studio Showcase" width="100%" />

</div>

---

## Overview

**Amazoe** is a fast, lightweight, self-hostable web studio and REST API built exclusively for **Amazon Music**. It fetches clean lossless and high-quality audio (**FLAC 24-bit/16-bit, ALAC 24-bit/16-bit, MP3 320k, AAC, Best Source**) with full embedded artwork and metadata — stripping ugly track-number prefixes like `01 -` automatically.

If your selected quality (for example **FLAC 24-bit Hi-Res**) isn't available for a track, Amazoe automatically steps down to the best available Amazon Music tier and displays a clear English notice explaining the exact delivered quality.

---

## How It Works

<img src="assets/amazoe-workflow-poster.jpg" alt="How Amazoe Works — 4 Step Workflow" width="100%" />

1. **Paste Amazon Music Link** — Drop any `music.amazon.*` track or album link.
2. **Instant Preview** — `amazoe/preview.py` fetches album art, title, and artist via OpenGraph metadata.
3. **Fetch with Smart Quality Fallback** — Runs the bundled **Antra** engine locked to `sources_enabled: ["amazon"]` for speed. Steps down cleanly (`lossless-24 → lossless-16 → source`) when a higher tier isn't available.
4. **Clean Name, 48h Cache, Upload & Wipe** — Strips leading track numbers (`01 -`, `02.`) while keeping all tags/artwork intact, uploads to **tmpfiles.org** (**48-hour** link, zero server disk kept), caches metadata in both browser `localStorage` & server RAM for instant repeat downloads, streams exact spaced filenames through `/api/save`, and deletes local temp files immediately.

---

## Modular Architecture

<img src="assets/amazoe-architecture-poster.jpg" alt="Amazoe Architecture Diagram" width="100%" />

```text
Amazoe/
├── main.py                      # Clean Flask entrypoint
├── requirements.txt             # Python dependencies
├── assets/                      # Logo and 16:9 documentation posters
├── amazoe/                      # Modular Flask backend package
│   ├── __init__.py              # App metadata & version
│   ├── app.py                   # Flask app factory & CORS middleware
│   ├── config.py                # Amazon Music guard, formats, env tuning
│   ├── cache.py                 # Thread-safe job store, ETA & cache cleanup
│   ├── health.py                # Container-aware CPU, RAM, storage & GPU telemetry
│   ├── preview.py               # Amazon Music OpenGraph preview fetcher
│   ├── quality.py               # mutagen quality probe & fallback notice builder
│   ├── uploader.py              # tmpfiles.org temp cloud uploader (signed /dl/ links)
│   ├── worker.py                # Amazon-only engine runner, filename cleaner & fallback
│   └── routes.py                # API Blueprint & compiled React SPA server
├── web/                         # Dark Studio React 19 + Vite + Tailwind v4 + Motion UI
│   ├── src/
│   │   ├── App.jsx              # Studio orchestration & retry-safe polling
│   │   ├── components/          # Header, LinkInput, TrackPreview, QualitySelect, ReadyFiles, ServerPanel
│   │   └── lib/                 # API client & utility helpers
│   └── dist/                    # Production build served directly by Flask
├── antra/                       # Core lossless resolution engine (upstream)
└── antra_shared/                # Shared filename helpers (upstream)
```

---

## REST API

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/preview` | Fetch cover art, title, and artist from `{ "url": "https://music.amazon...." }` |
| `GET` | `/api/health` | Real container CPU, RAM, storage, GPU telemetry, formats, and temp storage config |
| `POST` | `/api/download` | Queue an Amazon Music download `{ "url": "...", "format": "lossless-24" }` |
| `GET` | `/api/status/<job_id>` | Poll progress, ETA, stage, logs, files, quality notice, and telemetry |
| `GET` | `/api/save` | Zero-disk streaming proxy preserving exact spaced filenames from `tmpfiles.org` |
| `GET` | `/files/<job_id>/<file>` | Fallback direct download (auto-deletes job folder right after delivery) |

---

## Quick Start

### 1. Run the Studio (Python)

The compiled React UI is served directly from `web/dist/` — no Node.js required at runtime:

```bash
pip install -r requirements.txt
python main.py
```

Make sure `ffmpeg` is available (or bundled via `imageio-ffmpeg`). Open `http://localhost:8080`.

### 2. Develop the React UI (Optional)

```bash
cd web
pnpm install
pnpm dev
pnpm build
```

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` / `SERVER_PORT` | `8080` | HTTP server port |
| `AMAZOE_CACHE_MAX_AGE` | `600` | Auto-clean threshold for temp files (seconds) |
| `AMAZOE_ENGINE_TIMEOUT` | `110` | Per-attempt engine timeout (seconds) |
| `AMAZOE_TMPFILES_ENABLED` | `1` | Offload finished tracks to `tmpfiles.org` (`0` disables) |
| `AMAZOE_TMPFILES_EXPIRE` | `172800` | Temporary link expiration in seconds (`60`–`172800`, default 48 hours) |

---

## Credits & Attribution

- **Amazoe** — Modular Flask backend, Amazon Music Light Studio React UI, clean filename pipeline, quality-fallback notices, telemetry, visual assets, and assembly by **[Umang Sattawan](https://github.com/UmangSattawan)**.
- **Lossless Resolution Engine** — Core resolution engine (`antra/` & `antra_shared/`) powered by **[Antra](https://github.com/anandprtp/Antra)** by its original author.

> Intended strictly for personal and educational use. Please respect Amazon Music's terms of service and support artists directly.
