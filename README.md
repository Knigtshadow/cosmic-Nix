# Cosmic Nix

A local-first, GPU-accelerated video editor and compositor for Windows — an
After Effects / Premiere / Resolve hybrid with a custom UI.

Runs entirely on your machine. FFmpeg handles codecs and encoding; the native
`cosmic_engine.node` addon handles frame compositing, effects, LUTs and scopes.
Adobe tools are optional export backends, not requirements.

## Stack

| Layer | Technology |
|---|---|
| Desktop shell | Electron 45 |
| Renderer | React 19, TypeScript, Vite 6, Zustand, Three.js |
| Backend | Flask 3 (Python 3.11), SQLite |
| Native engine | C++ addon (`backend/engine_cpp`) with CUDA + deterministic CPU fallback |
| Media | FFmpeg / ffprobe, NVENC/NVDEC |
| AI | Local Python daemon (`backend/ai_daemon`, ZMQ on 127.0.0.1:5555) |

## Quick start

### Desktop app (recommended)

```powershell
cd frontend
npm install
npm run electron:dev
```

Electron starts the Flask sidecar itself, waits for `/api/health`, then serves
the renderer from `http://127.0.0.1:<port>/`.

### Browser mode

```powershell
cd backend
venv\Scripts\python.exe server.py
```

Then open <http://127.0.0.1:5000>. Vite's dev proxy is not involved in this mode.

### Renderer-only dev loop

```powershell
cd frontend
npm run dev          # http://localhost:5173, /api proxied to :5000
```

Start the Flask backend separately on port 5000.

## Build a Windows release

```powershell
npm --prefix frontend run build              # typecheck + Vite build
npm --prefix frontend run engine:build       # native addon for Electron
scripts\freeze-backend.ps1                   # PyInstaller onedir backend
npm --prefix frontend run pack:exe           # portable .exe
npm --prefix frontend run sign               # Authenticode with "Cosmic Nix" cert
```

One command: `npm --prefix frontend run release:win`.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the process model, boot
sequence, data ownership and native build targets, and
[docs/SIGNING.md](docs/SIGNING.md) for the certificate and its limits.

## Useful commands

| Command | Purpose |
|---|---|
| `npm --prefix frontend run typecheck` | `tsc --noEmit` |
| `npm --prefix frontend run build` | Typecheck + production bundle |
| `npm --prefix frontend run smoke` | Electron smoke suite (needs a build first) |
| `npm --prefix frontend run electron:dev` | Vite + Electron with sidecar |
| `npm --prefix frontend run engine:build` | Native addon for Electron (`Release-electron`) |
| `npm --prefix frontend run backend:freeze` | Frozen backend executable |
| `npm --prefix frontend run sign` | Sign release binaries |
| `npm --prefix frontend run verify:release` | Check a built release end to end |
| `npm --prefix frontend run release:win` | Build + freeze + package + sign + verify |

## Project layout

```
backend/
  server.py             Flask app + /api/health
  system1..25_*.py      Feature modules (imported lazily by routes)
  engine_cpp/           Native addon (compositing, effects, scopes)
  ai_daemon/            Local AI daemon (ZMQ)
  static/               Built renderer + HTML entry
frontend/
  electron/             main.cjs (shell + sidecar supervisor), preload.cjs
  src/                  React renderer
  smoke_test_workstation.cjs
scripts/
  sign-cosmic-nix.ps1   Local Authenticode signing
  freeze-backend.ps1    PyInstaller build
docs/
  ARCHITECTURE.md
```

## Status

The editor is usable for local editing and native-engine preview. The largest
open work is consolidating the document model, wiring the typed API client, and
completing the effect/render unification described in
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## License

MIT
