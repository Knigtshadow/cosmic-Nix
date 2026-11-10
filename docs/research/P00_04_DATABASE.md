# P00-04 · Database, Storage & External Media Dependencies

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Database — `backend/projects.db` (SQLite)

### 1.1. Connection & Engine

| Setting | Value |
|---|---|
| Engine | SQLite 3 (Python stdlib `sqlite3`) |
| Location | `backend/projects.db` |
| Threading | `check_same_thread=False` (safe for Flask dev server) |
| Row factory | `sqlite3.Row` (dict-like access) |
| Connection | `DATABASE_PATH` from `config.py` |

```python
# backend/database.py (simplified)
import sqlite3
conn = sqlite3.connect(str(DATABASE_PATH), check_same_thread=False)
conn.row_factory = sqlite3.Row
```

The schema layer preserves a PostgreSQL migration path (per `ARCHITECTURE_CONTRACTS.md` P01.10) even though SQLite is the active engine.

### 1.2. Schema — 12 tables

| Table | Purpose | Primary Key |
|---|---|---|
| `projects` | Project metadata | `id` |
| `tracks` | Timeline tracks | `id` |
| `clips` | Timeline clips | `id` |
| `transitions` | Transitions | `id` |
| `effects` | Effect stacks | `id` |
| `keyframes` | Property keyframes | `id` |
| `markers` | Timeline markers | `id` |
| `render_jobs` | Render queue | `id` |
| `ml_results` | ML inference results | `id` |
| `thumbnails` | Thumbnail cache | `id` |
| `system_settings` | Settings | `key` |
| `project_versions` | Version snapshots | `id` |

**Additional tables** observed in `system11_render.py` / `system3_timeline.py`: `nodes`, `connections` (compositor node graph).

### 1.3. Database initialization

`database.py` initializes the schema at startup (idempotent `CREATE TABLE IF NOT EXISTS`). The full schema is defined in `init_db()` (657 L). No migrations framework (Alembic/Flask-Migrate) is present.

---

## 2. Filesystem storage layout

```
D:/AI projects/Applications/Cosmic_Nix/
├── backend/
│   ├── projects.db              # SQLite database (runtime)
│   ├── models/                  # ONNX model cache (runtime)
│   ├── thumbnails/              # Thumbnail cache (runtime)
│   ├── static/                  # Served at web root (/static)
│   │   ├── index.html           # Design HTML (Babel JSX, #root)
│   │   ├── Cosmic-nix-update1-12.html   # Served at /design
│   │   ├── Cosmic-nix-update1-13.html
│   │   ├── Cosmic-nix-update1-14.html
│   │   └── vite/                # Vite build output (runtime, NOT in git)
│   │       ├── index.html       # 2,645 L — React build artifact
│   │       ├── main.js          # 440 KB entry bundle
│   │       ├── main.css
│   │       ├── react-vendor.js
│   │       ├── three-vendor.js
│   │       ├── interact.min.js
│   │       └── vendor/          # Offline vendored deps
│   │           ├── react.production.min.js
│   │           ├── react-dom.production.min.js
│   │           ├── babel.min.js
│   │           ├── tailwind.min.js
│   │           ├── three.min.js
│   │           ├── lucide.min.js
│   │           ├── fonts.css
│   │           └── fontawesome/
│   │               ├── css/all.min.css
│   │               └── webfonts/{fa-solid-900,fa-brands-400,fa-regular-400,fa-v4compatibility}.woff2
│   ├── system1_project_mgr.py
│   ├── system2_media_import.py
│   └── ... (38 .py files)
├── uploads/                     # User-uploaded media (runtime, .gitignore'd)
├── demo_test/                   # Demo/test videos (runtime)
├── renders/                     # Render outputs (runtime)
├── frontend/                    # React+TS source (git repo)
├── cosmic-Nix/                  # Embedded repo (SEPARATE git)
├── updater/                     # Auto-update subsystem
```

---

## 3. Path configuration (from `backend/config.py`)

| Config key | Path | Purpose |
|---|---|---|
| `BASE_DIR` | `Cosmic_Nix/` (project root) | All other paths derive from here |
| `BACKEND_DIR` | `Cosmic_Nix/backend/` | Python modules |
| `DESIGN_FILE_DIR` | `Cosmic_Nix/backend/static/` | Design HTML files, served at `/` |
| `DATABASE_PATH` | `Cosmic_Nix/backend/projects.db` | SQLite database |
| `UPLOAD_FOLDER` | `Cosmic_Nix/uploads/` | User-uploaded media |
| `DEMO_FOLDER` | `Cosmic_Nix/demo_test/` | Demo/test videos |
| `THUMBNAILS_DIR` | `Cosmic_Nix/backend/thumbnails/` | Thumbnail cache |
| `RENDER_OUTPUT_DIR` | `Cosmic_Nix/renders/` | Render outputs |
| `MODELS_DIR` | `Cosmic_Nix/backend/models/` | ONNX model cache |
| `SERVER_HOST` | `127.0.0.1` (env override) | Flask bind host |
| `SERVER_PORT` | `5000` (env override) | Flask port |
| `DEBUG` | `True` | Flask debug mode |
| `MAX_CONTENT_LENGTH` | `16 * 1024 * 1024 * 1024` (16 GB) | Max upload size |

```python
# backend/config.py key pattern (lines 22-26)
BASE_DIR = Path(__file__).parent.parent              # → Cosmic_Nix/
BACKEND_DIR = Path(__file__).parent                   # → backend/
DESIGN_FILE_DIR = BACKEND_DIR / 'static'              # → backend/static/
DATABASE_PATH = BACKEND_DIR / 'projects.db'
UPLOAD_FOLDER = BASE_DIR / 'uploads'
```

---

## 4. External media tools

### 4.1. Installed & available ✅

| Tool | Path | Version |
|---|---|---|
| **FFmpeg** | `ffmpeg` (on PATH) | `n9.0.1-11-ge47273f4d9-20260831` |
| **ffprobe** | `ffprobe` (on PATH) | same build |

Verified via `ffmpeg -version` and `ffprobe -version`.

### 4.2. Optional dependencies (not installed, gracefully degraded)

| Tool | Required by | Expected path | Behavior if absent |
|---|---|---|---|
| **After Effects** | `ae_integration.py`, `ae_render_pipeline.py` | `E:/Adobe Apps/Adobe After Effects 2026/Support Files/aerender.exe` | AE routes return `available: false`; server starts normally |
| **ONNX Runtime** | `ml_engine.py` | Python `onnxruntime` package | `MLEngine.is_available()` → False; AI features degrade |
| **OpenAI Whisper** | `system17_speech.py` | Python `whisper` package | Speech routes return unavailable |
| **PyTorch** | `ml_engine.py` (some models) | Python `torch` package | Degrades gracefully |
| **CUDA / cuDNN** | `system18_gpu_acceleration.py` | `torch.cuda.is_available()` | Falls back to CPU |

### 4.3. Capability detection

The server performs runtime checks at startup and reports status to the frontend via:

```python
# server.py line ~6417 — startup capability report
@app.route('/api/capabilities')
def get_capabilities():
    return jsonify({
        'ffmpeg': bool(shutil.which('ffmpeg')),
        'after_effects': AE_AERENDER.exists() if AE_AERENDER else False,
        'onnx_runtime': ml_engine.is_available(),
        'cuda': torch.cuda.is_available() if torch else False,
        # ...
    })
```

---

## 5. FFmpeg integration

The `render_engine.py` (451 L) constructs FFmpeg command pipelines for:

| Operation | FFmpeg usage |
|---|---|
| Media probing | `ffprobe -v quiet -print_format json -show_format -show_streams` |
| Thumbnail extraction | `ffmpeg -i input -vframes 1 -vf "scale=..." thumbnail.jpg` |
| Video rendering | `ffmpeg -i input -vf "scale=...,format=..." -c:v libx264 -crf 23 output.mp4` |
| Proxy generation | `ffmpeg -i input -vf "scale=..." -c:v libx264 -preset fast proxy.mp4` |
| Audio extraction | `ffmpeg -i input -vn -acodec copy audio.aac` |

Render configurations: `backend/render_engine.py` exposes `RENDER_PRESETS` (27 entries) covering MP4/H.264, ProRes, image sequences, audio-only formats.

---

## 6. ML model storage

ONNX models are cached in `backend/models/`:

```
backend/models/
└── onnx/                    # ONNX Runtime model cache
    ├── whisper_base.onnx    # Speech transcription
    ├── stable_diffusion/    # Image generation (optional)
    └── ...
```

Models are **not** pre-bundled with the repository — they are downloaded on demand via `/api/ae/models/download/<model_name>` or at first use. The local-only constraint means model availability depends on what has been previously downloaded.
