# Resolve 02 — Fusion Page & Node Compositing

> The node-based compositing paradigm, the Merge node semantics, and the key node catalog. Sources: Blackmagic Fusion manual (documents.blackmagicdesign.com), Fusion training materials, community node references.

---

## 1. Node vs Layer — the Paradigm Tradeoff

| | AE (layer stack) | Fusion (node graph) |
|---|---|---|
| Mental model | ordered stack; top wins | directed graph; any topology |
| Adding an effect | append to layer's effect chain | insert node into chain, connect |
| Reordering | drag layer up/down | rewire edges — or keep both branches and merge |
| Branching | pre-comps required | free branching: one source feeds many ops |
| A/B comparison | duplicate layer | branch + merge, toggle either side |
| Selective processing | adjustment layers, track mattes | route any node's output anywhere |
| Rendering order | implicit (stack order) | explicit (graph topology) |
| Editing experience | fast for simple, explodes at complexity | steeper learning, scales to complex comps |
| Text expressions | expression language | expressions per parameter (Lua/Python-able) |

**When nodes win:** complex VFX (multiple inputs, matte chains, 3D, particles), non-linear pipelines, reusable subgraphs (macros).
**When layers win:** quick motion graphics, template rigs, anything with lots of simple stacked effects.

**Cosmic Nix implication:** the project ALREADY has both UIs — Cosmic (node graph: `NodeGraphCanvas.tsx`, `CompNode.tsx`, `LumetriNode.tsx`, `TransformNode.tsx`, `MediaNode.tsx`, `PreviewNode.tsx`) and Crimson (panel/layer style). The research says: **keep both, but make the node graph the execution model** — a layer stack is just a linear subgraph. The compositor can execute either representation by compiling to the same node graph. That's the Resolve insight: one graph engine, multiple UI affordances.

---

## 2. Node Categories (the toolbox)

| Category | Nodes (key members) |
|----------|---------------------|
| **Color** | Brightness/Contrast, Color Corrector (4-point: Lift/Gain/Gamma/Offset), Color Curves, Hue Curves, Saturation, Temperature, Color Matrix, Color Space Transform, Gamut, LUT, Tone Adjust |
| **Blur** | Blur (box/gaussian/motion/vector), Directional Blur, Defocus (DOF), Glow, Soft Glow, Vector Motion Blur, Rank/Delta effects |
| **Transform** | Transform (2D: center/pivot/size/angle/shear), DVE (perspective corner-pin), Corner Positioner, Crop, Letterbox, Scale, Rotate, Mirror, Resize |
| **Warp** | Displace, Lens Distort, Vortex, Vector Displace, Grid Warp, Directional Warp, Bend, Spherize |
| **Time** | Time Speed, Time Stretch, Optical Flow retiming, Echo, Trails, Frame Hold, Temporal Smooth, Remove Flicker |
| **Filter** | Sharpen, Soft Clip, Film Grain, Dust & Scratches, Denoise, Median, Edge Detect |
| **3D** | Scene3D/Renderer3D, Camera3D, Merge3D, Shape3D, Text3D, ImagePlane3D, Transform3D, World Position, Depth Blur |
| **Particles** | pRender, pCustom, pEmitter, pImageEmitter, pSpawn, pBounce, pTurbulence, pVortex, pFollow, pDirectionalForce, pFlock, pKill, pMerge |
| **Masking** | Rectangle/Ellipse/Polygon masks, B-Spline, Bitmap mask, Mask Paint, Roto (Planar Transform, Planar Tracker) |
| **Tracking** | Tracker (point), Planar Tracker, Planar Transform, Smooth Motion, Stabilizer, Corner Positioner (from track) |
| **Keying** | Delta Keyer, Lumakeyer, Chroma Keyer, Primatte, Cleanup, Matte Control, Light Wrap, Erode/Dilate, Blur matte |
| **Tools** | Background (solid), Text+ (rich text), Paint, Bitmap, Loader/Saver, Channel Boolean, Copy Aux, Dissolve, Time Stretcher, Custom Tool |
| **VR** | Pano Map, Lat Long patches, VR blur |
| **Deep** | Deep compositing nodes (Studio) |
| **Meta/Templates** | Macros, Groups (subgraph), Templates |

---

## 3. The Merge Node — the Compositing Core

The Merge node combines two (or more) inputs. Full semantics:

| Control | Options / meaning |
|---------|-------------------|
| **Apply Mode** | how foreground blends over background: Normal (standard over), Add (additive), Multiply, Screen, Overlay, Soft Light, Hard Light, Difference, Exclusion, Color Dodge/Burn, Darken/Lighten, Hue/Saturation/Color/Luminosity (HSL modes), Subtract (Subtractive), Dissolve |
| **Alpha Gain** | scales foreground alpha (0 = background shows through fully) |
| **Subtractive/Additive** | legacy toggle — subtractive = classic alpha division behavior; additive = pre-divided alpha |
| **Z-Buffer** | Z-depth merge mode: use Z values for depth sorting instead of input order (Near/Far/Plus/Subtract) |
| **Blend slider** | global opacity of the merge |
| **Pre-Divide/Post-Multiply** | alpha handling toggles (the straight/premultiplied discipline) |

**Why the Merge node is the design centerpiece:** in AE the compositor's blend equation is fixed (normal over). In Fusion, *every* combine point is a Merge with selectable math — an entire graph is merges and transforms. The compositor's blend stage (`compositor.ts`) should expose: blend mode (16+ modes), alpha gain, Z-sort option. That's the whole compositing vocabulary.

**Web mapping:** `compositor.ts` composite stage gets a blend-mode enum + alpha-gain + optional Z-sort. The 16 blend modes are one-line GLSL switches — trivial to implement, and the exact set matters (AE and Resolve have slightly different mode lists; match Resolve's since it's a superset).

---

## 4. Key Nodes in Depth

### Background
Solid color/checker/color gradient fill; the standard "floor" for composites. Cosmic Nix: solid fill effect (AE's `SolidFillKernel` equivalent).

### Text+ (Text Plus)
The professional text node: per-character styling, on-character animation, followers/lead-in animation, custom modifiers (wave, scramble, type-on, character offset), text-on-path, shading/layouts. This is the motion-graphics text engine — the AE Text animator equivalent. Implementation: a text layout engine (glyph runs) + per-glyph transform + modifier stack.

### Paint
Vector paint with strokes, soft brush, cloning, clone modifiers, history; integrates with masks. AE's equivalent: Paint effect + Brush tool.

### Mask nodes (Rectangle/Ellipse/Polygon/B-Spline)
Per-node masks with: softness, border width, invert, chained boolean modes (replace/intersect/subtract/add), animated points, motion blur on masks. The mask stack per node (multiple masks, boolean-chained) is the model — every node can carry masks.

### Planar Tracker
Tracks a planar surface (not a point) across frames → produces a Planar Transform node → corner-pin anything to the surface. The tracking workhorse for screen replacements/signage. Implementation: server-side optical flow + homography solving (OpenCV `findHomography`); frontend applies the corner-pin (DVE) transform.

### Delta Keyer / Lumakeyer / Primatte
- **Delta Keyer**: the modern keyer — difference matte with cleanup, edge replacement, foreground/background refinement, soft clip
- **Lumakeyer**: luma-based keying (white/black screen)
- **Primatte**: licensed chroma keyer (the Foundry algorithm)
- **Chroma Keyer**: basic

AE analog: Keylight. Web implementation: chroma keying in GLSL (distance-to-key-color in YCbCr + despill) is well-trodden; the advanced refinement (edge softness, matte cleanup) is the quality tier.

### Color Corrector (4-point)
The primary grade node: Lift (shadows), Gamma (midtones), Gain (highlights), Offset (black point), per-channel; plus Saturation, Temperature, Contrast. **This IS the Resolve Color page's primary correction in node form** (see `03-color-page-and-color-science.md`).

### Hue Curves / Curves
- **Curves**: master + per-channel spline curves (RGB)
- **Hue Curves**: hue vs hue/sat/lum — the "creative color" curve family
- **Saturation Curves**: sat vs sat, lum vs sat

Implementation: spline evaluation (cubic bezier through control points) → LUT texture → GLSL lookup. Same engine serves Lumetri's curves (PPro 03) and the node curves.

### Color Space Transform
Converts between color spaces/gammas with per-channel matrices + transfer function. The node-level color management primitive (vs timeline-level RCM — see Color page doc). Implementation: matrix multiply + transfer function in GLSL (the ACEOptRGBtoRGB pattern from the AE shader catalog).

### Transform / DVE / Corner Positioner
- **Transform**: 2D center/size/angle/shear (the AE Transform effect equivalent)
- **DVE**: perspective 4-corner transform
- **Corner Positioner**: place a rectangular overlay onto a tracked quad (screen replacement workflow)

### Vector Motion Blur / Time Speed / Optical Flow
- **Vector Motion Blur**: per-pixel blur along a motion-vector field
- **Time Speed / Time Stretch**: retiming (constant + ramped)
- **Optical Flow retiming**: motion-estimated frame interpolation (the slow-mo feature) — AE's Pixel Motion Blur / Resolve's Optical Flow

Implementation: optical flow is server-side (OpenCV Farneback/DISFlow) producing vector fields; frontend warps along the field. Same engine serves time remap + vector blur.

### Glow / Soft Glow
Bloom: threshold → blur (separable) → blend (screen/add). The AE `fxBloomH`/`fxBloomV` separable pattern. Threshold + radius + blend mode parameters.

### Film Grain / Lens Flare / Sparkles
- **Film Grain**: procedural noise (the fractal noise family — 19 AE kernels are the reference)
- **Lens Flare**: procedural flare (elements + glow + streak)
- **Sparkles**: glint detection + amplification

### Particles (pCustom/pRender/pEmitter/pImageEmitter/pTurbulence/...)
The particle system: region emitters + image emitters + forces (turbulence/vortex/directional) + collision + styling (pCustom: color/size/blend per particle). The AE Particle Playground / CC Particle World equivalent. Implementation: GPU-instanced quads + a compute-ish update pass (transform feedback or ping-pong textures), driven by a particle state texture. Advanced but well-mapped to WebGL2.

### Custom Tool & Expressions
Any node can host **expressions** on its parameters (Fusion expression language, extendable via Lua/Python in custom tools). Expressions reference other nodes' parameters — the node-graph linking idiom:
```lua
-- In a Transform node's Center expression:
B1.Center  -- another node's output
```
**Cosmic Nix mapping:** the expression engine (AE 04) works identically here — expressions evaluate per-frame against the node graph state. One engine serves both layer and node UI.

### Macros & Groups
- **Group**: collapse nodes into a subgraph (Fusion's pre-comp)
- **Macro**: saved, reusable subgraph with exposed controls (the template system!)
- **Templates**: saved nodes/macros

**Macros = the MOGRT/template pattern** — a saved subgraph with a control schema. `system20_project_templates.py` implements exactly this: comp subgraph + exposed parameters + data binding.

---

## 5. Fusion's Expression & Scripting Model

| Layer | Capability |
|-------|------------|
| Per-parameter expressions | math functions, node references, time (`t`, frame `n`), conditionals |
| Custom Tools | write a node in Python/Lua inside Fusion |
| Lua/Python scripts | workspace-level automation (Resolve API — see `05-scripting-and-integration-playbook.md`) |
| Expression functions | noise, sin/cos, random, vector math, string ops |

**Key reference idiom:** `p1.Size` etc. — every published parameter is addressable by `NodeName.ParamName`. Expression evaluation is per-frame, cached per parameter.

---

## 6. Node Execution Model for the Web

The Fusion execution model maps cleanly to the WebGL compositor:

```
JSON node graph (from NodeGraphCanvas.tsx)
    → topological sort (deterministic)
    → per-frame pass list: [texture in → shader op → texture out]
    → GPU-resident where possible (ping-pong FBOs)
    → output: final composite texture
```

**Design rules:**
1. **Graph → pass list** compiled once per topology change; re-ordered only when edges change (not per frame)
2. **Texture pooling** — the 8GB VRAM budget forces reuse; a free-list allocator of framebuffers
3. **Pass fusion** — chains of simple nodes (blur H + blur V) can merge into one shader where the compiler is smart; start without fusion
4. **Masks per node** — mask evaluation prepends a mask texture to each node's inputs
5. **Macro expansion** — a macro node expands to its internal graph at compile time
6. **The layer stack is a subgraph** — Crimson's layer panel compiles to the same node graph; the two UIs are views over one document

**Priority for Cosmic Nix:** the execution engine (graph → pass list) is the critical path — it turns the existing `NodeGraphCanvas.tsx` UI from a mockup into a real compositor. Everything else (node catalog breadth) fills in on top of a working engine.
