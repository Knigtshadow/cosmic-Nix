# 02 — Cross-App Comparison: What to Borrow from Each

> AE vs Premiere vs Resolve, paradigm by paradigm, and the verdict for Cosmic Nix. This is the decision document behind `03-cosmic-nix-architecture-plan.md`.

---

## 1. The Three Philosophies

| | After Effects | Premiere Pro | DaVinci Resolve |
|---|---|---|---|
| **Core model** | Layer stack compositor | Track-based NLE | Database + pages + node graphs |
| **Best at** | animation, motion graphics, VFX, expressions | editing, multi-track delivery, round-trips | grading, compositing, audio post |
| **Document** | .aep binary (closed) | .prproj gzip XML (open) | PostgreSQL database (live-save) |
| **Effects** | 383 plugins, 272 GPU shader libs | ~250 GPU effects | node graph, Resolve FX + OFX |
| **Animation** | expressions (JS) + keyframes | keyframes + time remap | keyframes + node expressions |
| **Color** | Lumetri-style, ACE pipeline | Lumetri (SpeedGrade-derived) | ACES-native, full color science |
| **Scripting** | ExtendScript/UXP | ExtendScript/CEP/UXP | Python/Lua API |
| **Render** | Render Queue + aerender | AME queue + NVENC | Deliver queue + smart cache |
| **Weakness** | no real editing; binary format | no compositing; project format closed-ish | heavier learning curve; DB dependency |

---

## 2. Paradigm-by-Paradigm Verdicts

### Timeline / editing model → **Premiere wins**
- Track + clip-instance semantics (effects per instance, not per media) — the correct NLE data model
- J/K/L, ripple/roll/slip/slide, three/four-point edits — professional muscle memory
- Source monitor with in/out — required for any real editing
- **Cosmic Nix already follows this** (`timelineStore.ts`, `Timeline.tsx`, `dnd-timeline.ts`) — complete the verb set

### Compositing / animation model → **After Effects wins**
- Layer stack with pre-comp nesting — simple, familiar, scales to motion graphics
- Expressions — the animation programming model (see `01/03`, `01/04`)
- Effects catalog depth — 383 plugins as the target checklist
- **Adopt:** expression engine, expression controls, layer-stack compositor (exists), shader catalog priority

### Effects execution → **Resolve's node model wins at scale**
- AE's layer+effect chain becomes painful at complexity; Fusion's graph scales (branching, merges, macros)
- Merge node with 16+ blend modes + alpha gain + Z-sort = the complete compositing vocabulary
- **Adopt:** node graph as the *execution model*; the layer stack is a linear subgraph (both UIs compile to the same graph). Cosmic Nix's Cosmic workspace is already node-shaped — build the execution engine behind it (`03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` §6)

### Color science → **Resolve wins decisively**
- ACES pipeline (ACES2065-1 working space, IDT/LMT/RRT/ODT), color science options, HDR PQ/HLG, Dolby Vision
- Scopes as first-class tools
- **Adopt:** ACES via 3D LUTs + log shaders (offline .cube files), scopes in WebGL (cheapest win in the KB), wheels+curves parameter model

### Audio → **Resolve Fairlight's architecture + Web Audio's DSP**
- Bus-based routing (FlexBus), clip-level automation, loudness compliance
- **Adopt:** bus model in `timelineStore.ts` + Web Audio API nodes for DSP (the browser's audio graph is the FairlightFX tier for free) + FFmpeg loudnorm

### Render / delivery → **Premiere's AME queue + Resolve's smart cache**
- AME: queue, presets, watch folders, hardware encode
- Resolve: smart background caching of heavy regions
- **Adopt:** FFmpeg worker pool with job IDs + presets + NVENC + smart idle-time pre-rendering

### Project persistence → **Resolve's database model**
- Live-save, continuous commit, trivial recovery, multi-page over one document
- **Adopt:** SQLite as document with commit-on-mutation (already `projects.db` — formalize it)

### Interchange → **Premiere's open XML**
- .prproj = gzip XML = machine-generatable both directions
- **Adopt:** .prproj import/export + EDL read/write (trivial) — instant professional interop

---

## 3. Feature-Level Checklist (what "done" looks like per domain)

| Domain | Must-have (P0/P1) | Nice-to-have (P2/P3) |
|--------|-------------------|----------------------|
| Editing | tracks, clips, J/K/L, trim (ripple/roll/slip/slide), source monitor, proxies | multicam, four-point edits |
| Animation | keyframes (float time, bezier ease), expression engine v1, control layers | full expression API, loopOut, valueAtTime |
| Effects | shader library: gaussian/box blur, curves/levels LUT, hue/sat, glow, noise, vignette, transform, corner pin | full catalog parity, custom GLSL nodes |
| Compositing | premultiply discipline, blend modes (16+), alpha gain, track mattes, adjustment layers | Z-sort, node-graph execution engine |
| Color | ACES LUT pipeline, wheels/curves, hue curves, vignette | qualifiers, tracked windows, HDR |
| Scopes | waveform, parade, vectorscope, histogram | CIE chromaticity |
| Audio | track mixer, clip keyframes, Web Audio graph, loudnorm | ADR, spectral restoration |
| Delivery | MP4 H.264/H.265 NVENC, WebM, ProRes 422, PNG seq, presets | smart rendering, IMF, captions burn-in |
| Persistence | SQLite live-save, undo/redo, project JSON | .prproj/.aepx interchange |
| Performance | proxy ladder, GPU budget, frame cache | smart background cache |
| AI | (systems 21–25 exist) | auto-tagging, scene detection, captions, suggestion engine wiring |

---

## 4. The Anti-Patterns to Avoid

1. **AE's layer stack as the only compositing model** — fine until complexity; keep the node graph as the execution layer underneath
2. **Premiere's sequence-preset ceremony** — Resolve's per-clip conform is simpler and more capable; adopt it
3. **Resolve's database dependency at the UI level** — keep SQLite as persistence, not as the live UI data source (Zustand stores stay the live model; DB = durable projection)
4. **Shipping without scopes** — every pro color workflow needs them; they're cheap; not shipping them signals "toy"
5. **Browser-only rendering for finals** — preview in WebGL, deliver in FFmpeg; WebCodecs only for quick shares
6. **Missing the proxy ladder** — on 16GB/8GB-VRAM hardware, no-ladder editors stutter into unusability
7. **Premultiply confusion** — the #1 compositor artifact source; enforce the contract (premultiplied internal, straight at delivery)
