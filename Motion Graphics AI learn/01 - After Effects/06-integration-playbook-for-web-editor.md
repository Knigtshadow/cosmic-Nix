# AE 06 — Integration Playbook for a Web Editor

> How Cosmic Nix (React/TS + WebGL + Flask + FFmpeg) reproduces After Effects: what maps, what doesn't, and the concrete architecture. This is the synthesis of AE's paradigms against the actual Cosmic Nix codebase (see `04 - Cosmic Nix Implementation Guide/01-codebase-ground-truth.md`).

---

## 1. Concept Mapping — AE → Cosmic Nix

| AE concept | Cosmic Nix equivalent | Status |
|------------|----------------------|--------|
| Project (.aep) | `projectEngine.ts` + `projects.db` (SQLite) | exists — format decision pending (JSON recommended) |
| Composition | `compEngine.ts` scene graph node | exists |
| Layer (AVLayer) | compositor layer quad (`layer-quad.ts`) | exists |
| Pre-comp nesting | recursive comp composition in compositor | exists |
| Transform properties | `propertyStore.ts` + `layerPropertyStore.ts` | exists |
| Keyframes + interpolation | `keyframeEngine.ts` | exists — verify float-time semantics |
| Expressions | sandboxed `Function` eval (to build) | **gap** |
| Expression controls | control params on null layers (to build) | **gap** |
| Effects (383 .aex) | `effect-chain.ts` + WebGL shaders | partial — ~10–20 effects |
| GPU shader dispatch | `shader-pipeline.ts` | exists — expand library |
| Adjustment layers | layer type flag in compositor | check |
| Track mattes | matte sampling in compositor | check |
| 3D layers/cameras/lights | `3d-viewport.ts` + `three-3d.ts` | exists |
| Render Queue | `RenderQueue.tsx` + `system11_render.py` | exists |
| Output modules | `ExportModal.tsx` + FFmpeg filter graphs | partial — codec matrix to expand |
| aerender bridge | `ae_integration.py` + `ae_render_pipeline.py` | exists — the escape hatch |
| Essential Graphics/MOGRT | `system20_project_templates.py` (template layer) | partial — control schema to define |
| Media cache / proxies | `proxy-cache.ts` | exists |
| Scopes (waveform etc.) | none | **gap — cheap WebGL win** |
| Multi-frame rendering | backend FFmpeg worker pool | to build (system 11/18) |

---

## 2. What's Feasible in the Browser

### Fully feasible (WebGL2 + modern JS)
- Layer compositor with premultiplied alpha — **already the core**
- Fragment-shader effects chain — the AE shader catalog (see `video-effects-shader-reference` skill) maps 1:1 to GLSL: gaussian blur (separable recursive), box blur, curves/levels (LUT textures), hue/sat, glow (bloom H/V), noise (19 fractal types → Perlin/Simplex variants), mattes, color-space transforms (3-stage ACEOptRGBtoRGB), scopes (waveform/parade/vectorscope/histogram via downsampled render-to-texture + readback)
- Keyframe interpolation engine (bezier + ease + hold, float time)
- Expression sandbox (whitelisted JS, pure functions, `Function` constructor)
- 3D via Three.js — `three-3d.ts` exists
- Timeline UI with virtualization — `virtualized-timeline.ts` exists
- Preview playback via `requestAnimationFrame` + texture upload; `OffscreenCanvas` + WebCodecs for export in worker threads

### Partially feasible (with server help)
- EXR/multi-channel decode → server-side to float textures
- ProRes/DNx encode → FFmpeg on backend (NVENC for H.264/H.265 on the RTX 5050)
- Long/HD exports → chunked server render with progress polling
- Camera tracking / motion estimation → server-side (optical flow kernels exist in AE's catalog as reference; OpenCV in Python is the practical tool)

### Not feasible (delegate or skip)
- 383 plugin AEGP SDK effects (custom C++ UI, arb data, smart render) — delegate to **aerender bridge** for pro renders
- Multi-frame rendering inside browser — do frame-parallelism as backend workers
- 32-bit float full pipeline end-to-end — WebGL2 supports float textures; practical limit is VRAM (8GB RTX 5050)

---

## 3. The Proposed Architecture

```
┌─────────────────────────────────────────────────────────┐
│ FRONTEND (React/TS)                                     │
│  ┌───────────┐  ┌────────────┐  ┌────────────────────┐ │
│  │ Timeline   │  │ Properties │  │ Expression Sandbox │ │
│  │ (virtual.) │  │ + Keyframes│  │ (Function ctor,    │ │
│  └─────┬─────┘  └─────┬──────┘  │  whitelisted API)   │ │
│        └──────────────┴─────────┴──────────┬──────────┘ │
│  ┌─────────────────────────────────────────▼──────────┐ │
│  │ State: Zustand stores (timeline/property/undo/...) │ │
│  └────────────────────────┬───────────────────────────┘ │
│  ┌────────────────────────▼───────────────────────────┐ │
│  │ COMPOSITOR (WebGL2)                                 │ │
│  │  compEngine → layer stack → shader-pipeline         │ │
│  │  effect-chain (per-layer GLSL) → composite (blend)  │ │
│  │  three-3d (3D layers/cameras) → 3d-viewport         │ │
│  └────────────────────────┬───────────────────────────┘ │
│  ┌────────────────────────▼───────────────────────────┐ │
│  │ Preview: requestAnimationFrame loop + proxy-cache  │ │
│  │ Export:  OffscreenCanvas + WebCodecs (worker)      │ │
│  └────────────────────────┬───────────────────────────┘ │
└───────────────────────────┼─────────────────────────────┘
                            │ HTTP API
┌───────────────────────────▼─────────────────────────────┐
│ BACKEND (Flask)                                          │
│  server.py ─ api-client endpoints                        │
│  render_engine.py ─ FFmpeg filter-graph worker pool      │
│    (frame-parallel on i7 14 threads, NVENC encode)       │
│  ae_integration.py ─ aerender bridge (pro renders)       │
│  ml_engine.py ─ AI (systems 21–25)                       │
│  database.py ─ SQLite projects.db                        │
└──────────────────────────────────────────────────────────┘
```

**Key architectural rules:**
1. **Preview is WebGL, export is FFmpeg.** Never render the final in the browser. WebCodecs is for quick previews/share; FFmpeg is the master encoder.
2. **The compositor is the single renderer.** Timeline thumbnails, preview, and frame export all go through `compositor.ts` — one visual truth. (Crimson's TimelineShell and Cosmic's node UI both render through it.)
3. **State stores are the document.** JSON-serializable; SQLite persistence; undo/redo via `undoStore.ts` snapshots.
4. **Expressions evaluate in the compositor's frame loop**, not in React render — keep property evaluation out of the component tree.

---

## 4. Prioritized Roadmap (AE-parity order)

| Priority | Feature | Why this order |
|----------|---------|----------------|
| **P0** | Expression engine v1 (`time`, `value`, `wiggle`, `random`, `linear`, `ease`, control sliders) | unlocks all animation rigging; smallest code, largest leverage |
| **P0** | Expression controls (6 types on null layers) | P0 with expressions — the rigging primitive |
| **P1** | Expand effect library: gaussian blur (separable), box blur, curves/levels LUT, hue/sat, glow, noise (fractal), vignette, sharpen, transform, corner pin | the 80% frequency effects; each maps to a catalog GLSL kernel |
| **P1** | Scopes (waveform, RGB parade, vectorscope, histogram) | cheap WebGL (readback of downscaled frame); big professional credibility win; zero back-end |
| **P2** | Color management: premultiply discipline in compositor + ACES/3D LUT pipeline (`COMPOP_LUT3D` semantics) | color correctness before color features |
| **P2** | Render queue with per-job effect toggles + Draft/Best quality tiers | AE's biggest productivity feature; maps to system11 |
| **P2** | Template system (control schema + data binding) | the AI integration surface (systems 21–25 write control payloads) |
| **P3** | EXR import (server decode), ProRes export | professional handoff |
| **P3** | Camera tracker (server-side optical flow) | AI-owned feature later |
| **P4** | .aepx import | AE compatibility for opening legacy projects |

---

## 5. Hardware Envelope Discipline (RTX 5050 8GB / 16GB RAM)

- **Preview textures ≤ 4K**, drop to proxy (1080p) under load; auto-degrade when VRAM pressure detected (poll `EXT_memory_info` if available)
- **No full video in memory** — always file-path streaming (user's recorded preference)
- **Render workers:** 14-core i7 → cap FFmpeg pool at ~6–8 workers; each worker ~1–2GB RAM budget leaves room for the Flask server + browser
- **GPU budget in compositor:** free layer textures after composite; pool and reuse framebuffers; never allocate per-frame
- **Export path:** browser does WebCodecs quick-export only ≤1080p; anything bigger is a backend job with progress polling

---

## 6. Decision Points for the User (lettered choices)

**A. Expression engine scope first** — build the full sandbox now, or wire a minimal `wiggle`/`time`/`slider` subset into the existing `keyframeEngine.ts` first and expand later?

**B. Effect library order** — expand the WebGL shader library to match AE's catalog by category (color → blur → generate → stylize), or implement only the effects the current UI panels actually expose?

**C. Native project format** — JSON in SQLite (recommended: diffable, AI-writable) vs embedding an .aepx-compatible XML layer from day one?

**D. Pro-render strategy** — keep the aerender bridge as the "pro tier" (renders AE-grade output via installed AE), or commit to pure FFmpeg-only output and skip the AE dependency?

*These decisions shape roadmap order; the research supports any choice — the recommendation is A(minimal-then-expand) · B(category-frequency order) · C(JSON) · D(both: FFmpeg default, aerender optional).*
