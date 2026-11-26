# Cosmic Nix — Architecture

## Process model

```
┌──────────────────────────────────────────────────────────────────────┐
│ Electron main process (frontend/electron/main.cjs)                   │
│                                                                      │
│  ┌───────────────────────┐        ┌──────────────────────────────┐   │
│  │ Flask sidecar         │        │ Native engine                │   │
│  │ backend/server.py     │        │ cosmic_engine.node           │   │
│  │ or cosmic_backend.exe │        │ (frames, effects, scopes)    │   │
│  │ 127.0.0.1:<port>      │        └──────────────────────────────┘   │
│  └──────────┬────────────┘                                           │
│             │ serves the renderer + /api/*                           │
│  ┌──────────▼────────────────────────────────────────────────────┐   │
│  │ BrowserWindow  →  http://127.0.0.1:<port>/                     │   │
│  │ React 19 + Zustand + Three.js                                  │   │
│  └────────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌───────────────────────┐                                           │
│  │ AI daemon (optional)  │  backend/ai_daemon/cosmic_ai_daemon.py    │
│  │ 127.0.0.1:5555        │                                           │
│  └───────────────────────┘                                           │
└──────────────────────────────────────────────────────────────────────┘
```

### Why the renderer is served over HTTP

The renderer is loaded from the Flask sidecar (`http://127.0.0.1:<port>/`), **not**
from `file://`. This is deliberate:

- Relative `/api/...` requests are same-origin — no CORS, no base-URL guessing.
- The CSP only needs `'self'` for scripts and connect targets.
- The same code path works in a browser (`python backend/server.py`) and in
  Electron.
- `file://` fetches are rejected by Chromium, which is why the typed API client
  (`frontend/src/api/client.ts`) previously had zero callers.

### Boot sequence

1. `app.whenReady()` → `startPythonAIDaemon()` (best-effort, never blocks boot).
2. `createWindow()` → `bootRenderer()`.
3. Dev: Vite is reachable → backend is started on **port 5000** (Vite proxies
   `/api` there) → window loads `http://localhost:5173`.
4. Prod: a free loopback port is allocated → sidecar starts → the supervisor
   polls `GET /api/health` every 300 ms (45 s budget) → window loads
   `http://127.0.0.1:<port>/`.
5. If health never succeeds, a dialog offers **Retry / Open Log / Continue
   Offline / Quit**. Offline mode loads the static bundle from disk with
   `file://`, so native-engine features still work while `/api` does not.
6. On quit, the whole sidecar process tree is killed (`taskkill /T /F`).

### Backend discovery order

1. `COSMIC_BACKEND_ROOT` (explicit override).
2. `<repo>/backend` (development).
3. `<resources>/backend` (packaged, frozen `cosmic_backend`).
4. `<resources>/app.asar.unpacked/backend`.

Within a root:

1. `cosmic_backend.exe` / `dist/cosmic_backend.exe` /
   `dist/cosmic_backend/cosmic_backend.exe` → frozen build, no Python needed.
2. `server.py` + a Python that can `import flask, numpy`
   (`COSMIC_BACKEND_PYTHON`, `<root>/venv`, then system Python).

### Data ownership

| Concern | Owner | Location |
|---|---|---|
| Edit document (comp, clips, tracks, effects, keyframes) | `projectStore` (Zustand) + `.cnix` | Debounced autosave via IPC |
| Media catalog, probes, thumbnails, proxies, presets | Flask | `DATA_DIR` |
| Render queue | Electron (native → ffmpeg) | `renders/` |
| UI session (selection, tool, zoom, panel sizes) | `editorStore` / localStorage | Renderer |
| AI features | AI daemon | `backend/ai_daemon` |

`DATA_DIR` is `backend/` in development and `%APPDATA%\Cosmic Nix` when frozen
or when `COSMIC_ROOT` is set. The first frozen launch copies the bundled
`projects.db` into `DATA_DIR` if one does not exist.

## Native engine builds

`cosmic_engine.node` is a Node-API addon, and a `.node` file imports the N-API
symbols **from the executable that loads it**. That makes the target executable
part of the binary:

| Command | Output | Loaded by |
|---|---|---|
| `npm --prefix frontend run engine:build` | `backend/engine_cpp/build/Release-electron/cosmic_engine.node` | Electron (`electron.exe`) |
| `npm --prefix backend/engine_cpp run build` | `backend/engine_cpp/build/Release/cosmic_engine.node` | Node (`node.exe`, unit tests) |

node-gyp normally handles this by delay-loading `node.exe` and hooking the
loader, which needs the MSVC toolchain. This machine only has LLVM-MinGW, so
`backend/engine_cpp/scripts/build-addon.js` instead generates an import library
with `llvm-dlltool` whose `LIBRARY` is the target executable and links against
that. `electron.exe` exports every `napi_*` symbol (145 of them), so the
Electron-linked addon resolves normally.

Because a broken addon crashes the process inside `DllMain` (before any
`try/catch` can run), `main.cjs` probes the binary in a throwaway
`ELECTRON_RUN_AS_NODE` child process first and falls back to the pure-JS
engine (`createFallbackEngine`) when the probe fails. The app always boots.

## Build, sign, release

```powershell
# 1. Typecheck + build the renderer
npm --prefix frontend run build

# 2. Freeze the backend (PyInstaller onedir, ~1 s cold start)
powershell -ExecutionPolicy Bypass -File scripts\freeze-backend.ps1

# 3. Package the portable app (re-runs build + addon + freeze, then electron-builder)
npm --prefix frontend run pack:exe

# 4. Sign every produced .exe/.dll with the local "Cosmic Nix" certificate
npm --prefix frontend run sign

# Or all at once (build -> freeze -> package -> sign -> verify):
npm --prefix frontend run release:win
```

`scripts/verify-release.ps1` (`npm run verify:release`) then checks the built
artifact without opening the UI: portable `.exe` present, signature status,
frozen backend `/api/health`, renderer assets served, first-run data seeding and
the presence of the Electron-ABI engine addon.

### Code signing

`scripts/sign-cosmic-nix.ps1` creates a self-signed Authenticode certificate:

- Subject: `CN=Cosmic Nix, O=Cosmic Nix Studio, OU=Creative Studio, C=US`
- EKU: Code Signing, RSA 3072, SHA-256, 5-year validity
- Installed into `CurrentUser\My`, trusted in `CurrentUser\Root` and
  `CurrentUser\TrustedPublisher`
- PFX + password in `scripts/.signing/` (git-ignored)

**Limits:** a self-signed certificate shows "Cosmic Nix" and a valid signature
only on machines that trust it. On a fresh PC SmartScreen still says "Unknown
publisher". For public distribution use an OV/EV certificate or Azure Trusted
Signing; the same script accepts an imported certificate via
`-ForceNewCertificate` plus a PFX import, or you can sign with `signtool` in CI.

## Logs

- Backend: `%APPDATA%\Cosmic Nix\logs\backend.log` (also mirrored to the
  terminal in development).
- The dialog's **Open Log** button opens this file.

## Known gaps

- `frontend/src/api/client.ts` exists but is not yet imported by the UI.
  The document model still lives in Zustand; see `IMPLEMENTATION_PLAN.md`.
- The Flask `/api/render*` queue duplicates Electron's native render queue.
  Electron's is authoritative; the HTTP routes are legacy.
- CPU blur is still a placeholder in the fallback engine path.
- The native engine is built CPU-only here: no CUDA toolkit was found, so
  `getDeviceInfo()` reports `backend: "cpu"`. Installing CUDA and re-running
  `npm run engine:build` re-enables the GPU path.
- The app is signed with a **self-signed** certificate; see the signing section
  for what that does and does not buy on other machines.
