# PPro 01 — Architecture & Pipeline

> Premiere Pro's engine: Mercury Playback, the .prproj format, tracks, editing ops, proxies. Sources: Adobe HelpX Mercury Playback Engine docs (https://helpx.adobe.com/premiere/desktop/get-started/download-and-install/mercury-playback-engine-gpu-accelerated-in-premiere.html), local install `E:/Adobe Apps/Adobe Premiere Pro 2026` (executable inventory), Premiere scripting compendium (https://ppro-scripting.docsforadobe.dev/).

---

## 1. Process Architecture (verified from local install)

| Executable/DLL | Role |
|----------------|------|
| `Adobe Premiere Pro.exe` | Main app |
| `PProHeadless.exe` | **Headless render engine** — CLI, no UI |
| `CEPHtmlEngine.exe` | CEP panel runtime (HTML/JS extension host) |
| `GPUSniffer.exe` | GPU capability detection at launch |
| `dynamiclinkmanager.exe` | Dynamic Link bridge (AE/Audition) |
| `TeamProjectsLocalHub.exe` | Local hub for Team Projects collaboration |
| `dvaapprelauncher.exe` / `dvaaudiofilterscan.exe` | DaVinci audio filter scanning (Fairlight-ish lineage? actually audio plugins) |
| `ACE.dll` | Adobe Color Engine (shared with AE) |
| `AAF/` + `AAFCOAPI.dll` | AAF interchange (Avid round-trip) |
| `adobe_c2pa.dll` | Content Credentials (C2PA provenance metadata) |

**Architecture:** a document-based NLE. The project is an in-memory sequence model; the **Mercury Playback Engine** renders frames on demand; rendering can be CPU or GPU (CUDA/OpenCL on Windows). Unlike AE's layer compositor, Premiere is **track-based**: time-ordered clips on parallel tracks, mixed (video + audio), rendered top-to-bottom by track order.

**Cosmic Nix mapping:** `system3_timeline.py` + `timelineStore.ts` + `Timeline.tsx` already model tracks; the compositor's layer stack becomes track layers. The NLE model is simpler than AE's compositor model — clips are leaf nodes, no infinite nesting except nested sequences.

---

## 2. Mercury Playback Engine

| Aspect | Detail |
|--------|--------|
| Purpose | real-time playback engine: decode + effects + composite per frame during scrubbing |
| Modes | **CPU only** (Mercury Playback Engine — Software Only) or **GPU Accelerated** (CUDA / OpenCL / Metal) |
| GPU offload | decode (where codec supports), effects (Lumetri, Warp, blur, color), composite, scaling, transforms |
| What stays CPU | some codecs, audio DSP, timeline logic, effects without GPU paths |
| Effect GPU status | Adobe maintains per-effect GPU lists (see HelpX "Enable Mercury Playback Engine GPU acceleration") |
| Behavior without compatible GPU | falls back to software; list of GPU-accelerated effects shrinks to CPU-only equivalents |
| GPU requirements | 2GB VRAM minimum, 4GB+ recommended for 4K effects (per Adobe docs) — **RTX 5050 8GB qualifies comfortably** |

**The key engineering idea to steal:** the playback engine has a **graceful degradation ladder** — if GPU frame time exceeds budget, it drops to proxies or halves resolution rather than stuttering. Cosmic Nix's preview loop should implement the same ladder: (1) full-res GPU → (2) proxy res → (3) effects off → (4) keyframes-only wireframe. `system18_gpu_acceleration.py` exists as the backend hook for GPU detection.

---

## 3. The .prproj Format — Project File Internals

**Format: a gzip-compressed XML file** (this is public and well-documented — unlike .aep):

- Outer: gzip binary → decompresses to XML
- Root element: `<PremiereData Version="...">`
- Structure: `<Project>` (bins/items) + `<Sequence>` (timeline definition) — multiple sequences per project
- Clips reference media via `<ClipProjectItem>` links to project items
- Key XML blocks:

```xml
<PremiereData Version="37">
  <Project ObjectID="1" ...>
    <RootProjectItem ObjectID="2" ...>
      <ProjectItem ObjectID="3" ClassID="...">
        <Name>clip.mp4</Name>
        <Media>...</Media>
      </ProjectItem>
    </RootProjectItem>
  </Project>
  <Sequence ObjectID="..." MZ.EditingMode="...">
    <Name>Sequence 01</Name>
    <Rate>...</Rate>            <!-- timebase -->
    <Media>
      <Video TrackCount="3">
        <Track>...</Track>
      </Video>
      <Audio TrackCount="2">...</Audio>
    </Media>
  </Sequence>
</PremiereData>
```

**Why this matters:** Premiere projects are **machine-generatable** — write the XML, gzip it, done. Cosmic Nix can (a) export `.prproj` for handoff to real Premiere users, (b) import `.prproj` by parsing XML (public grammar). This is a genuine interop advantage AE doesn't offer (binary .aep is closed).

**ObjectID references:** every element carries a numeric ObjectID; cross-references (clip→item, sequence→project) are by ID — a relational model in XML.

Sources: Adobe scripting compendium (https://ppro-scripting.docsforadobe.dev/), community prproj-format documentation.

---

## 4. Sequence & Track Architecture

### Sequence settings
| Setting | Meaning |
|---------|---------|
| Editing Mode | presets (DSLR, AVCHD, Digital SLR...) → sets codec/timebase/size |
| Timebase | timebase (e.g. 25 fps) — display unit |
| Frame Size | resolution |
| Pixel Aspect Ratio | square / anamorphic |
| Fields | progressive / upper / lower |
| Display Format | timecode / feet+frames / frames / samples |
| Sample rate / channels | audio |
| Video/Audio track counts | up to 99 tracks historically |

### Tracks
| Concept | Behavior |
|---------|----------|
| Video tracks | top-to-bottom render (V1 renders first, V3 on top) |
| Audio tracks | submix hierarchy (A1..A5 + submixes) |
| Sync locks | lock tracks together so edits ripple in sync |
| Track targeting | which tracks receive source-monitor inserts/overwrites |
| Track patching | which tracks play during playback |
| Track height / audio track type | standard/submix/mono/stereo/5.1/adaptive |

**Web mapping:** `timelineStore.ts` already has tracks; ensure the sync-lock and targeting semantics exist (they're editing correctness features, not cosmetic).

---

## 5. Timeline Editing Model (the NLE verb set)

| Operation | Behavior |
|-----------|----------|
| Insert (,) | shift downstream clips on track (ripple insert) |
| Overwrite (.) | replace in place, no ripple |
| Lift (;) | remove, leave gap |
| Extract (' ) | remove, ripple close |
| Ripple edit | trim with automatic downstream shift |
| Roll edit | trim boundary between two clips, both move |
| Slip | change source in/out under fixed timeline span |
| Slide | move clip along timeline keeping source |
| Three-point edit | in/out on source + one on timeline → the rest infers |
| Four-point edit | in/out on both → mapping conflict resolved by priority |
| Trim mode | J/K/L in/out trim on the playhead |
| Lift/Extract | gap removal with/without ripple |

**Playback controls:** J = reverse, K = stop, L = forward, KK = fast, J+J/K+L speed ramps, space = play/pause. Professional muscle memory — Cosmic Nix should bind J/K/L.

**Editing data model:**
| Entity | Meaning |
|--------|---------|
| Media | source file (one per file) |
| Clip (master) | a subclip/range of media shared across sequences |
| Clip instance | placed clip on a timeline track with its own effects/motion |
| Subclip | named range of a master |
| Multicam sequence | angle-switching sequence |
| Nested sequence | sequence-as-clip (AE's pre-comp equivalent) |
| Adjustment layer | applies effects to tracks below it |

**Effects live per-clip instance** (not on the media) — the same media can carry different grades in different sequences. This differs from AE (effects on layers, layers per comp) — the web timeline model should mirror Premiere here: effects on track items, not media assets.

---

## 6. Proxy & Performance Workflow

| Feature | Behavior |
|---------|----------|
| Proxies | lower-res transcode (e.g. 1/4 res ProRes) linked per clip; auto-switch during edit, full-res on export |
| Ingest options | Transcode (all), Copy, Create Proxies, plus Watch Folders auto-ingest |
| Scratch disks | media cache, previews, peak files, conformed audio — ideally local SSD (never the source NAS) |
| Render & Replace | bakes effects to a new intermediate for performance |
| Pre-rendering | sequence-level pre-render of complex regions |
| Optimized/4K workflow | proxy = the standard practice |

**The NAS lesson (documented in community guides):** keep Media Cache, previews, scratch on **local SSD**; only source footage can live on network storage. Cosmic Nix's `proxy-cache.ts` + `backend/renders/` + `cache/` directories already follow this pattern — keep them local, keep them gitignored.

---

## 7. Collaborative Models

| Model | Architecture |
|-------|--------------|
| Team Projects | local hub (`TeamProjectsLocalHub.exe`) + Creative Cloud sync; shared bins, media, sequences; lock-on-edit |
| Productions | folder-based organization of multiple projects + shared bins |
| Shared bins | assets shared across projects in a production |

**Web editor relevance:** Cosmic Nix is single-user local — the collaborative stack is out of scope, but the **project/bins/media separation** (project references media, media in bins, sequences compose) is the right data model. `projectEngine.ts` + `mediaEngine.ts` already reflect it.

---

## 8. Takeaways

1. **Track-based NLE model** (clips on tracks, effects per-instance) is what `Timeline.tsx` implements — keep Premiere semantics, not AE's layer semantics, for the timeline.
2. **.prproj is public XML** — real interop for import/export; worth implementing both directions.
3. **Mercury's degradation ladder** (full → proxy → effects-off → wireframe) is the preview architecture to copy verbatim — it's what makes 16GB machines feel professional.
4. **Proxies are mandatory**, not optional, at this hardware tier.
5. **J/K/L + ripple/roll/slip/slide** — the editing verbs define professional feel; bind them early.
