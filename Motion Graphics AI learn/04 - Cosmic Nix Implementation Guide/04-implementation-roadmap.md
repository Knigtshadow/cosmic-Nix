# 04 — Implementation Roadmap

> Prioritized, dependency-ordered phases for building Cosmic Nix to the architecture in `03-cosmic-nix-architecture-plan.md`. Every phase lists: what, why (research citation), the modules it touches, and done-criteria. Effort is relative (S/M/L), calibrated to solo development on this project's ~56K-LOC base.

**Legend:** P0 = foundation (blocks others) · P1 = core value · P2 = professional parity · P3 = differentiation · P4 = polish/interop

---

## Phase 1 — Expression Engine v1 (P0) · M

**What:** sandboxed expression evaluation + control layers + float-time verification in `keyframeEngine.ts`.

**Why:** expressions drive all animation rigs; smallest code, largest leverage (`01 - After Effects/06-integration-playbook-for-web-editor.md` §4, `01 - After Effects/04-expressions-motion-graphics.md` §6).

**Touches:** `engines/keyframeEngine.ts`, `stores/propertyStore.ts`, `stores/timelineStore.ts` (control layers), `components/EffectControls.tsx` (error display)

**Contents:**
- Sandbox: `Function` constructor, whitelisted globals, try/catch → last-good-value, per-frame caching
- API v1: `time`, `value`, `wiggle(freq,amp)`, `random`, `seedRandom`, `linear`, `ease`, `clamp`, `Math.*`, `loopOut("cycle")`, `thisComp`/`thisLayer`/`thisProperty`, layer lookup, control effects
- Six control parameter types on Null layers (slider/checkbox/point/color/angle/layer)
- Expression editor in EffectControls with inline error state

**Done when:** a rig (Null + sliders → 5 layers) animates correctly; isolated tests pass (`esbuild+node` pattern); `tsc --noEmit` clean

---

## Phase 2 — Effect Library Foundation (P0/P1) · M

**What:** declarative effect format + the first 10–12 effects + per-effect mask support.

**Why:** the effect catalog is the feature list users judge by (`01 - After Effects/02-effects-and-plugins-catalog.md`, `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §6).

**Touches:** `rendering/effects/` (new), `rendering/shader-pipeline.ts`, `rendering/effect-chain.ts`, `components/EffectsPanel.tsx`

**Contents:**
- Effect definition format: `{ id, category, params[], glsl }` (the "OFX-lite" web format)
- Effects: solid fill, brightness/contrast, hue/saturation, curves/levels (LUT texture), gaussian blur (separable recursive — reference quality), box blur (preview), glow (bloom H/V), vignette, sharpen/unsharp, transform, tint
- Per-effect masks: ellipse + rectangle + polygon, feather, invert (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §4)

**Done when:** effects apply/composite correctly in preview; masks limit effect regions; preview uses box blur, render-quality uses gaussian (quality toggle)

---

## Phase 3 — Scopes Module (P1) · S — **quickest professional win**

**What:** waveform, RGB parade, vectorscope, histogram as WebGL overlays.

**Why:** no web editor ships scopes; they're cheap (render-to-small-texture + readback) and signal professional grade (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §9).

**Touches:** `rendering/scopes.ts` (new), Color workspace panel

**Contents:**
- Render graded frame → 256×256 texture → readback → scope canvas (15fps update)
- Four scopes, resizable panel, toggleable

**Done when:** scopes track the preview accurately; <5% preview perf cost

---

## Phase 4 — Color Pipeline (P1/P2) · M

**What:** ACES working space + IDT/ODT/RRT via vendored 3D LUTs + wheels/curves parameter model.

**Why:** color is wrong without a defined pipeline; must land before color features (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §7, `04 - Cosmic Nix Implementation Guide/02-cross-app-comparison.md` §4).

**Touches:** `rendering/color/` (new), `components/cosmic/LumetriNode.tsx`, shader pipeline

**Contents:**
- Vendor the official ACES `.cube` transforms (offline rule) — IDT (Rec.709/sRGB inputs), RRT, ODT (Rec.709/P3)
- Log working space shaders (linearize/delinearize for ACEScc)
- LumetriNode parameters: wheels (lift/gamma/gain/offset × master + RGB), curves (RGB + hue vs hue/sat/lum), saturation/temp/tint, vignette
- Color pipeline as a graph stage: input transform → grade → output transform

**Done when:** a Rec.709 clip grades correctly in ACEScc and returns clean; LUT round-trip verified against reference; scopes confirm no clipping surprise

---

## Phase 5 — Node Graph Execution Engine (P1) · L — **the architecture keystone**

**What:** compile the Cosmic node graph JSON to compositor pass lists; layer stacks compile to the same graph.

**Why:** turns the node UI from mockup into real compositor; one execution model for both UIs (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §6, `04 - Cosmic Nix Implementation Guide/02-cross-app-comparison.md` §2).

**Touches:** `rendering/compositor.ts` (pass-list compiler), `components/cosmic/NodeGraphCanvas.tsx` (graph model), stores

**Contents:**
- Graph JSON model (nodes, edges, params) as the canonical comp document
- Topological sort → per-frame pass list; recompile only on topology change
- Texture pooling (free-list FBO allocator — the 8GB VRAM discipline)
- Merge node: 16+ blend modes + alpha gain + Z-sort
- Macro nodes (subgraph expansion — the template primitive, `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §4)
- Layer stack compiler: Crimson layers → linear graph

**Done when:** a node graph (media → blur → merge → output) renders correctly; the same visual via layer UI produces the identical graph; FBO count stays bounded under a stress test

---

## Phase 6 — Editing Completeness (P1/P2) · M

**What:** the Premiere verb set + source monitor + per-clip conform.

**Why:** professional editing feel; the timeline is where users live (`02 - Premiere Pro/02-timeline-and-editing.md`, `02 - Premiere Pro/01-architecture-and-pipeline.md` §5).

**Touches:** `interaction/dnd-timeline.ts`, `components/Timeline.tsx`, `stores/timelineStore.ts`, new source-monitor panel

**Contents:**
- Editing ops: insert/overwrite/lift/extract/ripple/roll/slip/slide
- J/K/L + speed ramps; space = play/pause
- Source monitor panel: clip inspection + in/out + three-point edit prep
- Per-clip conform: fit mode (crop/fit/fill/stretch) + frame-rate conform (nearest/blend)
- Time remap property per clip (mapping sampled by compositor)
- Sync locks, track targeting/patching

**Done when:** the full verb set works with undo; source monitor drives inserts; mixed-resolution clips conform correctly

---

## Phase 7 — Render Pipeline Upgrade (P1/P2) · M

**What:** smart rendering + NVENC + preset library + job queue hardening.

**Why:** delivery speed on modest hardware is the difference between tool and toy (`02 - Premiere Pro/04-export-render-pipeline.md` §4, `03 - DaVinci Resolve/04-fairlight-and-deliver.md` §4).

**Touches:** `backend/render_engine.py`, `backend/system11_render.py`, `components/ExportModal.tsx`, `components/crimson/RenderQueue.tsx`

**Contents:**
- Segment analysis: untouched segments (no effects, codec match) → `-c copy`; affected → filter render; concat demuxer
- Encode matrix: libx264/libx265 (CRF), h264_nvenc/hevc_nvenc (RTX 5050), prores_ks 422, PNG/EXR sequences, WebM VP9
- Presets: YouTube/Vimeo/social/custom as command templates
- Job queue: unique IDs, status polling, pause/cancel, progress %
- Frame-parallel worker pool (~6–8 workers, RAM-budgeted)

**Done when:** a mixed timeline exports with copy-passthrough for clean segments; NVENC path verified on this GPU; queue survives cancel mid-job

---

## Phase 8 — Persistence Hardening (P1) · S

**What:** live-save semantics + JSON native format + undo journaling.

**Why:** Resolve-grade document resilience; crash recovery via continuous commit (`03 - DaVinci Resolve/01-architecture-and-pages.md` §1).

**Touches:** `backend/database.py`, `engines/projectEngine.ts`, `stores/undoStore.ts`

**Contents:**
- Commit-on-mutation (debounced ~500ms) for project/timeline/graph documents
- JSON documents in SQLite (diffable, AI-writable)
- Undo/redo via store snapshots + DB journal

**Done when:** killing the browser mid-edit loses <1s of work; undo survives reload

---

## Phase 9 — Audio Mixing (P2) · M

**What:** bus-based mixer over Web Audio + clip automation + loudness compliance.

**Why:** the browser's audio graph is the Fairlight DSP tier for free (`03 - DaVinci Resolve/04-fairlight-and-deliver.md` §2).

**Touches:** `stores/timelineStore.ts` (audio tracks/buses), `components/crimson/AudioMixer.tsx`, `backend/render_engine.py` (loudnorm)

**Contents:**
- Track/bus model (flexible buses), mixer strips (fader/pan/mute/solo/plugins/sends)
- Web Audio graph construction from the model (BiquadFilter/Dynamics/Convolver per insert)
- Clip-level volume/pan keyframes via `keyframeEngine.ts`
- Loudness: two-pass FFmpeg `loudnorm`; LUFS readout in mixer

**Done when:** a 2-track + submix session plays with plugins; loudness-measured export hits -23 LUFS ±0.5 (EBU R128)

---

## Phase 10 — Grading Depth (P2) · M

**What:** qualifiers + tracked power windows + stills/gallery + versions.

**Why:** selective color and grade comparison = the colorist workflow (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §4–5).

**Touches:** Color workspace, `stores` (versions), backend tracker jobs

**Contents:**
- Qualifier (HSL/RGB/luma) → mask texture → secondary correction
- Power windows (circle/linear/polygon/curve) with feather/invert
- Point + planar tracking (server-side optical flow + homography via OpenCV)
- Per-clip node stacks with versions A–D + bypass flags
- Stills gallery: grab/apply stills

**Done when:** skin-tone selective grade works; a tracked window holds through a moving shot; versions switch non-destructively

---

## Phase 11 — Template System (P2/P3) · M

**What:** control-schema templates + data-driven rendering (the MOGRT analog).

**Why:** the AI integration surface — systems 21–25 write control payloads, not raw keyframes (`01 - After Effects/04-expressions-motion-graphics.md` §4–5, `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §4).

**Touches:** `backend/system20_project_templates.py`, template author UI, data-binding API

**Contents:**
- Mark properties "exposed" → template manifest (comp + controls + expressions)
- `.cnxgt` export/import (JSON)
- Data payload → control values → render (JSON in, video out)
- Batch rendering: N payloads → N renders (the data-viz pipeline)

**Done when:** a title template renders 50 rows of CSV data through one rig; template round-trips

---

## Phase 12 — Interchange (P3) · M

**What:** EDL read/write, .prproj import/export, captions pipeline.

**Why:** instant professional interop; the .prproj XML format is open (`02 - Premiere Pro/05-scripting-and-integration-playbook.md` §5, `02 - Premiere Pro/04-export-render-pipeline.md` §3).

**Touches:** backend interchange module, `backend/system17_speech.py`

**Contents:**
- EDL (CMX3600) read/write — trivial, universal
- .prproj export (gzip XML generation) + import (parse)
- Captions: whisper.cpp → SRT → burn (FFmpeg subtitles) or sidecar

**Done when:** a Cosmic Nix timeline opens in Premiere (export→verify manually); an EDL round-trips; a video gets auto-captioned locally

---

## Phase 13 — Performance & Smart Cache (P2/P3) · M

**What:** preview ladder automation + idle background pre-render + VRAM monitoring.

**Why:** makes 16GB/8GB hardware feel professional (`02 - Premiere Pro/01-architecture-and-pipeline.md` §2, `03 - DaVinci Resolve/04-fairlight-and-deliver.md` §5).

**Touches:** `rendering/proxy-cache.ts`, `backend/system15_performance.py`, `backend/system18_gpu_acceleration.py`

**Contents:**
- Auto-degrade ladder: full-res → proxy → effects-off → wireframe on frame-time budget overrun
- Smart cache: idle-time background render of heavy regions (cost = effects × layers estimate)
- GPU/VRAM telemetry → compositor budget adjustments

**Done when:** an effects-heavy timeline scrubs at 24fps without user intervention; idle periods visibly pre-cache

---

## Phase 14 — HDR & Extended Color (P3/P4) · M

**What:** PQ/HLG output + Rec.2020 + HDR10 delivery; optional Dolby Vision metadata (later).

**Why:** HDR delivery tier (`03 - DaVinci Resolve/03-color-page-and-color-science.md` §8).

**Contents:** PQ/HLG transfer shaders, wide-gamut internal option, H.265 Main10 delivery, scopes in nits mode

---

## Phase 15 — Advanced Compositing (P4) · L

**What:** optical flow retiming + vector motion blur + particles + 3D depth pipeline.

**Why:** the VFX depth tier (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §4).

**Contents:** server-side optical flow (OpenCV) → vector fields → warp/retime; GPU-instanced particle system; EXR multi-channel (depth/motion vectors)

---

## Dependency Order (what blocks what)

```
Phase 1 (expressions) ─┬─→ Phase 2 (effects) ─┬─→ Phase 5 (node engine) ─→ Phase 10 (grading)
                       │                        │
Phase 8 (persistence) ─┤                        ├─→ Phase 3 (scopes) — independent, do anytime
                       │                        │
                       └─→ Phase 6 (editing) ───┴─→ Phase 7 (render) ─→ Phase 13 (perf)
                                                         │
Phase 4 (color) ─→ Phase 3 (scopes validate it)          │
                                                         ▼
Phase 9 (audio) ── independent (Web Audio)          Phase 11 (templates) ─→ Phase 12 (interchange)
                                                                              │
                                                                   Phase 14 (HDR), Phase 15 (VFX)
```

**Recommended start:** Phase 1 → 2 → 3 → 4 (foundation quarter: expressions, effects, scopes, color) — then Phase 5 (node engine) as the architectural keystone, then editing/render/persistence in parallel.

---

## Effort Summary

| Phase | Effort | Priority |
|-------|--------|----------|
| 1 Expressions v1 | M | P0 |
| 2 Effect library foundation | M | P0/P1 |
| 3 Scopes | S | P1 |
| 4 Color pipeline | M | P1/P2 |
| 5 Node graph engine | L | P1 |
| 6 Editing completeness | M | P1/P2 |
| 7 Render pipeline | M | P1/P2 |
| 8 Persistence | S | P1 |
| 9 Audio mixing | M | P2 |
| 10 Grading depth | M | P2 |
| 11 Templates | M | P2/P3 |
| 12 Interchange | M | P3 |
| 13 Performance/smart cache | M | P2/P3 |
| 14 HDR | M | P3/P4 |
| 15 Advanced compositing | L | P4 |

*Per project rules: each phase begins with code presented for user review before execution; `tsc --noEmit` + vitest + `vite build` green is the phase-complete gate.*
