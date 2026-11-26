# Adobe After Effects Timeline Architecture & Noir Edition Implementation Blueprint

> [!NOTE]
> Research & diagnostic pass only — source code files were audited (not modified) while all three services (`cosmic_ai_daemon.py`, `backend/server.py`, and Vite on `http://localhost:5173/`) remained live in the internal browser.

---

## 1. Visual Reference Comparison: Adobe After Effects vs. Current Noir Timeline

````carousel
![Adobe After Effects Timeline Panel Reference](C:/Users/amr22/.gemini/antigravity/brain/bcbdad79-5053-424b-8068-5baa3624470d/ae_timeline_reference.png)
<!-- slide -->
![Current Cosmic Nix Noir Timeline](C:/Users/amr22/.gemini/antigravity/brain/bcbdad79-5053-424b-8068-5baa3624470d/cosmic_nix_noir_timeline.png)
````

### Official Adobe HelpX Callouts (`ae_timeline_reference.png`)

From Adobe's official **Timeline panel overview** (`helpx.adobe.com/after-effects/desktop/work-with-compositions/composition-settings/composition-basics.html#timeline_panel`), the five primary top-level regions are labeled verbatim:

| Callout | Official Label | Visual Composition in Screenshot |
|---|---|---|
| **A** | **Current-time display** | Upper-left cyan timecode (`0;00;01;14`) + frame/fps readout (`00044 (29.97 fps)`) directly beneath the Composition Tab (`× Comp 1 ≡`). |
| **B** | **Current-time indicator (CTI)** | Blue pentagon playhead handle sitting in the Time Ruler with a 1px vertical tracking line running full-height down through every layer/property track. |
| **C** | **Time ruler** | Horizontal SMPTE scale (`0:00s`, `02s`, `04s`) above the shaded Work Area bar (`[   ]`), Time Navigator zoom handle strip, and green cached-frames bar. |
| **D** | **Layer switches** *(Help page typo: "Laye switches")* | Multi-column switch matrix (`Shy`, `Collapse/Continuously Rasterize ☀`, `Quality /`, `fx`, `Frame Blending`, `Motion Blur`, `Adjustment`, `3D Cube`) positioned between `Source Name` and `Parent & Link`. |
| **E** | **Time graph** | Right-hand temporal canvas rendering label-colored Layer Duration Bars (solid trimmed range + ghosted untrimmed source tails), color-coded Easy Ease hourglass & diamond keyframes, and (when toggled via `Shift+F3`) the Graph Editor curves. |

### Target Noir Timeline Architecture & Backend Data Flow

```mermaid
flowchart LR
  subgraph Stores["Zustand State & Math Engine"]
    PS["usePlayheadStore\n(currentFrame, isPlaying, fps, workArea)"]
    SS["useStudioStore\n(composition, clips, tracks, markers, columnPanes)"]
    TDB["TimeDatabaseEngine\n(Cubic Bezier & Newton-Raphson V(t), dV/dt)"]
  end

  subgraph NoirTL["Modular Noir AeTimeline (7 AE Zones)"]
    Z1["1. Header & Comp Tabs\n2. Search & Master Switches"]
    Z3["3. Layer Outline (A/V Fixed + F4 Switches/Modes + Parent + I/O/D/S)"]
    Z4["4. Transform/Effects/Masks/Audio Hierarchy (Reset + Stopwatch + @)"]
    Z5["5. Synced Time Graph (Ruler, Work Area, Bars, Keyframes, Waveforms)"]
    Z6["6. NoirGraphEditor (Value V(t) & Speed dV/dt)"]
    Z7["7. Footer Pane Toggles & Zoom Mountain Slider"]
  end

  subgraph Backend["Live Backend Stack"]
    FL["Flask server.py :5000\n(/api/timeline/1, /api/timeline/1/sync, /api/bridge/*)"]
    ZMQ["Python AI Daemon :5555\n(roto_mask, depth_map, shot_detect, transcribe, stems)"]
  end

  PS --> Z1 & Z5 & Z6
  SS --> Z3 & Z4 & Z5
  TDB --> Z6
  SS <-->|"Hydrate + Debounced Sync + AI Markers/Stems"| FL
  FL <-->|"ZeroMQ / browserBridge"| ZMQ
```

---

## 2. Complete Official After Effects Timeline Element Catalog (All 7 Zones)

Every element visible in the official After Effects reference screenshot and Adobe's Timeline specification maps cleanly into Noir's dark obsidian/amethyst visual grammar (`#0b0b0e` surface, `#a855f7` / `#c084fc` accent, `#fbbf24` keyframes, `#34d399` live indicators, `#22d3ee` cyan timecode):

### Zone 1 — Panel Header & Composition Tabs
- **Composition Tab Bar**: Active composition tab (`[comp icon] Comp Name`, `×` close button, `≡` panel menu, live backend status dot).
- **Current-Time Display (`A`)**: Interactive SMPTE timecode (`00;00;01;14`) + secondary frame/rate line (`00044 (30.00 fps)`). **Click** opens inline jump-to-timecode input; **Ctrl+Click** toggles Frames vs. Timecode.
- **Timeline Search Bar**: Filter input (`Search layers, properties, effects…`) matching layer names, effect names, `"keyframes"`, or `"missing"` and auto-revealing matching property rows (even inside collapsed layers).
- **Composition Mini-Flowchart (`Tab`)**: Quick parent/pre-comp hierarchy popover.

### Zone 2 — Master Composition Switches Bar
Located directly right of the Search field above the Time Graph edge:
- **Hide Shy Layers (Master Shy Toggle)**: Hides any layer whose per-layer Shy switch is active.
- **Collapse / Continuously Rasterize Master Indicator**
- **Enable Frame Blending (Master)**: Composition-wide frame interpolation toggle.
- **Enable Motion Blur (Master)**: Composition-wide motion blur preview toggle.
- **Graph Editor Toggle (`Shift+F3`)**: Switches the right Time Graph between Layer Bar Mode and Graph Editor Mode.
- **Snapping Toggle (`🧲` / Shift-drag)**: Magnetically aligns dragged bars, trims, markers, and keyframes to CTI, other clip in/out boundaries, and markers.

### Zone 3 — Layer Outline Columns (Left Pane — Sticky Header & Resizable Splitter)
In After Effects, **A/V Features stay permanently visible** even when pressing `F4`! Only the center pane swaps between **Switches** and **Modes**, and individual panes can be collapsed via Zone 7 footer icons:

| Sub-Pane | Visibility Behavior | Elements & Exact Controls |
|---|---|---|
| **A/V Features** | Always visible | **Video (`👁`)**, **Audio (`🔊`)**, **Solo (`●`)**, **Lock (`🔒`)** — synced to `trackFlags` & per-layer mute/solo/lock. |
| **Layer Identity** | Always visible | **Layer `#`** (`1, 2, 3…` top-to-bottom render stack), **Label Color Box** (clickable 16-color swatch opening label palette), **Expand Caret (`▸`/`▾`)**, **Source Type Glyph** (`T` text, `🎬` video, `🔊` audio, `◼` solid/shape), **Layer Name / Source Name** (column header click toggles Layer Name ↔ Source Name; inline rename on Enter). |
| **Layer Switches (`D`, `F4` state A)** | Swaps with Modes (`F4`) | **Shy (`👤`)**, **Collapse Transformations / Continuously Rasterize (`☀`)**, **Quality & Sampling (`/` Best vs Draft)**, **Effects (`fx`)**, **Frame Blending (`🎞`)**, **Motion Blur (`◍`)**, **Adjustment Layer (`◐`)**, **3D Layer (`🧊`)**. |
| **Modes (`F4` state B)** | Swaps with Switches (`F4`) | **Blend Mode** dropdown (`Normal`, `Multiply`, `Screen`, `Overlay`, `Add`, `Darken`, `Lighten`), **Preserve Underlying Transparency (`T`)**, **Track Matte (`TrkMat`)** source-layer dropdown + **Alpha/Luma** toggle + **Invert Matte** toggle (`▤`). |
| **Parent & Link (`Shift+F4`)** | Independent pane toggle | Interactive **Spiral Pick-Whip (`@`)** (drag onto target parent row or select from dropdown `None` / `1. Layer Name`). Also available per property row! |
| **In / Out / Duration / Stretch** | Independent footer pane | Scrubbable/editable tabular columns: **In**, **Out**, **Duration**, and **Stretch %** (`100%`). |

### Zone 4 — Expanded Layer Property Hierarchy
Expanding a layer's caret (`▸` -> `▾`) or pressing standard AE reveal hotkeys exposes:
- **Property Groups**: `Masks` (`M`), `Effects` (`E`), `Transform` (`A`/`P`/`S`/`R`/`T`), `Text` (if text layer), `Audio` (`L`/`LL` — Audio Levels + Waveform preview), `Time Remap`.
- **Group Header Actions**: e.g., `▾ Transform` with interactive **`Reset`** action button cleanly aligned in the value column.
- **Per-Property Row Layout**:
  1. Left gutter aligned with Time Graph lanes (`height: 22px` exact 1:1 row lock): **Keyframe Navigator (`◀ ◇ ▶`)** (Prev Keyframe / Add-or-Remove Keyframe at CTI / Next Keyframe), **Time-Vary Stopwatch (`⏱`)** (click toggles animation track; Alt+Click toggles Expression editor `=`), **Include in Graph Editor icon (`📈`)**.
  2. **Property Label**: `Anchor Point`, `Position`, `Scale`, `Rotation`, `Opacity`.
  3. **Scrubbable Value Readout**: Cyan/Noir numeric values (`960.0, 540.0`, chain-linked `🔗 100.0, 100.0%` for Scale, `0x+0.0°` for Rotation, `100%` for Opacity) + per-property **Pick-Whip (`@`)**.
  4. **AE Shortcut Reveal**: `P` Position, `S` Scale, `R` Rotation, `T` Opacity, `A` Anchor Point, `E` Effects, `M` Masks, `U` Keyframed Properties only, `UU` Modified Properties.

### Zone 5 — Time Graph & Time Ruler (Right Pane, `E`)
Must stay **1:1 vertically aligned row-for-row** with Zone 3/4 inside a single vertically scrolling container (while the Time Graph scrolls horizontally):
- **Time Navigator Bar**: Compact overview bar showing visible viewport brackets with left/right zoom handles + center pan thumb.
- **Time Ruler (`C`) + CTI (`B`)**: Non-overlapping adaptive tick labels (`0:00s`, `0:02s` + frame marks at high zoom), click-drag scrub anywhere on ruler, Composition **Markers (`◆`)** added with `*` or `+◆` button (click to seek, drag to move, double-click to edit label, right-click to delete), and **Cached Frames Bar** (2px green line for RAM/Tier-2 cached frames).
- **Work Area Bar**: Shaded overlay track directly below the ruler ticks with draggable **Start Bracket (`B`)**, draggable **End Bracket (`N`)**, and draggable center span to slide `[workStart, workEnd]`. Double-click resets to full comp; playback loops inside Work Area.
- **Layer Duration Bars**:
  - Label-tinted Noir bar matching `[startFrame, startFrame + durationFrames]`, plus translucent **Ghosted Source Range** showing trimmed head/tail media bounds.
  - Explicit **In Handle (`ae-clip-in`)** and **Out Handle (`ae-clip-out`)** for trimming `startFrame`/`inPoint` and `durationFrames` (`Alt+drag` unnecessary when handles exist; drag body to slip/slide; **Split Layer `Ctrl+Shift+D`** splits cleanly at CTI).
  - Inline **Layer Markers (`◆`)** and **Audio Waveform strip** on audio layers.
  - **Synced Keyframe Diamond Lanes**: Every expanded property row (`Anchor Point`, `Position`, `Scale`, `Rotation`, `Opacity`) has a corresponding `22px` horizontal lane rendering color-coded keyframes (`◆` Linear, hourglass `⌛` Easy Ease `F9`, square `■` Hold `Ctrl+Alt+H`) that can be clicked, Shift-selected, or dragged horizontally to retime!

### Zone 6 — Interactive Graph Editor Mode (`Shift+F3`)
Mounted directly in the Time Graph area using **`TimeDatabaseEngine`** math (not straight SVG polylines):
- **Curve Selector**: Plots all properties checked with `📈` (`Include in Graph Editor`), or the currently focused animated property.
- **Graph Type Toggle**: Switch between **Value Graph `V(t)`** and **Speed Graph `dV/dt`** (velocity in units/sec).
- **Bezier Tangent Editing**: Selecting a keyframe displays asymmetric **Incoming/Outgoing Velocity & Influence Handles**; drag handles directly to update cubic Bezier tangents.
- **Interpolation Toolbar**: One-click buttons for **Linear (`◆`)**, **Easy Ease (`F9`)**, **Easy Ease In (`Shift+F9`)**, **Easy Ease Out (`Ctrl+Shift+F9`)**, **Toggle Hold (`Ctrl+Alt+H`)**, and **Auto-Fit Graph Height**.

### Zone 7 — Timeline Panel Footer
- **Bottom-Left Column Pane Toggles**:
  1. Expand/Collapse **Layer Switches Pane**
  2. Expand/Collapse **Transfer Controls / Modes Pane**
  3. Expand/Collapse **In / Out / Duration / Stretch Pane**
  4. **`Toggle Switches / Modes`** pill (`F4`)
- **Bottom-Center Telemetry**: Live **Frame Render Time** (from `NoirPreview` render telemetry, e.g. `13 ms`) + **Backend Sync status** (`Synced · Flask :5000`).
- **Bottom-Right Zoom Controls**: Small-mountain icon (Zoom Out `-`) — interactive zoom slider — large-mountain icon (Zoom In `+`), plus `Fit` (`Shift+/`).

---

## 3. Forensic Audit of Bugs & Gaps in Current Noir `AeTimeline.tsx` & `NoirEditor.tsx`

Comparing [AeTimeline.tsx](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx), [NoirEditor.tsx](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/NoirEditor.tsx), and [styles.css](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/styles.css) against `cosmic_nix_noir_timeline.png` revealed **7 concrete defects**:

| # | Exact Location | Observed Defect / Bug | Impact in Live UI (`cosmic_nix_noir_timeline.png`) |
|---|---|---|---|
| **1** | [AeTimeline.tsx#L149-L168](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx#L149-L168) | `playheadPointerMove` computes frame from **`e.clientY` & `rect.height`** instead of horizontal **`e.clientX` & `rect.width`**; `scrubTo()` (`L164`) is defined but **never attached** to `.noir-ruler` or `.ae-tl-grab`! | Scrubbing in the Noir Timeline does not follow horizontal pointer X cleanly. |
| **2** | [AeTimeline.tsx#L288-L378](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx#L288-L378) | Left column starts with `26px` `.ae-layer-head`, while right `.noir-tracks` prepends **three stacked headers** (`.ae-tl-layer-info` + `.ae-tl-grab` + `26px` `.noir-ruler`) BEFORE row 1 (`.ae-lane-row`). | **Visible vertical misalignment**: `1. Main Titles.txt` on the left sits *above* and out of line with the pink `Main Titles.txt` duration bar on the right! |
| **3** | [styles.css#L976](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/styles.css#L976) & `.noir-ruler-tick` | `.noir-ruler-tick span` (`top: 6px`) and `.noir-ruler-tick em` (`top: 0`) collide vertically at the same `left: 4px`. | `0s` and `0f`, `2s` and `60f` overlap and clip in the ruler (`cosmic_nix_noir_timeline.png`). |
| **4** | [AeTimeline.tsx#L36-L42](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx#L36-L42) & `#L124`, `#L321-L334` | `TRANSFORM_ROWS` (`Anchor Point`, `Position`, `Scale`, `Rotation`, `Opacity`) and `toggleKeyframe()` are **unused dead code**. Expanding a layer only renders static readouts (`Audio Levels`, `Time Remap`, placeholder `Effects`) instead of real Transform/Effects/Masks rows with `⏱` stopwatches, `◀ ◇ ▶` navigators, `Reset`, and draggable keyframe lanes. | Expanding Layer 1 shows no stopwatch controls and no aligned keyframe diamond tracks. |
| **5** | [AeTimeline.tsx#L109](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx#L109) & `#L221-L244` | `F4` swaps ALL switches (hiding fixed A/V toggles like Eye/Audio/Solo/Lock); `.ae-clip-in`/`.ae-clip-out` trim handles have no independent pointer targets; Work Area bar has `pointer-events: none` (not draggable); keyframe marks `.ae-kf-mark` have `pointer-events: none` (not selectable/draggable). | Cannot drag Work Area brackets, drag keyframe diamonds, or drag trim handles independently without holding `Alt`. |
| **6** | [AeTimeline.tsx#L171-L188](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx#L171-L188) | Graph Editor draws straight `L` polyline segments instead of cubic Bezier curves from `TimeDatabaseEngine`, lacks Speed Graph `dV/dt` mode, and lacks Easy Ease (`F9`) / Bezier tangent handles. | Keyframe easing curves cannot be inspected or sculpted in Noir. |
| **7** | [NoirEditor.tsx#L34-L72](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/NoirEditor.tsx#L34-L72) & strings | `hydrateFromBackend` fetches `GET /api/timeline/1` successfully (`200 OK`) **without ever calling `setStatus({ online: true, ... })`**, AND `NoirEditor.tsx` contains UTF-8 mojibake (`Connectingâ€¦`, `LAYER Â· VIDEO`, `1280Ã—720`, `0Â°`, `â—†`). Look at `.noir-timeline-head`: `"Connectingâ€¦"` clips at the right edge of 974px viewports. | Live status dot stays orange and says `Connectingâ€¦` forever even while Flask is synced; labels show mojibake characters. |

---

## 4. Modular Noir Implementation Blueprint (Next Execution Step)

When you approve implementing this research, refactor `AeTimeline` into focused modules while keeping Noir's obsidian glass + violet/cyan/amber palette and fixing the `NoirEditor.tsx` backend status/encoding issues:

### Proposed File Structure

| File | Responsibility |
|---|---|
| `frontend/src/components/workspace/timeline/types.ts` | Shared types for `ColumnPaneState`, `TimelineMarker`, `ExpandedSection` (`transform` / `effects` / `masks` / `audio`), `GraphMode` (`value` / `speed`), and drag states (`move`, `trim-in`, `trim-out`, `workarea-start`, `workarea-end`, `workarea-slide`, `keyframe`, `cti`). |
| `frontend/src/components/workspace/timeline/TimelineHeader.tsx` | **Zones 1 & 2**: Comp Tab (`×`, live green sync dot), SMPTE Current-Time Display (click-to-jump, Ctrl-click frames toggle), Search Filter input, Transport cluster (`|◀ ◀ ▶/❚❚ ▶ ▶|`), Keyframe Navigator & Auto-Key, Master Composition Switches (Shy, Frame Blending, Motion Blur, Magnet Snap, Graph Editor `Shift+F3`), Split (`Ctrl+Shift+D`) & Add Marker (`*`). |
| `frontend/src/components/workspace/timeline/LayerOutlineRow.tsx` | **Zones 3 & 4 (Left)**: Fixed A/V columns (`👁 🔊 ● 🔒`) + `#` + Label Swatch picker + Caret + Name + toggleable Switches/Modes (`F4`) + Parent Pick-Whip `@` (`Shift+F4`) + optional `In/Out/Dur/Stretch` columns + interactive expanded `Transform` (`Reset`, `◀ ◇ ▶`, `⏱`, `📈`, scrubbable values, `@` pick-whip, `=` expression editor), `Effects`, and `Audio` rows. |
| `frontend/src/components/workspace/timeline/TimeRulerAndWorkArea.tsx` | **Zone 5 Top**: Sticky header matching the exact height of `.ae-layer-head` (`32px`) containing Time Navigator mini-bar, clean non-overlapping SMPTE ticks, Composition Markers (`◆`), draggable Work Area Bar (`B` / `N`), 2px Cached-Frame bar, and horizontal-scrub CTI head (`B`). |
| `frontend/src/components/workspace/timeline/LayerBarLane.tsx` | **Zone 5 Tracks**: Row-locked (`30px` layer row, `22px` sub-property lanes) label-colored bars with ghosted source extent, dedicated left/right In/Out trim handles, audio waveform overlay, magnetic snap guide line, and draggable hourglass/diamond/hold keyframes aligned 1:1 with Zone 4 property rows. |
| `frontend/src/components/workspace/timeline/NoirGraphEditor.tsx` | **Zone 6**: Noir-styled interactive SVG Value `V(t)` & Speed `dV/dt` Graph Editor powered by `TimeDatabaseEngine` with draggable Bezier tangent handles, Easy Ease (`F9`), Linear, and Hold interpolation controls. |
| `frontend/src/components/workspace/timeline/TimelineFooter.tsx` | **Zone 7**: Bottom-left 4 pane toggle buttons (`Switches`, `Modes/Transfer`, `In/Out/Dur/Stretch`, `Parent`), **`Toggle Switches / Modes` (`F4`)**, live `Frame Render Time` + `Backend Sync` badge, and Zoom Out (`🗻`) / Slider / Zoom In / `Fit` controls. |
| [AeTimeline.tsx](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/AeTimeline.tsx) | Orchestrates shared vertical scroll container (`header` + synchronized left/right grid + `footer`), pointer drag state, and AE keyboard shortcuts (`P/S/R/T/A/E/M/U/UU`, `J/K`, `B/N`, `I/O`, `[/]`, `F4`, `Shift+F3`, `F9`, `*`, `Ctrl+Shift+D`). |
| [NoirEditor.tsx](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/components/workspace/NoirEditor.tsx) & [useStudioStore.ts](file:///d:/AI%20projects/Applications/Cosmic_Nix/frontend/src/store/useStudioStore.ts) | Fix `hydrateFromBackend` to set `status.online = true`, fix UTF-8 strings (`×`, `°`, `·`, `◆`, `…`), add `workArea: [number, number]`, `markers`, `shyMaster`, `columnPanes`, and wire `renderMs` telemetry + `browserBridge` actions cleanly. |

### Verification Plan (When Implemented)
1. **Typecheck & Production Build**: `npm --prefix frontend run build` (`tsc && vite build`, 0 errors).
2. **Headless Smoke Test & Regression**: Verify AE Timeline interaction in live browser (`http://localhost:5173/`):
   - Left/Right row 1:1 vertical alignment across collapsed & expanded states (`P`, `S`, `R`, `T`, `A`, `U`).
   - Horizontal CTI scrubbing (`clientX`), draggable Work Area brackets (`B`/`N`), dedicated In/Out trim handles, `F4` Switches ↔ Modes toggle keeping A/V fixed, Parent `@` pick-whip, Keyframe diamond drag + `F9` Easy Ease Bezier Graph Editor, Search filter, and live green Backend Sync dot (`online: true`).
3. **Zero Console/Network Errors**: Inspect browser DevTools HUD at both desktop and compact viewports.
