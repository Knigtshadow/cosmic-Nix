# Cosmic Nix — Design Map (Phase 7)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Date:** 2026-10-08

**Latest approved design:** the canonical `Cosmic Nix.html` (94.6 KB, uncommitted,
uncommitted design source). Served at `/design` via `backend/Cosmic Nix.html`.
This document is the authoritative description of the current design for the
documentation hierarchy.

---

## 1. DESIGN ITERATIONS (inspection)

| File | Size | Status |
|---|---|---|
| `Project Design/Cosmic_Nix_V1.html` | 77 KB | V1 design (historical) |
| `Project Design/Crimson and Cosmic.html` | 50 KB | early Crimson+Cosmic design (historical) |
| `Project Design/cosmic_workspace_integration .html` | 172 KB | workspace integration design |
| `Project Design/cosmic_workspace_integration V1 .html` | 179 KB | workspace integration V1 |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | 91 KB | redesigned workspace version |
| `Project Design/Update/CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md` | doc | tech architecture context |
| `Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md` | doc | historical continuation doc |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | 84 KB | pre-update revision |
| `Project Design/Rollback/Cosmic_Nix_V1__AE_Motion_Suite.html` | — | rollback |
| `Project Design/Rollback/Crimson_and_Cosmic__redesigned.html` | — | rollback |
| `Project Design/Rollback/Video_Editor_AI_Pro_Studio__*.html` | — | rollback copies |
| `Cosmic Nix.html` | 94.6 KB | **CANONICAL** — latest approved design (uncommitted) |
| `backend/Cosmic Nix.html` | 94.7 KB | served at `/design` (copy of canonical) |
| `backend/static/index.html` + `backend/static/Cosmic-nix-update1-12.html` | 93 KB each, byte-identical | served at `/design` |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | 84 KB | pre-update revision |

---

## 2. LATEST APPROVED DESIGN

**Primary:** `Cosmic Nix.html` (canonical design source).
**Served reference:** `backend/Cosmic Nix.html` at `/design`.

The design is the **"Dark Phoenix Motion Suite"** — cosmic/starfield visual
identity, Crimson workspace, Phoenix workspace, professional editing workflow
with a compact responsive UI, structured panels, timeline, inspector,
properties, effects, effect controls, masks, compositing, animation/keyframes,
graph editor, AI-native workflows, and spatial/cosmic interaction.

---

## 3. CURRENT DESIGN — PRIMARY DIRECTORY

### 3.1 Cosmos / Cosmic workspace (`Cosmic Nix.html`)

| Design element | Reference | Status |
|---|---|---|
| Node Graph Canvas | `#cosmic-workspace` | Implemented in React (`CosmicWorkspace.tsx`) |
| Media Input Node | `.node` (Media) | Implemented (`MediaNode.tsx`) |
| Transform Node | `.node` (Transform) | Implemented (`TransformNode.tsx`) |
| Lumetri Grade Node | `.node` (Lumetri) | Implemented (`LumetriNode.tsx`) |
| Main Comp Node | `.node` (Comp) | Implemented (`CompNode.tsx`) |
| Preview Monitor Node | `.node` (Preview) | Implemented (`PreviewNode.tsx`) |
| SVG Bezier Connections | `.svg-connections` | Implemented (`NodeGraphCanvas.tsx`) |
| Three.js Starfield | Background canvas | Implemented (`StarfieldCanvas.tsx`) |
| Floating AI Prompt | `.glass-panel` bottom | Implemented (`FloatingAIPrompt.tsx`) |
| Node Drag | Pointer events | Implemented (`CosmicNode.tsx`) |
| Port Connections | `.port` elements | Implemented (`CosmicNode.tsx`) |
| Cosmic Workspace toggle | top-bar | Implemented (`TabSelector.tsx`, `AppShell.tsx`) |

### 3.2 Crimson workspace (`Project Design/Update/Crimson and Cosmic - redesigned.html`)

| Design element | Reference | Status |
|---|---|---|
| 3-Column Grid | `.crimson-workspace-grid` | Implemented (`CrimsonWorkspace.tsx`) |
| Project Panel | Left sidebar | Implemented (`ProjectPanel.tsx`) |
| Preview Panel | Center | Implemented (`PreviewPanel.tsx`) |
| Timeline Shell | center | Implemented (`TimelineShell.tsx`) |
| Inspector Panel | right | Implemented (`InspectorPanel.tsx`) |
| Layer Panel | left | Implemented (`LayerPanel.tsx`) |
| Effects Panel | right | Implemented (`EffectsPanel.tsx`) |
| Media Library | left | Implemented (`MediaLibrary.tsx`) |
| Project Manager | left | Implemented (`ProjectManager.tsx`) |
| Render Queue | right | Implemented (`RenderQueue.tsx`) |
| Properties Panel | right | Implemented (`InspectorPanel.tsx`) |
| Contextual Inspector | right | Implemented (`ContextualInspector.tsx`) |

### 3.3 Professional editing workflow

| Panel | Component | Status |
|---|---|---|
| Mixer | `AudioMixer.tsx` | Implemented |
| Properties | `Inspector.tsx` | Implemented |
| Effects | `EffectsPanel.tsx` | Implemented |
| Effect Controls | `EffectControls.tsx` | Implemented |
| Timeline | `Timeline.tsx` + `system3_timeline.py` | Implemented |
| Graph Editor | `system10_graph_editor.py` | Implemented |
| Project Manager | `ProjectManager.tsx` | Implemented |
| Media Library | `MediaLibrary.tsx` | Implemented |
| Render Queue | `RenderQueue.tsx` | Implemented |

### 3.4 AI-native workflows

| Feature | Component | Status |
|---|---|---|
| AI Panel | `ai-panel.tsx` | Implemented |
| Floating AI Prompt | `FloatingAIPrompt.tsx` | Implemented |
| AI Learning panel | React AI learning | Implemented |
| AI client | `ai-client.ts` | Implemented |
| AI routes (backend) | `server.py` AI routes + `system21-25_*` | Implemented |

### 3.5 Spatial / cosmic interaction

| Feature | Component | Status |
|---|---|---|
| 3D viewport | `three-3d.ts` | Implemented |
| Shader pipeline | `shader-pipeline.ts` | Implemented |
| WebGL compositor | `compositor.ts` | Implemented |
| Node graph canvas | `NodeGraphCanvas.tsx` | Implemented |
| Starfield background | `StarfieldCanvas.tsx` | Implemented |
| GSAP animation | `gsap-helpers.ts` | Implemented |
| Interact.js | `interact-manager.ts` | Implemented |
| D&D timeline | `dnd-timeline.ts` | Implemented |

---

## 4. DESIGN ITERATIONS — HISTORICAL vs ACTIVE

| File | Classification | Why |
|---|---|---|
| `Cosmic Nix.html` | **ACTIVE** | canonical design source |
| `backend/Cosmic Nix.html` | **ACTIVE** (served) | served at `/design`, regenerable |
| `backend/static/index.html` + `Cosmic-nix-update1-12.html` | **ACTIVE** (served at `/design`) | byte-identical; one serves |
| `Project Design/Cosmic_Nix_V1.html` | **ARCHIVE** | V1 design |
| `Project Design/Crimson and Cosmic.html` | **ARCHIVE** | early design |
| `Project Design/cosmic_workspace_integration .html` / `V1` | **ARCHIVE** | workspace integration designs |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | **ARCHIVE** | redesigned design |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | **ARCHIVE** | pre-update revision |
| `Project Design/Rollback/*` | **ARCHIVE** | rollback copies |

> All historical designs must not compete with the canonical `Cosmic Nix.html`.

---

## 5. DESIGN — UNIQUE USEFUL INFO

| Design file | Unique useful information |
|---|---|
| `Project Design/cosmic_workspace_integration .html` | early cosmic workspace concept; material for `Cosmic Nix.html` |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | Crimson workspace layout + 3-column grid; material for `CrimsonWorkspace.tsx` |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | pre-update dark pheonix revision; material for `Cosmic Nix.html` |

These are reference material. Use for design understanding, not for copying
static HTML into React.

---

## 6. DESIGN — DUPLICATES

See `docs/consolidation/DUPLICATES.md` for the duplicate clusters.

---

## 7. DESIGN PIPELINE (how design → production)

```
Current Design (Cosmic Nix.html)
  ↓
Design Analysis (UpdaterApp analyse)
  ↓
Component / Interaction Mapping (manual handoff)
  ↓
Existing React Architecture (frontend/src/)
  ↓
Implementation (port approved changes into React components)
  ↓
Validation (vitest + playwright + npm run build)
  ↓
Production Frontend (frontend/ + backend/static/vite/)
```

> HTML design files are design references. The React frontend is the
> production implementation source of truth. Never replace the React app
> with the HTML design.

---

## 8. DESIGN UPDATE PATH (referenced by DESIGN_MAP)

See `docs/consolidation/UPDATER_MAP.md` for the detailed updater map.

---

## 9. VALIDATION OF CURRENT DESIGN

| Check | Status |
|---|---|
| `Cosmic Nix.html` exists and is canonical | `[OK]` (94.6 KB) |
| `backend/Cosmic Nix.html` exists and matches | `[OK]` (94.7 KB) |
| `/design` route serves `backend/Cosmic Nix.html` | `[OK]` (server.py:220) |
| `backend/static/vite/index.html` (served at `/`) is protected | `[OK]` (server.py:199-206) |
| Offline no-CDN | `[OK]` (`/vite/vendor/*` vendors) |

---

## 10. DESIGN ITERATIONS — SAFE TO REMOVE

Per `docs/consolidation/REMOVAL_MAP.md`, the historical design files are
classified `ARCHIVE` and should be moved to `/archive/old-designs/` (not
deleted). See that map for the removal-verification record.
