# P00-02 · Frontend Inventory — Entry Points, Build Paths & Source-of-Truth

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Executive Summary

**Three distinct frontend implementations exist in the repository. Only ONE is the active production frontend.**

| # | Implementation | Path | Mount point | Offline? | Status |
|---|---|---|---|---|---|
| 1 | React + TS (production) | `frontend/src/` | `/` | ✅ Yes | **ACTIVE** |
| 2 | In-browser Babel JSX | `backend/static/index.html` | `/design` | ✅ Yes | Archive copy |
| 3 | Pre-rename snapshot | `cosmic-Nix/frontend/` | (separate repo) | ❌ No (6 CDN refs) | Stale/frozen |

> **Source of truth:** `frontend/src/` (React + TypeScript), built by Vite into `backend/static/vite/`.

---

## 2. Active production frontend — `frontend/` (React + TypeScript + Vite)

### 2.1. Build configuration

| File | Lines | Role |
|---|---|---|
| `frontend/package.json` | — | Dependencies, scripts, Tauri references |
| `frontend/vite.config.ts` | 49 L | Vite config: `base: '/vite/'`, `outDir: '../backend/static/vite'`, `emptyOutDir: true` |
| `frontend/tsconfig.json` | — | TypeScript resolution (`.ts`, `.tsx`, `.js`, `.jsx`, `.json`, alias `@`) |
| `frontend/vitest.config.ts` | 25 L | Vitest config: jsdom, `./src`, setup `./src/test/setup.ts` |
| `frontend/tailwind.config.js` | — | Tailwind CSS (phoenix palette) |
| `frontend/postcss.config.js` | — | PostCSS pipeline |
| `frontend/playwright.config.ts` | — | Playwright E2E config |

### 2.2. Source entry point chain

```
frontend/index.html          (2,642 L, 179 KB)  — design shell, served by Flask at /
  └── /vite/main.js (built)   — imports React, mounts to #react-root
       ↓
frontend/src/main.tsx         (27 L)             — createRoot(document.getElementById('react-root'))
  ↓
frontend/src/app.tsx          (~60 L)            — CosmicApp + side-effect imports
  ↓
frontend/src/components/CosmicApp.tsx   (122 L)  — workspace shell (Cosmos + Crimson)
  ├─ frontend/src/components/cosmic/CosmicWorkspace.tsx  — node-graph workspace
  └─ frontend/src/components/crimson/CrimsonWorkspace.tsx — timeline workspace
```

**Critical detail:** `frontend/index.html` uses `id="react-root"` as the mount point (line 2640), and `frontend/src/main.tsx` mounts at line 22: `document.getElementById('react-root')`.

### 2.3. `frontend/index.html` — the design shell (2,642 lines)

This is the **hand-maintained design shell** that is the source for the Vite build. It contains:

- **Offline vendored scripts** at top: `/vite/vendor/tailwind.min.js`, `/vite/vendor/lucide.min.js`, `/vite/vendor/fonts.css`
- **2,640 lines** of static HTML/CSS/Vanilla-JS that implements the UI shell (panels, nodes, timeline, transports)
- `<div id="react-root">` at line 2640
- `<script type="module" src="/vite/main.js">` is injected by Vite at build time (not present in source)

### 2.4. Source file inventory (58 TypeScript/TSX files)

```
frontend/src/
├── main.tsx              (27 L)          — React entry, createRoot
├── app.tsx               (~60 L)         — side-effect imports + CosmicApp
├── styles.css            (~405 L)        — full phoenix design stylesheet
├── styles/variables.css  (4,137 B)       — second token set (competing palette)
├── arch/
│   └── cosmicSystems.ts  — system registry (10 nodes)
├── app_old.ts            (1,888 L)       — ⚠️ LEGACY vanilla JS (see §5)
├── ai/
│   ├── ai-client.ts (157) · ai-panel.ts (168)
├── api/
│   ├── api-client.ts (1,986) · client.ts (113)
├── components/             (30+ files)
│   ├── CosmicApp.tsx (122) · AppShell.tsx (932) · Timeline.tsx (322) · ...
│   ├── cosmic/             — CosmicWorkspace (560) + 8 node components
│   ├── crimson/            — 13 panel components (MediaLibrary 563, LayerPanel 487, ...)
│   └── Icon.tsx, ExporterModal, Inspector, RecoveryPrompt, etc.
├── engines/                (6 files)
│   ├── projectEngine.ts (487) · keyframeEngine.ts (400) · mediaEngine.ts (212) ·
│   ├── compEngine.ts (160) · folderEngine.ts (139) · waveformEngine.ts (300)
├── interaction/            (4 files)
│   ├── interact-manager.ts (200) · interact-manager.ts · dnd-timeline.ts (200) · gsap-helpers.ts (207) · panel-resize.ts (102)
├── rendering/              
│   ├── compositor.ts (399) · shader-pipeline.ts (253) · three-3d.ts (476) ·
│   ├── layer-quad.ts (104) · 3d-viewport.ts (67) · effects/effect-chain.ts (95)
│   ├── proxy-cache.ts (69) · virtualized-timeline.ts (93) · types.ts
├── stores/                 (9 files)
│   ├── appStore.ts (462) · undoStore.ts (340) · timelineStore.ts (331)
│   ├── workspaceStore.ts (191) · preferencesStore.ts (135) · propertyStore.ts (188)
│   ├── editor-store.ts (173) · editor-machine.ts (188) · selectionStore.ts (65) · index.ts
├── ui/
│   ├── shadcn-primitives.ts (243) · react-ui.ts (163) · react-app.tsx
├── media/
│   └── media-engine.ts (677)
├── panels/                 — conform.tsx, keyframes.tsx, stabilize.tsx, storyboard.tsx
├── react/
│   ├── app.tsx (1,100 L)   — ⚠️ OLD React App (Phase 9 full adoption, see §5)
│   └── react-entry.tsx (2,621 B)
├── test/
│   ├── setup.ts
│   ├── api-client.test.ts
│   ├── app-mount.test.tsx
│   └── undoStore.test.ts
├── api/, interaction/, media/, panels/, rendering/, stores/, ui/  (see above)
├── types/
│   └── global.d.ts
├── utils/
│   └── toast.ts (136 L)
├── public/                 — vendor/ (empty dir in source, populated at build)
└── package-lock.json
```

**Total source:** 21,021 lines TS/TSX.

### 2.5. Build output — `backend/static/vite/` (generated, 11 files)

```
backend/static/vite/
├── index.html           (2,645 L)  — BUILT version of frontend/index.html
├── main.js            (440 KB)    — entry bundle (React app)
├── main.js.map
├── main.css             (54 KB)
├── react-vendor.js
├── react-vendor.js.map
├── three-vendor.js
├── three-vendor.js.map
├── interact.min.js
├── interact.min.js.map
└── vendor/              — vendored runtime deps
    ├── react.production.min.js
    ├── react-dom.production.min.js
    ├── babel.min.js
    ├── tailwind.min.js
    ├── three.min.js
    ├── lucide.min.js
    ├── fonts.css
    ├── fontawesome/css/all.min.css
    └── fontawesome/webfonts/{fa-solid-900.woff2, fa-brands-400.woff2, fa-regular-400.woff2, fa-v4compatibility.woff2}
```

### 2.6. Flask routing to the frontend

From `backend/server.py` line 208–217:

```python
@app.route('/')
def serve_index():
    app_dir = DESIGN_FILE_DIR / 'vite'      # backend/static/vite/
    if (app_dir / 'index.html').exists():
        return send_from_directory(str(app_dir), 'index.html')
    return send_from_directory(str(DESIGN_FILE_DIR), 'Cosmic-nix-update1-12.html')
```

**So `/` serves `backend/static/vite/index.html`** — the Vite build artifact (which mounts React at `#react-root`).

### 2.7. Tests

| Path | Framework | Tests |
|---|---|---|
| `frontend/src/test/{api-client,undoStore,app-mount}.test.ts*` | Vitest | 3 unit test files |
| `frontend/src/test/setup.ts` | — | `@testing-library/jest-dom` setup |
| `frontend/e2e/workspace.spec.ts` | Playwright | 13 E2E tests (workspace, nodes, wiring, inspector) |

---

## 3. Old design HTML files (served at `/design`)

These are standalone HTML files (no React build step) that share the same design but are served from `/design`:

| File | Lines | Root div | CDN? | Served at |
|---|---|---|---|---|
| `backend/static/index.html` | 1,272 L | `#root` (Babel JSX) | ✅ No (vendored) | Not directly (file exists) |
| `backend/static/Cosmic-nix-update1-12.html` | 1,272 L | `#root` (Babel JSX) | ✅ No (vendored) | `/design` |
| `backend/static/Cosmic-nix-update1-13.html` | — | `#root` | ✅ No | archive |
| `backend/static/Cosmic-nix-update1-14.html` | — | `#root` | ✅ No | archive |

These files are 1,272 lines and contain the **entire application as in-browser Babel JSX** (960 lines of JSX at line 311–1271). They are NOT the active frontend — `/` serves the Vite build artifact instead.

---

## 4. Dead / redundant frontend files

| File | Lines | Status | Owner |
|---|---|---|---|
| `frontend/src/app_old.ts` | 1,888 L | ⚠️ Legacy vanilla JS | `src/arch/cosmicSystems.ts` is the only ref |
| `frontend/src/react/app.tsx` | 1,100 L | ⚠️ Old React App (Phase 9) | `src/react/react-entry.tsx` |
| `frontend/src/react/react-entry.tsx` | 2,621 B | ⚠️ Side-effect import | imported by `app.tsx` |
| `frontend/public/` | — | Empty | — |

### 4.1. `app_old.ts` analysis

- 1,888 lines of vanilla JS implementing timeline, node wiring, panels, transport.
- Imports from `./rendering/*`, `./stores/*`, `./media/*`, `./ai/*` — same modules as the active code.
- Uses `id="react-root"` (same as current `main.tsx`).
- **Not imported by `app.tsx`** (the active entry) — `app.tsx` imports `CosmicApp` from `./components/CosmicApp.tsx`, not `app_old.ts`.

### 4.2. `react/app.tsx` analysis

- 1,100 lines — the old pre-React-adoption App (Phase 9).
- Renders an inline "Video Editor AI" layout with `MenuBar`, `TopBar`, `WorkspaceStrip`, `CosmicWorkspace`, `CrimsonWorkspace` as inline JSX (not importing from `components/`).
- **Imported by** `src/arch/cosmicSystems.ts` (line 17): `import './react/app'` — this is a side-effect import, meaning the component definitions are loaded but the `App()` export is NOT used by the active rendering path.
- The active `App()` is in `frontend/src/react/app.tsx` at line 1020: `export function App()` — but this is the OLD inline version.

---

## 5. Tauri — NOT PRESENT (see P00-06-01)

- `frontend/package.json` has scripts `"tauri": "tauri dev"` and `"tauri:build": "tauri build"`
- No `src-tauri/` directory, no `tauri.conf.json`, no `Cargo.toml`, no `*.rs` files
- `cargo` and `rustc` are not installed
- `@tauri-apps/*` is not in any `package.json`

---

## 6. Build output verification

### 6.1. TypeScript compilation

```
npx tsc --noEmit → exit 0, clean
```

### 6.2. Offline verification pattern

```bash
# Per cosmic-nix-offline rule — the served HTML must have zero external URLs
grep -c "https\?://" backend/static/vite/index.html   → 0
grep -c "https\?://" frontend/index.html               → 0
grep -c "https\?://" backend/static/index.html         → 0
```

### 6.3. Vendor verification

```bash
# Per cosmic_nix_updater.py check_vendor_complete()
ls backend/static/vite/vendor/react.production.min.js     ✅
ls backend/static/vite/vendor/react-dom.production.min.js  ✅
ls backend/static/vite/vendor/babel.min.js                   ✅
ls backend/static/vite/vendor/tailwind.min.js              ✅
ls backend/static/vite/vendor/three.min.js                 ✅
ls backend/static/vite/vendor/fontawesome/css/all.min.css  ✅
ls backend/static/vite/vendor/fontawesome/webfonts/*       ✅
```

All 10 required vendor assets present.
