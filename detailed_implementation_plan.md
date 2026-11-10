## Goal
Create a functional MVP of **Cosmic Nix**, a video‑editing and animation desktop application (Windows/Electron) with a premium UI, full media library, multi‑track audio, and export support for common video formats.

---

## Feature Table
| Phase | Feature | Description | Priority | Estimated Days |
|------|----------|-------------|----------|----------------|
| 0️⃣ | Project scaffolding | Vite + React TS, Electron main process, Git repo, CI, lint, docs | Required | 1 |
| 1️⃣ | Core data model | JSON schema for Project, Tracks, Clips, Effects, Assets; TypeScript interfaces; persistence to `.cosmicproj` | Required | 2 |
| 2️⃣ | Asset manager & media library | Import files, run FFprobe for metadata, generate low‑res proxies, store assets, UI library with folder tree, search, custom tags | Required | 4 |
| 3️⃣ | Timeline UI | Multi‑track horizontal timeline, zoom/scroll, playhead, draggable clips, trim/split, snap‑to‑grid, keyboard shortcuts | Required | 5 |
| 4️⃣ | Undo/Redo stack | Command pattern implementation, Redux/Zustand integration, persistent history | Required | 2 |
| 5️⃣ | Playback preview | Real‑time proxy playback using HTMLVideoElement + optional WebGPU shader for GPU‑accelerated preview | Required | 3 |
| 6️⃣ | Audio mixing engine | Multi‑track audio, volume envelopes, fade‑in/out, mute/solo, waveform display | Required | 4 |
| 7️⃣ | Export pipeline | FFmpeg‑based export supporting MP4(H.264), MOV(ProRes), WebM(VP9), GIF, PNG‑sequence; UI preset wizard | Required | 5 |
| 8️⃣ | UI theming & polish | Light & dark toggle, glass‑morphism panels, micro‑animations, responsive design, icon set | Required | 3 |
| 9️⃣ | Settings & preferences | Save user theme, default export presets, recent projects, hotkey customization | Required | 2 |
| 🔟 | Packaging & distribution | Electron‑builder config for Windows installer, code signing placeholder, auto‑update stub | Required | 2 |
| 🧪 | Testing & CI | Jest unit tests, Cypress UI tests, performance benchmarks, CI pipeline | Required | 3 |

---

## Detailed Implementation Steps
### Phase 0 – Scaffolding
1. Run `npm create vite@latest . --template react-ts`.
2. Add Electron main process (`main.js`) that loads `http://localhost:5173` in dev and `index.html` in prod.
3. Install dev dependencies: `eslint`, `prettier`, `typescript`, `electron`, `electron-builder`, `fluent-ffmpeg`, `ffprobe-static`.
4. Configure `package.json` scripts: `dev`, `build:renderer`, `build:electron`, `lint`, `test`.
5. Add GitHub Actions: lint, test, build.

### Phase 1 – Data Model
- Create `src/types/Project.ts` with interfaces:
  ```ts
  export interface Asset { id:string; path:string; meta:AssetMeta; tags:string[]; }
  export interface Clip { id:string; assetId:string; in:number; out:number; start:number; trackId:string; effects:Effect[]; }
  export interface Track { id:string; type:'video'|'audio'|'text'|'effect'; clips:Clip[]; }
  export interface Project { id:string; name:string; tracks:Track[]; assets:Asset[]; timelineDuration:number; }
  ```
- Implement `projectStore.ts` using Zustand with persistence (`localStorage` or file system via Electron IPC).

### Phase 2 – Asset Manager & Media Library
1. UI: `AssetSidebar` component with folder tree (`react‑virtualized`), search bar, tag editor.
2. Service `assetService.ts`:
   - Use `fluent‑ffmpeg` + `ffprobe-static` to extract `duration`, `codec`, `resolution`.
   - Generate proxy via `ffmpeg -i input -vf scale=1280:-2 -c:v libx264 -preset veryfast proxy.mp4`.
   - Store assets in `appData/assets/` folder.
3. Tagging UI: inline tag chip editor, persistence in asset JSON.

### Phase 3 – Timeline UI
- `Timeline.tsx` renders tracks using CSS Grid; each track is a `TrackRow`.
- Clip component (`ClipItem.tsx`) draggable via `react-dnd`.
- Implement trimming with mouse grabbers, split on double‑click.
- Zoom control (`scale` state) adjusts CSS `transform:scaleX`.
- Snap‑to‑grid based on `project.timeline.frameRate`.
- Keyboard shortcuts via `useHotkeys`.

### Phase 4 – Undo/Redo
- Define `Command` interface `{ execute():void; undo():void; }`.
- Create commands: `AddClipCmd`, `TrimClipCmd`, `MoveClipCmd`, `AddTrackCmd`, etc.
- Store stack in `projectStore.undoStack`.

### Phase 5 – Playback Preview
- Proxy playback: load proxy MP4 for each clip, sync start times using `setTimeout` and `requestAnimationFrame`.
- For GPU preview (optional), use WebGPU shader to composite frames off‑screen.
- UI controls: play/pause, step frame, scrubber.

### Phase 6 – Audio Mixing Engine
- Load audio assets via Web Audio API for preview; for export, feed raw PCM to FFmpeg.
- Volume envelope UI: draggable envelope points on track.
- Mixdown: generate a temporary WAV file via FFmpeg `-filter_complex` and feed to final encoder.

### Phase 7 – Export Pipeline
1. Export wizard modal gathers:
   - Format (MP4, MOV, WebM, GIF, PNG‑seq)
   - Resolution, bitrate, fps.
2. Build FFmpeg command dynamically, e.g.:
   ```bash
   ffmpeg -y -f concat -safe 0 -i list.txt -c:v libx264 -b:v 8M -pix_fmt yuv420p output.mp4
   ```
   - `list.txt` is a concat file with each segment's file and in/out timestamps.
3. Show progress bar using FFmpeg stdout parsing.

### Phase 8 – UI Polish
- Add `theme.ts` CSS variables for light/dark.
- Glass‑morphism panels: `backdrop-filter: blur(12px); background: rgba(0,0,0,0.4);`.
- Micro‑animations via `framer-motion` for panel toggles, button hover.
- Responsive media queries already present.

### Phase 9 – Settings
- Store preferences in Electron `store` (e.g., `electron-store`).
- UI `SettingsDialog` with theme toggle, hotkey editor, default export preset.

### Phase 10 – Packaging
- `electron-builder` config targeting `win64`.
- Include FFmpeg binaries in `resources` folder.
- Stub for auto‑updates via GitHub releases.

### Phase 🧪 – Testing & CI
- Unit tests for store, commands, assetService.
- Cypress tests for drag‑drop timeline, export wizard flow.
- Benchmark script runs a 30‑second 1080p project to ensure <5 s export on dev machine.

---

## Verification Plan
### Automated Tests
- `npm test` runs Jest suite (≥80 % coverage).
- `npm run cypress:run` validates UI flows.
### Manual Checks
1. Import a 4K video → proxy generated → appears in library.
2. Drag clip onto timeline, trim, split, undo/redo.
3. Add a second audio track, adjust volume envelope, export.
4. Toggle dark theme, verify glass‑morphism appearance.
5. Build Windows installer, run on a fresh Windows VM.

---

## Open Questions
> **[IMPORTANT]** If any of the following need clarification, please respond:
- Desired default export preset (resolution/bitrate) for each format?
- Any specific third‑party effect libraries you’d like pre‑bundled (e.g., `glfx` shaders)?
- Do you want a built‑in rendering preview for GIF/PNG‑sequence?

---

## User Review Required
- Approve the phase breakdown and estimated effort.
- Confirm the default export settings.
- Answer the open questions above.

Once approved, we will begin implementing Phase 0.
