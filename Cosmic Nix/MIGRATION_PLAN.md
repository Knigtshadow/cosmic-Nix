# Cosmic Nix — Migration Plan (Phases 3–14)

## Phase 3: Establish the Core (IN PROGRESS)
**Vite + TypeScript + proper Tailwind build for frontend.**
- `vite.config.ts`, `tsconfig.json`, `package.json`
- Rename `app.js` → `app.ts`
- Tailwind from CDN → npm + PostCSS
- Flask serves built output (unchanged)
- No React yet, no Tauri yet, no rendering changes

## Phase 4: Creative Engine Foundation
- Canvas-based video preview (replace static `<img>` tag)
- WebGL compositing pipeline
- Actual frame rendering from FFmpeg proxies
- Layer compositing architecture

## Phase 5: Three.js 3D
- Three.js viewport component
- Integrate with existing `system4_compositor.py` camera/data model
- 3D objects, lights, cameras
- 2D + 3D composition support

## Phase 6: State & Interaction
- Zustand store replacing flat `state` object in `app.js`
- dnd-kit for timeline clip dragging/reordering
- interact.js for resize/transform on editor objects

## Phase 7: Media Engine
- WebCodecs for realtime decoding
- FFmpeg rendering pipeline (extends existing `render_engine.py`)
- Proper preview playback

## Phase 8: Data
- SQLite already done — schema is solid
- No changes needed

## Phase 9: Web/Cloud (optional, future)
- Next.js only if web dashboard/account system needed
- Not until desktop app is stable

## Phase 10: Go (optional, future)
- Only if specific high-concurrency service identified
- Skip if Rust/TypeScript handle it

## Phase 11: AI Layer
- Modular AI interfaces (local, Gemini, Whisper)
- Backend `ml_engine.py` already exists
- Frontend AI panel wiring to real endpoints

## Phase 12: Performance
- GPU acceleration (already configured for RTX 5050)
- Virtualized timeline, proxy workflows, caching
- Incremental improvements

## Phase 13: Implementation Strategy
- Already following: inspect → explain → small change → test → verify

## Phase 14: Final Architecture Goal
React + TS + Tailwind + shadcn/ui → Vite → Tauri → Rust → Creative Engine (WebGPU/WebGL/Canvas/Three.js) → WebCodecs/FFmpeg → SQLite

## Deferred (not yet scheduled)
- **React + shadcn/ui:** After Phase 3, port panels one at a time, keep existing HTML working until fully migrated
- **Tauri + Rust:** Last — only after frontend stable on new build system
