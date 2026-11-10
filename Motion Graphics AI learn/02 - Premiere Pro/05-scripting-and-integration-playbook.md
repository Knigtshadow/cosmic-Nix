# PPro 05 — Scripting & Integration Playbook

> Premiere automation: ExtendScript API, CEP/UXP panels, SDK, headless export, .prproj generation, and the Cosmic Nix mapping. Sources: Premiere scripting compendium (https://ppro-scripting.docsforadobe.dev/), Adobe developer docs, PProPanel SDK samples.

---

## 1. ExtendScript Scripting — The API Surface

Premiere's ExtendScript API is broad but famously uneven (some things are scriptable, some aren't).

### The object model
```
app
└── project (Project)
    ├── rootItem (ProjectItem) — the project panel root
    ├── activeSequence (Sequence)
    ├── sequences[] / getSequenceAt(idx)
    └── documentID
```

### Project (scriptable)
| Method | Notes |
|--------|-------|
| `project.createNewSequence(name, presetPath)` | create from preset |
| `project.createNewSequenceFromClips(name, clipIDs, targetBin)` | multicam-ish |
| `project.importFiles(filePaths, suppressUI, targetBin, importAudio)` | media import |
| `project.openSequence(sequenceID)` | open in timeline |
| `project.deleteSequence(id)` | |
| `project.getInsertProjectItemIndex()` | |
| `project.lockedAccess()` / `project.setLockedAccess()` | lock file for edit safety |
| `project.addPropertyToProjectMetadataSchema()` | metadata schema extension |
| `project.exportAAF/FCP(includeHandles, ...)` | round-trip export |
| `project.save()` / `saveAs()` / `closeDocument()` | |

### ProjectItem (scriptable)
| Method | Notes |
|--------|-------|
| `item.name` / `setName()` | |
| `item.type` | CLIP / BIN / ROOT / FILE |
| `item.children` (bins) | |
| `item.select()` / `setSelection()` | |
| `item.getFootageInterpretation()` | |
| `item.setOverrideFrameRate/ColorSpace/AlphaMode` | conform overrides |
| `item.attachProxy(path, resolve...)` | proxy attachment |
| `item.getColorLabel()/setColorLabel()` | bin labels |
| `item.setOffline()` | mark offline (for relink workflows) |
| `item.getInPoint()/getOutPoint()` / setInPoint/setOutPoint | master clip ranges |
| `item.createSubClip(name, start, end, hasHardAudio, takeVideo, takeAudio)` | subclip creation |
| `item.getMarkers()/addMarker()` | master clip markers |
| `item.moveBin()` | reorganization |
| `item.renameBin()` | |
| `item.setStartTime()` | |

### Sequence (scriptable)
| Method | Notes |
|--------|-------|
| `sequence.name` | |
| `sequence.videoTracks[] / audioTracks[]` | Track objects |
| `sequence.createSubsequence()` | nest |
| `sequence.exportAsProject()` | extract nested seq |
| `sequence.setZeroPoint(timeString)` | timeline origin |
| `sequence.getInPointAsTime()/getOutPointAsTime()` | |
| `sequence.getPlayerPosition()/setPlayerPosition()` | playhead |
| `sequence.insertClip()` / `overwriteClip()` / `placeClip()` | editing verbs via script |
| `sequence.setWorkAreaIn/OutPoint()` | |
| `sequence.audioTracks[i].setMute()/setLock()` | |

### TrackItem (clip instance — scriptable)
| Method | Notes |
|--------|-------|
| `item.name / setName()` | |
| `item.start / end / duration` (ticks) | timeline placement |
| `item.inPoint / outPoint` (ticks) | source range |
| `item.setColorLabel()` | |
| `item.getMuted()/setMute()` | |
| `item.components[]` | the attached effects (Component objects) |
| `item.getLinkedItems()` | A/V links |
| `item.attachAudioVideoLink()/detachAudioVideoLink()` | |
| `item.getMediaType()` | video/audio |

### Component (effect on a clip — scriptable)
| Method | Notes |
|--------|-------|
| `component.name / matchName` | |
| `component.properties[]` | Parameter objects |
| `component.displayName / properties` | |
| **effect parameter automation** | property values keyframeable |

### What is NOT scriptable (notable)
- UI panel manipulation (use CEP/UXP)
- Most preferences
- The full effect parameter tree beyond `properties[]` on Components (partial)
- Mercury/GPU settings
- AME queue (script via AME's own ExtendScript API instead)

**Source:** https://ppro-scripting.docsforadobe.dev/ — the community-maintained compendium of the full method list.

---

## 2. CEP / UXP Panels

| Aspect | CEP (legacy) | UXP (modern) |
|--------|--------------|--------------|
| Runtime | CEF (Chromium) HTML/JS | UXP runtime |
| Location | `Extensions` folder, manifest.xml + CSInterface | UXP manifest + modern APIs |
| Communication | `CSInterface.evalScript("ExtendScript code")` | same evalScript pattern via UXP |
| UI tech | HTML/CSS/JS (React works) | React-based |
| Sample | **PProPanel** (Adobe's official sample panel — bootstrap pattern) | emerging |

**PProPanel pattern (the canonical sample):**
1. Panel HTML boots, loads `CSInterface.js`
2. `evalScript("app.project.activeSequence.id")` → gets sequence ID
3. Panel renders UI from queried state
4. User actions → `evalScript` mutations
5. `addEventListener("com.adobe.csxs.events...")` for push updates

**Cosmic Nix mapping:** the frontend IS the panel — React components query the backend (Flask API) instead of evalScript. The architecture is identical: query state → render → mutate via API. `api-client.ts` + `api/api-client.ts` already exist. The lesson: panels should be **stateless views over an authoritative state source** — the backend. (React panels over Zustand + backend sync = the right pattern.)

---

## 3. Premiere Pro SDK (C++ plugin API)

| Aspect | Detail |
|--------|--------|
| Language | C++ (headers in the install's SDK distribution) |
| Targets | importers, exporters, effects (transmitters/receivers), device control, control surfaces |
| Distribution | Adobe developer site SDK download |
| Modern status | aging; Adobe steers new work to UXP |

**Relevance to Cosmic Nix:** none directly — but the *categories* (importer/exporter/effect/device) define what a complete NLE plugin surface looks like. The web equivalent: importers = mediaEngine codecs, exporters = FFmpeg muxers, effects = shader library, device = control surface protocols (out of scope).

---

## 4. AME Command Line & Headless

| Tool | Capability |
|------|------------|
| Adobe Media Encoder CLI | render queued jobs without UI |
| PProHeadless.exe | Premiere without UI; render projects; limited vs AME |
| Watch folders | auto-render on drop (AME) |

**Cosmic Nix:** the backend replaces all of this — a Flask API accepting render jobs, an FFmpeg worker pool, and (optionally) a watched-drop directory for batch automation. No external app dependency.

---

## 5. Generating .prproj Programmatically (the XML schema)

Since `.prproj` is gzip'd XML, **Cosmic Nix can write real Premiere projects**. Minimal structure:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<PremiereData Version="37">
  <Project ObjectID="1" ClassID="5ad60f30-..." >
    <RootProjectItem ObjectID="2" ClassID="...">
      <!-- media items -->
      <ProjectItem ObjectID="3" ClassID="...">
        <Name>footage.mp4</Name>
        <Media>
          <Video>...</Video>
          <Audio>...</Audio>
        </Media>
      </ProjectItem>
    </RootProjectItem>
  </Project>
  <Sequence ObjectID="4" ClassID="..." MZ.Sequence.PreviewSize="..." >
    <Name>Sequence 01</Name>
    <Rate Timebase="25"/>
    <Media>
      <Video>...tracks with clip refs...</Video>
      <Audio>...</Audio>
    </Media>
  </Sequence>
</PremiereData>
```

Key rules (documented in community sources + scripting compendium):
- Every element has a unique `ObjectID` (integers or UUIDs)
- Clips reference media by `ObjectID`
- Times in **ticks** (1/254016000000 sec — the Premiere timebase) or timecode strings
- `ClassID` GUIDs are stable per object type
- Gzip the XML → rename `.prproj`

**Caveats:** version tag must match the target Premiere version; media must exist at referenced paths (or clips open offline — relinkable). The full schema is larger than this sketch (the community docs cover track/clip/transition details), but a minimal valid project (project + sequence + N clips) is achievable — **worth building as an export feature**: "Export as Premiere Project" gives Cosmic Nix instant interop with the professional ecosystem.

---

## 6. Premiere ↔ AE Dynamic Link (recap from PPro 02 §8)

- Replace With Clip → AE composition; live-linked
- `dynamiclinkmanager.exe` is the bridge process
- Edits flow both ways; renders through the AE instance

**Cosmic Nix:** no bridge needed — the node graph + compositor are one system. The pattern to keep: **timeline clips can be "comp clips"** rendering through the full compositor scene (the Cosmic workspace already implies this).

---

## 7. Cosmic Nix Integration Playbook

### What maps directly

| Premiere concept | Cosmic Nix implementation |
|------------------|---------------------------|
| Sequence model (tracks + clips) | `timelineStore.ts` + `system3_timeline.py` (exists) |
| Project/sequence/bins separation | `projectEngine.ts` + `mediaEngine.ts` (exists) |
| Clip instances with per-instance effects | property store per timeline item (verify) |
| Mercury degradation ladder | preview quality ladder in compositor (build) |
| Proxies | `proxy-cache.ts` (exists — extend to all media) |
| AME queue | backend FFmpeg worker pool (`system11_render.py`) |
| Export presets | `ExportModal.tsx` preset library |
| Smart rendering | segment stream-copy in render engine (build) |
| Essential Graphics/MOGRT | `system20_project_templates.py` control schema (build) |
| Captions | `system17_speech.py` → whisper.cpp → SRT (build) |
| Scopes | WebGL readback (build — see PPro 03) |

### What to build (Premiere-parity features, prioritized)

| Priority | Feature | Why |
|----------|---------|-----|
| P1 | Preview degradation ladder (full→proxy→effects-off→wireframe) | makes the editor feel professional on 16GB |
| P1 | Smart rendering (stream-copy untouched segments) | export speed on modest hardware |
| P1 | NVENC encode path | RTX 5050 hardware encode |
| P2 | .prproj export (XML generation) | instant professional interop |
| P2 | Source monitor panel (clip inspection + in/out) | editing completeness |
| P2 | J/K/L + ripple/roll/slip/slide | professional editing feel |
| P2 | Effect masking (15 tools per effect) | grading table-stakes |
| P3 | Caption pipeline (STT → SRT → burn/sidecar) | local-first AI win |
| P3 | EDL read/write | universal interop, trivial |
| P4 | Multicam editing UI | wow-factor, data model already works |

### Architecture proposal (the NLE + compositor fusion)

Premiere gives Cosmic Nix the **timeline model**; AE gives it the **effects/expression model**; Resolve gives it the **node/color model**. The synthesis (detailed in `04 - Cosmic Nix Implementation Guide/03-cosmic-nix-architecture-plan.md`):

- Timeline UI = Premiere semantics (tracks, clips, J/K/L, trimming)
- Compositor = AE semantics (layer stack per comp, expression-driven animation)
- Color pipeline = Resolve semantics (node grades, ACES, scopes)
- Backend = AME semantics (queue, presets, workers, smart rendering)

**The three apps aren't competitors in this architecture — they're each the right answer to one question: how to *edit*, how to *animate*, how to *grade*.**
