# Cosmic Nix — Master Implementation Plan

**Project:** `D:/AI video audit/Cosmic Nix/`
**Hardware:** RTX 5050 8GB · i7-14600HX · 16GB RAM · Windows 11
**Adobe:** AE 2026 (`E:/Adobe Apps/Adobe After Effects 2026`) + Premiere Pro 2026
**Stack:** Flask backend · HTML/JS frontend (Cosmic Nix.html) · FFmpeg · ONNX · AE aerender.exe
**Existing code:** server.py (1334 lines), database.py (627 lines), effects_engine.py (768 lines), render_engine.py (451 lines), ml_engine.py, video_info.py — all functional.

---

## Vision

Build a professional After Effects-equivalent compositing and video editing application — **your custom UI**, all core AE functionality, built from scratch on your RTX 5050. The app is a web application (standalone `Cosmic Nix.html` frontend + Flask backend) that runs locally and works without Adobe tools installed (FFmpeg handles codecs/rendering). Adobe After Effects, Premiere Pro, and DaVinci Resolve become **optional render/export backends** — high-quality output options, not requirements.

The compositor supports both layer-based (timeline) and node-based (graph) workflows, with full keyframe animation, expressions, 13+ blend modes, 3D camera/lighting, shape layers, text animators, masks, and 50+ effects. This is an After Effects/Fusion/Premiere/Resolve hybrid — one application, your design.

---

## 1. PROJECT & FILE MANAGEMENT

**Status:** `EXISTING` (database.py has projects table)

### What's built
- `projects` table: id, name, width, height, fps, duration, created_at, updated_at
- `projects.db` SQLite file in `Cosmic Nix/backend/`
- Project CRUD via Flask routes in `server.py`

### What's missing
- [ ] **Project presets** — 1080p, 4K, vertical 9:16, custom resolutions in `config.py` `PROJECT_PRESETS`
- [ ] **Auto-save** — background task that saves project state every N seconds to DB
- [ ] **Version history** — keep last 5 project states for undo/redo at project level
- [ ] **Project templates** — save/load a project as a template for new projects
- [ ] **Missing file recovery** — scan for clips whose file paths no longer exist, offer re-link

### Key files
- `Cosmic Nix/backend/config.py` — add `PROJECT_PRESETS` dict
- `Cosmic Nix/backend/database.py` — add `project_versions` table, auto-save method
- `Cosmic Nix/backend/server.py` — add `/api/project/save-state`, `/api/project/restore-state` routes

---

## 2. MEDIA IMPORT & ASSET BROWSER

**Status:** `PARTIAL` (video_info.py extracts metadata; server.py has upload)

### What's built
- `video_info.py` — FFprobe-based metadata extraction (resolution, fps, codec, duration, bitrate, audio streams)
- File upload endpoint in `server.py`
- `demo_test/VID-20260913-WA0069.mp4` — real test video (2.7 MB)

### What's missing
- [ ] **Thumbnail generation** — extract 1 frame at 25%/50%/75% via FFmpeg, cache in `thumbnails/`
- [ ] **Waveform generation** — extract audio, render waveform PNG via FFmpeg showwavespic
- [ ] **Subclip detection** — detect scene changes via FFmpeg select filter, show as subclips
- [ ] **Proxy generation** — auto-generate low-res proxy (720p) for smooth scrubbing on RTX 5050
- [ ] **Batch import** — drag multiple files, import all, add to media pool
- [ ] **Media pool view** — grid/thumbnail view of all imported media with search/filter
- [ ] **Bin/folder organization** — user-created bins in asset browser
- [ ] **Metadata display** — click a clip → show full metadata panel (already in HTML mock)

### FFmpeg commands needed
```bash
# Thumbnail at 50%
ffmpeg -i input.mp4 -ss 00:00:02 -vframes 1 -q:v 2 thumb.jpg

# Waveform
ffmpeg -i input.mp4 -ac 1 -filter_complex "showwavespic=s=640x60:colors=white" wave.png

# Proxy (720p, fast decode)
ffmpeg -i input.mp4 -vf "scale=-1:720" -c:v libx264 -preset ultrafast -crf 30 proxy.mp4
```

### Key files
- `Cosmic Nix/app/services/video_info.py` — extend with thumbnail/waveform/proxy methods
- `Cosmic Nix/backend/server.py` — add `/api/media/import`, `/api/media/thumbnail`, `/api/media/waveform`
- `Cosmic Nix/backend/config.py` — add `PROXY_RESOLUTION`, `THUMBNAIL_SETTINGS`

---

## 3. TIMELINE EDITOR

**Status:** `EXISTING` (HTML has full timeline mock; server.py has timeline routes)

### What's built
- HTML timeline: 3 video tracks (V1-V3), 2 audio tracks (A1-A2), playhead, ruler, clips, markers
- Track headers with M/S (mute/solo) buttons
- Playhead scrubbing via pointer events
- Playback toggle (play/pause with Space)
- Timeline zoom slider
- Drag-and-drop from media browser to timeline (JS in Cosmic Nix.html)
- Server-side: track/clip CRUD in `server.py`

### What's missing
- [ ] **Track operations** — add/remove/reorder tracks, rename tracks, lock tracks
- [ ] **Clip operations** — split at playhead (razor C), delete, ripple delete, duplicate, slip, slide
- [ ] **Trim handles** — drag clip edges to trim in/out points
- [ ] **Ripple edit** — shift downstream clips when trimming
- [ ] **Time remapping** — variable speed, slow motion, speed ramps (keyframe hold/linear/float)
- [ ] **Nest/layer grouping** — group clips into a nest (sub-timeline)
- [ ] **Multicam** — multiple angles on one track, switch between them (inspired by Premiere)
- [ ] **Sequence settings** — change sequence resolution/fps after creation
- [ ] **Markers** — add, rename, color-code, navigate between markers (M key — exists in HTML)
- [ ] **Default transitions** — auto-add cross-dissolve between clips (optional preference)

### Key files
- `Cosmic Nix/backend/server.py` — extend `/api/timeline/*` routes
- `Cosmic Nix/backend/database.py` — extend clips table with in_point, out_point, speed, direction
- `Cosmic Nix.html` — extend timeline JS for trim handles, split, ripple, slip

---

## 4. NODE-BASED COMPOSITOR (After Effects-style)

**Status:** `PARTIAL` (HTML has node canvas with mock nodes + wires)

### What's built
- HTML canvas: dot-grid background, pan/zoom (Ctrl+scroll), minimap
- Mock nodes: media, fx, text, 3d, null, solid types
- Node ports (in/out) with wire connections
- Context menu on right-click: New Text, New Camera, New Null, New Solid
- Node selection, dragging
- SVG wiring layer for connections

### What's missing
- [ ] **Real node types** — each node type with actual properties:
  - **Media node** — loads a clip, outputs frames
  - **Transform node** — position, scale, rotation, opacity (keyframeable)
  - **Color Correction node** — temperature, tint, exposure, contrast, saturation, highlights, shadows, whites, blacks (Resolve-style color wheels + Lumetri sliders)
  - **Blur node** — Gaussian, directional, camera lens blur
  - **Keying node** — ultra key (chroma key), luma key, difference key
  - **Distortion node** — lens distortion, spherical, twist, wave, pinch
  - **Text node** — text layer with font, size, tracking, leading, alignment, box text
  - **Shape node** — rectangle, ellipse, polygon, star, pen tool paths
  - **Compound node** — groups nodes into a sub-composition (pre-compose)
  - **Adjustment layer node** — applies effects to all layers below
  - **Solid node** — colored background layer
  - **Camera node** — 3D camera with position, zoom, depth of field
  - **Light node** — point, spot, parallel light for 3D
- [ ] **Keyframe system** — every animatable property gets a keyframe diamond; timeline shows keyframe editor
- [ ] **Expressions** — simple expression language for properties (`time`, `value`, `loopOut()`, `wiggle()`, `linear()`, `ease()`). Start with a small expression parser.
- [ ] **Blend modes** — Normal, Multiply, Screen, Overlay, Darken, Lighten, Color Dodge, Color Burn, Hard Light, Soft Light, Difference, Exclusion, Hue, Saturation, Color, Luminosity
- [ ] **Motion blur** — per-layer motion blur toggle, shutter angle, samples
- [ ] **3D layer system** — Z-position, 3D orientation, camera, lights, depth of field, shadow casting
- [ ] **Pre-composing** — take selected nodes, wrap in a compound node
- [ ] **Null object** — inert transform node to parent other layers to
- [ ] **Guide layers** — non-rendering reference layers (grids, backgrounds)
- [ ] **Layer styles** — drop shadow, glow, bevel, stroke (like AE/Creative Cloud)

### Key files
- `Cosmic Nix/backend/effects_engine.py` — extend with compositing nodes
- `Cosmic Nix/backend/server.py` — add `/api/nodes/*`, `/api/connections/*` routes
- `Cosmic Nix/backend/database.py` — add `nodes`, `node_connections`, `keyframes` tables
- `Cosmic Nix.html` — extend node system JS

---

## 5. EFFECTS & VFX ENGINE

**Status:** `EXISTING` (effects_engine.py has 7 categories, ~30 defined effects)

### What's built
- `effects_engine.py` — EffectCategory enum, EffectParameter dataclass, EFFECT_DEFINITIONS dict
- Categories: Transform, Color Correction, Blur/Sharpen, Keying, Distortion, Generative, Stylize, Utility
- Effect application via Flask routes in `server.py`
- AE's `PresetEffects.xml` studied (89 KB, 1116 lines) — parameter types: Angle, Checkbox, Color, Group, Layer, Point, Point3D, Popup, Slider

### What's missing
- [ ] **Effect browser UI** — searchable list of all effects grouped by category, drag onto layer/node
- [ ] **Effect stack** — multiple effects per layer, reorder, enable/disable individual effects
- [ ] **Effect presets** — save/load effect combinations as presets (like AE animation presets .ffx)
- [ ] **AE effect reference** — 383 .aex effects from AE installation as reference for what to implement
- [ ] **GPU shader reference** — 272 .csod HLSL shaders from AE as algorithm reference for WebGL implementation

### Effects to implement (priority order)
1. **Transform** — Position, Scale, Rotation, Opacity, Anchor Point (EXISTING)
2. **Opacity** — with keyframes (EXISTING)
3. **Gaussian Blur** — radius, blur hidden layers, repeat edge pixels
4. **Exposure** — exposure sliders (EV)
5. **Color Correction** — temperature, tint, contrast, saturation, vibrance, hue shift
6. **Curves** — RGB curve, per-channel curves (8-point bezier)
7. **Levels** — input black/white, output black/white, per-channel
8. **Lumetri Color** — Resolve-style: basic correction, creative looks, curves, color wheels, HSL secondary
9. **Ultra Key** — chroma key with key color picker, matte generation, spill suppression
10. **Gaussian Blur** — already referenced
11. **Directional Blur** — angle, length
12. **Camera Lens Blur** — iris shape, blade curvature, rotation, depth map
13. **Noise** — monochromatic, color noise, fractal noise (AE's AEFX_FractalNoise.csod reference)
14. **Glow** — threshold, radius, intensity, glow operation
15. **Drop Shadow** — direction, distance, spread, size, opacity, color
16. **Gradient** — linear, radial, 4-corner gradient
17. **Text** — font, size, tracking, leading, align, box, warp
18. **Sharpen** — amount
19. **Posterize** — levels
20. **Channel Blur** — per RGB channel blur

### Reference: AE 2026's built-in effects (from AE2026_KNOWLEDGE.md)
- CycoreFXHD (76 effects): BallAction, Bender, Blobbylize, Bubbles, BurnFilm, ColorNeutralizer, Composite, Glass, Griddler, Kaleida, Lens, LightBurst, LightRays, ParticleSystems, RadialBlur, RipplePulse, Sphere, Twister, VectorBlur, WarpoMatic, etc.
- Keylight (industry-standard green screen)
- mochaAE (planar tracking)
- Film Stocks (film emulation)

### Key files
- `Cosmic Nix/backend/effects_engine.py` — add new effects, effect preset save/load
- `Cosmic Nix/backend/server.py` — extend effect routes
- `Cosmic Nix/backend/config.py` — add `EFFECT_PRESETS_DIR`

---

## 6. COLOR GRADING (DaVinci Resolve-style)

**Status:** `PARTIAL` (HTML has Lumetri Color panel with sliders; effects_engine has color_correction category)

### What's built
- HTML Lumetri panel: Temperature, Contrast, Saturation sliders
- Color correction effect category in effects_engine

### What's missing
- [ ] **Color wheels** — Lift (shadows), Gamma (midtones), Gain (highlights), Offset — 2D wheel + slider
- [ ] **Curves** — RGB parade, per-channel curves, hue vs hue, hue vs sat, sat vs sat, lum vs sat
- [ ] **Scopes** — Waveform (RGB + luma), Vectorscope, Histogram, Parade (RGB parade) — real-time display of image color data
- [ ] **Color temperature/tint** — slider + auto white balance
- [ ] **Contrast/exposure/brightness** — with pivot point
- [ ] **Saturation/vibrance** — vibrance protects skin tones
- [ ] **Skin tone line** — on vectorscope, skin tone indicator
- [ ] **Shot matching** — match color of one shot to another (reference frame)
- [ ] **LUT import** — load .cube 3D LUT files, apply as adjustment layer or on clip
- [ ] **Creative looks** — built-in film looks (Kodak 2383, Fuji 3510, butteryfly, etc.)
- [ ] **HSL secondary** — pick a color range, isolate and adjust ( Resolve's HSL qualifier)
- [ ] **Color manager** — color space handling (Rec.709, Rec.2020, sRGB, P3, linear)
- [ ] **HDR support** — HDR10, Dolby Vision project settings (future)

### Implementation approach
- Color wheels = 2D canvas with circular gradient, drag to adjust
- Curves = SVG/Canvas bezier curves, 8 control points per channel
- Scopes = real-time Canvas 2D rendering of pixel data from current frame
- LUT application = FFmpeg lut3d filter or WebGL 3D texture lookup

### Key files
- `Cosmic Nix/backend/effects_engine.py` — add color grading effects (ColorWheel, Curves, LUT, HSL)
- `Cosmic Nix/backend/server.py` — add `/api/color/grading` routes
- `Cosmic Nix.html` — build color wheels UI, scopes display, curves editor

---

## 7. AUDIO MIXER & FAIRLIGHT (Resolve-style)

**Status:** `PARTIAL` (HTML has 2 audio tracks + master fader; server.py has audio routes)

### What's built
- HTML: A1, A2 tracks with M/S buttons, master fader strip
- Audio clips on timeline with waveform display
- Server-side audio handling

### What's missing
- [ ] **Audio tracks** — unlimited audio tracks, rename, solo/mute, lock
- [ ] **Clip audio controls** — volume, pan (L/R), pitch shift, delay, fade in/out handles
- [ ] **Keyframe audio** — volume automation across timeline (volume keyframes)
- [ ] **Audio mixer panel** — vertical faders for each track + master, like Resolve's Fairlight
- [ ] **EQ** — 3-band/parametic EQ per track (low, mid, high with frequency/gain/bandwidth)
- [ ] **Compression** — threshold, ratio, attack, release, makeup gain
- [ ] **Noise reduction** — basic noise gate (threshold, attack, release)
- [ ] **Audio effects** — reverb, delay, chorus, distortion
- [ ] **Audio waveforms** — generate and display waveforms for all audio clips (FFmpeg showwavespic)
- [ ] **Audio leveling** — auto-duck (side-chain compression), loudness normalization (LUFS)
- [ ] **Audio export** — mixdown all audio tracks to single file

### FFmpeg audio filters needed
```bash
# Volume
ffmpeg -i input.mp4 -af "volume=0.5" output.mp4

# EQ (parametric)
ffmpeg -i input.mp4 -af "equalizer=f=200:t=q:w=100:g=-6" output.mp4

# Compression
ffmpeg -i input.mp4 -af "acompressor=threshold=-20dB:ratio=4:attack=10:release=100" output.mp4

# Fade in/out
ffmpeg -i input.mp4 -af "afade=t=in:d=1,afade=t=out:st=9:d=1" output.mp4
```

### Key files
- `Cosmic Nix/backend/server.py` — add `/api/audio/*` routes
- `Cosmic Nix/backend/effects_engine.py` — add audio effects (EQ, Compressor, Reverb, Delay)
- `Cosmic Nix.html` — build audio mixer panel, EQ controls

---

## 8. TRANSITIONS & ANIMATION

**Status:** `EXISTING` (HTML has transitions in toolbar; effects_engine has transition effects)

### What's built
- Toolbar transitions button (icon)
- HTML toolbar: Move, Razor, Text, Shape, Transition, 3D Camera, Hand tools
- Effects engine transition effects

### What's missing
- [ ] **Transition types** — implement these transitions between clips:
  - Dissolve (crossfade)
  - Dip to Black / Dip to White
  - Fade In / Fade Out
  - Push (slide left/right/up/down)
  - Pull (opposite direction)
  - Slide (wipe reveal)
  - Wipe (linear, radial, clock, polygonal)
  - Iris (circle, diamond)
  - Morph dissolve (optical flow — needs FFmpeg + OpenCV)
  - Zoom transition (zoom through)
  - Blur transition (blur through)
  - Glitch transition
  - Page turn
  - Vortex/swirl
- [ ] **Transition duration** — drag transition edge to change duration, default 1 second
- [ ] **Transition alignment** — centered, start at cut, end at cut
- [ ] **Transition preview** — preview transition in preview monitor
- [ ] **Transition browser** — searchable list, drag onto timeline between clips
- [ ] **Default transition** — set a default (e.g., cross-dissolve), apply to all cuts with one click
- [ ] **Remove transition** — drag transition off, or right-click → remove

### Key files
- `Cosmic Nix/backend/effects_engine.py` — add transition effects with parameters
- `Cosmic Nix/backend/server.py` — add `/api/transition/*` routes
- `Cosmic Nix.html` — transition browser UI, transition controls on timeline

---

## 9. TEXT & GRAPHICS

**Status:** `PARTIAL` (HTML has text tool + text properties panel)

### What's built
- HTML toolbar: Text tool (T icon)
- Text properties panel: Font Family, Size, Tracking
- Text node mock in canvas

### What's missing
- [ ] **Text tool** — click on canvas/preview to add text, type directly
- [ ] **Text editor** — full text input with font, size, style (bold/italic/underline), alignment, color
- [ ] **Text on path** — text follows a path curve
- [ ] **Text animator** — range selector (start/end), property selector (opacity, position, scale, rotation), per-character animation
- [ ] **Text presets** — built-in text animations (typewriter, fade in, fly in, bounce, etc.)
- [ ] **Shape tools** — rectangle, ellipse, polygon, star, pen tool (bezier paths)
- [ ] **Shape properties** — fill color, stroke color, stroke width, corner radius, feather
- [ ] **Shape animator** — trim paths (start/end/offset), position, scale, rotation animation
- [ ] **Graphic templates** — save/load text+shape compositions as templates
- [ ] **Lower thirds** — pre-built lower third templates
- [ ] **Title-safe / action-safe guides** — toggle safe margin overlays (exists in HTML)

### Key files
- `Cosmic Nix/backend/effects_engine.py` — add text/shape effects
- `Cosmic Nix/backend/server.py` — add `/api/text/*`, `/api/shape/*` routes
- `Cosmic Nix.html` — text editor UI, shape tools

---

## 10. KEYFRAME ANIMATION SYSTEM

**Status:** `PARTIAL` (HTML has keyframe diamonds on property rows)

### What's built
- HTML: keyframe diamond icons on Position, Scale, Rotation, Opacity, Z-Position, Depth of Field
- Diamond active state (blue fill) = property has keyframes
- Hover effect on diamonds

### What's missing
- [ ] **Keyframe data model** — store keyframes in DB: node_id, property, time, value, interpolation type
- [ ] **Keyframe interpolation** — linear, bezier/ease, hold (step), auto-smooth
- [ ] **Keyframe editor** — timeline below main timeline showing keyframes as diamonds/dots, drag to move
- [ ] **Add/remove keyframes** — click diamond to add keyframe at current time, right-click to delete
- [ ] **Keyframe velocity** — ease in/out, influence handles (like AE's graph editor)
- [ ] **Graph editor** — speed graph + value graph view of all keyframes (AE-style)
- [ ] **Expression field** — text field on each property for expressions
- [ ] **Expression functions** — implement: `time`, `value`, `wiggle(freq, amp)`, `loopOut(type, numKeyframes)`, `linear(t, tMin, tMax, value1, value2)`, `ease(t, tMin, tMax, value1, value2)`, `clamp(value, min, max)`, `Math.sin/cos/tan/abs/floor/ceil/random`
- [ ] **Copy/paste keyframes** — copy keyframes from one property, paste to another
- [ ] **Toggle keyframes** — enable/disable all keyframes on a property (bypass)

### Keyframe data model
```python
# keyframes table
CREATE TABLE keyframes (
    id INTEGER PRIMARY KEY,
    node_id INTEGER,          # or clip_id for timeline clips
    property_name TEXT,       # "Position", "Scale", "Opacity", etc.
    time REAL,                # in seconds
    value TEXT,               # JSON-encoded value [x, y] or single number
    interpolation TEXT,       # "linear", "bezier", "hold"
    influence REAL,           # 0-1 for bezier handles
    FOREIGN KEY (node_id) REFERENCES nodes(id)
);
```

### Key files
- `Cosmic Nix/backend/database.py` — add `keyframes` table, keyframe CRUD methods
- `Cosmic Nix/backend/server.py` — add `/api/keyframes/*` routes
- `Cosmic Nix/backend/effects_engine.py` — keyframe interpolation functions
- `Cosmic Nix.html` — keyframe editor UI, graph editor

---

## 11. RENDER & EXPORT

**Status:** `EXISTING` (render_engine.py has AE + FFmpeg integration)

### What's built
- `render_engine.py` — AE `aerender.exe` integration, FFmpeg encoding, MFR support
- AE paths configured: `E:/Adobe Apps/Adobe After Effects 2026/Support Files/aerender.exe`
- FFmpeg via system PATH
- Export modal in HTML with format/resolution/fps/quality options
- HTML export: H.264, HEVC, ProRes options; 4K, 1080p, vertical 9:16; 23.976/30/60 fps

### What's missing
- [ ] **Render queue** — list of render jobs, queue multiple, priority, status (queued/rendering/done/failed)
- [ ] **Batch render** — render multiple compositions/sequences in one job
- [ ] **Render presets** — save render settings as presets (YouTube 1080p, Vimeo 4K, Instagram vertical, etc.)
- [ ] **Output formats** — implement all:
  - **Video:** H.264 (.mp4), H.265/HEVC (.mp4), ProRes 422 (.mov), ProRes 4444 (.mov), DNxHR (.mov), Animation (.mov), CineForm (.cmp), WebM (.webm), GIF (.gif), PNG sequence, JPEG sequence
  - **Audio:** WAV, MP3, AAC, AIFF, FLAC
- [ ] **Output modules** — FFmpeg presets for each format (crf, bitrate, codec, preset, audio codec)
- [ ] **Render range** — render full timeline, render in/out points, render selected clips, render frames only
- [ ] **Multi-pass rendering** — render to intermediate (ProRes/DNxHR) then final encode (for heavy projects)
- [ ] **Hardware encoding** — NVENC (RTX 5050) for H.264/H.265 via FFmpeg `-c:v h264_nvenc` / `hevc_nvenc`
- [ ] **Render progress** — real-time progress percentage, time remaining, frame count
- [ ] **Render log** — save render log file with any warnings/errors
- [ ] **Render to AE** — generate .aep project file, call aerender.exe, get rendered output (already in render_engine.py design)
- [ ] **Render thumbnail** — generate thumbnail for render output in media pool
- [ ] **Render to Premiere** — export XML/FCPXML for Premiere Pro (interchange format)
- [ ] **Render to Resolve** — export XML for DaVinci Resolve

### NVENC command (RTX 5050)
```bash
ffmpeg -i input.mov -c:v h264_nvenc -preset p7 -rc vbr -cq 22 -b:v 0 \
       -c:a aac -b:a 192k output.mp4
```

### Key files
- `Cosmic Nix/backend/render_engine.py` — extend with render queue, batch render, NVENC, export formats
- `Cosmic Nix/backend/server.py` — add `/api/render/*`, `/api/export/*` routes
- `Cosmic Nix/backend/config.py` — add `EXPORT_PRESETS`, `NVENC_SETTINGS`
- `Cosmic Nix.html` — render queue UI, export presets

---

## 12. AI FEATURES (OPTIONAL — can be built later)

**Status:** `EXISTING` (ml_engine.py exists but no AI models loaded)

### What's built
- `ml_engine.py` — ML engine skeleton with MLFeatures enum
- `models/` directory for ONNX models

### What's missing (deferred — no API budget)
- [ ] **Transcription** — Whisper ONNX model for speech-to-text (local, ~300MB model)
- [ ] **A-roll detection** — analyze transcript for key moments
- [ ] **B-roll suggestions** — text-based B-roll search suggestions
- [ ] **On-screen text suggestions** — AI-generated text overlay suggestions
- [ ] **Trend-based edit suggestions** — analyze content, suggest edits based on trends
- [ ] **AI image generation** — Stable Diffusion via diffusers (deferred — too heavy for 8GB VRAM)
- [ ] **Image search** — Pexels/Unsplash API for stock images (free tier)

### Deferred until later
The AI features are in the IDEA.md but marked as optional. Focus on the core editor first.

---

## 13. UI/UX POLISH

**Status:** `EXISTING` (Cosmic Nix.html has full UI)

### What's built
- Dark glassmorphic UI with dot-grid background
- Glass panels (backdrop-filter blur)
- Custom scrollbars
- Pro input styling
- Custom range sliders
- Context menus
- Toast system
- Loading overlay (added in cleanup)
- Collapsible panels (added in cleanup)
- Responsive breakpoints (added in cleanup)
- Preview monitor with drag + resize
- Export modal with progress bar
- Keyboard shortcuts (Space, M)
- Minimap

### What's missing
- [ ] **Undo/redo system** — full undo/redo for all actions (Ctrl+Z, Ctrl+Shift+Z)
- [ ] **Multi-language support** — i18n framework for UI strings
- [ ] **Theme customization** — accent color picker, light/dark mode toggle
- [ ] **Workspace layouts** — save/load panel arrangements (like AE workspaces)
- [ ] **Panel docking** — drag panels to rearrange, dock/float
- [ ] **Fullscreen mode** — F11 fullscreen, hide all UI except canvas
- [ ] **Status bar** — current tool, selection info, timecode, fps, memory usage
- [ ] **Tooltip system** — hover tooltips on all buttons showing name + shortcut
- [ ] **Focus indicators** — keyboard navigation focus rings
- [ ] **Error handling** — graceful error messages, retry options
- [ ] **Welcome screen** — project list, create new, open recent, templates
- [ ] **About/settings dialog** — app version, check for updates, preferences

### Key files
- `Cosmic Nix.html` — all UI polish
- `Cosmic Nix/backend/server.py` — settings API

---

## 14. PERFORMANCE & OPTIMIZATION (RTX 5050 8GB specific)

### GPU utilization
- [ ] **FFmpeg NVENC** — use `-c:v h264_nvenc` / `hevc_nvenc` for hardware encoding
- [ ] **FFmpeg NVDEC** — use `-c:v h264_nvdec` / `hevc_nvdec` for hardware decoding
- [ ] **Proxy workflow** — auto-generate 720p proxies, switch to full res for export
- [ ] **GPU memory management** — limit concurrent frame cache to ~4GB (leave 4GB for OS/other)
- [ ] **Multi-frame rendering** — MFR ON with 80% CPU (already in render_engine.py design)

### RAM management (16GB constraint)
- [ ] **Memory budget** — 60% disk cache, 85% max RAM (AE's MFR settings)
- [ ] **Proxy-first playback** — always play proxies in preview, full res only for export
- [ ] **Frame caching** — LRU cache of last N frames, max 2GB
- [ ] **Lazy loading** — don't load all media metadata at startup, load on demand

### Timeline performance
- [ ] **Virtual scrolling** — only render visible timeline clips, not entire 2000px timeline
- [ ] **Waveform caching** — generate waveforms once, cache as PNG, don't regenerate
- [ ] **Thumbnail caching** — generate thumbnails once, cache, don't regenerate
- [ ] **Debounced updates** — throttle property changes, don't update on every frame

### Key files
- `Cosmic Nix/backend/render_engine.py` — NVENC/NVDEC, proxy generation
- `Cosmic Nix/backend/config.py` — GPU_CONFIG, memory limits
- `Cosmic Nix.html` — virtual scrolling, debounced updates

---

## 15. PROJECT FILE FORMAT & INTERCHANGE

### What's missing
- [ ] **Cosmic Nix project format (.cnix)** — JSON-based project file containing all timeline data, nodes, effects, keyframes
- [ ] **Auto-save .cnix** — auto-save to temp dir, recover on crash
- [ ] **Export Adobe Premiere XML (.xml)** — for interchange with Premiere Pro
- [ ] **Export FCPXML (.fcpxml)** — for interchange with Final Cut Pro
- [ ] **Export DaVinci Resolve XML (.xml)** — for interchange with Resolve
- [ ] **Import EMD (Edit Decision List .edl)** — CMX EDL format support
- [ ] **Import AAF (.aaf)** — Advanced Authoring Format
- [ ] **Export XMP metadata** — embed project metadata in rendered video files

### .cnix project file structure (JSON)
```json
{
  "version": "1.0",
  "created": "2026-09-20T12:00:00Z",
  "project": {
    "name": "My Project",
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "duration": 60.0
  },
  "media": [
    {"id": "m1", "filename": "clip.mp4", "path": "/path/to/clip.mp4",
     "duration": 10.0, "width": 1920, "height": 1080, "fps": 30}
  ],
  "tracks": [
    {"id": "v1", "name": "V1", "type": "video", "locked": false, "solo": false, "mute": false,
     "clips": [{"id": "c1", "media_id": "m1", "start": 0, "duration": 5, "in_point": 0, "out_point": 5}]},
    {"id": "a1", "name": "A1", "type": "audio", "locked": false, "solo": false, "mute": false,
     "clips": [{"id": "c2", "media_id": "m2", "start": 0, "duration": 10}]}
  ],
  "nodes": [
    {"id": "n1", "type": "media", "x": 100, "y": 200, "media_id": "m1",
     "effects": [{"name": "Gaussian Blur", "params": {"radius": 10}}],
     "keyframes": [{"property": "Position", "time": 0, "value": [0,0], "interp": "linear"}]
    }
  ],
  "connections": [
    {"from": "n1", "from_port": "out", "to": "n2", "to_port": "in"}
  ]
}
```

---

## 16. TESTING & QUALITY

### What's built
- `functionality_test.py` — feature tests
- `test_backend.py` — backend tests
- `functionality_test_results.json` — test results
- `test_results.json` — test results
- `SETUP.md` — setup guide
- `README.md` — backend docs

### What's missing
- [ ] **Integration tests** — test full workflow: import → timeline → effects → render
- [ ] **Performance tests** — measure playback FPS with N clips, render time for N seconds
- [ ] **Stress tests** — 50 clips on timeline, 20 effects per clip, 4K timeline
- [ ] **Regression tests** — after each system is built, run tests to ensure no breakage
- [ ] **User acceptance tests** — test each feature manually, document results

### Test video
- `demo_test/VID-20260913-WA0069.mp4` (2.7 MB) — real test video for all tests

---

## BUILD ORDER (recommended)

Build systems in this order — each system depends on the ones before it:

```
Phase 1: Foundation (existing — verify it works)
  1. Project management (existing)
  2. Media import + asset browser (extend existing)
  3. Timeline editor (extend existing)

Phase 2: Core editing
  4. Clip operations (split, delete, trim, ripple, slip, slide, nest)
  5. Transitions (implement all transition types)
  6. Audio mixer + audio clips (extend existing)

Phase 3: Compositing
  7. Node-based compositor (extend existing mock into real node types)
  8. Effects engine (extend existing with more effects)
  9. Keyframe animation system (build keyframe data model + editor)

Phase 4: Advanced
  10. Color grading (color wheels, curves, scopes, LUTs)
  11. Text & graphics (text tool, shapes, animators)
  12. 3D layer system (camera, lights, depth of field)

Phase 5: Output
  13. Render & export (extend existing with NVENC, queue, presets)
  14. Project file format (.cnix, interchange formats)

Phase 6: Polish
  15. UI/UX polish (undo/redo, workspaces, themes, tooltips)
  16. Performance optimization (proxies, caching, NVENC)
  17. Testing & QA
```

---

## SUMMARY: WHAT'S DONE vs WHAT'S NEXT

| System | Status | Effort |
|--------|--------|--------|--------|
| Project management | ✅ Existing | Low — add presets, auto-save |
| Media import + asset browser | ⚠️ Partial | Medium — thumbnails, waveforms, proxies |
| Timeline editor | ⚠️ Partial | Medium — clip ops, trim, ripple, slip |
| Node compositor | ⚠️ Mock | High — real node types, wires, properties |
| Effects engine | ✅ Existing | Medium — add more effects, presets |
| Color grading | ⚠️ Partial | High — wheels, curves, scopes, LUTs |
| Audio mixer | ⚠️ Partial | Medium — faders, EQ, compressor, automation |
| Transitions | ⚠️ Stub | Medium — implement all types |
| Text & graphics | ⚠️ Stub | Medium — text tool, shapes, animators |
| Keyframe animation | ⚠️ Stub | High — data model, editor, graph, expressions |
| Render & export | ✅ Existing | Medium — NVENC, queue, presets, formats |
| AI features | ❌ Deferred | High — wait until core is done |
| UI/UX polish | ✅ Existing | Medium — undo/redo, workspaces, themes |
| Performance | ⚠️ Partial | Medium — proxies, caching, NVENC |
| Project file format | ❌ Not started | Medium — .cnix JSON, interchange |
| Testing | ⚠️ Partial | Low — integration tests, stress tests |
