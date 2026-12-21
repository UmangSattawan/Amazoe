<div align="center">

<img src="assets/amazoe-logo.jpg" alt="Amazoe Logo" width="128" height="128" style="border-radius: 28px;" />

# Amazoe

**Modular Hi-Res Lossless Music Studio**

React + Vite UI &middot; Modular Flask API &middot; Low-RAM Engine &middot; Instant Preview

![Python](https://img.shields.io/badge/Python-3.10%2B-0B0D12?style=flat-square&logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-0B0D12?style=flat-square&logo=react&logoColor=61DAFB)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-v4-0B0D12?style=flat-square&logo=tailwindcss&logoColor=38BDF8)
![Flask](https://img.shields.io/badge/Flask-3.x-0B0D12?style=flat-square&logo=flask&logoColor=white)
![RAM](https://img.shields.io/badge/RAM-250--512%20MB-22C55E?style=flat-square)

<br />

<img src="assets/amazoe-hero-poster.jpg" alt="Amazoe Studio Showcase" width="100%" />

</div>

---

## Overview

**Amazoe** is a clean, lightweight, self-hostable music studio web app and REST API for fetching lossless and high-quality audio (**FLAC 24-bit/16-bit, ALAC 24-bit/16-bit, MP3 320k, AAC, Best Source**) from **Spotify, Apple Music, Amazon Music, Tidal, Deezer, Qobuz, and YouTube**.

Built to run comfortably on modest **250–512 MB RAM** containers, Amazoe pairs a sleek **React** interface with a clean, modular **Flask** backend and an auto-cleaning temporary cache.

---

## How It Works

<img src="assets/amazoe-workflow-poster.jpg" alt="How Amazoe Works — 4 Step Workflow" width="100%" />

1. **Paste Link** — Drop any song, album, or supported music link (`Spotify`, `Apple Music`, `Amazon Music`, `Tidal`, `Deezer`, `Qobuz`, or `YouTube`).
2. **Instant Preview** — `amazoe/preview.py` fetches album art, title, and artist via oEmbed with an OpenGraph fallback using minimal memory.
3. **Resolve & Fetch** — Supported streaming links run through the bundled **Antra** lossless resolution engine; other supported web audio URLs fall back cleanly to **`yt-dlp`**.
4. **Save & Clean** — Finished audio is stream-uploaded to **tmpfiles.org** (signed direct link, ~60 min expiry) so server disk stays near zero, with automatic direct-server fallback if needed. Temporary local files are purged immediately.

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
│   ├── config.py                # Paths, formats, domains, env tuning
│   ├── cache.py                 # Thread-safe job store, ETA & cache cleanup
│   ├── health.py                # Container-aware CPU, RAM, storage & GPU telemetry
│   ├── preview.py               # oEmbed + OpenGraph preview resolver
│   ├── uploader.py              # tmpfiles.org temp cloud uploader (signed /dl/ links)
│   ├── worker.py                # Single-job semaphore + engine runners
│   └── routes.py                # API Blueprint & compiled React SPA server
├── web/                         # React + Vite + Tailwind CSS v4 frontend
│   ├── src/
│   │   ├── App.jsx              # Studio orchestration & live polling
│   │   ├── components/          # Modular UI components
│   │   └── lib/                 # API client & utility helpers
│   └── dist/                    # Production build served directly by Flask
├── antra/                       # Core lossless resolution engine (upstream)
└── antra_shared/                # Shared filename helpers (upstream)
```

---

## Key Features

- **Modern React Studio UI** — Built with React 19, Vite, Tailwind CSS v4, Lucide icons, and subtle `motion` transitions respecting `prefers-reduced-motion`.
- **Instant Metadata Preview** — Shows cover art, track title, artist, and platform badge with a structural loading skeleton before you start downloading.
- **Full Format Control** — Choose between `FLAC 16-bit`, `FLAC 24-bit`, `ALAC 16-bit`, `ALAC 24-bit`, `MP3 320 kbps`, `AAC`, or `Best Source`.
- **Low-RAM Execution** — Single-job semaphore, bounded 4 KB log buffer, `MALLOC_ARENA_MAX=2`, `OMP_NUM_THREADS=1`, and explicit `gc.collect()` after cleanup.
- **Live Telemetry & Console** — Collapsible 2×2 hardware grid exposing real container CPU%, RAM (`cgroup`), storage quota, and GPU status (when available), plus color-coded copyable logs.
- **Zero Permanent Storage** — Finished tracks offload to `tmpfiles.org` signed direct links (60 min expiry) and local temp files are wiped immediately. Automatic `/files/...` fallback deletes right after download.

---

## REST API

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/preview` | Fetch cover art, title, artist, and platform from `{ "url": "..." }` |
| `GET` | `/api/health` | Server health, CPU%, RAM usage, app version, and supported formats |
| `POST` | `/api/download` | Queue a job with `{ "url": "...", "format": "lossless-16" }` |
| `GET` | `/api/status/<job_id>` | Poll job progress, ETA, stage, logs, files, and server health |
| `GET` | `/files/<job_id>/<file>` | Download output file (auto-deletes job folder right after delivery) |

---

## Quick Start

### 1. Run the Studio (Python)

The prebuilt React UI is served directly by Flask from `web/dist/`, so Node.js is **not** required to run the server:

```bash
pip install -r requirements.txt
python main.py
```

Make sure `ffmpeg` is available on your system (or via `imageio-ffmpeg`). Open `http://localhost:8080`.

### 2. Develop the React Frontend (Optional)

Use `pnpm` for frontend development:

```bash
cd web
pnpm install
pnpm dev       # Dev server with /api & /files proxy to :8080
pnpm build     # Rebuild production bundle into web/dist/
```

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` / `SERVER_PORT` | `8080` | HTTP server port |
| `AMAZOE_CACHE_MAX_AGE` | `600` | Auto-clean threshold for temp files (seconds) |
| `AMAZOE_TMPFILES_ENABLED` | `1` | Offload finished tracks to `tmpfiles.org` (`0` disables) |
| `AMAZOE_TMPFILES_EXPIRE` | `3600` | Temporary link expiration in seconds (`60`–`172800`) |

---

## Credits & Attribution

- **Amazoe** — Architecture refactor, modular Flask backend, React UI, preview system, health monitoring, visual assets, and assembly by **[Umang Sattawan](https://github.com/UmangSattawan)**.
- **Lossless Resolution Engine** — Core resolution engine (`antra/` & `antra_shared/`) powered by **[Antra](https://github.com/anandprtp/Antra)** by its original author. Full credit for the underlying resolution system belongs to the upstream project.
- **Fallback Audio Extraction** — Non-Antra URLs use **[yt-dlp](https://github.com/yt-dlp/yt-dlp)**.

> This project is intended strictly for personal and educational use. Please respect the terms of service of the streaming platforms you access and support artists directly.
