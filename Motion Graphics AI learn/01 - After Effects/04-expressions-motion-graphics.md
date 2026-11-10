# AE 04 — Expressions & Motion Graphics Engineering

> The expression engine as motion-graphics infrastructure: control rigs, recipes, performance, MOGRT templates, data-driven animation. Sources: Adobe HelpX expression reference, project doc `docs/research/AE2026_KNOWLEDGE.md` §3/§4 and `AI learn/08 - Keyframe Animation Engine`, `AI learn/25 - Shape Operators`, `AI learn/30 - Expressions Debugging & Performance`.

---

## 1. Expression Control Effects (the rigging primitives)

These are the six "Expression Controls" effects — invisible effect plugins whose only purpose is to expose controllable parameters that expressions can read:

| Effect | Parameter | Typical use |
|--------|-----------|-------------|
| Angle Control | Angle (degrees) | dial-driven rotation |
| Checkbox Control | Checkbox (0/1) | toggles for conditional logic |
| Color Control | Color (RGBA) | palette-driven theming |
| Layer Control | Layer reference | retargeting rigs to different layers |
| Point Control | Point (x, y) | interactive 2D handles |
| Slider Control | Slider (unitless) | the workhorse — master knobs |

**The rigging pattern:** a Null layer ("Control") carries sliders; dozens of downstream properties read them:
```js
// On a layer's Position:
[thisComp.layer("Control").effect("Slider Control")("Slider"),
 value[1]]
```
Change one slider → the entire rig animates. This is how every professional AE rig (lower thirds, data viz, title systems) is built.

**Web mapping:** a "Control Layer" concept in `layerPropertyStore.ts` — Null layers expose parameter properties; expressions resolve `thisComp.layer("Control").effect("Slider Control")("Slider")` through the same property store. Cosmic Nix should add these six control parameter types to the property type union first — they're trivial (number/boolean/color/vec2/layer-ref) and unlock all expression rigging.

---

## 2. Core Recipes (the motion-graphics engineer's toolkit)

### Looping
```js
loopOut("cycle")        // repeat keyframes forever
loopOut("pingpong")     // play forward-backward
loopOut("continue")     // keep last value's velocity forever
loopOut("offset")       // add last-to-first delta each cycle
loopOutDuration("cycle", 1)  // loop last 1 second
loopIn("cycle")         // same before the first key
```

### Time expressions
```js
value + time * 100            // linear drift: position at 100px/s
Math.sin(time * 2 * Math.PI)  // sine wave at 1 Hz
time * 360 % 360              // rotation: 1 turn/second
time * 2 - 1                  // 0→1 ramp
```

### Wiggle family
```js
wiggle(3, 50)                 // 3/sec, ±50px
wiggle(freq, amp, octaves=1, ampMult=.5)
wiggle(3, 50, 2, .5)          // fBm-style layered wiggle
seedRandom(0, timeless=true)  // reproducible seed
// FPS-limited wiggle for chunky style:
posterizeTime(12); wiggle(5, 20)
```

### Value/time sampling
```js
valueAtTime(t)               // this property, t seconds ago
thisComp.layer("A").position.valueAtTime(time - 0.2)  // delayed follow
thisProperty.valueAtTime(time - 0.5)  // motion trail

// Velocity-based effects (need velocity passed as pre-expression):
v = velocity;  // velocity of this property
v * effect("Slider")("Slider");
```

### Layout & alignment (sourceRectAtTime)
```js
// Auto-size a background to text width:
t = thisComp.layer("Text 1").sourceRectAtTime();
[t.width, value[1]]

// Left-align a row of layers to the widest:
widest = 0;
for (i = 1; i <= thisComp.numLayers; i++) {
  t = thisComp.layer(i).sourceRectAtTime();
  if (t.width > widest) widest = t.width;
}
[value[0], widest]
```
**Caution:** `sourceRectAtTime` walks the layer's render tree — expensive. Cache its result in a variable if used twice.

### Coordinate transforms
```js
// Layer follows 3D comp onto a 2D surface:
fromCompToSurface(thisComp.layer("Null 3D").toComp([0,0,0]))

// 2D layer position from world coords:
fromWorld(thisComp.layer("3D Null").toWorld([0,0,0]))

// Point to a target in 2D:
lookAt(position, thisComp.layer("Target").position)
```

### Conditional logic
```js
// Checkbox-driven mode switch:
ctrl = thisComp.layer("Control").effect("Checkbox Control")("Checkbox");
ctrl == 1 ? value * 2 : value;

// Range-based visibility (hide when slider out of range):
s = effect("Slider Control")("Slider");
linear(s, 10, 20, 0, 100)   // fade in over slider 10→20
```

### Random with structure
```js
// Per-layer deterministic randomness:
seedRandom(index, timeless = true);
random(0, 100)

// Grid layout with random offsets:
i = index;
x = ((i - 1) % 5) * 200;
y = Math.floor((i - 1) / 5) * 200;
[x + random(-10, 10), y + random(-10, 10)]

// Typewriter-ish step:
Math.floor(time * 10) % 26  // char index 0–25 at 10/sec
```

---

## 3. Expression Performance Rules (verified in docs/research §30)

1. **One `valueAtTime` per expression** — each walks the source property's keyframe tree; two lookups double the cost.
2. **No `sampleImage()` in expressions** — it decodes a frame; only for deliberate texture reads, then cache.
3. **`posterizeTime()` before randomness** — `posterizeTime(24); random(100)` is stable per frame and cheap.
4. **Prefer `linear` over hand-written lerps** — AE's is optimized.
5. **Expression controls over pickwhips** — control layers decouple rigs from the scene graph, letting layers move without breaking references.
6. **`thisComp.layer(...)` lookups are by name** — renaming a layer silently breaks expressions. Use index where stable, or keep names locked (project convention).
7. **Avoid expressions on Audio Levels / Time Remap where possible** — these re-evaluate at audio/frame resolution.
8. **Group related rigs under pre-comps** — expression evaluation scope is per-comp; a 200-layer comp with per-layer expressions is slower than 10 nested comps of 20.

---

## 4. Essential Graphics & MOGRT Templates

**Essential Graphics (EG)** = the template system:
1. Author comps with expressions + control layers
2. In the EG panel, **expose** chosen properties as template controls
3. Export as `.mogrt` (Motion Graphics Template) — usable in Premiere Pro
4. Premiere users adjust exposed controls in the Essential Graphics panel; expressions recompute

**MOGRT internals:** a `.mogrt` is a zip-like container holding the comp definition + exposed-control metadata + fonts. Premiere renders it through a lightweight embedded AE runtime.

**Why it matters for Cosmic Nix:**
- A "template" concept = comp + exposed-control manifest. Cosmic Nix could define `.cngt` (Cosmic Nix Graphics Template) = JSON: comp tree + control schema + expression source.
- The exposed-control manifest is the **AI integration surface**: an AI agent generating titles writes a control payload, not raw keyframes. Deterministic, re-editable, auditable.
- EG properties propagate to Premiere via Dynamic Link — the web analog is exporting a control JSON that the backend renders (FFmpeg filter graph or aerender).

**Implementation path in Cosmic Nix:** `system20_project_templates.py` exists — the template layer should define: (a) control schema (which slider drives what), (b) expression bundle, (c) data-binding interface (CSV/JSON → control values → rendered output). This is the "data-driven motion graphics" feature no web editor has done well yet.

---

## 5. Data-Driven Animation with JSON (the pattern to build)

The professional workflow:
```json
{
  "title": "Q3 Revenue",
  "subtitle": "North Region",
  "value": 4.2,
  "color": "#7c3aed",
  "items": [
    {"label": "Jan", "value": 3.1},
    {"label": "Feb", "value": 3.8},
    {"label": "Mar", "value": 4.2}
  ]
}
```
```js
// Data arrives via a Slider/Point/Color control array or JSON.parse in an expression:
d = JSON.parse(thisComp.layer("Data").effect("Slider Control")("Slider"));
// or a text layer holding JSON:
d = JSON.parse(thisComp.layer("Data JSON").text.sourceText.value);
```
Then: `value = d.value; color = d.color;` drive position arrays from `d.items[i].value`.

**Web-native advantage:** in Cosmic Nix the data can live in `projectEngine.ts` directly (no text-layer JSON hack) — the project model carries a `data` payload; control layers read from it; expressions access `thisComp.data.value`. Cleaner than AE because the document model is ours.

**AI angle (systems 21–25):** the knowledge graph (21), pattern recognition (22), and suggestion engine (24) can *generate* the data payloads and control values — the AI writes JSON, the rig renders. The expression engine stays deterministic; AI never writes raw animation.

---

## 6. Web Implementation Spec for Cosmic Nix's Expression Engine

| Requirement | Design |
|-------------|--------|
| Evaluation model | Per-frame, per-property; float time; `Function` constructor with whitelisted globals |
| Sandbox | No `require`, no `process`, no `fetch` — frozen pure functions only; run in try/catch with last-good-value fallback |
| API surface | Start with: `time`, `value`, `thisComp`, `thisLayer`, `thisProperty`, `wiggle`, `random`, `linear`, `ease`, `clamp`, `loopOut`, `seedRandom`, `Math.*`, layer lookups, control effects, `sourceRectAtTime` (lazy) |
| Controls | Six control parameter types on Null layers, resolved through property store |
| Error UX | expression errors show inline in EffectControls panel (like AE's orange warning) with last-good value retained |
| Performance | cache per-frame evaluation; expressions on same property share frame context; debounce preview re-eval to frame rate |

**Integration with `keyframeEngine.ts`:** expressions replace/augment keyframe output at evaluation time. The keyframe engine produces base values; the expression layer wraps them (AE semantics: `value` inside an expression = the keyframed value at that time).

**First milestone:** `wiggle`, `time`, `value`, `linear`, control-layer sliders — these four unlock 80% of motion-graphics rigs.
