# Cosmic Nix — Current Approved Design

This is the authoritative description of the latest approved Cosmic Nix design.
All design iterations that do not match this specification are historical and
located in `archive/` / `design/archive/` / `design/references/`.

## 1. Approved Design Direction

- **Cosmic Nix visual identity** — professional video editor with cosmic/spatial design.
- **Cosmic Workspace** — spatial/immersive presentation.
- **Crimson Workspace** — focused professional editing.
- **Compact responsive UI** — panel, sub-panel, and workspace layouts.
- **Professional editing workflow** — timeline, inspector, properties, effects, effect controls, masks, compositing, animation/keyframes, graph editor.
- **AI-native workflows** — AI-assisted features triggered from the UI.
- **Spatial / cosmic interaction** — ambient background, depth-aware panels, workspace toggle.

## 2. Visual Identity

| Element | Specification |
|---|---|
| Color | Dark space navy → crimson accent |
| Glassmorphism | Subtle transparency, sharp edges, backdrop blur |
| Background | Cosmic gradient with ambient stars/wires (non-rendered) |
| Panels | Compact, responsive, glass-tinted |
| Accent | Crimson for active states and workspace switch |
| Typography | Clean, readable, developer-friendly |

## 3. Layout

### Cosmic Workspace
- Spatial arrangement with depth.
- Ambient cosmic background.
- Workspace toggle to Crimson.

### Crimson Workspace
- Structured professional panels:
  - Timeline
  - Inspector / Properties
  - Effects & Effect Controls
  - Masks / Compositing
  - Animation Keyframes / Graph Editor
  - AI workflow triggers
- Bottom player / render output
- Side docking of panels

## 4. Functional Mapping

| Design element | Implementation target |
|---|---|
| Workspace toggle | Cosmic ↔ Crimson UI states |
| Timeline | React timeline component + backend media model |
| Inspector / Properties | Properties panel backed by FFmpeg/ffprobe metadata |
| Effects / Effect Controls | Effects pipeline with FFmpeg + AI |
| Masks / Compositing | Compositing engine |
| Animation / Keyframes / Graph Editor | Animation timeline with keyframe editor |
| AI-native workflows | AI layer (ml module) with local models |
| Background / Ambient | Non-rendered decorative UI only |

## 5. Rules

1. The React + TypeScript + Vite frontend is the production source of truth.
2. The HTML design is a visual/reference specification — never a replacement application.
3. All interactions must be translated into the React architecture, not the HTML prototype.
4. Backend/API contracts, SQLite, FFmpeg/ffprobe, rendering, AI services, state management, timeline, effects, workspaces, updater, Tauri, tests, and existing working functionality must be preserved.
