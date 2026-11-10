# PPro 02 — Timeline & Editing Data Model

> How Premiere structures an edit: clips, sequences, multicam, speed, markers, monitors, and Dynamic Link. Sources: Adobe Learn editing guides, Adobe scripting compendium, local install.

---

## 1. Core Entities

```
Project
├── Media (source files)
│   └── Master Clips (ranges of media)
│       └── Subclips (named sub-ranges)
├── Bins (folders)
└── Sequences
    ├── Tracks
    │   └── Clip Instances (master + in/out + effects + motion + speed)
    │       └── [Nested Sequence] / [Multicam angle] / [Adjustment layer]
    └── Sequence markers
```

**The crucial distinction:** media → master clip → clip instance. The *same* media appears once in the project; each timeline placement is an instance with independent effects, speed, motion, and opacity. AE inverts this (layers are per-comp instances of footage). Both are correct; the timeline UI follows Premiere.

---

## 2. Clips & Media

| Concept | Detail |
|---------|--------|
| Media | source file on disk; interpreted (frame rate, alpha, field order, pixel aspect, color profile) |
| Master clip | a media file's default full-range instance; carries name + metadata |
| Clip instance | placement on a track: source in/out, timeline in/out, speed, effects, motion |
| Subclip | a named range carved from a master; shared across sequences; edits to master propagate |
| Relinking | offline clips (moved media) can be re-linked manually or via Link Media (search by name) |
| Consolidate/Remove unused | project hygiene — find unused media |

**Interpretation overrides** per instance (not per media): frame rate, alpha, field order, pixel aspect — so the same MP4 can be conformed differently in two sequences.

**Cosmic Nix mapping:** `mediaEngine.ts` (media registry) + `timelineStore.ts` (instances with in/out/speed/effects) already follow this model. Verify speed/rate-stretch is per-instance, not per-media.

---

## 3. Subclips & Audio-Video Linking

- **Linked A/V:** video+audio from the same file are one clip; break link to edit independently (typical: cut video, keep audio)
- **Subclips:** `Ctrl+U` (Win); a subclip shares the master's media but has its own name + range; useful for selects workflows
- **Link/unlink:** select both → right-click → Link/Unlink; linked selection edits move together

---

## 4. Multicam Sequences

| Step | Detail |
|------|--------|
| Create | select N angles → right-click → Create Multi-Camera Source Sequence |
| Behavior | each angle becomes a camera track; recording via program monitor; camera 1/2/3... switching keys |
| Editing | play multicam sequence, click camera buttons (or number keys) to cut angles live |
| Audio follow | audio follows video by default (angle's audio) or locked audio |
| Flatten | right-click → Multi-camera → Flatten → back to normal sequence |

**Web implementation note:** multicam is an *editing convenience* — a normal sequence whose clips are pre-arranged per angle with a recording workflow. The data model is ordinary; only the UI (camera buttons + recording) is special. Low priority for Cosmic Nix; high wow-factor.

---

## 5. Nested Sequences (Premiere's pre-comp)

| Property | Behavior |
|----------|----------|
| Nesting | drag a sequence into another sequence's timeline → becomes a clip |
| Effects | effects apply to the nested clip as a whole (group effects) |
| Speed | speed ramps apply to the whole nest |
| Render order | nest renders fully, then parent clip effects apply |
| Audio | nested sequence audio flows into parent tracks |
| Opening | double-click opens the nested sequence for editing |
| Dynamic Link (AE) | the AE-linked clip is a *live* nested comp — see §8 |

**Compositor implication:** the render engine must render a nested sequence as an intermediate (its own frame at its own settings) then treat it as a texture. Cosmic Nix's recursive comp composition in `compositor.ts` already does this for pre-comps — same mechanism.

---

## 6. Speed, Duration & Time Remapping

| Feature | Detail |
|---------|--------|
| Clip Speed/Duration dialog | percent speed, duration, reverse, maintain audio pitch |
| Rate Stretch tool | drag clip edge to retime visually |
| Time Remapping | keyframed speed ramps on a clip (like AE's time remap) |
| Frame blending | duplicate/interpolate frames for slow-motion (nearest/duplicate/blend/optical flow) |
| Optical Flow | motion-estimated interpolation for smooth slow-mo (GPU) |
| Interpret Footage speed | per-media speed override |
| Duration vs Speed | setting duration computes speed and vice versa |

**Data model:** speed = duration / sourceDuration; time remap = a mapping function from timeline time → source time (piecewise, keyframable). The compositor samples source frames through this map.

**Cosmic Nix mapping:** `keyframeEngine.ts` should support a time-remap mapping property per clip instance; the compositor samples source textures at remapped times. This is also how AE's Timewarp works — same concept, one engine.

---

## 7. Markers & Monitors

| Marker type | Detail |
|-------------|--------|
| Clip markers | in/out/timeline markers attached to clips (comments, durations, chapter/URL/web-link) |
| Sequence markers | timeline markers with comment, chapter, URL, web link, duration |
| Comment markers | marker subtype for review workflows (the review-era standard) |
| Marker panel | list/search all markers |

**Monitors:**
- **Source monitor** — inspect/trim the source clip (in/out setting, three-point edit prep)
- **Program monitor** — the sequence output (trim, razor, lift, insert)
- Both have: playhead, in/out, safe margins, zoom, quality (Full/1/2/1/4), transmission, overlay, comparison view

**Web mapping:** `PreviewPanel.tsx` (Crimson) + `PreviewNode.tsx` (Cosmic) = program monitor; a source monitor (clip inspection + in/out) is missing — needed for any serious editing workflow. Add a source-monitor panel with in/out + J/K/L.

---

## 8. Dynamic Link to After Effects

| Aspect | Behavior |
|--------|----------|
| Replace With Clip → After Effects Composition | creates a linked AE comp from the clip |
| Linked clip behavior | behaves as a nested sequence clip in the timeline; renders through the running AE instance live |
| Edit back and forth | edits in AE update in Premiere instantly (same process bridge — `dynamiclinkmanager.exe`) |
| Audio | can include/exclude comp audio |
| Cost | AE instance runs alongside — memory + CPU heavy |
| Render | the linked comp renders at Premiere's export time via the bridge |

**Cosmic Nix analog:** single app, so "dynamic link" is just the shared scene graph. But the *pattern* matters: a "comp clip" on the timeline whose content is a full compositor scene (not just a file). Cosmic Nix's node-graph workspace (Cosmic) already implies this: a comp node on the timeline renders through the same compositor — that's the native dynamic link, no bridge needed.

---

## 9. Editing Data Model Summary for Cosmic Nix

| Feature | Cosmic Nix target |
|---------|-------------------|
| Media → master → instance | `mediaEngine.ts` + `timelineStore.ts` (verify) |
| Per-instance effects/motion/speed | property per clip instance |
| Subclips | named ranges (add to media engine) |
| Linked A/V | clip has video+audio components; link flag |
| Nested sequences | recursive composition in compositor (exists) |
| Multicam | editing-layer feature (defer) |
| Time remap | mapping property + compositor sampling (add) |
| Markers (clip + sequence) | marker arrays in stores (check `timelineStore.ts`) |
| Source monitor | new panel: clip inspection + in/out |
| J/K/L | keybindings in `interact-manager.ts` (add) |
| Three/four-point edits | editing ops in `dnd-timeline.ts` (add) |

**Priority:** time remap + source monitor + J/K/L are the highest-value editing features; multicam/flatten are deferrable polish.
