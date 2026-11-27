# Cosmic Nix — Analysis & Scenario Orchestration Plan

Repo: D:\AI projects\Applications\Cosmic_Nix  (branch `3d-scene`)
Workspace: Antigravity project root. Shell is bash (git-bash/MSYS), **not** PowerShell,
but the work is unchanged.

## 1. What this project is

A hybrid creative/productivity desktop-grade web app. Vision (per
`CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md`): an After Effects + Premiere Pro +
DaVinci Resolve hybrid — compositing, timeline editing, motion graphics, keyframe
animation, 2D/3D, color, audio, media management, rendering, AI-assisted workflows —
running locally as a web app, with Adobe tools as *optional render/export backends*.

Stack:
- **Backend**: Flask (venv at `backend/venv`: flask + onnxruntime + numpy), FFmpeg/ffprobe.
- **Frontend**: Vite + TypeScript + React 19 + Tailwind v4 + shadcn/ui + Three.js + xstate +
  zustand + dnd-kit + GSAP + interact.js. Legacy V1 page `Cosmic Nix.html`.
- **Render/export**: FFmpeg (CPU) + Adobe AE 2026 `aerender.exe` via `ae_integration.py`.
- **AI**: `ml_engine.py` (local/Gemini/Whisper), ONNX models.
- Track docs: `IMPLEMENTATION_PLAN.md` (14 phases), `MIGRATION_PLAN.md`,
  `Cosmic NIX_AE_BLUEPRINT.md`, `CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md`,
  `AE2026_KNOWLEDGE.md`, `AE2026_INTEGRATION_PROMPT.md`.

## 2. Audit: built vs missing (per IMPLEMENTATION_PLAN)

| Area | Status | Built | Missing |
|---|---|---|---|
| 1. Project mgmt | EXISTING | projects table + CRUD | presets, auto-save, version history(5), templates, missing-file recovery |
| 2. Media import | PARTIAL | ffprobe metadata, upload | thumbnails, waveform, proxy, subclip detection, batch import, media-pool grid, bins |
| 3. Timeline | EXISTING | 3 video + 2 audio tracks, playhead, markers(HTML), drag&Drop | track ops (add/reorder/rename/lock), clip ops (split/slip/slide/ripple), trim handles, time-remap, nest, multicam, sequence settings |
| 4. Node compositor | PARTIAL | dot-grid canvas, pan/zoom, minimap, mock nodes + wires, context menu | real node types, keyframe editor, expressions parser, 13 blend modes, motion blur, 3D layer/camera/light, pre-compose, null, guides, layer styles |
| 5. Effects & VFX | EXISTING | 7 categories, ~30 effects | effect browser UI, effect stack, effect presets, AE .aex reference |
| 6. React + TS + shadcn | SCAFFOLD done | 9 primitives, 4 panels, app.tsx entry | port remaining panels (one at a time) |
| 7. AI layer | COMPLETE | 7 backend AI routes, ai-client.ts, ai-panel.ts | — |
| 8. Performance | COMPLETE | virtualized timeline, proxy cache, 4 cache routes | — |

Backend modules: `server.py` (183KB routes), `database.py` (16 tables), `effects_engine.py`
(7 categories/30 effects), `render_engine.py` (FFmpeg render), `ml_engine.py` (AI),
`system1..14_*.py` (project/render/playlist/ui/format), `ae_integration.py`,
`ae_render_pipeline.py`. Frontend `src/`: components (AIPanel, CosmicNode node-graph,
CrimsonWorkspace/TimelineShell/PreviewPanel, Timeline, ExportModal, ...), engines
(compEngine, keyframeEngine, mediaEngine, projectEngine, waveformEngine),
interaction (dnd-timeline, gsap, interact, panel-resize), panels (keyframes, storyboard...).

## 3. Scenario catalog — built as independent workstreams, prioritized by the
Gulf-Arabic financial-trading-reel workflow.

### A. Reel-creation pipeline (their core use case)
- **S1** — Voice-synced Gulf-Arabic captions. Whisper → Gulf-Arabic timing + word-level
  captions, styled overlays, voice-sync keyframe trigger. (signature workflow)
- **S2** — AEJuice / advanced motion-graphic transitions as reusable shape+node assets
  (safety-zone aware). (rejected plain squares/bars → "advanced graphical motion shapes")
- **S3** — Reel pre-builder: source → AI storyboard → captions + transitions → timeline
  assembly → render. (agentic reel agent)

### B. Compositing engine (their AE preference)
- **S4** — Transform + opacity keyframes + keyframe editor on timeline. (foundation)
- **S5** — Shape-layer + text-animator node (kinetic typography for captions). (S1 paired)
- **S6** — 3D layer / camera / light (3D viewport already scaffolded).

### C. Media pipeline
- **S7** — Proxy 720p for smooth scrubbing on RTX 5050.
- **S8** — Thumbnails + waveform + subclip (scene-change) detection.
- **S9** — Batch import + media pool + bins.

### D. Reliability (baseline first)
- **S10** — Backend boot + deps (venv flask/onnxruntime) verification.
- **S11** — Frontend build verification (`tsc && vite build`).
- **S12** — Missing-file relink / project recovery.

## 4. Orchestration approach

- Scenario-driven, independent workstreams — run them in parallel where safe, verify each
  end-to-end before shipping.
- Fix root causes, not symptoms; batch independent changes; keep each script/update small
  (long/batch ExtendScript or heavy render jobs time out).
- Verify with the real toolchain: `npm run build` (frontend TS), backend boot + a real
  HTTP round-trip, DB migrations against a throwaway copy.

## 5. Recommended start

Recommend executing the environment baseline **S10 + S11** first — a known-good floor —
then **S1** (voice-synced Gulf-Arabic captions) as the signature first feature. Confirm
start, and I'll begin.
