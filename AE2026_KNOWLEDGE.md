# After Effects 2026 — Integration Knowledge for Video Editor AI

## Overview

**Adobe After Effects 2026** (Version 26.2) installed at `E:\Adobe Apps\Adobe After Effects 2026` — a professional motion graphics, VFX, and compositing application. Total installation: **~10,000 files**, **~1,100 directories**, **~599 DLLs**, **383 .aex effect plugins**, **272 GPU shader files (.csod)**.

---

## 1. Core Executables & Architecture

### Executables
| File | Size | Purpose |
|------|------|---------|
| `AfterFX.exe` (Support Files/) | 56.6 MB | Main After Effects application |
| `aerender.exe` (Support Files/) | 54 KB | **Headless render engine** — CLI rendering without UI |
| `Adobe After Effects 2026.lnk` | — | Desktop shortcut to AfterFX.exe |
| `Adobe After Effects Render Engine.lnk` | — | Shortcut to aerender.exe |

### Key DLLs
| DLL | Size | Purpose |
|-----|------|---------|
| `AfterFXLib.dll` | 52 MB | Core AE library (project, comp, layer, render API) |
| `aelib.dll` | — | AE scripting/ExtendScript support library |
| `aedisplay.dll` | — | Display/preview rendering |
| `AEThumbnailProvider.dll` | 37 KB | Windows Explorer thumbnail generation for .aep files |
| `AudioSupport.dll` / `AudioRenderer.dll` | — | Audio processing pipeline |
| `AdobeXMP.dll` / `AdobeXMPFiles.dll` / `AdobeXMPScript.dll` | — | XMP metadata read/write (embedded in project files) |
| `avcodec-59.dll` / `avformat-59.dll` / `avutil-57.dll` | — | FFmpeg-based media import/export |
| `backend.dll` | — | Core rendering backend |
| `boost_*.dll` (8 files) | — | Boost C++ libraries (regex, filesystem, chrono, etc.) |

### Render Engine (aerender.exe)

**aerender.exe** is the command-line render engine — it renders After Effects projects headlessly without the GUI. This is the primary integration point:
- Accepts `.aep` project files as input
- Can render specific compositions, ranges, outputs
- Supports multiple output modules (H.264, ProRes, DNxHR, etc.)
- Can be invoked programmatically from external scripts/apps
- Uses `AfterFXLib.dll` for project parsing and `backend.dll` for rendering

**Integration idea:** Your video editor could generate `.aep` project files programmatically and call `aerender.exe` for final rendering, offloading heavy GPU work to the RTX 5050.

---

## 2. Effects & GPU Shaders (VFX Pipeline)

### Built-in Effect Plugins (.aex — 383 total)

Located in `Support Files/Plug-ins/Effects/`:

**CycoreFXHD (76 effects)** — Classic VFX suite:
`BallAction, Bender, BendIt, Blobbylize, BlockLoad, Bubbles, BurnFilm, ColorNeutralizer, ColorOffset, Composite, CrossBlur, Cylinder, Drizzle, Environment, FloMotion, ForceMB, Glass, GlassWipe, GlueGun, Griddler, GridWipe, Hair, HexTile, ImageWipe, Jaws, Kaleida, Kernel, Lens, LightBurst, LightRays, LightSweep, LightWipe, LineSweep, MrMercury, MrSmoothie, Overbrights, PageTurn, ParticleSystems, ParticleSystemsII, ParticleSystemsLE, PixelPolly, Plastic, PowerPin, PW, RadialBlur, RadialFastBlur, RadialScaleWipe, Rain, Rainfall, RepeTile, RipplePulse, ScaleWipe, Scatterize, SimpleWireRemove, Slant, Smear, Snow, Snowfall, Sphere, Split, Split2, Spotlight, StarBurst, Threads, Threshold, ThresholdRGB, Tiler, TimeBlend, TimeBlendFX, Toner, Twister, VectorBlur, Vignette, WarpoMatic, WideTime`

**Other effect folders:**
- `Keylight/` —Industry-standard green screen keyer
- `mochaAE/` — Planar tracking & rotoscoping (Boris FX)
- `Film Stocks/` — Film emulation presets
- `Cineware by Maxon/` — Cinema 4D integration

### GPU Shader Pipeline (.csod — 272 files)

Located in `Support Files/PTX/HLSL/` — HLSL compute shaders for GPU-accelerated effects:
- `Blur.csod` variants (Gaussian, Box, Directional, UnsharpMask...)
- `ColorCorrector.csod`, `Curves.csod`, `HueSaturation.csod`
- `Denoise.csod` (GPU denoise)
- `MochaMask.csod`, `StabilizerWarp.csod`
- `UltraKey.csod` (GPU-accelerated keying)
- `VR*.csod` — VR/360 effects (Project2D, RotateSphere, ChromaticAberration, Denoise, Glow, Sharpen...)
- `Texture*.csod` — Texture operations, convolutions, resizing
- `ToneMapMain.csod` — HDR tone mapping

**Integration idea:** The .csod files show the shader structure. Your app could compile similar HLSL shaders for WebGL/WebGPU in the browser-based editor, matching AE's effect rendering.

---

## 3. Scripting & Automation (ExtendScript/JSX)

### Scripting architecture
After Effects exposes a full **JavaScript-based scripting API** (ExtendScript). Scripts run inside the application and can:
- Read/modify project structure (compositions, layers, properties)
- Control the render queue
- Create UI panels (ScriptUI)
- Send emails, access files, network (with security prefs)
- Communicate with other Adobe apps via BridgeTalk

### Script folder structure
```
Support Files/Scripts/
├── (instructional)/     — Example scripts (call_nested_script.jsx, nested_script.jsx)
├── (support)/           — Utility scripts (email_methods.jsx, OpenGL toggles)
├── Startup/             — Run automatically on app launch
├── Shutdown/            — Run on app exit
├── MoBar/               — 20 shortcut scripts for motion bar
├── ScriptUI Panels/     — Dockable panel scripts (EZ Tools.jsxbin)
└── *.jsx                — Standalone scripts (Change Render Locations, Scale Composition, etc.)
```

### Key scripting concepts from analyzed files:

**`email_methods.jsx`** — Full SMTP/POP3 email library built on AE's `Socket` object:
- `EmailSocket` class with `send()`, `auth()` methods
- Base64 encoding, SMTP protocol implementation
- Demonstrates AE's network capability

**`Demo Palette.jsx`** — Dockable palette UI pattern:
- `Window("palette", ...)` creates floating palette
- `app.preferences.getPrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY")` checks security
- `system.osName` for platform detection
- Button callbacks with `onClick` handlers

**`Change Render Locations.jsx`** — Render queue manipulation:
- `app.project.renderQueue.numItems` — iterate render items
- `curItem.status == RQItemStatus.QUEUED` — check queue status
- `curItem.outputModule(j).file = new File(...)` — change output paths
- `app.beginUndoGroup()` / `app.endUndoGroup()` — undo grouping

**`core.jsx`** — Adobe's library utility (from Libraries/jsx/):
- `$.evalFile(path)` — load and execute external scripts
- Unit conversion utilities (pixels, inches, cm, mm, points)
- Color utilities (RGB to hex, hex parsing)
- Logging framework (`JSXGlobals.logFilePath`, `writeToLog`)
- Document management (`getDocument`, `closeDocument`, `isDocumentOpen`)
- File dialogs (`saveDlg`, `openDlg`)

### ScriptUI Panels
Panels in `Scripts/ScriptUI Panels/` appear in AE's **Window menu** and are **dockable** — they persist across workspaces. Used for:
- Custom tools with persistent UI
- Panel-based workflows (like your video editor's panel system)

---

## 4. Extension System (CEP / UXP)

### CEP (Common Extensibility Platform) — CSXS Manifest v7.0

CEP extensions are HTML/JS panels embedded in AE via Chromium Embedded Framework (CEF).

**Location:** `Support Files/Libraries/` and extension folders

**manifest.xml structure:**
```xml
<ExtensionManifest Version="7.0" ExtensionBundleId="com.adobe.DesignLibraries...">
  <ExtensionList>
    <Extension Id="com.adobe.DesignLibraries.angular" Version="1.0" />
    ...
  </ExtensionList>
  <ExecutionEnvironment>
    <HostList>
      <Host Name="AEFT" Version="[23.0,99.9]" />  <!-- AE host -->
      <Host Name="PPRO" Version="[23.0,99.9]" />   <!-- Premiere -->
      <Host Name="ILST" Version="[27.0,99.9]" />   <!-- Illustrator -->
      ...
    </HostList>
    <RequiredRuntimeList>
      <RequiredRuntime Name="CSXS" Version="5.0" />
    </RequiredRuntimeList>
  </ExecutionEnvironment>
  <DispatchInfoList>
    <Extension Id="...">
      <DispatchInfo>
        <Resources>
          <MainPath>./index.html</MainPath>       <!-- HTML entry -->
          <CEFCommandLine>                         <!-- CEF flags -->
            <Parameter>--high-dpi-support=1</Parameter>
            <Parameter>--enable-nodejs</Parameter>
            <Parameter>--mixed-context</Parameter>
            ...
          </CEFCommandLine>
          <ScriptPath>./jsx/core.jsx</ScriptPath>  <!-- ExtendScript bridge -->
        </Resources>
        <UI>
          <Type>Panel</Type>                       <!-- Panel type -->
          <Geometry>
            <Size><Width>245</Width><Height>300</Height></Size>
            <MinSize>...</MinSize>
            <MaxSize>...</MaxSize>
          </Geometry>
        </UI>
      </DispatchInfo>
    </Extension>
  </DispatchInfoList>
</ExtensionManifest>
```

**Key CEP concepts:**
- **CEF (Chromium Embedded Framework)** — panels run in embedded Chrome
- **--enable-nodejs** — Node.js available in panel context
- **ScriptPath** — ExtendScript (.jsx) bridge between HTML panel and AE API
- **Panel types:** Panel (dockable), ModalDialog, Modeless, Embedded
- **Hosts:** AEFT (After Effects), PPRO (Premiere Pro), ILST (Illustrator), PHXS (Photoshop), IDSN (InDesign), FLPR (Frame), DRWV (Dimension), KBRG (Capture)

### UXP (Unified Extensibility Platform) — Modern plugin system

Located in `Support Files/UXP/plugins/`:
- `com.adobe.ccx.start/` — Creative Cloud start experience plugin
- Contains: `manifest.json`, `package.json`, HTML/JS assets, locale files

**UXP manifest.json example:**
```json
{
  "id": "com.adobe.ccx.start.cc-photos-importer-uxp",
  "name": "CC Photos Importer",
  "version": "1.0.0",
  "main": "index.html",
  "manifestVersion": 3
}
```

### Frame.io Integration
`Support Files/com.adobe.frameio/` — Full Frame.io panel:
- Node.js modules (hls.js, jwt-decode, mux-embed, uglify-js, yargs...)
- CSS, fonts, images, JS/JSX scripts
- CSXS manifest, META-INF signatures

---

## 5. ML Models (AI Capabilities)

Located in `Support Files/MLModels/model_metadata.json` — **20+ ML models** bundled with AE 2026.

### Models available:

| Model | Input | Output | Purpose |
|-------|-------|--------|---------|
| **FaceNet** (20260226) | 3×160×160 image | 512-d embedding | Face recognition/verification |
| **AudioCategorization** (20230406) | 16000-sample audio × 8 channels | 523-class probabilities | Sound classification |
| **AutoCaptioning** (13 languages: EN, ZH-CN, ZH-TW, JA, KO, ES, FR, DE, IT, PT, NL, SV, NB, DA) | 31-63 character index | 2-class probability | Speech-to-text captioning |
| **BodyTracker** (20221010) | 3×192×256 image | 19×24×32 CPM + 38×24×32 PAF + 72 orientation | Pose estimation |
| **EnhanceSpeech** (20230503, 20231611) | 16000-sample audio | 48000-sample enhanced audio | Speech enhancement/noise removal |
| **FaceParsing** (20221010) | 3×512×512 image | 5×512×512 segmentation | Portrait segmentation (5 classes) |
| **FastMask2** (5 models: Encoder, Decoder, MemoryInput×2, QueryInput×2 — 20231103, 20221010) | Various image/mask/kv inputs | Segmentation masks | Rotobrush ML masking |

### Model formats:
- **CoreML** — Apple devices
- **ONNX** — CPU and GPU (x86/ARM), cross-platform

### Face detection (OpenCV Haar cascade):
- `Support Files/FaceTracker/model/face.xml` — 861 KB, 20×20 pixel detector
- 6-stage AdaBoost cascade classifier
- Used for face detection in AE's face tracking features

---

## 6. Project File Format (.aep)

### Key facts about .aep files:
- **AfterFXLib.dll** (52 MB) is the primary library for parsing/writing .aep files
- **AdobeXMP*** DLLs handle embedded XMP metadata in project files
- `.aep` is a binary format (not human-readable XML/JSON)
- `PresetEffects.xml` (89 KB, 1116 lines) — defines all effect parameters, groups, defaults for the Effects Control panel
  - Defines: `Effect`, `Group`, `Angle`, `Checkbox`, `Popup`, `Color`, `Layer`, `Point`, `Slider` elements
  - Used for preset effect saving/loading

### XMP metadata:
- `AdobeXMP.dll`, `AdobeXMPFiles.dll`, `AdobeXMPScript.dll`, `AdobeXMPCompareAndMerge.dll`
- XMP (Extensible Metadata Platform) — Adobe's metadata standard embedded in files
- Your editor could write XMP metadata to video files for project tracking

---

## 7. System Requirements & Compatibility (from blocklist.en_US.json)

### Hardware requirements:
- **Minimum RAM:** 16 GB (warns if < 16 GB)
- **GPU:** NVIDIA RTX series preferred (CUDA 11.8+/12.8+)
- **GPU blocklist:** Specific NVIDIA/Intel driver versions blocked due to crashes/decode errors

### Compatibility checker:
- `SystemCompatibilityReport/blocklist.*.json` — 8 language versions
- Checks: OS, Video drivers, Audio drivers, Network, File conflicts, Property (RAM)
- GPU compute accelerator (NPU) driver checks also included

### Your RTX 5050 8GB:
- Likely supported (RTX series) — check driver version against blocklist
- 8GB VRAM is workable for 1080p/4K timeline
- 16GB system RAM meets minimum

---

## 8. Integration Points for Video Editor AI

### A. Render Farm / Headless Rendering
```
aerender.exe -project "path/to/project.aep" -comp "CompositionName" -output "output.mp4"
```
- Use `aerender.exe` for final export
- Generate `.aep` project files from your editor's timeline data
- Supports batch rendering, multiple output modules

### B. Effects System
- 383 built-in .aex effects available for reference
- 272 HLSL GPU shaders (.csod) — study for your WebGL/WebGPU implementation
- Effects parameter structure defined in `PresetEffects.xml`

### C. Scripting / Automation Bridge
- Generate ExtendScript (.jsx) files to control AE from your editor
- Example: send timeline data → generate JSX → execute in AE → return results
- Socket/email capabilities for remote control

### D. ML Model Integration
- ONNX models available for face detection, body tracking, speech enhancement, captioning
- Can be extracted and used independently (ONNX runtime in Python/JS)
- Face parsing (5-segment) useful for portrait video editing

### E. Extension development
- CEP panels: HTML/CSS/JS + JSX bridge — matches your Flask/HTML/JS approach
- UXP: modern alternative for newer AE versions
- Your HTML design (AI_Moodboard_V5.1.html) could be adapted as a CEP panel

### F. Asset pipeline
- `avcodec-59.dll` / `avformat-59.dll` — FFmpeg codecs for import/export
- Support for extensive format compatibility

---

## 9. Key File Paths Reference

```
E:\Adobe Apps\Adobe After Effects 2026\
├── Adobe After Effects 2026.lnk              (shortcut)
├── Adobe After Effects Render Engine.lnk     (shortcut to aerender)
├── desktop.ini                                (folder icon config)
└── Support Files\
    ├── AfterFX.exe                            (main app, 56.6 MB)
    ├── aerender.exe                           (render engine, 54 KB)
    ├── AfterFXLib.dll                         (core library, 52 MB)
    ├── aelib.dll                              (scripting support)
    ├── aedisplay.dll                          (display/preview)
    ├── AEThumbnailProvider.dll                (Explorer thumbnails)
    ├── AudioSupport.dll / AudioRenderer.dll  (audio pipeline)
    ├── avcodec-59.dll / avformat-59.dll      (FFmpeg codecs)
    ├── AdobeXMP*.dll                          (metadata)
    ├── backend.dll                            (render backend)
    ├── boost_*.dll (8 files)                  (C++ utilities)
    ├── PresetEffects.xml                      (effect parameter definitions)
    ├── Plug-ins\
    │   ├── Effects\
    │   │   ├── CycoreFXHD\ (76 .aex effects)
    │   │   ├── Keylight\
    │   │   ├── mochaAE\ (planar tracking)
    │   │   └── Film Stocks\
    │   └── (AdobePSL)\ (multiprocessor extensions)
    ├── PTX\HLSL\ (272 .csod GPU shaders)
    ├── Scripts\
    │   ├── (instructional)\ (example scripts)
    │   ├── (support)\ (utilities, email_methods.jsx)
    │   ├── Startup\ (auto-run on launch)
    │   ├── Shutdown\ (auto-run on exit)
    │   ├── MoBar\ (20 shortcut scripts)
    │   └── ScriptUI Panels\ (dockable panels)
    ├── Libraries\
    │   ├── jsx\ (core.jsx, json2.jsx, shims.jsx)
    │   ├── applications\ (AEFT, PPRO, PHXS, ILST, etc. JSX apps)
    │   ├── CSXS\ (manifest.xml)
    │   ├── extensions\ (capture, stock-panel-licensing)
    │   └── manifest.json / ccd_manifest.json
    ├── UXP\plugins\ (modern plugin system)
    ├── com.adobe.frameio\ (Frame.io integration + node_modules)
    ├── MLModels\model_metadata.json           (20+ ML model definitions)
    ├── FaceTracker\model\face.xml             (OpenCV Haar face detector)
    ├── SystemCompatibilityReport\             (blocklist per language)
    ├── AMT\application.xml                    (licensing/config)
    └── ...
```

---

## 10. DEEP DIVE: Core Backend & Frontend Architecture

### 10.1 Backend Architecture (DLLs & Executables)

**Core DLL breakdown (from actual files):**

| DLL | Size | Internal Role |
|-----|------|---------------|
| `AfterFXLib.dll` (52 MB) | 52 MB | **The single most important file.** Contains all project DOM: `app.project`, `app.project.item(i)`, `app.project.renderQueue`, `app.compositions`, layer/property/attribute access. This IS After Effects' backend API surface. |
| `backend.dll` | — | **Render pipeline backend.** Frame compositing, effect chain evaluation, GPU dispatch, color management. Called by AfterFX.exe for every frame rendered. |
| `aelib.dll` | — | ExtendScript VM support. Provides `$.evalFile()`, `Folder`, `File`, `Socket`, `app`, `BridgeTalk` objects to running JSX scripts. |
| `aedisplay.dll` | — | **Preview/display renderer.** Handles the composition panel viewport, RAM preview caching, OpenGL/DirectX/Metal drawing paths. |
| `AudioSupport.dll` | — | Audio decoding, sample rate conversion, audio waveform generation, audio scrubbing. |
| `AudioRenderer.dll` | — | Audio mixdown, output during playback/render. |
| `AEThumbnailProvider.dll` (37 KB) | 37 KB | Windows Shell extension — generates thumbnails for `.aep` files in Explorer. Registers as COM object. |
| `avcodec-59.dll` (FFmpeg) | — | Media decoding for import. Supports H.264, HEVC, ProRes, DNxHD, RAW formats, image sequences. |
| `avformat-59.dll` (FFmpeg) | — | Media demuxing/container parsing. MP4, MOV, AVI, MKV, WAV, etc. |
| `avutil-57.dll` (FFmpeg) | — | FFmpeg utility functions (sample format conversion, pixel format conversion). |
| `AdobeXMP.dll` | — | XMP metadata serialization/deserialization. Embeds metadata into rendered output files. |
| `AdobeXMPFiles.dll` | — | File-level XMP handling. |
| `AdobeXMPScript.dll` | — | Scripting interface for XMP metadata (exposed to ExtendScript). |
| `AdobeXMPCompareAndMerge.dll` | — | XMP conflict resolution when merging metadata from multiple sources. |
| `AdobePIE.dll` | — | **Adobe Pixel Ink Engine** — image processing utilities. |
| `AdbePM.dll` | — | PostScript/PDF-related preview generation. |
| `AdobePDFL.dll` | — | PDF library for rendering PDFs as layers. |
| `AdobePDFSettings.dll` | — | PDF export configuration parsing. |
| `AdobeSVGAGM.dll` | — | SVG import/rendering. |
| `AdobeSensorManager.dll` | — | Device sensor data (VR/head tracking). |
| `AdobeGrowthSDK.dll` | — | Adobe telemetry/analytics SDK. |
| `AdobeC2PA.dll` | — | **Content Credentials** (C2PA) — provenance metadata standard. Embeds creator info, edit history. |
| `ACE.dll` / `ACEWrapper.dll` | — | **Adobe Color Engine** — color management, ICC profiles, color space conversion. |
| `AXE8SharedExpat.dll` / `AXE16SharedExpat.dll` | — | XML parsing (Expat library) for project file parsing. |
| `boost_*.dll` (8 files) | — | Boost C++: `boost_regex`, `boost_program_options`, `boost_filesystem`, `boost_date_time`, `boost_container`, `boost_chrono`, `boost_atomic`. |
| `BIB.dll` / `BIBUtils.dll` | — | Binary Interchange/Bundle format utilities. |
| `BEZ.dll` | — | Bezier curve mathematics. |
| `BEE.dll` | — | **Backend Execution Engine** — effect evaluation scheduler. |
| `AXEDOMCore.dll` | — | DOM core — object model base classes. |
| `AeCompute.dll` | — | GPU compute dispatch (DirectCompute/OpenCL). |
| `ahclient.dll` | — | **After Effects Helper Client** — inter-process communication. |
| `are.dll` | — | **Asset Resolution Engine** — resolves missing footage, online media lookup. |
| `ArriImageSdk.8.dll` | — | ARRI camera RAW format support. |
| `ASLFoundation.dll` | — | **Adobe Scene Library** — USD/zlib foundation. |
| `act_tracing.dll` | — | Activity tracing for diagnostics. |
| `atewrapper.dll` | — | After Effects template wrapper. |

### 10.2 Multi-Frame Rendering (MFR) Architecture

From `commandLineRenderer.jsx` (1118 lines — the COMPLETE render pipeline script):

**MFR is After Effects' core rendering optimization:**
- `app.setMultiFrameRenderingConfig(enable, maxCPUpercent)` — controls MFR
- MFR renders multiple frames simultaneously across CPU cores
- `app.setMemoryUsageLimits(imageCachePercent, maxMemPercent)` — memory budgeting
- Each frame is a separate "job" in the render farm
- **MFR enable flag:** `-mfr ON 80` (enable, 80% CPU max)

**Render pipeline sequence (from commandLineRenderer.jsx):**
1. Parse CLI args (`-project`, `-comp`, `-output`, `-s`, `-e`, `-i`, `-RStemplate`, `-OMtemplate`, `-log`, `-v`, `-close`, `-sound`)
2. Open project: `app.openFast(projFile)` — fast open (skip UI)
3. Find or add comp to render queue
4. Apply render settings template: `rqi.applyTemplate(templateName)`
5. Apply output module template: `rqi.outputModule(1).applyTemplate(templateName)`
6. Set render range: `rqi.timeSpanStart = ...`, `rqi.timeSpanDuration = ...`
7. Set skip frames (increment): `rqi.skipFrames = increment - 1`
8. `app.project.renderQueue.render(true)` — start rendering
9. Exit code via `app.exitCode`

**Key API objects:**
- `app.project` — Project object
- `app.project.numItems` — number of project items
- `app.project.item(i)` — project item (CompItem, FootageItem, etc.)
- `app.project.renderQueue` — RenderQueue object
- `app.project.renderQueue.numItems` — number of queued items
- `app.project.renderQueue.item(i)` — RenderQueueItem
- `app.project.renderQueue.items.add(comp)` — add comp to queue
- `RenderQueueItem.comp` — the composition being rendered
- `RenderQueueItem.status` — RQItemStatus (QUEUED, UNQUEUED, NEEDS_OUTPUT, WILL_CONTINUE, RENDERING, DONE, ERR_STOPPED, USER_STOPPED)
- `RenderQueueItem.timeSpanStart` / `timeSpanDuration` — render time range
- `RenderQueueItem.skipFrames` — frame skipping for preview renders
- `RenderQueueItem.outputModule(index)` — OutputModule (file path, format, settings)
- `RenderQueueItem.logType` — LogType (ERRORS_AND_PER_FRAME_INFO, etc.)
- `app.onError` — error callback hook: `function onError(error_string, severity_string)`
- `app.beginSuppressDialogs()` / `app.endSuppressDialogs()` — silent mode for CLI
- `app.exitCode` — process exit code

### 10.3 Project & Comp DOM Structure

**Project hierarchy (derived from scripting API usage in all analyzed scripts):**

```
app.project                    — Project object
├── app.project.numItems       — count of top-level items
├── app.project.item(i)        — ProjectItem (i = 1 to numItems)
│   ├── instanceof CompItem    — is it a composition?
│   ├── instanceof FootageItem — is it a footage clip?
│   ├── instanceof FolderItem  — is it a folder?
│   ├── name                   — item name
│   ├── file                   — File object if saved
│   └── importFile()           — import media
│
├── app.project.renderQueue   — RenderQueue
│   ├── numItems               — queued items count
│   ├── item(i)                — RenderQueueItem
│   └── items.add(comp)        — add composition to queue
│
└── app.project.activeComposition — currently active comp

CompItem (Composition)
├── name                       — composition name
├── width / height             — dimensions in pixels
├── frameDuration              — duration of one frame (1/fps)
├── displayStartTime           — start time in seconds
├── displayStartFrame          — start frame number
├── duration                   — total duration
├── fps                       — frames per second
├── backgroundColor           — background color
├── nestedItems                — nested comps
├── layer(i)                   — Layer object (i = 1 to numLayers)
├── effects                    — effects on the comp
└── renderer                   — render engine settings

Layer
├── name                       — layer name
├── inPoint / outPoint         — layer timing
├── startTime                  — layer delay
├── index                      — layer order
├── parent                     — parent layer (null if top-level)
├── children                    — child layers (precomp)
├── markers                    — layer markers
├── effects                    — effects on layer
├── property("Position")       — Property object by name
├── property("Scale")          — ...
├── property("Rotation")       — ...
├── property("Opacity")        — ...
├── property("Masks")          — ...
├── property("Transform")      — ...
├── selected                   — selection state
├── locked                     — lock state
├── solo                      — solo state
├── audio                      — audio enabled
├── motionBlur                 — motion blur enabled
├── collapseTransformations    — collapse transformations
└── source                     — source (CompItem, FootageItem, SolidItem)

Property
├── value                      — current value (array for multi-dim)
├── speed                      — velocity
├── numKeys                    — number of keyframes
├── propertyValueType          — type (Indexed, Spatial, etc.)
├── expression                 — expression string
├── addKey(time)               — add keyframe
├── removeKey(index)           — remove keyframe
├── setExpressions()           — set expressions
└── canSetValueAtTime(time)    — check if value can be set
```

### 10.4 Effect Plugin Architecture (.aex files)

**What .aex files are:**
- `.aex` = After Effects Effect (binary plugin format)
- Located in `Plug-ins/Effects/CycoreFXHD/` (76 files), `Keylight/`, `mochaAE/`
- Each .aex is a self-contained DLL-like binary that registers an effect with AE
- Loaded by AE on startup from `Plug-ins/Effects/` directories

**Effect registration (inferred from PresetEffects.xml):**
Every effect has a `matchname` (e.g., `"ADBE Color Swirl"`, `"ADBE Separate XYZ Position"`)
- `matchname` = internal identifier used in scripting: `layer.effect("Color Swirl")("Transition Completion")`
- Effects are organized into groups

**Effect parameter types (from PresetEffects.xml DTD):**
- `Angle` — angle value (degrees)
- `Checkbox` — boolean on/off
- `Color` — RGB color (default_red, default_green, default_blue)
- `Group` — container for sub-parameters
- `Layer` — layer picker (reference to another layer)
- `Point` — 2D point (default_x, default_y)
- `Point3D` — 3D point (default_x, default_y, default_z)
- `Popup` — dropdown/select (popup_string, default)
- `Slider` — numeric slider (valid_min, valid_max, slider_min, slider_max, precision, DISPLAY_PERCENT, DISPLAY_PIXEL)
- ALL parameters support: `CANNOT_TIME_VARY` (can't animate), `INVISIBLE` (hidden from UI), `external_id`

**Effect usage in scripting:**
```javascript
var layer = app.project.activeComposition.layer(1);
var effect = layer.effect("Color Swirl");  // by display name
var effect = layer.effect("ADBE Color Swirl");  // by matchname
var param = effect("Transition Completion");
param.value = 50;  // set value
param.expression = "time * 10";  // set expression
```

### 10.5 GPU Shader Architecture (.csod + .clz)

**Two shader backends in AE 2026:**

1. **HLSL (.csod)** — DirectX/DirectCompute path (Windows primary)
   - 272 files in `PTX/HLSL/`
   - Each .csod has subdirectories like `16_16_1_4096` — these are pre-compiled variants for different tile sizes/vendor configs
   - Naming: `EffectName.csod` + variant subfolder

2. **OpenCL (.clz)** — OpenCL path (cross-vendor)
   - 254+ files in `PTX/CL/`
   - Precompiled OpenCL binaries
   - `AEFX_` prefix = After Effects effect shader
   - `ACEOpt` prefix = Adobe Color Engine optimized matrix ops

**Shader categories (from filenames):**

| Category | Examples | Purpose |
|----------|----------|---------|
| **Color Correction** | `RGBColorCorrector.csod`, `Curves.csod`, `HueSat.csod`, `Levels.csod`, `ColorCurves.csod`, `ColorGradientGPU.csod`, `ColorMatch.csod`, `ColorMatch2.csod`, `ColorSpace.csod`, `LumaCurve.csod`, `LumaCorrector.csod`, `Tritone.csod` | Color grading tools |
| **Blur** | `GaussianBlur.csod`, `FastBoxBlur.csod`, `DirectionalBlur.csod`, `RadialBlur.csod`, `BilateralBlur.csod`, `UnsharpMask.csod`, `Sharpen.csod`, `SingleChannelBlur.csod`, `LensBlur` | Blur/sharpen effects |
| **Keying** | `UltraKey.csod`, `fxKeyer.csod`, `ThreeWayColorCorrector.csod`, `GarbageMatte.csod`, `ColorNeutralizer` | Green screen keying |
| **Transform** | `CornerPinGPUCore.csod`, `TransformWithMotionBlur.csod`, `StabilizerWarp.csod`, `Strobe.csod`, `Mirror.csod`, `Offset.csod` | Geometric transforms |
| **Composition/Compositing** | `Composite.csod`, `COMPOP_FADE.csod`, `COMPOP_LUT1D.csod`, `COMPOP_LUT3D.csod`, `COMPOP_LUT1D3D.csod`, `AdditiveDissolve.csod`, `CrossDissolve.csod`, `GradientWipe.csod`, `LinearWipe.csod`, `ImageWipe.csod` | Layer blend modes, transitions |
| **Noise/Grain** | `AEFX_FractalNoise.csod`, `AEFX_Noise.csod`, `Curl_Noise.csod`, `VRGlowGPU.csod`, `VRDenoiseGPU.csod` | Noise, grain, glow |
| **Convolution/Filter** | `Convolve.csod`, `ConvolveH.csod`, `ConvolveV.csod`, `fxMedianFilter*.csod`, `fxSobelOperator.csod`, `FindEdges.csod`, `fxKuwaharaFilter*.csod`, `fxOutline.csod`, `fxAntiAlias*.csod` | Image filtering |
| **Color Conversion** | `PixelFormatConvert_*.csod` (many variants for 420, 422, 444, Bayer), `DisplayConversions.csod`, `IRIDASAutoColorMatch.csod`, `Rec709toPQ.csod`, `Delinearize.csod`, `Linearize.csod`, `CineonConverter.csod`, `GDeflateDecompress.csod` | Color space/format conversion |
| **Scopes/Analysis** | `Waveform.csod`, `Vectorscope.csod`, `RGBParadeScope.csod`, `IrHistogram.csod`, `IrVectorscopeYUV.csod`, `IRIDASWaveform.csod` | Video scope displays |
| **VR/360** | `VRProject2DGPU.csod`, `VRRotateSphereGPU.csod`, `VRConverterGPU.csod`, `VRDenoiseGPU.csod`, `VRGlowGPU.csod`, `VRSharpenGPU.csod`, `VRChromaticAberrationGPU.csod`, `VRSphereToPlaneGPU.csod`, `VRProjections.csod`, `VRFractalNoise.csod` | VR/360° video processing |
| **Tone Mapping** | `ToneMapMain.csod`, `HDRLayer.csod`, `VideoLimiter.csod` | HDR/tonemapping |
| **Optical Flow** | `OpticalFlowKernelsDebug.csod`, `OpticalFlowKernelsFlow.csod`, `OpticalFlowKernelsFilter.csod`, `OpticalFlowKernelsImage.csod` | Motion estimation |
| **Texture/Geometry** | `TextureAffinePlusCompositePlusDecode.csod`, `TextureConv*.csod`, `TextureComputeMeanFromSummedAreaTable.csod`, `TextureScope.csod`, `Basic3D.csod`, `Grid.csod`, `Magnify.csod`, `LensDistortion.csod`, `Spherize.csod`, `Twirl.csod` | Texture ops, 3D, distortion |
| **Scan/Deinterlace** | `Deinterlace.csod`, `Deinterlace_NVIDIA.csod`, `FieldReverse.csod`, `PixelFormatConvert_BiPlanar*.csod` | Interlaced video handling |
| **Test/Debug** | `TestConstantMemory.csod`, `TestDynamicSharedMemory.csod`, `TestFloatingPoint.csod`, `TestKernel.csod`, `TestKernelLaunch.csod`, `TestKernelMemory.csod`, `TestPixelRGB.csod`, `TestPixelUtils.csod`, `TestSequentialKernels.csod`, `TestSharedMemory.csod`, `TestTextureRead.csod`, `TestTile.csod`, `BenchmarkKernels.csod`, `BenchmarkTexture.csod`, `BenchHotCache.csod` | Developer testing |
| **Utilities** | `Memory.csod`, `Sampling.csod`, `CopyAlpha.csod`, `Invert.csod`, `InvertAlphaSource.csod`, `InvertPackedAlpha.csod`, `Gain.csod`, `AlphaGain.csod`, `AlphaImageOperations.csod`, `ChannelOperation.csod`, `Channels.csod`, `ChannelOrder*.csod`, `BitUnPacking.csod`, `ReduceBitDepth.csod`, `Fill.csod`, `Fills.csod`, `SolidFill.csod`, `ExpandByteMonoToFloatSubrect.csod` | Low-level utilities |

**Shader variant directories (e.g., `GaussianBlur.csod/32_4_1_4096`):**
- Format: `TileWidth_TileHeight_Something_MaxSize`
- AE compiles multiple variants for optimal performance across different GPU architectures and texture sizes
- The runtime selects the best variant based on current render settings

### 10.6 Media Import/Export Pipeline

**Importers (`.prm` files — 15 total in Media Core PlugIns):**

| File | Format |
|------|--------|
| `ImporterAVI.prm` | AVI video |
| `ImporterMP3.prm` | MP3 audio |
| `ImporterSensorManager.prm` | Sensor data import |
| `ImporterWindowsMedia.prm` | Windows Media (WMV/WMA) |
| `PlayerMediaCore.prm` | Media Core playback engine |
| `ExporterAIFF.prm` | AIFF audio export |
| `ExporterAVI.prm` | AVI export |
| `ExporterMP3.prm` | MP3 export |
| `ExporterMPEG4.prm` | H.264/MP4 export |
| `ExporterQuickTimeHost.prm` | QuickTime container export |
| `ExporterTIFF.prm` | TIFF image sequence export |
| `ExporterWave.prm` | WAV export |
| `TransmitDesktopAudio.prm` | Desktop audio capture |
| `TransmitFullScreen.prm` | Fullscreen transmission |
| `TransmitScopes.prm` | Scope visualization data |

**Import pipeline flow:**
1. User selects file → `app.project.importFile(importOptions)`
2. FFmpeg (`avformat-59.dll` + `avcodec-59.dll`) demuxes/decodes
3. Media Core (`PlayerMediaCore.prm`) wraps decoded frames
4. Item added to `app.project` as `FootageItem`
5. Thumbnail generated by `AEThumbnailProvider.dll`
6. XMP metadata written by `AdobeXMP.dll`

**Export pipeline flow:**
1. `RenderQueueItem.outputModule(1).file = outputFile`
2. Select output module template (H.264, QuickTime, etc.)
3. `app.project.renderQueue.render()` triggers render
4. `backend.dll` composites each frame
5. GPU shaders (`.csod`) applied for effects
6. Encoded by FFmpeg (`avcodec-59.dll`)
7. XMP metadata embedded by `AdobeXMP.dll`
8. C2PA credentials embedded by `AdobeC2PA.dll` (if enabled)
9. File written to disk

### 10.7 ScriptUI Panel System

**How dockable panels work (from Demo Palette.jsx + FX Console.jsx + VR Comp Editor.jsx):**

```
ScriptUI Panels/
├── VR Comp Editor.jsx      (3930 lines — huge VR/360° toolkit)
├── FX Console.jsx          (164 lines — VideoCopilot effects console)
├── Create Nulls From Paths.jsx
├── EZ Tools.jsxbin         (binary compiled script)
├── Order.jsx               (layer ordering)
└── About the ScriptUI Panels folder.txt
```

**Panel creation pattern:**
```javascript
function MyPanel(thisObj) {
    // thisObj is the Panel object if docked, or null if standalone
    var panel = (thisObj instanceof Panel) ? thisObj : new Window("palette", "My Panel");
    
    // Build UI...
    panel.add("group");
    panel.add("button");
    panel.add("slider");
    
    // Layout
    panel.layout.layout(true);
    
    // Show
    if (thisObj instanceof Panel) {
        // Already visible (docked)
    } else {
        panel.show();
    }
}

// Entry point — called by AE when panel is loaded
MyPanel(this);
```

**Key UI elements available:**
- `"palette"` — floating window
- `"panel"` — dockable panel
- `"dialog"` — modal dialog
- `"button"`, `"checkbox"`, `"radiobutton"`, `"slider"`, `"scrollbar"`
- `"edittext"`, `"listbox"`, `"dropdownlist"`, `"treeview"`
- `"image"` — bitmap display
- `"group"`, `"panel"` — layout containers
- `"tab"`, `"tabbedpanel"` — tabbed interface

**External plugin integration (from FX Console.jsx):**
```javascript
var consoleLib = new ExternalObject("lib:" + pluginPath + "FXConsole.aex");
consoleLib.execute("requeststatus");  // call plugin function
consoleLib.unload();
```
- `.aex` files can be loaded as `ExternalObject` libraries
- Plugins expose functions callable from ExtendScript
- This is how third-party effects (VideoCopilot, Boris FX, Red Giant) integrate

### 10.8 CEP Extension Architecture (Deep Dive)

**CEP panel lifecycle:**
1. AE reads `CSXS/manifest.xml` from extension folder
2. On host app launch, CEP runtime initializes CEF with the manifest
3. When user opens panel (Window menu), CEF loads `<MainPath>` HTML file
4. HTML page runs in CEF with Node.js enabled (`--enable-nodejs`)
5. Panel communicates with AE via `<ScriptPath>` ExtendScript bridge
6. The .jsx script calls `$._ADBE_LIBS_CORE` utilities (from `core.jsx`)
7. Communication: HTML → CEP bridge → ExtendScript → AE DOM

**CEF command line flags (from manifest.xml):**
```
--high-dpi-support=1        — HiDPI/Retina support
--enable-nodejs             — Node.js in renderer process
--mixed-context             — Mixed context isolation
--disable-accelerated-video-decode — Disable hardware video decode in CEF
--disable-threaded-scrolling — Disable threaded scrolling
--disable-pinch             — Disable pinch zoom
```

**CEP → AE communication flow:**
```
[HTML/JS Panel]
    ↓ (CEP messaging)
[CEP Runtime → ExtendScript bridge]
    ↓ ($.evalFile or direct API)
[ExtendScript .jsx file]
    ↓ (AE DOM calls)
[AfterFX.exe / AfterFXLib.dll]
    ↓ (project, comp, layer, property access)
[AE Application]
```

### 10.9 Startup Script System

**Startup scripts (from `Scripts/Startup/`):**
- `commandLineRenderer.jsx` — registers the aerender CLI handler
- `1_startup.jsx` — intentionally blank (placeholder)
- Any `.jsx` in Startup/ runs on AE launch, before AEGPs/Plugins initialize
- **Global environment sharing:** functions/properties defined in startup scripts are available to ALL other scripts
- Can extend `app` object with custom properties

### 10.10 Render Sound & Preferences System

From `commandLineRenderer.jsx`:
```javascript
// Preferences API
app.preferences.havePref("Section", "PrefName", PREFType.PREF_Type_MACHINE_INDEPENDENT)
app.preferences.getPrefAsLong("Section", "PrefName", PREFType.PREF_Type_MACHINE_INDEPENDENT)
app.preferences.savePrefAsLong("Section", "PrefName", value, PREFType.PREF_Type_MACHINE_INDEPENDENT)

// Known preferences used in scripts:
// "Main Pref Section" / "Pref_SCRIPTING_FILE_NETWORK_SECURITY" — script network access
// "OpenGL 3D" / "Fragment Scheme" — OpenGL settings
// "AE_OpenGL" / "Advanced Shader Support" — advanced OpenGL toggle
// "Misc Section" / "Play sound when render finishes" — render sound
```

---

## 11. EXTENSIVE Integration Blueprint for Video Editor AI

### Backend Integration (Python → AE)

**1. Project Generation via JSX:**
Write an ExtendScript generator in Python that outputs `.jsx` files:
```python
# Python backend generates JSX
jsx = f"""
var comp = app.project.items.addComp("{comp_name}", {width}, {height}, 1, {duration}, 30);
comp.openInViewer();
// Add layers from timeline data
"""
with open("build_project.jsx", "w") as f:
    f.write(jsx)
# Then execute via aerender or AE's -script flag
```

**2. Headless Render Pipeline:**
```bash
# Full render pipeline
aerender.exe -project "output.aep" -comp "MainTimeline" -output "render.mp4" -s 1 -e 150 -close SAVE_CHANGES
```

**3. MFR Optimization for RTX 5050:**
```bash
aerender.exe ... -mfr ON 80 -mem_usage 60 85
```
- MFR ON: enable multi-frame rendering (parallel frame processing)
- 80: use up to 80% CPU
- mem_usage 60 85: 60% disk cache, 85% max RAM

**4. Frame Server / Socket Interface:**
The `commandLineRenderer.jsx` opens a TCP socket for logging:
```javascript
this.log_file = new Socket();
this.log_file.open(this.in_port_address, "UTF-8");
```
- Your app could open a socket to aerender for real-time progress
- `-port localhost:12345` argument drives this

### Frontend Integration (HTML/JS ↔ AE)

**1. CEP Panel (if embedding in AE):**
Your `AI_Moodboard_V5.1.html` could be a CEP panel:
- Create `CSXS/manifest.xml` targeting `AEFT` host
- Point `<MainPath>` to your HTML
- Use `<ScriptPath>` to bridge to ExtendScript
- Your HTML/JS frontend communicates with AE's project DOM via the bridge

**2. Standalone Flask App (current plan):**
- Flask backend generates `.aep` (via JSX generation) or manipulates AE via `commandLineRenderer.jsx` patterns
- HTML/JS frontend matches `AI_Moodboard_V5.1.html` design
- Flask serves API endpoints: `/api/import`, `/api/timeline`, `/api/render`, `/api/effects`
- When user clicks "Render", Flask calls `aerender.exe` with project file

### ML Integration (ONNX models from AE's MLModels/)

**Models to extract and use in your app:**
| AE Model | ONNX File | Your Use Case |
|----------|-----------|---------------|
| `FaceNet-20260226` | `facenet_vggface2_nchw_fp32_512` | Face recognition for speaker identification in video audit |
| `AutoCaptioningEn-20221010` | `eolnet_autocaptioning_en_dial_conv_joint_fp16_2` | Automatic captioning for video content |
| `EnhanceSpeech-20230503` | `enhancespeech_flatten_48k_output` | Audio cleanup for podcast/interview videos |
| `BodyTracker-20221010` | `mobilenet_conv5_stage5_7x7_adam_iter_630000_globalpool_bodyorient72_p5bias_192x256_float32_ch_20210617` | Body pose for fitness tutorial analysis |
| `FaceParsing-20221010` | `FaceParsing_five_segments-20210416` | Portrait background removal/blur |
| `FastMask2*` (5 models) | `fastmask2_*_mem3_512` | Rotobrush-like auto masking for object isolation |

**These ONNX files are NOT in the Support Files folder directly** — they're downloaded on-demand via `module_bundle_type: "ccd-on-demand"` or `"ccd-deferred"`. The metadata tells AE where to get them.

### Effects Replication Strategy

**For your web editor (WebGL/WebGPU):**
1. Study the `.csod` HLSL shaders for algorithm reference
2. Most color correction effects have straightforward GLSL equivalents
3. Key effects to replicate first:
   - `GaussianBlur.csod` → WebGL blur (separable convolution)
   - `ColorCorrector.csod` → color matrix multiply
   - `Curves.csod` → LUT texture lookup
   - `UltraKey.csod` → chroma key algorithm
   - `TransformWithMotionBlur.csod` → transform + temporal blur

### Complete AE DOM Reference (from all scripts analyzed)

```javascript
// Application
app.version                    — "26.2"
app.language                  — Language.JAPANESE, etc.
app.openFast(file)            — fast project open (no UI)
app.project                   — Project object
app.project.close(closeOptions)
app.project.numItems
app.project.item(i)           — ProjectItem
app.project.renderQueue
app.project.activeComposition
app.beginSuppressDialogs()
app.endSuppressDialogs(save)
app.exitCode                  — exit code
app.reportErrorOnMissingFrame
app.onError                   — error handler callback

// Project Items
app.project.item(i).name
app.project.item(i) instanceof CompItem
app.project.item(i) instanceof FootageItem
app.project.item(i) instanceof FolderItem

// Compositions
comp.name
comp.width / comp.height
comp.frameDuration            // 1/fps
comp.displayStartTime
comp.displayStartFrame
comp.duration
comp.fps
comp.backgroundColor
comp.layer(i)                 — Layer
comp.numLayers
comp.openInViewer()

// Layers
layer.name
layer.index
layer.inPoint / layer.outPoint
layer.startTime
layer.source                  — source CompItem/FootageItem/SolidItem
layer.property("Position")
layer.property("Scale")
layer.property("Opacity")
layer.property("Rotation")
layer.effect("Effect Name")
layer.markers
layer.selected
layer.locked
layer.solo
layer.audio
layer.motionBlur
layer.collapseTransformations

// Properties
prop.value                    — current value
prop.numKeys
prop.propertyValueType
prop.expression
prop.addKey(time)
prop.removeKey(index)
prop.setValuesAtTimes(times, values)
prop.canSetValueAtTime(time)

// Render Queue
app.project.renderQueue.numItems
app.project.renderQueue.item(i)
app.project.renderQueue.items.add(comp)
rqi.comp                      — composition
rqi.status                    — RQItemStatus
rqi.timeSpanStart
rqi.timeSpanDuration
rqi.skipFrames
rqi.render                    — boolean, render flag
rqi.outputModule(index)       — OutputModule
rqi.applyTemplate(name)
rqi.logType                   — LogType
rqi.outputModule(1).file     — output File
rqi.outputModule(1).applyTemplate(name)
rqi.outputModule(1).setSetting(key, value)

// Preferences
app.preferences.havePref(section, name, type)
app.preferences.getPrefAsLong(section, name, type)
app.preferences.savePrefAsLong(section, name, value, type)

// File System
Folder.current
Folder.selectDialog(prompt)
Folder.temp
File(path)
file.open(mode)
file.read()
file.write(text)
file.close()
file.exists
file.name
file.fsName
file.parent
file.saveDlg(prompt, filter)
file.openDlg(prompt, filter)

// Network
new Socket()
socket.open(host, mode)
socket.connected
socket.read()
socket.write(data)
socket.close()
new EmailSocket(server)       — from email_methods.jsx

// System
system.osName                 — "Windows", "MacOS"
system.appVersion

// ExtendScript utilities (from core.jsx)
$.evalFile(path)
$._ADBE_LIBS_CORE.evalFiles(folderPath)
$._ADBE_LIBS_CORE.rgbColorToHex(color)
$._ADBE_LIBS_CORE.unitToPixels(value, resolution)
$._ADBE_LIBS_CORE.writeToLog(source, msg)
```

---

## 12. What YOU Can Extract and Reuse Immediately

### Reusable directly from AE installation:
1. **`PresetEffects.xml`** (89 KB) — complete parameter definitions for 50+ pseudo-effects. Use as reference for building your own effects parameter UI.
2. **`commandLineRenderer.jsx`** (1118 lines) — complete CLI render pipeline. Use as reference for building your own render orchestrator in Python.
3. **`core.jsx`** (345 lines) — Adobe's utility library. Reuse color/units/logging helpers in your ExtendScript.
4. **`json2.jsx`** (489 lines) — JSON parse/stringify for ExtendScript (no native JSON). Use in your AE scripts.
5. **`shims.jsx`** (105 lines) — ES5 polyfills (Array.indexOf, filter, map, isArray). Include in all AE scripts.
6. **`email_methods.jsx`** (304 lines) — Full SMTP email via Socket. Use for render-complete notifications.
7. **CEP manifest structure** — Your `AI_Moodboard_V5.1.html` can become a CEP panel with the same manifest pattern.
8. **`.csod` shader filenames** — Each filename tells you the algorithm. Translate to GLSL/WGSL for web implementation.

### NOT directly reusable (proprietary binaries):
- `AfterFXLib.dll` (52 MB) — can't extract API, but scripting API reveals its surface
- `.aex` effect binaries — can't decompile, but `PresetEffects.xml` reveals parameter structure
- `.csod` shader binaries — compiled GPU code, but filenames + AE documentation reveal what they do
- ML model `.onnx` files — not present locally (downloaded on demand), but `model_metadata.json` tells you how to get them

---

## 13. Concrete Implementation Steps

### Phase 1: Project File Generation (Python backend)
1. Study `commandLineRenderer.jsx` to understand the render queue API
2. Write Python code that generates `.jsx` scripts to build AE projects programmatically
3. Test: generate a simple comp with a text layer, open in AE, verify

### Phase 2: Render Integration
1. Generate `.aep` from your editor's timeline
2. Call `aerender.exe` with proper arguments
3. Parse progress output from socket or log file
4. Return rendered video to user

### Phase 3: Effects in Web Frontend
1. Pick 3-5 key effects from `PresetEffects.xml` (e.g., Color Swirl, Levels, Gaussian Blur)
2. Study their parameters, create matching UI in your HTML
3. Implement WebGL shaders based on `.csod` filenames as reference
4. Connect UI sliders to shader uniforms

### Phase 4: ML Features
1. Download ONNX models referenced in `model_metadata.json`
2. Integrate ONNX Runtime in Python backend
3. Expose as API endpoints: `/api/transcribe`, `/api/enhance-audio`, `/api/face-detect`
4. Frontend calls APIs, displays results

### Phase 5: CEP Panel (optional)
1. If you want AE integration, package `AI_Moodboard_V5.1.html` as CEP extension
2. Create `CSXS/manifest.xml` targeting `AEFT`
3. Add ExtendScript bridge for timeline data exchange

### Phase 6: AE Project File Generation (NEW)
1. Write Python code that generates JSX scripts to build AE projects programmatically
2. Use `app.project.items.addComp()` to create compositions
3. Add layers from your timeline data
4. Set effect parameters using `layer.effect(\"Name\")(\"Param\").value = x`
5. Save as `.aep` and optionally render via aerender.exe

### Phase 7: Effects Replication in Web Frontend
1. Study `PresetEffects.xml` (89KB) for parameter definitions
2. Study `.csod` shader filenames for algorithm reference
3. Implement key effects in WebGL/WebGPU:
   - GaussianBlur → separable convolution GLSL
   - Color Corrector → color matrix multiply
   - Curves → LUT texture lookup
   - UltraKey → chroma key algorithm
   - TransformWithMotionBlur → transform + temporal blur
4. Match AE's parameter UI patterns (Slider, Color, Point, Popup, Angle types)

### Additional Findings

**Required folder (26 .aex + 1 .aep + 1 .xpi):**
- Core AE palettes as .aex: `Expressions and Scripting Palette.aex`, `Audio Palette.aex`, `Brush Palette.aex`, `Character Palette.aex`, `Info Palette.aex`, `Paint Palette.aex`, `Paint.aex`, `Paragraph Palette.aex`, `Properties Palette.aex`, `Puppet.aex`, `RefineMatte.aex`, `RefineMatte2.aex`, `Roto Brush.aex`, `Standard3D.aex`, `Time Palette.aex`, `Tool Palette.aex`, `Tracker Palette.aex`, `WorkQueue Palette.aex`, `Advanced3D.aex`, `Calder.aex`, `Ernst.aex`, `3DModelImporter.aex`, `AEDynamicLinkServer.aex`, `AEGPDriver.aex`
- `secret.aep` (RIFF big-endian) — internal AE project file
- `XMPFiles/REDHandler.xpi` — RED camera XMP handler plugin

**Presets folder (623 .ffx files in 26 subdirs):**
- Adobe Express: In/Out/Looping transitions (Bungee, Fade, Flicker, Grow, Pop, Shrink, Slide, Spin, Tumble, etc.)
- Backgrounds, Behaviors, Image (Creative/Special Effects/Utilities), Legacy, Shapes (Backgrounds/Elements/Sprites-Animated/Sprites-Still), Sound Effects, Synthetics, Text (3D/Animate In-Out/Blurs/Curves and Spins/Custom/Expressions/Fill and Stroke/Graphical/Lights and Optical/Mechanical/Miscellaneous/Multi-Line/Number Counters/Organic/Paths/Rotation/Scale/Tracking), Transitions (Dissolves/Movement/Wipes)

**.sig files (853 total):** Per-shader signature files in PTX/HLSL/ subdirectories — one per compiled shader variant (e.g. ACEOptMatrixRGBtoRGB.csod/0.sig through 5.sig). These are integrity/identity signatures for each compiled GPU shader binary.

**com.adobe.frameio (400 files):** Frame.io integration extension — full CEP panel with HTML/CSS/JS/JSX, node_modules (hls.js, mux-embed, jwt-decode, uglify-js, coffee-script, etc.), fonts (2BBD24_*.ttf), presets. CSXS/manifest.xml + META-INF structure identical to other CEP extensions. Demonstrates the full CEP extension pattern: bin/FrameioHelper.app (macOS helper), css/, js/, jsx/, img/, fonts/, node_modules/, presets/, other/.

**SVG resources:** Libraries/resources/*.svg — file type icons (aac, aiff, aif, CCXSparkles), Libraries/extensions/capture/resources/capture_merchandising.svg, com.adobe.frameio/img/frameio-symbol-white.svg + premiere-sprite.svg.

**cr_win_client_config.cfg:** Windows client configuration file for Creative Cloud integration.
