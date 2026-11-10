# AE 01 — Architecture & Render Pipeline

> How After Effects actually turns a project into pixels. Sources: Adobe HelpX (automated rendering), local install `E:\Adobe Apps\Adobe After Effects 2026` (DLL inventory, `aerender.exe`), project doc `docs/research/AE2026_KNOWLEDGE.md`.

---

## 1. Process Architecture

AE is a **single native Windows process** with a plugin-based core. The install on this machine (verified by file listing):

| Component | Size | Role |
|-----------|------|------|
| `AfterFX.exe` (Support Files/) | 56.6 MB | Main application |
| `aerender.exe` (Support Files/) | 54 KB | **Headless render engine** — CLI, no UI |
| `AfterFXLib.dll` | 52 MB | Core library: project model, comp/layer/render API |
| `backend.dll` | — | Core rendering backend (frame rasterization) |
| `aelib.dll` | — | ExtendScript/JSX scripting engine library |
| `aedisplay.dll` | — | Display/preview rendering (composition panel) |
| `AdobeXMP.dll` / `AdobeXMPFiles.dll` | — | XMP metadata read/write (embedded in .aep) |
| `ACE.dll` / `ACEWrapper.dll` | — | Adobe Color Engine (shared with Premiere) |
| `avcodec-59.dll` / `avformat-59.dll` | — | FFmpeg-derived media import/export |
| `boost_*.dll` (8 files) | — | Boost C++ libs (filesystem, regex, chrono) |

**Key architectural fact for reimplementation:** AE has no document server and no database — a project is an in-memory tree of comps → layers → properties, mutated live and serialized on save. The render engine is a *pull* model: given a frame time, the engine walks the layer stack top-down, evaluates expressions, evaluates keyframes, runs effects, composites.

**Dispatch chain for GPU effects:** `AeCompute.dll` → `backend.dll` → shader selection from the `.csod` libraries, based on effect type + GPU capabilities detected at startup. See `02-effects-and-plugins-catalog.md` for the 225-entrypoint catalog.

---

## 2. The Layer-Based Composition Model

- A **project** holds footage items and **compositions**.
- A **composition** is an ordered stack of layers (topmost renders last, on top).
- Layers can be: footage, still, solid, null, adjustment, camera, light, **shape**, or **another comp (pre-comp)** — nested infinitely.
- Each layer has a Transform group (Anchor Point, Position, Scale, Rotation, Opacity) plus per-type extras (effects, masks, time remap, 3D orientation).
- Composition has its own width/height/frame rate/duration/resolution/pixel aspect — independent of footage.

**Web mapping (Cosmic Nix):** comps = scene graph nodes; layers = renderable entities in `layer-quad.ts` / `compositor.ts`; pre-comp nesting = recursive node composition. Cosmic Nix's `compEngine.ts` already models this.

### Time & resolution model

| Concept | AE behavior |
|---------|-------------|
| Time unit | frames; float frame numbers internally (allows sub-frame keyframes) |
| Timecode | display format only (drop/non-drop frame, 24/25/30/60 fps) |
| Frame rate | per-comp; footage conformed to comp rate by duplication or interpolation |
| Field order | per-comp (upper/lower field first) — legacy interlaced workflows |
| Resolution | per-comp (Full/Half/Third/Quarter) — proxies rendered at reduced res, final at Full |
| Pixel aspect | per-comp (square, D1/DV NTSC 0.9, anamorphic 2.0) |

**Pitfall:** mixing frame rates without conforming causes drift; AE conforms by **frame blending** (interpolation), not speed change. Cosmic Nix's `keyframeEngine.ts` should implement the same float-frame interpolation semantics.

---

## 3. RAM Preview vs Render Cache

| Mode | Purpose | Mechanism |
|------|---------|-----------|
| **RAM preview** (spacebar) | Interactive playback of complex frames | Frames composited into RAM buffers, up to configured size |
| **Render cache** (disk cache) | Persistent preview of cached regions | Frames/effects rendered to disk cache folder, reused across sessions |
| **Render Queue** | Final output | Full-quality render to disk per output module |

**Cacheable regions** are computed from keyframe density and effect complexity — simple regions play in real time without cache. This "smart cache" concept maps directly to Cosmic Nix's `proxy-cache.ts`.

---

## 4. Multi-Frame Rendering (MFR)

Introduced 2022, refined through 2026:

- **What:** renders multiple frames of the same comp in parallel across CPU cores, each core handling a different frame *time slice*.
- **Why it works:** effect processing per frame is embarrassingly parallel; the dependency graph is time-independent.
- **How to control:** Preferences → Memory & Performance → "Render Multiple Frames Simultaneously"; or `aerender -mfr [ON|OFF] [cpu%]`.
- **Constraint:** memory scales with frame count × comp resolution × bit depth; on a 16GB machine this is the single biggest RAM consumer.
- **Web analog:** render farm of WebWorkers/FFmpeg workers each rendering a frame range (Cosmic Nix backend systems 11/18 territory), NOT a browser feature.

Source: https://helpx.adobe.com/after-effects/using/multi-frame-rendering.html

---

## 5. The Render Queue

The Render Queue is an ordered list of **Render Queue Items**, each = (comp × render settings template × output module template × destination). Processing:

1. Collect items, set render settings (quality Full/Half/Draft, resolution, motion blur, field render, proxy use, disk cache use, effects on/off per item, time span, frame rate)
2. For each frame: evaluate all layers (expressions + keyframes → property values), rasterize each layer, apply effects (GPU where possible), composite in layer order
3. Encode via output module (QuickTime/PNG/TIFF/EXR/audio)

**Render settings options** (per item): Quality (Draft/Wireframe/Best), Resolution, Motion Blur (on/off + samples), Field Render, Proxy Use, Effects, Disk Cache, Solo Switches, Guide Layers, Time Span, Frame Rate, Color Depth (8/16/32bpc).

**Web mapping:** each RQ item ≈ a render job in `backend/render_engine.py` with an FFmpeg filter graph; render settings ≈ job params; quality/resolution ≈ output presets. The effects-on/off per item is a *huge* productivity feature (draft with effects off) worth copying.

---

## 6. aerender.exe — Full CLI Reference

**Usage:** `aerender [options]` — run from `Support Files/` directory or with full path.

| Flag | Meaning |
|------|---------|
| `-project <path>` | Project file to open (.aep/.aepx). If omitted, uses currently open project in a running AE instance |
| `-comp <name>` | Composition to render (case-sensitive). If in render queue already → renders that item; if not → added then rendered |
| `-rqindex <n>` | Render specific render-queue item by index instead of by comp |
| `-RStemplate <name>` | Render settings template name (e.g. "Best Settings", "Draft") |
| `-OMtemplate <name>` | Output module template name (e.g. "Lossless", "Photoshop") |
| `-output <path>` | Destination file. Supports `[####]` frame numbering for sequences |
| `-s <frame>` / `-e <frame>` | Start / end frame (end inclusive) |
| `-i <n>` | Frame increment (render every nth frame) |
| `-mem_usage <cache%> <max%>` | RAM cache % and max RAM % |
| `-mfr <ON|OFF> <cpu%>` | Multi-frame rendering toggle + CPU budget |
| `-log <path>` | Log file (default: stdout) |
| `-v <level>` | Verbosity: `ERRORS`, `ERRORS_AND_PROGRESS` |
| `-sound <ON|OFF>` | Completion sound |
| `-close <DO_NOT_SAVE_CHANGES|SAVE_CHANGES>` | Behavior on exit |
| `-reuse` | Reuse the currently running AE instance |
| `-continueOnMissingFootage` | Render even with offline footage |

**Examples:**
```bash
# Render one comp to PNG sequence, frames 1–100
aerender -project "C:\projects\myproject.aep" -comp "Main Comp" \
  -s 1 -e 100 -RStemplate "Best Settings" -OMtemplate "PNG Sequence" \
  -output "C:\output\frame[####].png"

# Headless render of full render queue, errors only, auto-close
aerender -project "D:\diva.aep" -comp "diva_comp" \
  -RStemplate "Best Proxy" -OMtemplate "TIFF 24b" \
  -output "D:\Master_[#####].tif" -close DO_NOT_SAVE_CHANGES -v ERRORS_AND_PROGRESS
```

**Behavior notes:** without `-comp`, aerender renders the **entire render queue as-is** — and ignores `-RStemplate`, `-OMtemplate`, `-output`, `-s`, `-e`, `-i` (only `-project`, `-log`, `-v`, `-mem_usage`, `-close` apply). Exit code 0 = success; nonzero = error. **This is already bridged in Cosmic Nix** via `backend/ae_integration.py` + `ae_render_pipeline.py`.

Sources: https://helpx.adobe.com/after-effects/desktop/render-and-export/automate-rendering/automated-rendering-network-rendering.html · https://github.com/devtud/aerender

---

## 7. GPU Acceleration Model

- **GPU-accelerated effect list:** Adobe maintains an official "which effects are GPU accelerated" list in the effect-list docs; roughly half the built-in effects have GPU paths (see the 272 `.csod` shader libraries).
- **Ray-traced 3D renderer:** the legacy ray-tracer uses CPU; the Advanced 3D renderer (2021+) uses GPU. Cosmic Nix's `three-3d.ts` is the web analog.
- **Snapping & UI:** canvas interaction is GPU-drawn; the render pipeline is the GPU bottleneck.

**For Cosmic Nix on RTX 5050 8GB:** keep textures ≤ 4K in preview, drop proxies to 1080p/720p under load, dispose WebGL textures promptly (the GPU memory discipline from the `local-ai-gpu-memory` skill applies to preview textures too).

---

## 8. Key Takeaways for Implementation

1. **The pull-model layer stack** is the right frontend architecture — Cosmic Nix's compositor already does this; keep it.
2. **Render Queue = job list with templates** — Cosmic Nix's `RenderQueue.tsx` + `system11_render.py` should adopt per-job effect toggles and resolution tiers (Draft/Best) exactly like AE.
3. **aerender is the escape hatch** for renders that need 383 plugin effects the web editor can't reproduce — already wired in `ae_integration.py`; keep it as the "pro render" path.
4. **MFR is not a browser feature** — implement frame-parallelism as backend FFmpeg workers on the i7's 14 threads, never in the renderer thread.
5. **Float-frame time model** — keyframe interpolation at fractional frame positions; verify `keyframeEngine.ts` uses float time, not integer frames.
