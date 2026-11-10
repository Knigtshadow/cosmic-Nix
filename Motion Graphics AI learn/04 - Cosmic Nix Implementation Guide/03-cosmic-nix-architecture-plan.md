# 03 — Cosmic Nix Architecture Plan

> The synthesized target architecture: Premiere's editing model × AE's animation/effects model × Resolve's node+color model, compiled to one WebGL2 compositor, one SQLite document, one FFmpeg backend. Every recommendation cites the research docs.

---

## 1. Architecture Principles (from the research)

1. **One execution model (Resolve):** everything compiles to a node graph — the layer stack (Crimson UI) and the node canvas (Cosmic UI) are views over the same graph. Source: `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §6.
2. **NLE semantics for the timeline (Premiere):** tracks, clip instances with per-instance effects/speed, J/K/L, trim verbs, source monitor. Source: `02 - Premiere Pro/01-architecture-and-pipeline.md`, `02 - Premiere Pro/02-timeline-and-editing.md`.
3. **Expression-driven animation (AE):** sandboxed expression engine + control layers + float-time keyframes. Source: `01 - After Effects/03-scripting-and-automation.md`, `01 - After Effects/04-expressions-motion-graphics.md`.
4. **Color pipeline first (Resolve):** ACES via 3D LUTs + log working space, defined before color features exist — colors are wrong without it. Source: `03 - DaVinci Resolve/03-color-page-and-color-science.md`.
5. **Preview WebGL, delivery FFmpeg:** the browser never renders the final; backend owns encode (NVENC on the RTX 5050). Source: `01 - After Effects/06-integration-playbook-for-web-editor.md` §3, `02 - Premiere Pro/04-export-render-pipeline.md`.
6. **SQLite = durable document, Zustand = live model:** live-save semantics (Resolve) with the store as the UI data source. Source: `03 - DaVinci Resolve/01-architecture-and-pages.md` §1.
7. **Performance ladder everywhere (Premiere Mercury + Resolve smart cache):** full-res → proxy → effects-off → wireframe; idle-time background pre-render of heavy regions. Source: `02 - Premiere Pro/01-architecture-and-pipeline.md` §2, `03 - DaVinci Resolve/04-fairlight-and-deliver.md` §5.
8. **Offline-first, always:** all LUTs, shaders, fonts vendored; no CDN. (Project standing rule.)

---

## 2. The Target Stack Map

```
┌─ FRONTEND (React/TS) ────────────────────────────────────────┐
│                                                                │
│  Workspaces (page-style tabs over ONE document):               │
│   ├─ Edit (Crimson timeline: tracks/clips/J-K-L/source mon)    │
│   ├─ Compose (Cosmic node graph: nodes/merges/macros)          │
│   ├─ Color (wheels/curves/qualifiers/scopes — Resolve page)    │
│   └─ Audio (mixer/buses/automation — Fairlight page)           │
│                                                                │
│  ┌─ Expression Sandbox ─┐  ┌─ Node Graph Editor ─────────────┐ │
│  │ (Function ctor,      │  │ (JSON graph model,              │ │
│  │  whitelisted API,    │  │  compiles to pass list,         │ │
│  │  control layers)     │  │  layer stacks = linear subgraphs)│ │
│  └──────────────────────┘  └─────────────────────────────────┘ │
│                                                                │
│  Zustand stores (live model)  ←→  api-client (debounced sync)  │
└──────────────────────────┬─────────────────────────────────────┘
                           │ HTTP (Flask)
┌──────────────────────────▼─────────────────────────────────────┐
│ BACKEND (Python)                                                 │
│  render_engine.py ── FFmpeg worker pool (frame-parallel, NVENC)  │
│    smart rendering: stream-copy untouched segments (PPro 04 §4)  │
│  scopes/detection jobs: scene cut detect, A/V sync (Resolve 01)  │
│  tracker jobs: optical flow + planar homography (Fusion 02 §4)   │
│  captions: whisper.cpp → SRT (system17_speech.py)                │
│  ae_integration.py ── aerender bridge (optional pro tier)        │
│  ml_engine.py ── AI systems 21–25 (suggestions, patterns)        │
│  database.py ── SQLite projects.db (live-save projections)       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. Component Specifications

### 3.1 The Compositor (frontend) — the core deliverable

**Module:** `rendering/` (compositor.ts, shader-pipeline.ts, effect-chain.ts, layer-quad.ts, 3d-viewport.ts, three-3d.ts, proxy-cache.ts)

Required behaviors (each cited):
1. **Node graph execution:** JSON graph → topological pass list (texture in → GLSL op → texture out), compiled on topology change only. (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §6)
2. **Premultiply contract:** premultiply on texture upload, composite premultiplied, unpremultiply at the canvas boundary only. (`01 - After Effects/05-file-formats-and-interchange.md` §4)
3. **Blend vocabulary:** 16+ merge modes + alpha gain + Z-sort option. (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §3)
4. **Per-node masks:** ellipse/rect/polygon masks with feather/invert/boolean-chaining per node. (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §4)
5. **Layer stack = subgraph:** Crimson's layers compile to the same graph as Cosmic's nodes. (`04 - Cosmic Nix Implementation Guide/02-cross-app-comparison.md` §2)
6. **Texture pooling:** free-list framebuffer allocator — the 8GB VRAM discipline. (`01 - After Effects/06-integration-playbook-for-web-editor.md` §5)
7. **Proxy ladder:** full → proxy → effects-off → wireframe, auto-degrading on VRAM pressure. (`02 - Premiere Pro/01-architecture-and-pipeline.md` §2)
8. **Expression evaluation in the frame loop**, not React render. (`01 - After Effects/06-integration-playbook-for-web-editor.md` §3)

### 3.2 The Expression Engine (frontend)

- Sandboxed `Function` constructor, whitelisted pure API, try/catch with last-good-value fallback
- v1 API: `time`, `value`, `wiggle`, `random`/`gaussRandom`, `seedRandom`, `linear`/`ease`, `clamp`, `loopOut`, `Math.*`, `thisComp`/`thisLayer`/`thisProperty`, layer lookups, control effects
- Six control parameter types on Null layers (slider/checkbox/point/color/angle/layer)
- Integrates with `keyframeEngine.ts`: `value` = keyframed value at time; expressions wrap it
- Full spec: `01 - After Effects/04-expressions-motion-graphics.md` §6

### 3.3 The Effect Library (frontend shaders)

Priority order by usage frequency (from the catalog analysis):
1. Color: curves/levels (LUT texture), hue/saturation, brightness/contrast, tint, exposure, channel mixer, color balance
2. Blur: gaussian (separable recursive — the reference quality), box blur (preview), directional, radial
3. Generate: solid fill, ramp/gradient, grid, checkerboard, noise (fractal family), lens flare
4. Stylize: glow (bloom H/V), vignette, sharpen, unsharp, mosaic, posterize, emboss, drop shadow
5. Distort: transform, twirl, spherize, wave warp, corner pin, lens distortion
6. Keying: chroma key (YCbCr distance + despill), luma key
7. Time: echo, posterize time
8. Transitions: cross dissolve, wipe, gradient wipe
9. Scopes (separate module): waveform, parade, vectorscope, histogram

Each effect = `{ id, category, params: [...], glsl: source }` — the "OFX-lite" declarative format (`03 - DaVinci Resolve/05-scripting-and-integration-playbook.md` §5). The 225-entrypoint AE shader catalog (`video-effects-shader-reference` skill) is the implementation reference for kernel math.

### 3.4 The Color Pipeline (frontend + vendored LUTs)

- **Working space:** ACEScc (log) internal; input space per clip (Rec.709 default, sRGB, camera logs)
- **Transforms as 3D LUTs:** IDT (source→ACES2065-1), RRT, ODT (ACES→Rec.709/P3), creative looks — vendored `.cube` files from the official ACES package (offline rule)
- **Log shaders:** linearize/delinearize for ACEScc conversion
- **Parameter model:** wheels (lift/gamma/gain/offset) + RGB curves + hue curves + vignette + saturation/temp/tint (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §2–3)
- **Scopes:** render-to-small-texture → readback → 2D overlay at 15fps (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §9)
- **HDR (later):** PQ/HLG transfer + Rec.2020 + tone mapping (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §8)

### 3.5 The Timeline (frontend stores + UI)

- `timelineStore.ts`: tracks → clip instances (in/out/speed/effects/motion/opacity per instance — Premiere semantics)
- Per-clip conform: fit mode (crop/fit/fill/stretch) + frame-rate conform mode (nearest/blend/optical) — Resolve's resolution-independence, no sequence presets (`03 - DaVinci Resolve/01-architecture-and-pages.md` §4)
- Time remap: mapping property per clip; compositor samples source through it (`02 - Premiere Pro/02-timeline-and-editing.md` §6)
- Editing verbs: insert/overwrite/lift/extract/ripple/roll/slip/slide + J/K/L + source monitor (`02 - Premiere Pro/02-timeline-and-editing.md` §7)
- Markers: clip + sequence markers with comments/durations
- Sync locks, track targeting, track patching (`02 - Premiere Pro/01-architecture-and-pipeline.md` §4)

### 3.6 Audio (frontend Web Audio + backend)

- Track/bus model (FlexBus-style flexible buses) in `timelineStore.ts`
- Mixer UI over the **Web Audio API graph** (the browser IS the FairlightFX DSP tier — `03 - DaVinci Resolve/04-fairlight-and-deliver.md` §2)
- Clip-level keyframable automation (volume/pan) via `keyframeEngine.ts`
- Loudness: FFmpeg two-pass `loudnorm` in the backend; LUFS display in the mixer (`03 - DaVinci Resolve/04-fairlight-and-deliver.md` §3)

### 3.7 The Render Backend (Python)

- `render_engine.py` → FFmpeg worker pool (cap ~6–8 workers on the 14-core i7, RAM-budgeted)
- **Smart rendering:** segment analysis — untouched segments (no effects, source codec = output) stream-copy; affected segments filter-render; concat (`02 - Premiere Pro/04-export-render-pipeline.md` §4)
- Encode: libx264/libx265 CRF for masters, `h264_nvenc`/`hevc_nvenc` for fast delivery, ProRes 422 via `prores_ks` (AE/Premiere round-trip), PNG/EXR sequences
- Queue: jobs with unique IDs, status polling, cancel — the AME/Deliver pattern (`02 - Premiere Pro/04-export-render-pipeline.md` §1, `03 - DaVinci Resolve/04-fairlight-and-deliver.md` §4)
- Presets: YouTube/Vimeo/social/broadcast as command templates
- **Smart cache (later):** idle-time background pre-render of heavy timeline regions (`03 - DaVinci Resolve/04-fairlight-and-deliver.md` §5)
- Captions: whisper.cpp (system17) → SRT → burn (`subtitles` filter) or sidecar mux (`02 - Premiere Pro/04-export-render-pipeline.md` §5)
- Interchange: EDL read/write (trivial), .prproj XML export/import (`02 - Premiere Pro/05-scripting-and-integration-playbook.md` §5)

### 3.8 Persistence (backend + stores)

- SQLite `projects.db`: projects, timelines, media registry, node graphs, grades, render jobs, settings
- Live-save: mutations commit through `database.py` (debounced 500ms), store is the live model
- Native format: JSON documents in SQLite rows — diffable, AI-writable (`01 - After Effects/05-file-formats-and-interchange.md` §8)
- Undo/redo: `undoStore.ts` snapshots + DB journaling

---

## 4. Data Flow (one frame, preview)

```
timelineStore (clip placements at time T)
  → conform (per-clip fit/frame-rate)
  → expression engine (per-property evaluation: keyframes + expressions)
  → compositor pass list compile (if topology changed)
  → per-node: source sample → mask → GLSL effect → composite (blend mode)
  → color pipeline (log → grade → LUT output transform)
  → preview texture → canvas
  → scopes (readback of small render) → overlay
```

## 5. Data Flow (one frame, export)

```
backend job: timeline JSON + preset
  → smart-render segmentation (copy vs filter segments)
  → FFmpeg filter graph per affected segment (scale/crop/fps/effects baked where feasible)
  → frame-parallel workers (14 threads, ~6–8 workers)
  → concat + encode (NVENC/libx264/ProRes per preset)
  → loudnorm two-pass if compliance preset
  → job status → polled by frontend
```

---

## 6. Non-Negotiable Invariants

1. **One compositor, one document, one backend** — no competing renderers
2. **Offline:** vendored everything (LUTs from the ACES package, shaders, fonts)
3. **Premultiplied internal, straight at delivery**
4. **Float time everywhere** (keyframes, expressions, conform)
5. **VRAM budget:** textures ≤4K preview, prompt disposal, pooled FBOs
6. **Never full video in memory** — file-path streaming (user's standing preference)
7. **tsc clean + vitest pass + vite build green** before any feature is "done" (project rule)
8. **Code reviewed by user before execution** (standing preference — the roadmap in `04` is the review gate)
