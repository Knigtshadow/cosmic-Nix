# Resolve 01 — Architecture & Pages

> DaVinci Resolve's database-centric architecture, the seven pages, and its resolution-independent model. Sources: Blackmagic Design official docs (documents.blackmagicdesign.com), Resolve user manual/training materials, community sources (Lowepost, Mixing Light).

---

## 1. The Database-Centric Model (Resolve's defining architecture)

Resolve is unlike AE/Premiere at the core: **everything lives in a database, not in a project file.**

| Aspect | Detail |
|--------|--------|
| Database | PostgreSQL (local: Disk DB, bundled; shared: PostgreSQL server) |
| Project | lives in a project library inside the database; opened/saved instantly |
| Save model | **live save** — every edit/grade is committed continuously; there is no "Save" for the document |
| Project library | databases contain projects; projects contain timelines, bins, grades, stills |
| Collaboration | multiple colorists/editors open the SAME project from the shared DB; bin locking prevents conflicts |
| Backups | Disk DB can be backed up live (hot backup); project export/import via .drp bundles |
| Archives | .dra (archive) = project + media references for transfer |

**Why this design:** a color session touches thousands of nodes/grades over hours; crash recovery is trivial because state is continuously committed. Editors share bins with colorists in real time — a round-trip that other NLEs do via files/exports.

**Cosmic Nix mapping:** the project already uses SQLite (`projects.db`) — the right instinct, Resolve-grade architecture. The pattern to adopt: **live-save semantics** (every mutation commits through `database.py`), timeline/project records in tables, and project snapshots for undo at the DB level. `projectEngine.ts` should treat the SQLite row as the authoritative document, syncing the in-memory store to it on every mutation (debounced).

---

## 2. The Seven Pages

| Page | Role | Key panels |
|------|------|------------|
| **Media** | ingest, organize, transcode | Media Storage (browser), Media Pool, Clip Attributes, Metadata, Inspector |
| **Cut** | fast-turnaround editing (source-heavy, magnetic-ish) | Media Pool, Viewer, Timeline, Effects Library, Transitions |
| **Edit** | the full NLE timeline | Timeline, Viewer, Inspector, Effects, Toolbox, Titles, Edit Index |
| **Fusion** | node-based compositing/VFX | Nodes editor, Viewer, Inspector, Modifiers, Timeline (spline editor) |
| **Color** | grading | Nodes, Gallery, Wheels, Curves, Qualifier, Tracker, Scopes, Primaries |
| **Fairlight** | audio post | Mixer, Track headers, FairlightFX, Meters, ADR, Edit Index |
| **Deliver** | render/export | Render Settings, Deliver queue, Data Burn-in |

**Page architecture meaning:** each page is a *workspace preset* over shared data (the timeline). Pages are not modes — the timeline exists in all of them; switching pages changes tooling. **This is exactly what Cosmic Nix already does with its workspace themes** (Cosmic node workspace vs Crimson panel workspace) — the tabs are page-switching.

---

## 3. Resolve Studio vs Free (feature split)

| Feature | Free | Studio |
|---------|------|--------|
| Timeline resolution | up to UHD | unlimited |
| Frame rates | standard | all |
| Noise reduction | standard | enhanced (temporal) |
| HDR grading | Rec.709 only | full HDR (HDR10, HLG, Dolby Vision) |
| Dolby Vision | no | yes (CMU + trim) |
| Collaboration | no | yes (multi-user, shared DB) |
| Remote grading | no | yes |
| Neural Engine features (face refinement, magic mask) | limited | full |
| Resolve FX | subset | full |
| Multiple GPUs | 1 | multi-GPU |
| Fairlight | basic | full (buses, Atmos authoring tools) |
| Delivery presets | standard | full (IMF etc.) |

**Implication for Cosmic Nix:** a free-vs-pro feature split is a *licensing concept*, irrelevant for a local personal editor — but the **UHD ceiling and multi-GPU** in Free vs unlimited in Studio tells you where compute matters: color science and delivery, not editing.

---

## 4. The Resolution-Independent Timeline

| Concept | Behavior |
|---------|----------|
| Mixed resolutions | a 4K timeline can hold SD, HD, 4K, vertical-phone clips side by side |
| Conformance | each clip keeps its native resolution; the timeline conforms per-clip (scale to timeline, or "Resize" options: Crop/Fit/Fill/Stretch) |
| Mixed frame rates | clips conform to timeline rate (nearest frame / blend / optical flow / frame repeat) |
| Mixed color spaces | color management transforms each clip from its assigned input space |
| No "sequence settings" headache | there is no per-sequence settings dialog like AE/Premiere; the timeline IS the settings |
| Vertical video | supported natively (9:16, etc.) |

**This is the single biggest workflow simplification in Resolve** — and a lesson for Cosmic Nix: don't replicate Premiere's sequence-preset ceremony. The timeline holds mixed media; per-clip conform rules handle the rest. `timelineStore.ts` should carry per-clip conform (fit mode, frame blend mode) rather than global sequence settings.

---

## 5. Media Pool & Organization

| Concept | Detail |
|---------|--------|
| Media Pool | the bin system (tree) — master clip storage |
| Bins | folders in the tree; drag media in |
| Smart Bins | rule-based auto-populated bins (by resolution, codec, flag, keyword, date...) |
| Power Bins | shared across projects in a database |
| Flags & markers | flag colors + markers with notes/durations |
| Metadata | rich per-clip metadata panel; editable + presets |
| Clip attributes | per-clip: video/audio enable, timecode, camera metadata |
| Scene cut detection | auto-detect cuts in long takes → splits into clips |
| Auto sync audio | waveform-matched A/V sync for dual-system recordings |
| Object-based audio (Resolve 18+) | audio tracks as objects, re-mixable |

**Scene cut detection** is a server-side signal-processing job (frame-difference thresholding) — implementable in Python/OpenCV; nice fit for the AI systems (21–25).

---

## 6. Proxy & Performance

| Concept | Behavior |
|---------|----------|
| Proxy mode | per-clip proxy generation (half/quarter res); toggle proxy on/off; auto-switch when timeline strained |
| Timeline cache | Smart (auto) / User (marked ranges) frame caching for effects |
| Render cache | same engine as Deliver |
| Optimized media | pre-transcode option at ingest |
| GPU decoding | hardware decode for H.264/H.265/ProRes (CUDA/OpenCL/Apple Silicon) |
| Live Save/Render | continuous save + background rendering of cached regions |

**The performance ladder mirrors Mercury's** (see PPro 01 §2): full → proxy → cache → effects reduction. Cosmic Nix's `proxy-cache.ts` is the frontend half; the backend `system15_performance.py` + `system18_gpu_acceleration.py` are the monitoring half. The cache strategy (smart auto-cache of heavy regions) is worth adopting — `rendering/proxy-cache.ts` can become a smart cache.

---

## 7. GPU & Decode Architecture

| Aspect | Detail |
|--------|--------|
| APIs | CUDA (NVIDIA) / OpenCL (AMD+Intel) — selected per project |
| Apple Silicon | native Metal-backed pipeline |
| Decode | hardware decode offloaded where codec allows |
| Effects & grading | GPU-resident node graphs; nodes compile to GPU kernels |
| Neural Engine | ML features (magic mask, face refinement, speed warp) use the GPU |
| Multiple GPUs | Studio only — splits work across cards |
| Requirements | 16GB system RAM minimum recommended; 2GB+ VRAM for GPU; 4K UHD workflows want more |

**RTX 5050 8GB note:** comfortably qualifies for 1080p/4K editing with proxies; 8K or heavy Fusion 3D would strain. The Neural Engine features (magic mask) are the VRAM-heavy tier — they're the equivalent of AE's ML models (see docs/research §5, MLStabilizer shader).

---

## 8. The Two Timeline Models

| Model | Detail |
|-------|--------|
| Object-based (Resolve 18+) | clips as objects on tracks; drag anywhere; non-destructive |
| Traditional | the classic timeline (like Cut/Edit legacy) |

The object timeline is the modern default; the traditional timeline is kept for compatibility. Cosmically: `dnd-timeline.ts` already implements drag-and-drop placement — the object timeline is the model to keep.

---

## 9. Takeaways for Cosmic Nix

1. **SQLite-as-document with live-save semantics** — already started (`projects.db`); formalize the commit-on-mutation pattern.
2. **Pages = workspace presets over one timeline** — the tab system already does this; make every page show the same timeline.
3. **Resolution-independence** — per-clip conform (fit/crop/fill/stretch + frame-rate conform mode) instead of sequence presets. This is simpler *and* more capable than Premiere's model.
4. **Smart bins** — rule-based auto-bins are cheap to implement over clip metadata and a big organizing win.
5. **Scene cut detection + auto A/V sync** — server-side signal processing; AI-systems territory.
6. **Proxy + smart cache + GPU decode ladder** — the performance triad at this hardware tier.
7. **The Fusion page is a node graph — Cosmic Nix's Cosmic workspace already is one.** The pages-are-presets model means the node workspace and panel workspace share the document — which is the project's existing design (see `arch/cosmicSystems.ts`).
