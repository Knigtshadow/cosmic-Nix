# Resolve 05 — Scripting API & Integration Playbook

> The Python/Lua scripting API (complete surface), headless mode, Resolve FX, OFX, DCTL — and the Cosmic Nix web mapping. Sources: Blackmagic Design official scripting API reference (https://documents.blackmagicdesign.com/Developer/scripts/), wiki.dvresolve.com scripting API (https://wiki.dvresolve.com/developer-docs/scripting-api), BMD README.txt (v20.2).

---

## 1. The Scripting API — Setup

```python
import sys
sys.path.append(r"C:\ProgramData\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting\Modules")
import DaVinciResolveScript as dvr_script
resolve = dvr_script.scriptapp("Resolve")
```

| Requirement | Detail |
|-------------|--------|
| Runtime | Resolve must be **running** with a project open (or `-nogui` headless mode) |
| Languages | Python 3.6+ (64-bit), Python 2.7 (legacy), Lua 5.1 |
| Env vars (Windows) | `RESOLVE_SCRIPT_API=%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting`, `RESOLVE_SCRIPT_LIB=C:\Program Files\Blackmagic Design\DaVinci Resolve\fusionscript.dll`, `PYTHONPATH=%RESOLVE_SCRIPT_API%\Modules\` |
| Script locations (Windows) | All users: `%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Fusion\Scripts\` (subfolders: Utility = all pages, Comp/Tool = Fusion, Edit/Color/Deliver = per page; Deliver scripts also listed under render jobs); user: `%APPDATA%\Roaming\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\` |
| Console | interactive Python/Lua console in the Fusion page |
| Permissions | Preferences → External scripting: Local / Network / Console only |

**Headless:** launch `Resolve -nogui` — UI disabled, scripting APIs fully functional. This is the automation mode: scripts open projects, edit timelines, render, exit.

---

## 2. The API Object Surface (complete)

### Resolve (root)
```
Fusion()                              → Fusion object (Fusion scripting)
GetMediaStorage()                     → MediaStorage
GetProjectManager()                   → ProjectManager
OpenPage(pageName)                    → "media"|"cut"|"edit"|"fusion"|"color"|"fairlight"|"deliver"
GetCurrentPage()                      → current page name
GetProductName() / GetVersion() / GetVersionString()
LoadLayoutPreset / SaveLayoutPreset / Import/Export/Delete/UpdateLayoutPreset
Quit()
ImportRenderPreset(path) / ExportRenderPreset(name, path)
ImportBurnInPreset(path) / ExportBurnInPreset(name, path)
```

### ProjectManager
```
CreateProject(name) / DeleteProject(name) / LoadProject(name) / SaveProject()
GetCurrentProject() / GetProjectsInCurrentFolder() / GetFoldersInCurrentFolder()
OpenFolder(name) / GotoParentFolder() / GotoRootFolder() / CreateFolder(name)
GetProjectListInCurrentFolder() / GetFolderListInCurrentFolder()
ImportProject(file, name) / ExportProject(name, file)
RestoreProject(name, filePath)
GetCurrentDatabase() / SetCurrentDatabase()
```

### Project
```
GetName() / SetName() / GetUniqueId()
GetMediaPool() → MediaPool
GetCurrentTimeline() / GetTimelineByIndex(idx) [1-based] / GetTimelineCount() / SetCurrentTimeline(tl)
GetSetting(key, value) / SetSetting(key, value)
GetPresetList / LoadRenderPreset(name) / SaveAsNewRenderPreset(name)
GetRenderCodecList() / GetRenderFormatList()
GetRenderJobList() / AddRenderJob() / DeleteRenderJob(id) / DeleteAllRenderJobs()
GetRenderJobStatus(jobId) / StartRendering([jobIds]) / StopRendering() / IsRenderingInProgress()
GetGallery() / GetGalleryStillAlbums() / GetGalleryPowerGradeAlbum()
SetCurrentRenderFormatAndCodec(fmt, codec) / SetCurrentRenderMode(mode)
InsertAudioToCurrentTrackAtPlayhead(...)
ImportFusionComp(...) / ExportFusionComp(...)
GetColorGroupsList() / AddColorGroup(name) / DeleteColorGroup(name)
RefreshLUTList()
```

### MediaStorage
```
GetMountedVolumes() / RevealInStorage(path)
GetSubFolders(path) / GetFiles(path)
AddItemListToMediaPool(paths) / AddItemListToMediaPool([paths])
AddClipMattesToMediaPool(paths, [pathsToAdd])
```

### MediaPool
```
GetRootFolder() → Folder
CreateEmptyTimeline() / CreateTimelineFromClips(name, [mediaPoolItems])
AppendToTimeline(clips...) / AppendToTimeline([clipIds])
ImportTimelineFromFile(path, options) / DeleteTimeline(timeline)
GetCurrentFolder() / SetCurrentFolder(folder)
CreateBin(name) / GetClipMatteList / ...
GetUniqueId() / GetProjectName()
```

### Timeline
```
GetName() / SetName() / GetUniqueId()
GetStartFrame() / GetEndFrame() / GetTrackCount("video"|"audio")
AddTrack(type) / DeleteTrack(type, idx)
GetItemListInTrack(type, idx) [1-based] / GetItemsInTrack(type, idx)
SetTrackName / GetTrackName / SetTrackEnable / GetIsTrackEnabled
GetSetting(key) / SetSetting(key, value)
InsertFusionTitleIntoTimeline(text) / InsertFusionCompIntoTimeline()
DuplicateTimeline(timeline)
CreateSubtitleFromAudio() / ...
GetCurrentTimecode() / GetTrackCount / ...
ConvertTimelineToStereo() / GrabStill() / GrabAllStills(stillFrame)
```

### TimelineItem (clip on timeline)
```
GetStart() / GetEnd() / GetDuration() [frames] / GetLeftOffset() / GetRightOffset()
GetSource() → MediaPoolItem / GetSourceStartFrame / GetSourceEndFrame
SetStart / SetEnd / SetLeftOffset / SetRightOffset
GetName() / SetName()
GetFusionCompCount() / GetFusionCompByIndex(i) / AddFusionComp() / ImportFusionComp / ExportFusionComp
GetNumNodes() / SetLUT(nodeIndex, lutPath) / GetLUT(nodeIndex) / GetNodeLabel(nodeIndex)
SetCDL(cdlDict) / GetCDL(nodeIndex)
CopyGrades([tlItems]) / AssignColorGroup(group) / RemoveFromColorGroup()
AddFlag(color) / ClearFlags(color) / GetFlags() / ClearFlags
GetVersionNames(0=local|1=remote) / LoadVersionByName(name, type) / ...
GetProperty(key) / SetProperty(key, value) — per-clip property access
GetLinkedItems() / SetClipEnabled(bool)
GetSpeed() / SetSpeed() [retiming]
GetColorLabel / SetColorLabel
GetTake / GetTakes / ...
AddMarker / GetMarkers
```

### Gallery / GalleryStillAlbum
```
GetCurrentStillAlbum() / SetCurrentStillAlbum(album)
GetStills() / GetStillLabel(still) / ...
ExportStills([stills], path, prefix, suffix) / ImportStills(path, ...)
```

### ColorGroup
```
GetName() / SetName() / GetPreClipNodeGraph() / GetPostClipNodeGraph()
```

---

## 3. Workflow Script Examples (from the API reference + community scripts)

```python
# Create project, import media, build a timeline, render
import DaVinciResolveScript as dvr
resolve = dvr.scriptapp("Resolve")
pm = resolve.GetProjectManager()
project = pm.CreateProject("Auto Edit")
storage = resolve.GetMediaStorage()
clips = storage.AddItemListToMediaPool([r"D:\footage\a.mp4", r"D:\footage\b.mp4"])
mediaPool = project.GetMediaPool()
timeline = mediaPool.CreateTimelineFromClips("Timeline 1", clips)
project.SetCurrentTimeline(timeline)
# queue a render
project.SetCurrentRenderFormatAndCodec("mp4", "H264")
jobId = project.AddRenderJob()
project.StartRendering([jobId])
while project.IsRenderingInProgress():
    time.sleep(1)
status = project.GetRenderJobStatus(jobId)
pm.SaveProject()
```

```python
# Apply a still (power grade) to all clips in track 1
project = resolve.GetProjectManager().GetCurrentProject()
timeline = project.GetCurrentTimeline()
gallery = project.GetGallery()
album = gallery.GetCurrentStillAlbum()
stills = album.GetStills()
items = timeline.GetItemListInTrack("video", 1)
for item in items:
    item.CopyGrades(items)  # or apply still via album API
```

```python
# Export all timeline clip data to JSON (the interop pattern)
data = []
for track_idx in range(1, timeline.GetTrackCount("video") + 1):
    for item in timeline.GetItemListInTrack("video", track_idx):
        data.append({
            "name": item.GetName(),
            "start": item.GetStart(),
            "end": item.GetEnd(),
            "source": item.GetSource().GetClipProperty("File Path"),
        })
print(json.dumps(data, indent=2))
```

**Index conventions (v16.2+):** all indices 1-based (tracks, timelines, nodes for SetLUT/SetCDL). Getters return `None`/empty on failure — always check. No `GetTimelineByName` — iterate and compare names. `CreateEmptyTimeline()` unreliable on fresh projects — create via `CreateTimelineFromClips` or in the UI.

---

## 4. Free vs Studio Scriptability

Scripting API is available in **both** Free and Studio — but Studio-only features (collaboration, remote grades, Dolby Vision) have no Free API surface. Render jobs, timelines, media, grades, stills all script identically.

---

## 5. Resolve FX & OFX

### Resolve FX (native plugin families)
| Family | Plugins |
|--------|---------|
| Blur | Gaussian Blur, Directional Blur, Mosaic Blur, Lens Blur, Radial Blur, Zoom Blur, Defocus Blur |
| Sharpen | Sharpen, Soft Sharpen, Unsharp Mask |
| Generate | Lens Flare, Light Leaks, Film Grain, Grid, Color Generator, Background, Resolve FX Noise, Scanlines, Caustics |
| Color | Color Compressor, Color Stabilizer, Color Match, Color Space Transform, Dead Pixel Fixer, Dehaze, Chroma Blur |
| Stylize | Drop Shadow, Mirror, Prism, Misalignment, Datamosh, Beauty (skin smoothing), Film Damage, Electronic Screen, Phantom |
| Texture | Add Texture, Match Texture, Medial Filter, Dust Buster |
| Transform | Lens Reflection, Mirror, Scanline Transform, Prism Blur, Digital Glitch |
| Warp | Corner Pin, Perspective, DVE, Morph |
| Revival (Studio AI) | Object Removal, Patch Replace, Beauty Skin retouching (AI) |
| Depth Map (Studio AI) | Depth Map generator (AI depth estimation) |

### OFX (OpenFX) — the cross-app plugin standard
Resolve supports OFX plugins — the same standard AE/Premiere/Nuke/HitFilm use. Major vendors: **Boris FX (Sapphire, Continuum, Mocha, Silhouette), Red Giant (Trapcode, Magic Bullet, Universe, VFX Suite), GenArts, NewBlue, RE:Vision, Digital Anarchy, Video Copilot (Element 3D, Optical Flares), Imagineer (mocha), Foundry (some)**.

**OFX architecture:** each plugin is a shared library implementing a fixed API (parameter declarations + render function over an image); hosts (Resolve/AE/Premiere) discover and run them. **The web equivalent:** WebGL fragment-shader plugins with a JSON parameter schema — same idea (host + declarative parameters + render function), portable across web apps. Cosmic Nix's effect definition format should be: `{ id, name, category, params: [...], shader: GLSL }` — an "OFX-lite" for the web.

---

## 6. DCTL — DaVinci Color Transform Language

A CUDA-derived shading language for writing custom color transforms that run directly on Resolve's GPU — used for custom IDTs/ODTs, LMTs, and creative looks. A DCTL transform is a small program mapping input RGB → output RGB, compiled per GPU.

**Web equivalent:** GLSL fragment shaders as user-defined color nodes — `shader-pipeline.ts` already compiles GLSL; a "custom color transform" node accepting GLSL source is the DCTL analog. (Power feature; defer.)

---

## 7. Cosmic Nix Integration Playbook

### What the Resolve API teaches for a web editor

| Resolve pattern | Cosmic Nix implementation |
|-----------------|---------------------------|
| Python API object surface | Flask API mirrors it: `/api/project/timelines`, `/api/timeline/items`, `/api/render/jobs` — the existing `api-client.ts` shape |
| 1-based indices, None-on-failure | same conventions in the TS API client for parity |
| Headless `-nogui` automation | the Flask backend IS the headless mode — scripts/automation hit the same API the UI uses |
| Job IDs + status polling | `system11_render.py` render jobs with unique IDs + `/api/render/status?id=` polling |
| Still export/import (JSON-able grades) | grades as JSON node stacks in SQLite — exportable, transferable |
| Fusion comp import/export | comp graphs as JSON — `.cnxcomp` interchange format |
| OFX declarative plugins | effect definitions as `{params, shader}` JSON — a web plugin format |
| DCTL custom transforms | custom-GLSL color nodes |

### What to build (Resolve-parity priorities)

| Priority | Feature | Why |
|----------|---------|-----|
| P1 | Scopes (waveform/parade/vectorscope/histogram) | cheapest professional win (see Color doc §9) |
| P1 | Node graph execution engine (graph → pass list) | turns the Cosmic node UI into a real compositor (Fusion doc §6) |
| P2 | Color pipeline: ACES 3D LUTs + log working space + wheels/curves nodes | color correctness foundation |
| P2 | Per-clip node stacks + versions + bypass | the grading data model |
| P2 | Fairlight-style audio routing over Web Audio | DSP is free in-browser; build the mixer |
| P2 | Deliver queue with job IDs + smart background cache | preview smoothness + render UX |
| P3 | Qualifiers + tracked power windows | selective color |
| P3 | Loudness compliance (FFmpeg loudnorm) | delivery requirement |
| P4 | Custom GLSL color nodes (DCTL analog) | power feature |

### The three-app synthesis (what each contributes to Cosmic Nix)

| App | The one thing it does best | Cosmic Nix adopts |
|-----|---------------------------|-------------------|
| **After Effects** | expression-driven animation + effects catalog depth | expression engine, expression controls, shader catalog (video-effects-shader-reference skill) |
| **Premiere Pro** | the NLE editing model + delivery pipeline | track/clip timeline semantics, J/K/L, smart rendering, AME-style queue |
| **Resolve** | node-based compositing + color science + performance ladder | node graph execution, ACES pipeline, scopes, per-clip node stacks, smart cache |

**Final architecture statement:** Cosmic Nix = Premiere's editing model × AE's animation/effects model × Resolve's node+color model — compiled to one WebGL2 compositor, one SQLite document, one FFmpeg backend. The full architecture plan and roadmap are in `04 - Cosmic Nix Implementation Guide/`.
