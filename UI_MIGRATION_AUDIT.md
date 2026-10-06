# UI_MIGRATION_AUDIT.md

**Directive:** COSMIC NIX — DESIGN MIGRATION DIRECTIVE
**Worktree:** `.worktrees/Bug_Fixes` (branch `Bug_Fixes`)
**Date:** 2026-10-05
**Status:** READ-ONLY INVESTIGATION COMPLETE — **BLOCKED pending design-target clarification**

---

## 0. Executive summary

The investigation surfaced a structural fact the directive did not anticipate:
**there are two competing "latest designs" in the tree, and the one the running app
actually serves is a *static HTML app* that is separate from the React source.**

This is not a cosmetic ambiguity — it changes what "migrate the design into React" means.
Section 3 below documents it. **Implementation is paused** per §15 (two requirements
directly conflict) until the target is confirmed.

Everything else in the directive is achievable and mapped below.

---

## 1. Architecture as it actually is

```
frontend/index.html  (182 KB)  ── the REAL Vite entry
        │  contains: CDN tailwind + lucide, the FULL Phoenix v4.5 static app
        │  (nav, workspace strip, panels, timeline, node canvas, modals)
        │  …and at the very end:
        │      <div id="react-root"></div>
        │      <script type="module" src="/src/main.tsx">
        ▼
frontend/src/main.tsx  →  app.tsx  →  components/CosmicApp.tsx
        │
        │   CosmicApp = thin shell:
        │     header "CREATIVE STUDIO PHOENIX v4.5"
        │     [Cosmos | Crimson] toggle
        │     → CosmicWorkspace  (node graph, 560 lines)
        │     → CrimsonWorkspace (NLE panels, 138 lines)
        ▼
frontend/vite.config.ts   outDir: ../backend/static/vite
        ▼
backend/static/vite/  (GENERATED — main.js 440 KB, react-vendor.js, three-vendor.js, main.css)
        ▼
backend/server.py  @app.route('/')  →  backend/static/Cosmic-nix-update1-12.html   ← the served page
                   static_url_path='' serves backend/static/** at the web root
```

**The served page (`/`) is NOT the React app.** It is `backend/static/Cosmic-nix-update1-12.html`,
a static Phoenix HTML app with its own vanilla JS (nodes, wiring, timeline, panels).
The React app is only reachable when the Vite-built `index.html` is served at `/vite/index.html`.

This matches the memory note: *"Flask serves `backend/static/index.html` … `/` serves
`backend/static/Cosmic-nix-update1-12.html` via DESIGN_FILE_DIR."*

---

## 2. Design inventory — the served design (`Cosmic Nix.html`, 1273 lines, 94,591 bytes)

SHA256 prefix `93bdb69e59a2e717`. Title: **"Creative Studio - Dark Phoenix Motion Suite & Cosmos"**.
Offline-clean: **0 external `http(s)://` references** (all libs via `/vite/vendor/*`).

### 2.1 Structure
| Layer | Elements |
|---|---|
| Menu bar | File, Edit, Composition, Layer, Effect, Tools, View, Window, Preferences, Help; "Local AI Engine Active" status; "Workspace: Default" |
| Cosmic toggle strip | `#cosmic-workspace-toggle`, COSMOS INACTIVE/ACTIVE indicator |
| Top bar | play / skip-back / skip-forward / repeat, main timecode `00:00:14:12`, Safe Margins, Export |
| Workspace strip | WORKSPACE tabs: Edit, Color, Fusion, Fairlight, Motion; Panels/Scopes/AI Tools dropdowns; 9 canvas tools (V, C, T, S, transition, 3D cam, H, Z, P) |
| Floating docks | `#scopes-panel`, `#effect-controls-panel`, `#effects-panel`, `#ai-panel`, `#color-panel`, `#audio-panel`, `#deliver-panel`, `#captions-overlay`, `#project-panel` |
| Center canvas | `#canvas-viewport` (dot-grid), `#cosmic-stars-canvas`, floating `#preview-monitor`, `#svg-wiring-layer`, `#canvas-content`, `#minimap`, canvas + node context menus |
| Timeline | `#timeline-dock`, resize handle, toolbar (Sequences, AI Edits, timeline-mode select, zoom), track headers (V3/V2/V1, A1/A2), ruler, lanes, clips, playhead, master fader |
| Status bar | project name, selection, zoom, Keyboard Shortcuts |
| Overlays | `#shortcut-overlay` (full command map), `#export-modal`, `#toast-container`, `#cosmic-search-modal`, `#cosmic-properties-drawer` |

### 2.2 Design tokens
- Colors: `brand.blue #0A84FF`, `brand.red #FF453A`, `brand.green #28BC4E`, `brand.orange #FF9F1C`, `brand.muted #86868B`, `brand.text #F5F5F7`; purple `#BF5AF2`, cyan `#32ADE6`, pink `#FF375F`
- Type: Inter (UI), JetBrains Mono (timecode/numeric); sizes 8–11 px dominant (very dense)
- Glass: `.glass-panel` rgba(28,28,30,.65) blur(40px); `.liquid-glass` gradient + purple pulse; `.editor-dock` rgba(18,18,20,.96) blur(28px)
- Effects: `.workflow-node` glass + hover border, `.wire-path` glow + `drop-shadow`, `.active-wire` dash-flow, `.cosmic-glowing-slider`, `.kf-diamond`, `.playhead-cap`
- Responsive: 5 media-query blocks (1200/980/900/760/520 px) + `clamp()`/container queries; `prefers-reduced-motion` honored
- Behaviors in JS: canvas pan/zoom (Ctrl+wheel), node drag, port wiring with **connection-rule validation** (typed nodes + error toasts), preview-window drag, timeline-mode switching (AE/Premiere/Resolve), collapsible docks, cosmic-mode starfield, minimap sync

### 2.3 The other "latest design"
`Project Design/Update/Crimson and Cosmic - redesigned.html` (92,322 bytes, title "Cosmic Nix - AE Motion Suite")
is declared the **active UI/UX source** by `Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md`
("The active UI implementation remains: `Crimson and Cosmic.html`"). It **already contains a
React mount + `/vite/main.js` loader** — i.e. it is the design that was *authored to host* the React app.
It is currently **not offline-clean** (Google Fonts + a Gemini TTS endpoint URL).

**→ These two designs disagree about what the app should look like. This is the blocker.**

---

## 3. React application inventory

- **Entry:** `frontend/src/main.tsx` → `app.tsx` → `CosmicApp.tsx`. Uses `#react-root`.
- **Total TS/TSX:** ~20,939 lines across `frontend/src`.
- **Components:** `components/cosmic/*` (CosmicWorkspace 560, CosmicNode 173, StarfieldCanvas 157, NodeGraphCanvas 109, MediaNode, TransformNode, LumetriNode, CompNode, PreviewNode, FloatingAIPrompt); `components/crimson/*` (MediaLibrary 563, LayerPanel 487, ContextualInspector 474, CompositionPanel 428, RenderQueue 391, ProjectManager 371, TimelineShell 280, AudioMixer 277, EffectsPanel 225, PreviewPanel, InspectorPanel, ProjectPanel, CrimsonWorkspace 138); plus `AppShell.tsx` (932 — full static-app clone, currently unmounted), `Timeline.tsx`, `EffectControls.tsx`, `ExportModal.tsx`, `TopBar.tsx`, `Inspector.tsx`, `ProjectPanel.tsx`, `RecoveryPrompt.tsx`, `Stabilize.tsx`, `TabSelector.tsx`, `TransformPreview.tsx`, `Icon.tsx`.
- **Stores (Zustand):** `appStore` (462), `undoStore` (340), `timelineStore` (249), `workspaceStore` (191), `propertyStore` (188), `editor-store` (173), `preferencesStore` (135), `selectionStore`, `editor-machine` (XState).
- **Engines:** `projectEngine` (487), `keyframeEngine` (400), `waveformEngine` (300), `mediaEngine` (212), `compEngine` (160), `folderEngine` (139).
- **Rendering:** `three-3d` (476), `compositor` (399), `shader-pipeline` (253), `layer-quad`, `proxy-cache`, `effects/effect-chain`, `virtualized-timeline`, `3d-viewport`.
- **Interaction:** `gsap-helpers` (207), `dnd-timeline` (200), `interact-manager` (200), `panel-resize` (102).
- **API:** `api/api-client.ts` (1986), `api/client.ts` (113), `ai/ai-client.ts`, `ai/ai-panel.ts`.
- **Styling:** `styles.css` (405 lines, "Phoenix Theme" — `#0d0f12` bg, `#6366f1` accent, `.phoenix-panel/.phoenix-node`), `styles/variables.css`, `components/AppShell.css`, `tailwind.config.js`.
- **Tests:** `e2e/workspace.spec.ts` (13 Playwright tests, baseURL `localhost:5173`), `src/test/api-client.test.ts`, vitest.
- **Duplicate/dead:** `app_old.ts` (1,888), `react/app.tsx` (1,100, not imported), `frontend/static/index.html` (CDN Babel-based React app, unreferenced by the build), `components/CrimsonWorkspace.tsx` (top-level) vs `crimson/CrimsonWorkspace.tsx`.

**Key mismatch:** the E2E tests assert the *Crimson/Phoenix* React app (`bg-[#6366f1]`,
"Video Source", "Layers Hub", "Astral Inspector") — i.e. the React app's own design,
**not** the Dark-Phoenix static design served at `/`.

---

## 4. Design → React mapping (draft, pending target confirmation)

| Design element (served Dark-Phoenix HTML) | Existing React target | Gap |
|---|---|---|
| Menu bar | `TopBar.tsx` | visual only |
| Workspace strip + tabs | `TabSelector.tsx`, `workspaceStore` | partial |
| Node canvas + typed ports + rule-validated wires | `cosmic/CosmicWorkspace`, `CosmicNode`, `NodeGraphCanvas` | **already implemented** (port/wire visuals differ) |
| Cosmic starfield | `cosmic/StarfieldCanvas` | implemented |
| Floating preview monitor (draggable) | `cosmic/PreviewNode` | implemented |
| Effects dock / presets | `EffectControls.tsx`, `crimson/EffectsPanel` | partial |
| AI dock | `AIPanel.tsx`, `ai/ai-panel` | partial |
| Color page / wheels | `crimson/ContextualInspector` | partial |
| Fairlight mixer | `crimson/AudioMixer` | implemented |
| Deliver / render queue | `crimson/RenderQueue`, `ExportModal` | implemented |
| Captions / transcript | `panels/*` | partial |
| Project & media bin | `crimson/MediaLibrary`, `ProjectPanel` | implemented |
| Timeline (lanes, clips, playhead, modes) | `Timeline.tsx`, `crimson/TimelineShell`, `timelineStore` | implemented (visual differs) |
| Shortcut overlay | — | **missing** |
| Scopes panel | — | **missing** (visual-only in design) |
| Context menus | — | **missing** |
| Minimap | — | **missing** |

Most capability already exists in React; the migration is primarily **layout/visual/theme
alignment + wiring the missing chrome**, not a rebuild.

---

## 5. Sync / overwrite risk assessment (§9 of directive)

| Script | Writes | Touches React source? | Risk |
|---|---|---|---|
| `sync_design.py` | `backend/static/index.html`, `backend/static/vite/index.html` | **No** | Low — but it **does** overwrite `backend/static/vite/index.html`, which is Vite output |
| `restore_design.py` | 6 roots incl. `backend/static/vite/index.html` | **No** | Low–Medium (same note) |
| `update_frontend_design.py` | `backend/static/index.html` | **No** | Low; points at an absolute path outside the repo |
| `watch_sync.py` | delegates to `sync_design.py`; spawns an agent | **No** | Medium (auto-spawns agent on file change) |

**Finding:** no script currently overwrites `frontend/src/`. The real hazard is the
**reverse direction** — `sync_design.py` and `restore_design.py` write into
`backend/static/vite/index.html`, which `vite build` (`emptyOutDir: true`) also owns.
Each side silently clobbers the other. Hardening is needed, but it is a *config/ownership*
fix, not a React-source protection fix.

---

## 6. Offline rule status (memory: "must never load from CDNs")

| Root | CDN refs? |
|---|---|
| `Cosmic Nix.html` | ✅ none |
| `backend/static/index.html` | ✅ none |
| `backend/static/Cosmic-nix-update1-12.html` | ✅ none |
| `backend/static/Cosmic-nix-update1-13.html` | ✅ none |
| `frontend/index.html` | ❌ tailwind, lucide, Google Fonts |
| `frontend/static/index.html` | ❌ react, react-dom, babel, tailwind, three, fontawesome |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | ❌ Google Fonts, Gemini endpoint |

---

## 7. Blocking conflict (why implementation is paused)

1. The directive calls the design a **reference only** and names React the single source of truth.
2. But the running app's `/` is a **static HTML application** whose entire functionality
   (nodes, wiring, timeline, panels) lives in inline vanilla JS — not in React.
3. Two files each claim to be "the latest design": the Dark-Phoenix file actually served
   (`Cosmic Nix.html`), and the Crimson/AE-Motion-Suite file declared active by the
   continuation doc (`Project Design/Update/Crimson and Cosmic - redesigned.html`).
4. The E2E suite asserts a *third* look (the Phoenix React app).

Choosing wrong here means rewriting the wrong UI. Per §15 this is a stop condition.

---

## 8. Recommended path (for confirmation)

1. **Confirm the target design** (see §7.3).
2. Harden `sync_design.py` / `restore_design.py` so `backend/static/vite/**` is build-owned only.
3. Translate the confirmed design into the existing React components listed in §4 —
   reuse `cosmic/*` and `crimson/*`; add only the missing chrome (shortcut overlay, scopes,
   context menus, minimap).
4. Restore the offline rule in `frontend/index.html` (vendor tailwind/lucide/fonts).
5. Point Flask `/` at the React build; demote the static HTML to reference.
6. Build → TypeScript → Playwright → backend tests → visual + functional validation reports.

---

## 9. Files inspected (read-only)

Design: `Cosmic Nix.html`, `backend/Cosmic Nix.html`, `backend/static/{index,Cosmic-nix-update1-12,Cosmic-nix-update1-13}.html`, `backend/static/vite/index.html`, `frontend/index.html`, `frontend/static/index.html`, `Project Design/Update/Crimson and Cosmic - redesigned.html`, `Project Design/*`, `Project Design/Rollback/*`
Scripts: `sync_design.py`, `restore_design.py`, `update_frontend_design.py`, `watch_sync.py`
Backend: `backend/config.py`, `backend/server.py` (routes), `backend/*.py` (inventory)
Frontend: `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `playwright.config.ts`, `src/**` (inventory + key files), `e2e/workspace.spec.ts`
Docs: `SESSION.md`, `DESIGN_FIX_COMPLETE.md`, `UPDATE_COMPLETE.md`, `CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md`

**Nothing was modified.** No files were created except this audit.
