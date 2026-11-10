# Cosmic Nix — Migration Plan (Phases 3–14)

## Phase 3: Establish the Core ✅ COMPLETE
**Vite + TypeScript + proper Tailwind build for frontend.**
- `vite.config.ts`, `tsconfig.json`, `package.json` — done
- `frontend/src/app.ts` — main entry, ~1884 lines
- Tailwind from CDN → npm + PostCSS + CDN companion (compiled v4 misses classes)
- Flask serves built output (`backend/static/`) — `static_url_path=''` fix applied
- No React yet, no Tauri yet, no rendering changes

## Phase 4: Creative Engine Foundation ✅ COMPLETE
- Canvas-based video preview (replace static `<img>` tag) — done
- WebGL compositing pipeline — `compositor.ts` done
- Actual frame rendering from FFmpeg proxies — `media-engine.ts` frame fetcher done
- Layer compositing architecture — done

## Phase 5: Three.js 3D ✅ COMPLETE
- Three.js viewport component — `three-3d.ts` done
- Integrate with existing `system4_compositor.py` camera/data model — done
- 3D objects, lights, cameras — done
- 2D + 3D composition support — `3d-viewport.ts` composition bridge done

## Phase 6: State & Interaction ✅ COMPLETE
- Zustand store replacing flat `state` object — `editor-store.ts` done (173 lines)
- dnd-kit for timeline clip dragging/reordering — `dnd-timeline.ts` done (200 lines)
- interact.js for resize/transform on editor objects — `interact-manager.ts` done
- GSAP for animations — `gsap-helpers.ts` done
- XState v5 machine — `editor-machine.ts` done (188 lines)
- Panel resize manager — `panel-resize.ts` done (102 lines)
- Collapsible sections — 7 sections wired in HTML + JS

## Phase 7: Media Engine ✅ COMPLETE
- WebCodecs for realtime decoding — `media-engine.ts` PreviewPlayer done
- FFmpeg rendering pipeline (extends existing `render_engine.py`) — done
- Proper preview playback — full wiring in app.ts (play/pause/stop/seek/loop + keyboard shortcuts)

## Phase 8: Data ✅ COMPLETE
- SQLite already done — schema is solid
- No changes needed

## Phase 9: React + shadcn/ui ✅ SCAFFOLD COMPLETE
- `shadcn-primitives.ts` — 9 primitives (Button, Input, Label, Select, Option, Tooltip, Dialog, ScrollArea, Separator + createIcon)
- `react-ui.ts` — 4 panel components (Panel, TimelinePanel, InspectorPanel, AssetBrowserPanel)
- Ready for incremental React adoption — port panels one at a time

## Phase 10: Go (optional, future) ⏸ NOT STARTED
- Only if specific high-concurrency service identified
- Skip if Rust/TypeScript handle it

## Phase 11: AI Layer ✅ COMPLETE
- Modular AI interfaces (local, Gemini, Whisper)
- Backend `ml_engine.py` already exists
- Frontend AI panel wiring to real endpoints — `ai-client.ts` + `ai-panel.ts` done
- 7 backend AI routes — all responding

## Phase 12: Performance ✅ COMPLETE
- GPU acceleration (already configured for RTX 5050)
- Virtualized timeline — `virtualized-timeline.ts` done (93 lines)
- Proxy workflows — `proxy-cache.ts` done (69 lines)
- Caching — 4 backend cache routes done

## Phase 13: Implementation Strategy ✅ FOLLOWING
- Already following: inspect → explain → small change → test → verify

## Phase 14: Final Architecture Goal ✅ PROGRESSING
React + TS + Tailwind + shadcn/ui → Vite → Tauri → Rust → Creative Engine (WebGPU/WebGL/Canvas/Three.js) → WebCodecs/FFmpeg → SQLite

## Deferred (not yet scheduled)
- **React adoption**: After Phase 9 scaffold, port panels one at a time, keep existing HTML working until fully migrated
- **Tauri + Rust**: Last — only after frontend stable on new build system
