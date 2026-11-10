# AE 03 — Scripting & Automation

> The ExtendScript DOM, the property hierarchy, the complete expression language reference, and UXP vs legacy. Sources: Adobe HelpX expression language reference (https://helpx.adobe.com/after-effects/desktop/work-with-expressions/expression-language-reference/expression-language-reference.html), Adobe developer UXP docs (https://developer.adobe.com/after-effects/uxp/), project doc `docs/research/AE2026_KNOWLEDGE.md` §3.

---

## 1. Two Scripting Generations

| Aspect | ExtendScript (legacy) | UXP (modern) |
|---|---|---|
| Language | JavaScript (ES3-ish, Adobe JS engine) | JavaScript (modern ES2020+) |
| Files | `.jsx` / `.jsxbin` | UXP plugin manifests |
| Engine | `aelib.dll`, ESTK legacy | UXP runtime (shared with Photoshop/InDesign) |
| Status | fully supported, dominant in the wild | official path since 2021, expanding |
| Reach | project/comp/layer/property manipulation, rendering, UI | same DOM + richer UI (React-based panels) + modern APIs |
| Extras | `$.evalFile()`, `eval()` of string code | manifest-based permissions, HTML/CSS/React UI |

**Both exist in 2026.** ExtendScript remains the largest ecosystem (thousands of aescripts.com tools). UXP is the future and is what new extensions should target. **For Cosmic Nix's scripting layer: implement a modern-JS sandbox with an AE-compatible DOM API** — accept ExtendScript-style code, evaluate in a sandboxed `Function` constructor, expose `app.project` etc. Compatibility with the huge existing .jsx ecosystem is the value.

---

## 2. The JS DOM API — Object Model

### Root
```js
app                    // Application object
app.project            // Project (current)
app.version            // AE version string
app.exitAfterLaunchAndEval  // CLI one-shot mode
app.beginUndoGroup("name") / app.endUndoGroup()
app.beginSuppressDialogs()
```

### Project
```js
project.numItems               // total items (footage, comps, folders)
project.item(index)            // 1-based
project.items                  // array-like
project.activeItem             // current comp
project.selection             // selected items
project.importFile(new ImportOptions(File(path)))
project.importPlaceholder()
project.save(file) / project.saveWithData()
project.consolidateFootage()
project.reduceProject()
project.renderQueue           // RenderQueue object
project.newFolder(name)
project.timeDisplayType       // timecode vs frames
```

### CompItem (composition)
```js
comp.name / comp.width / comp.height
comp.duration                 // seconds
comp.frameDuration            // seconds per frame
comp.frameRate                // fps
comp.displayStartTime         // time of first frame
comp.bgColor
comp.numLayers
comp.layer(index)             // 1-based, bottom = 1
comp.layers.add*(...)         // footage, null, solid, text, shape, camera, light, adjustment
comp.markerProperty
comp.duplicate() / comp.delete()
comp.openInViewer()
comp.render                 // RenderQueueItem if queued
```

### AVLayer (footage/still layer) — inherits from Layer
```js
layer.name / layer.index
layer.enabled / layer.solo / layer.shy / layer.locked / layer.locked
layer.startTime / layer.inPoint / layer.outPoint / layer.stretch
layer.source                  // FootageItem
layer.parent                 // parent layer
layer.timeRemapEnabled
layer.effects               // PropertyGroup of effects
layer.marker               // MarkerProperty
layer.motionBlur / layer.adjustmentLayer / layer.guideLayer
layer.threeDLayer / layer.collapseTransformation
layer.quality               // 1=wireframe 2=draft 3=best
layer.samplingQuality
layer.blendingMode          // BlendingMode.NORMAL etc.
layer.preserveTransparency / layer.trackMatteType
layer.autoOrient
// 3D only:
layer.orientation / layer.xRotation / layer.yRotation / layer.zRotation
layer.lightType / layer.castsShadows / layer.materialOptions...
```

### Property & PropertyGroup — the heart of the API
```js
propertyGroup.numProperties
propertyGroup.property(index)     // 1-based
propertyGroup.property("Opacity") // by matchName!
propertyGroup.canAddExpression / canSetExpression
propertyGroup.canVaryOverTime
property.isTimeVarying
property.value                  // read current
property.setValue(x)
property.valueAtTime(t, preExpression)
property.keyValue(i) / property.setValueAtKey(i, v)
property.addKey(t) / property.removeKey(i)
property.nearestKeyIndex(t)
property.selected
property.expression            // get/set expression string
property.expressionEnabled
property.numKeys / property.setValueAtTime
```

**MatchName vs Name:** always script by `matchName` (language-independent): `"ADBE Transform Group"`, `"ADBE Opacity"`, `"ADBE Effect Parade"`, `"ADBE Anchor Point"`. Names are localized; matchNames are stable.

### Keyframe
```js
key.time / key.value
key.interpolationType          // KeyframeInterpolationType.LINEAR / BEZIER / HOLD
key.temporalEase               // [easeIn, easeOut] KeyframeEase objects
key.spatialEase                // spatial tangent types
key.temporalContinuous / key.spatialContinuous
key.roving
```

### Standard hierarchy (transform group — every layer)
```
"ADBE Transform Group"
├── "ADBE Anchor Point"      (position 3D on 3D layers)
├── "ADBE Position"          [x, y] or [x, y, z]
├── "ADBE Position_0"  "ADBE Position_1"  "ADBE Position_2"  (split dims)
├── "ADBE Scale"             [x, y, z]
├── "ADBE Rotate Z" / "ADBE Rotate X" / "ADBE Rotate Y" (3D)
├── "ADBE Opacity"
└── (3D) "ADBE Orientation"
```
Plus per-type: Masks, Effects ("ADBE Effect Parade"), Time Remap, Audio Levels, Material Options, Layer Styles, Contents (shape), Text/Document (text).

### File & Folder
```js
new File(path) — fs.openForReading / fs.exists / fs.remove / fs.copy / fs.rename
$.fileName / $.line / evalFile() / eval()
```

### RenderQueue (scripted rendering)
```js
project.renderQueue.numItems
rq.item(i) / rq.items.add(comp)
rqItem.comp / rqItem.outputModule(1)
rqItem.render              // .render() kicks off render synchronously
rqItem.status             // RenderQueueItemStatus.UNQUEUED/QUEUED/RENDERING/DONE/ERR_STOPPED
rqItem.numOutputModules
om.file                  // OutputModule file path
om.applyTemplate("Lossless")
om.file = new File("...")
```

---

## 3. The Expression Language — Complete Function Reference

Expressions evaluate per-frame in a JS-like dialect (no statements, no loops-as-code except in limited cases; functions/conditionals allowed since 2020).

### Global
| Function | Meaning |
|----------|---------|
| `thisComp` | comp the expression lives in |
| `thisLayer` | layer the expression lives in |
| `thisProperty` | property the expression lives on |
| `time` | current comp time (seconds) |
| `value` | current property value at time |
| `posterizeTime(fps)` | freeze to fps |
| `comp(name)` | other comp by name |
| `footage(name)` | footage item by name |
| `linear(t, tMin, tMax, value1, value2)` | linear remap |
| `ease(t, tMin, tMax, value1, value2)` | eased remap |
| `easeIn/Out(t, v1, v2)` | half-ease |
| `clamp(v, min, max)` | constrain |
| `degreesToRadians` / `radiansToDegrees` | conversion |
| `seedRandom(seed, timeless)` | seed wiggle/random |

### Vector Math
`add`, `sub`, `mul`, `div` (scalar × array), `length`, `length(p1, p2)`, `lookAt(from, to)`, `cross(v1, v2)`, `dot(v1, v2)`, `normalize`

### Random Numbers
`random()` (0–1), `random(maxVal)`, `random(min, max)`, `gaussRandom()`, `random(arrayDimensions)`, `noise(valueOrPos)` (1D–3D Perlin noise), `seedRandom`, `wiggle(freq, amp, octaves, ampMult, t)`, `smoothNoise`

### Interpolation
`linear`, `linearVelocity`, `ease`, `easeIn`, `easeOut`, `easeInOut`(ease variant), `easeVelocity` — all with `t, tMin, tMax, v1, v2` args; velocity variants accept velocity input

### Color Conversion
`rgbToHsl(rgbaArray, minColor, maxColor)`, `hslToRgb(hue, sat, lum, minColor, maxColor)`

### Other Math
`Math.abs/ceil/exp/floor/log/max/min/round/sign/sqrt/sin/cos/tan/asin/acos/atan/atan2/pow/random`, `%` operator

### Comp
`comp(name).layer(i)`, `width`, `height`, `duration`, `frameDuration`, `numLayers`, `activeCamera`, `displayStartTime`, `bgColor`, `shutterAngle`, `shutterPhase`, `motionBlur`, `draft3d`, `proxyLabel`

### Footage
`footage(name).width`, `.height`, `.duration`, `.frameDuration`, `.pixelAspect`, `.name`, `timeToFrames`, `framesToTime`, `timeToTimecode`, `timecodeToTime`

### Layer Sub-Object
`source`, `effect(name)`, `effect(name).param(name)`, `mask(name)`, `mask(name).maskPath`, `mask(name).maskOpacity`, `mask(name).maskFeather`

### Layer General
`sourceRectAtTime(t, extents)`, `sourceTimeAtTime`, `index`, `inPoint`, `outPoint`, `startTime`, `hasVideo`, `hasAudio`, `audioActive`, `active`, `enabled`, `solo`, `videoActive`, `sampleImage(point, radius, postEffect, t)`, `time`, `hasParent`, `parent`, `width`, `height`, `anchorPoint`, `position`, `scale`, `rotation`, `opacity`, `audioLevels`, `marker`, `name`, `id`

### Layer Properties
`anchorPoint`, `position`, `scale`, `rotation`, `opacity`, `pointOfInterest`, `audioLevels`, `timeRemap`, `maskOpacity`, `maskFeather`, `materialOption.*`

### Layer 3D
`orientation`, `rotationX/Y/Z`, `lightType`, `lightOption.*`, `castsShadows`, `materialOption.ambient/diffuse/specular/shininess/metal/reflectionIntensity/...,` `depth`, `hasVideo`

### Layer Space Transforms
`toComp(point)`, `fromComp(point)`, `toWorld(point)`, `fromWorld(point)`, `toCompVec(vec)`, `fromCompVec(vec)`, `toWorldVec`, `fromWorldVec`, `fromCompToSurface(point)` (layer→surface coords)

### Camera
`pointOfInterest`, `zoom`, `depthOfField`, `focusDistance`, `aperture`, `blurLevel`, `irisShape/Rotation/Roundness/AspectRatio/CatEyeBladeAmounts`, `specularHighlights`, `highlightGain/Threshold/Saturation`

### Light
`intensity`, `color`, `coneAngle`, `coneFeather`, `castsShadows`, `shadowDarkness`, `shadowDiffusion`

### Effect
`effect(name)("paramName")`, `active`, `enabled`, `param.value` (for checkbox/color/slider/angle/point/layer params)

### Mask Property
`maskPath`, `maskOpacity`, `maskFeather`, `maskExpansion`

### Path Property (shape)
`points()`, `inTangents()`, `outTangents()`, `isClosed()`, `pointOnPath()`, `tangentOnPath()`, `createPath()`, `normalOnPath()`, `velocityAtTime()` (shape velocity at t), `getRotationAtTime()`

### Key
`key(n)` → Key object: `.time`, `.value`, `.index`, `nearestKey(t)` → `key.valueAtTime`

### MarkerKey / Marker
`marker.key(n)`, `marker.nearestKey(t)`, `.time`, `.duration`, `.keyValue`, `.comment`, `.chapter`, `.url`, `.frameTarget`, `.label`, `.copiedToComp`, `.cuePointName`, `.parameters`, `.protectedRegion`

### User Variables
`thisComp.layer("Ctrl").effect("Slider Control")("Slider")` — the linking idiom

---

## 4. Classic Motion-Graphics Recipes (from docs/research §4 and the expression reference)

```js
// Ping-pong loop
loopOut("pingpong");

// Cycle loop with offset
loopOut("cycle");

// Continue from last key with linear drift
loopOut("continue");

// Wiggle with seed control
seedRandom(1, true); wiggle(3, 50);

// Value from slider on a control layer
thisComp.layer("Null 1").effect("Slider Control")("Slider");

// Time-based drift
value + time * 100;

// sourceRectAtTime for auto-width text layouts
t = thisComp.layer("Text").sourceRectAtTime();
[w * t.width, h]

// Orientation toward mouse-ish anchor (lookAt)
lookAt(position, thisComp.layer("Target").position);

// Pick-whip alternative in expressions
linear(time, 0, 1, 0, 360);

// fromCompToSurface for 2D layer from 3D comp
fromCompToSurface([0, 0]);

// Velocity-based easing
v = velocity;
temp = linear(effect("Slider Control")("Slider"), 0, 100, 0, 1);
v * temp;

// Random frame pick
posterizeTime(24); random(thisComp.numLayers) → layer index source

// Number-driven position arrays
i = index;
x = (i - 1) % 10 * 100;
y = Math.floor((i - 1) / 10) * 100;
[x, y];
```

### Performance rules (from the reference + docs/research §30)
1. `valueAtTime()` on the same property is cheap; on *other* layers' properties it walks their keyframe tree — cache in a variable.
2. Expressions re-evaluate every frame — avoid `sampleImage()` and `footage()` lookups inside them.
3. `posterizeTime()` before `random()` gives stable randomness.
4. Use expression controls (sliders/checkboxes) for parameters — they're the "API" of a rig.
5. `wiggle()` with `octaves`/`ampMult` args is much cheaper than multiple stacked wiggles.

---

## 5. Command-Line & Automation Patterns

```bash
# One-shot render from CLI (ExtendScript via -r scriptpath)
afterfx -r "C:\scripts\render.jsx"

# aerender headless (see 01-architecture-and-pipeline.md for full flags)
aerender -project proj.aep -comp "Main" -output out_[####].png

# Watch Folder: AE can watch a folder for new footage and auto-import
# (Preferences → Import → "Watch Folders"; scriptable via File.folder watch)
```

**aerender + ExtendScript = the automation loop:** a .jsx opens/creates the project, queues renders, and calls `app.project.renderQueue.item(1).render()` — headless batch processing of data-driven projects (CSV/JSON → comp). This pattern is directly reusable in Cosmic Nix: a Python "project generator" writes a script payload, the frontend sandbox executes it, the backend render engine encodes.

---

## 6. Implementation Guidance for Cosmic Nix

| AE feature | Cosmic Nix implementation |
|------------|---------------------------|
| Expression engine | Sandboxed `Function` constructor with a whitelisted API (`time`, `value`, `thisLayer`, `wiggle`, `linear`...); never `eval` raw user input |
| Expression controls | Property types already in `propertyStore.ts` — add control-layer support (Null + Slider/Checkbox/Point/Color/Angle/Layer control params) |
| ExtendScript DOM | Optional future: an `app.project.*` facade over `projectEngine.ts` for .jsx import/export compatibility |
| UXP panels | React panels already exist (AIPanel etc.) — same pattern |
| aerender bridge | Already implemented in `backend/ae_integration.py` — the "pro render" escape hatch |

**Priority:** the expression engine (drives all animation) and expression controls (drive all rigs). The DOM scripting layer is valuable but secondary — it can layer on top of the expression sandbox later.
