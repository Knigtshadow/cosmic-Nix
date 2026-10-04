# Cosmic Nix — After Effects to Web App Blueprint
> How to rebuild After Effects as a web application, derived from analyzing AE 2026 internals
> and mapping each subsystem to the Cosmic Nix codebase.

---

## 1. THE BIG PICTURE: How AE Works Internally

After Effects is a **real-time compositing engine** built on these core pillars:

### 1.1 Core Architecture Layers

```
┌─────────────────────────────────────────────────────────────┐
│  UI Layer (ScriptUI / CEP HTML / UXP)                       │  ← User interacts here
├─────────────────────────────────────────────────────────────┤
│  Scripting Layer (ExtendScript .jsx)                        │  ← Automation / Plugins
├─────────────────────────────────────────────────────────────┤
│  Composition Engine (AfterFXLib.dll)                        │  ← THE BRAIN
│  - Project DOM (all objects, layers, effects)              │
│  - Timeline engine (keyframes, interpolation)               │
│  - Property system (expressions, parenting)                 │
├─────────────────────────────────────────────────────────────┤
│  Render Pipeline (backend.dll + AeCompute.dll)             │  ← Frame rendering
│  - Layer compositor (blend modes, masks, mattes)           │
│  - Effect chain (GPU shaders + CPU fallback)               │
│  - 3D renderer (camera, lights, shadows)                   │
├─────────────────────────────────────────────────────────────┤
│  GPU Layer (GPUCache.dll + .csod/.clz shaders)             │  ← Acceleration
│  - HLSL compute shaders (.csod directories)                │
│  - OpenCL kernels (.clz files)                             │
│  - CUDA acceleration (GPU.ai.merged.dll)                   │
├─────────────────────────────────────────────────────────────┤
│  Media Layer (avcodec, aacenc, QuickTime)                  │  ← I/O
│  - Codec support (H.264, HEVC, ProRes, DNxHR)              │
│  - Image formats (PSD, AI, PNG, TIFF, EXR)                 │
│  - Audio (AAC, WAV, AIFF)                                  │
├─────────────────────────────────────────────────────────────┤
│  Project File (.aep / .aepx)                               │  ← Persistence
│  - Binary format (RIFF chunks)                             │
│  - XML interchange (.aepx)                                 │
└─────────────────────────────────────────────────────────────┘
```

### 1.2 What Makes AE Unique (vs Premiere/Resolve)

| Feature | AE Implementation | Why It Matters |
|---------|------------------|----------------|
| **Layer-based compositing** | Every layer is a textured quad with transform + effects | Fundamental design — everything layers |
| **Effect stack** | Each layer has ordered list of effects, each rendered as shader pass | Modular, non-destructive |
| **Keyframe interpolation** | Per-property keyframes with bezier/linear/hold/ease | Animation control |
| **Expressions** | JavaScript-like expressions linked to property values | Procedural animation |
| **3D compositing** | Layers can be 2D or 3D, with camera + lights | Depth, perspective |
| **Pre-composing** | Groups of layers become a new composition (nested) | Organization, reuse |
| **Adjustment layers** | Effects applied to all layers below | Global effects |
| **Mattes / Track mattes** | Use one layer's alpha/luma as mask for another | Compositing technique |
| **Shape layers** | Vector shapes with animatable properties | Motion graphics |
| **Text animators** | Per-character animation with range selectors | Kinetic typography |
| **Motion blur** | Per-layer shutter angle + samples | Realistic motion |
| **Time remapping** | Variable speed, freeze frame, reverse | Speed effects |

---

## 2. AE → COSMIC NIX: System-by-System Mapping

### 2.1 Project Management → `system1_project_mgr.py`

**AE's approach:**
- `app.project` — root DOM object
- `app.project.file` — .aep file path
- `app.project.numItems`, `app.project.item(index)` — iterate items
- `app.project.activeItem` — currently selected item
- `app.save()`, `app.saveAs(path)` — save project

**Web app equivalent:**
```typescript
// Zustand store (already in editor-store.ts)
interface ProjectState {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  backgroundColor: [number, number, number];
  colorSpace: 'sRGB' | 'Rec.709' | 'Rec.2020' | 'P3';
  media: MediaItem[];
  tracks: Track[];
  nodes: Node[];
  connections: Connection[];
  keyframes: Keyframe[];
  markers: Marker[];
  history: HistoryEntry[];  // for undo/redo
}
```

**What to implement:**
- [ ] Project presets (1080p, 4K, vertical 9:16, custom)
- [ ] Auto-save (background task every N seconds)
- [ ] Version history (last 5 states for undo/redo)
- [ ] Project templates (save/load as template)
- [ ] Missing file recovery (scan for broken paths)

---

### 2.2 Media Import → `system2_media_import.py`

**AE's approach:**
- `app.project.importFile()` — import media
- `app.project.importPlaceholder()` — placeholder for missing media
- `FootageItem` — represents imported media
- `FootageItem.file` — file path
- `FootageItem.duration`, `FootageItem.width`, `FootageItem.height` — metadata

**Web app equivalent:**
```typescript
interface MediaItem {
  id: string;
  filename: string;
  path: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  hasAudio: boolean;
  audioChannels: number;
  audioSampleRate: number;
  thumbnailPath?: string;
  waveformPath?: string;
  proxyPath?: string;
  metadata: Record<string, any>;
}
```

**FFmpeg commands needed:**
```bash
# Thumbnail at 50%
ffmpeg -i input.mp4 -ss 00:00:02 -vframes 1 -q:v 2 thumb.jpg

# Waveform
ffmpeg -i input.mp4 -ac 1 -filter_complex "showwavespic=s=640x60:colors=white" wave.png

# Proxy (720p, fast decode)
ffmpeg -i input.mp4 -vf "scale=-1:720" -c:v libx264 -preset ultrafast -crf 30 proxy.mp4

# Scene change detection (subclip detection)
ffmpeg -i input.mp4 -vf "select='gt(scene,0.3)',showinfo" -f null -
```

**What to implement:**
- [ ] Thumbnail generation (1 frame at 25%/50%/75%)
- [ ] Waveform generation (audio visualization)
- [ ] Subclip detection (scene changes)
- [ ] Proxy generation (720p for smooth scrubbing)
- [ ] Batch import (drag multiple files)
- [ ] Media pool view (grid/thumbnail with search/filter)
- [ ] Bin/folder organization
- [ ] Metadata display panel

---

### 2.3 Timeline Editor → `system3_timeline.py`

**AE's approach:**
- `comp.layers` — collection of layers
- `comp.layers.add()` — add new layer
- `comp.layer(index)` — access layer by index
- `comp.time` — current time
- `comp.duration` — total duration
- `comp.frameDuration` — 1/fps
- `comp.displayStartTime` — time offset (usually 0)

**Web app equivalent:**
```typescript
interface Track {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'text' | 'adjustment';
  index: number;
  mute: boolean;
  solo: boolean;
  locked: boolean;
  height: number;  // UI height in pixels
  volume: number;  // audio tracks only
  pan: number;     // audio tracks only
}

interface Clip {
  id: string;
  trackId: string;
  mediaId: string;
  start: number;       // start time on timeline (seconds)
  duration: number;    // duration on timeline (seconds)
  inPoint: number;     // start point in source media (seconds)
  outPoint: number;    // end point in source media (seconds)
  speed: number;       // 1.0 = normal, 2.0 = 2x, -1.0 = reverse
  direction: 'forward' | 'reverse';
  opacity: number;     // 0-100
  blendMode: BlendMode;
  motionBlur: boolean;
  effects: Effect[];
  keyframes: Keyframe[];
}
```

**What to implement:**
- [ ] Track operations (add/remove/reorder/rename/lock)
- [ ] Clip operations (split at playhead, delete, ripple delete, duplicate, slip, slide)
- [ ] Trim handles (drag clip edges)
- [ ] Ripple edit (shift downstream clips)
- [ ] Time remapping (variable speed, slow motion, speed ramps)
- [ ] Nest/layer grouping (sub-timeline)
- [ ] Multicam (multiple angles, switch between)
- [ ] Sequence settings (change resolution/fps)
- [ ] Markers (add/rename/color-code/navigate)
- [ ] Default transitions (auto-add cross-dissolve)

---

### 2.4 Node-Based Compositor → `system4_compositor.py`

**AE's approach:**
- AE is layer-based, but Fusion (DaVinci) is node-based
- Cosmic Nix supports BOTH workflows
- Node graph = directed acyclic graph (DAG)
- Each node = operation (media, transform, color, blur, etc.)
- Wires = data flow between nodes

**Web app equivalent:**
```typescript
interface Node {
  id: string;
  type: NodeType;
  name: string;
  x: number; y: number;     // Canvas position
  width: number; height: number;
  inputs: Port[];
  outputs: Port[];
  properties: Record<string, any>;
  effectChain: Effect[];
  keyframes: Keyframe[];
  enabled: boolean;
  blendMode: BlendMode;
  opacity: number;
}

interface Port {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'image' | 'data';
  direction: 'input' | 'output';
  connectedNodeId?: string;
  connectedPortId?: string;
}

interface Connection {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId: string;
}
```

**Node types to implement:**
1. **Media node** — loads a clip, outputs frames
2. **Transform node** — position, scale, rotation, opacity (keyframeable)
3. **Color Correction node** — temperature, tint, exposure, contrast, saturation, highlights, shadows
4. **Blur node** — Gaussian, directional, camera lens blur
5. **Keying node** — ultra key (chroma), luma key, difference key
6. **Distortion node** — lens distortion, spherical, twist, wave, pinch
7. **Text node** — text layer with font, size, tracking, leading, alignment
8. **Shape node** — rectangle, ellipse, polygon, star, pen tool paths
9. **Compound node** — groups nodes into sub-composition (pre-compose)
10. **Adjustment layer node** — applies effects to all layers below
11. **Solid node** — colored background layer
12. **Camera node** — 3D camera with position, zoom, depth of field
13. **Light node** — point, spot, parallel light for 3D
14. **Output node** — final render output

**Evaluation order:**
1. Build dependency graph from connections
2. Topological sort for execution order
3. Evaluate each node: load input → apply effects → output
4. Cache node outputs to avoid redundant computation

---

### 2.5 Effects Engine → `effects_engine.py` + `system5_effects_vfx.py`

**AE's approach:**
- Each effect is a `.aex` plugin (compiled binary)
- Effects have parameters with types: Slider, Angle, Color, Point, Point3D, Checkbox, Popup, Layer, Group
- Effects are applied in order (stack)
- Each effect = one or more shader passes

**Web app equivalent:**
```typescript
interface Effect {
  id: string;
  name: string;
  matchname: string;  // AE's internal name, e.g., "ADBE GaussianBlur"
  enabled: boolean;
  orderIndex: number;
  parameters: Record<string, EffectParameter>;
}

interface EffectParameter {
  name: string;
  label: string;
  type: 'slider' | 'angle' | 'color' | 'point' | 'point3d' | 'checkbox' | 'popup' | 'layer' | 'group';
  value: any;
  default: any;
  min?: number;
  max?: number;
  sliderMin?: number;
  sliderMax?: number;
  precision?: number;
  displayUnit?: string;
  choices?: string[];  // for popup type
  animatable: boolean;
  visible: boolean;
}
```

**Effect implementation priority:**

| Priority | Effect | WebGL Approach |
|----------|--------|----------------|
| 1 | Transform (Position, Scale, Rotation, Opacity) | Vertex shader model matrix |
| 2 | Gaussian Blur | Separable convolution (2 passes) |
| 3 | Color Correction (Exposure, Contrast, Saturation) | Fragment shader color matrix |
| 4 | Curves | 1D LUT texture lookup |
| 5 | Levels | Fragment shader tone mapping |
| 6 | Ultra Key (chroma key) | Fragment shader color distance + matte |
| 7 | Directional Blur | Single-pass angled convolution |
| 8 | Glow | Multi-pass bloom (downsample + blur + composite) |
| 9 | Drop Shadow | Blur + offset + composite |
| 10 | Noise/Grain | Procedural noise in fragment shader |
| 11 | Lens Distortion | Vertex displacement |
| 12 | Twirl/Spherize | Polar coordinate transform in vertex shader |
| 13 | Fractal Noise | Perlin/Simplex noise in fragment shader |
| 14 | Sharpen | Unsharp mask (blur + subtract + add) |
| 15 | Posterize | Fragment shader color quantization |
| 16 | Channel Blur | Per-channel separable convolution |
| 17 | Gradient | Fragment shader gradient generation |
| 18 | Stroke | Edge detection + color replacement |
| 19 | Levels (Individual Controls) | Per-channel tone mapping |
| 20 | Color Lookup (LUT) | 3D LUT texture lookup |

**WebGL shader pattern for effects:**
```glsl
// Fragment shader template for color effects
#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_opacity;
uniform vec3 u_color;       // for solid nodes
// Effect-specific uniforms...
out vec4 outColor;

void main() {
  vec4 src = texture(u_texture, v_texCoord);
  vec3 col = src.rgb;
  // Apply effect math here...
  outColor = vec4(col, src.a * u_opacity);
}
```

---

### 2.6 Color Grading → `system6_color_grading.py`

**AE's approach:**
- Lumetri Color effect (all-in-one color grading)
- Color Finesse (advanced color correction)
- Curves, Levels, Hue/Saturation as separate effects

**Web app equivalent:**
```typescript
interface ColorGradingState {
  // Basic Correction
  exposure: number;        // -5 to +5 EV
  contrast: number;        // -100 to +100
  highlights: number;      // -100 to +100
  shadows: number;         // -100 to +100
  whites: number;          // -100 to +100
  blacks: number;          // -100 to +100
  temperature: number;     // -100 to +100 (blue ↔ yellow)
  tint: number;            // -100 to +100 (green ↔ magenta)
  vibrance: number;        // -100 to +100 (skin-tone safe saturation)
  saturation: number;      // -100 to +100

  // Color Wheels
  lift: [number, number, number];   // shadows
  gamma: [number, number, number];  // midtones
  gain: [number, number, number];   // highlights
  offset: [number, number, number]; // all tones

  // Curves
  curves: {
    master: CurvePoint[];    // 8-point bezier
    red: CurvePoint[];
    green: CurvePoint[];
    blue: CurvePoint[];
  };

  // HSL Secondary
  hslSecondary: {
    hue: [number, number];   // range
    saturation: [number, number];
    luminance: [number, number];
    hueWidth: number;
    saturationWidth: number;
    luminanceWidth: number;
    softness: number;
    invert: boolean;
  };

  // LUT
  lutPath?: string;
  lutIntensity: number;  // 0-100
}
```

**Scopes implementation:**
```typescript
// Waveform: per-column RGB luminance histogram
function generateWaveform(frameData: ImageData): ImageData {
  // For each column, compute average R, G, B values
  // Draw as RGB parade or luma
}

// Vectorscope: chroma distribution on color wheel
function generateVectorscope(frameData: ImageData): ImageData {
  // Convert RGB → YUV/YCbCr
  // Plot Cb on X, Cr on Y
  // Show color targets (skin tone line)
}

// Histogram: tonal distribution
function generateHistogram(frameData: ImageData): ImageData {
  // Count pixels per luminance level (0-255)
  // Show as graph
}

// RGB Parade: per-channel waveform side by side
function generateRGBParade(frameData: ImageData): ImageData {
  // Show R, G, B waveforms side by side
}
```

---

### 2.7 Audio Mixer → `system7_audio_mixer.py`

**AE's approach:**
- Audio layers on timeline
- Audio properties: Levels, Channel Volume
- Audio effects: Bass & Treble, Chorus, Flanger, Reverb, Stereo Mixer
- Audio renderer: AudioSupport.dll + AudioRenderer.dll

**Web app equivalent:**
```typescript
interface AudioTrack {
  id: string;
  name: string;
  index: number;
  mute: boolean;
  solo: boolean;
  locked: boolean;
  volume: number;      // 0-1
  pan: number;         // -1 (left) to +1 (right)
  effects: AudioEffect[];
  keyframes: AudioKeyframe[];
}

interface AudioClip {
  id: string;
  trackId: string;
  mediaId: string;
  start: number;
  duration: number;
  inPoint: number;
  outPoint: number;
  volume: number;      // clip-level volume
  fadeIn: number;      // seconds
  fadeOut: number;     // seconds
  waveformPath?: string;
}

interface AudioEffect {
  id: string;
  name: string;        // 'EQ' | 'Compressor' | 'Reverb' | 'Delay' | 'NoiseGate'
  enabled: boolean;
  parameters: Record<string, number>;
}
```

**FFmpeg audio filters:**
```bash
# Volume
ffmpeg -i input.mp4 -af "volume=0.5" output.mp4

# EQ (parametric)
ffmpeg -i input.mp4 -af "equalizer=f=200:t=q:w=100:g=-6" output.mp4

# Compression
ffmpeg -i input.mp4 -af "acompressor=threshold=-20dB:ratio=4:attack=10:release=100" output.mp4

# Fade in/out
ffmpeg -i input.mp4 -af "afade=t=in:d=1,afade=t=out:st=9:d=1" output.mp4

# Noise gate
ffmpeg -i input.mp4 -af "agate=threshold=-30dB:ratio=10:attack=10:release=100" output.mp4

# Reverb (using sox or ladspa)
ffmpeg -i input.mp4 -af "aecho=in_gain=0.8:out_gain=0.9:delays=1000:decays=0.3" output.mp4
```

**Web Audio API for real-time preview:**
```typescript
// AudioContext for playback
const audioContext = new AudioContext();
const source = audioContext.createBufferSource();
const gainNode = audioContext.createGain();
const panNode = audioContext.createStereoPanner();
const eqNode = audioContext.createBiquadFilter();

// Connect: source → gain → pan → eq → destination
source.connect(gainNode);
gainNode.connect(panNode);
panNode.connect(eqNode);
eqNode.connect(audioContext.destination);
```

---

### 2.8 Transitions → `system8_transitions.py`

**AE's approach:**
- Transitions are effects applied to overlapping layers
- Cross-dissolve = opacity fade between two layers
- Wipe = animated mask revealing one layer from another

**Web app equivalent:**
```typescript
interface Transition {
  id: string;
  type: TransitionType;
  duration: number;        // seconds
  alignment: 'center' | 'start' | 'end';
  clipAId: string;         // outgoing clip
  clipBId: string;         // incoming clip
  parameters: Record<string, any>;  // transition-specific
}

type TransitionType = 
  | 'dissolve' | 'dip-to-black' | 'dip-to-white'
  | 'fade-in' | 'fade-out'
  | 'push' | 'pull' | 'slide' | 'wipe'
  | 'iris' | 'morph' | 'zoom' | 'blur'
  | 'glitch' | 'page-turn' | 'vortex';
```

**WebGL transition shaders:**
```glsl
// Cross-dissolve
void main() {
  vec4 from = texture(u_fromTexture, v_texCoord);
  vec4 to = texture(u_toTexture, v_texCoord);
  float progress = u_progress;  // 0.0 → 1.0
  outColor = mix(from, to, progress);
}

// Wipe (left to right)
void main() {
  vec4 from = texture(u_fromTexture, v_texCoord);
  vec4 to = texture(u_toTexture, v_texCoord);
  float progress = u_progress;
  float edge = v_texCoord.x;
  float smoothing = 0.05;
  float mask = smoothstep(progress - smoothing, progress + smoothing, edge);
  outColor = mix(to, from, mask);
}

// Push (slide)
void main() {
  float progress = u_progress;
  vec2 offset = vec2(progress, 0.0);
  vec4 from = texture(u_fromTexture, v_texCoord + offset);
  vec4 to = texture(u_toTexture, v_texCoord - (vec2(1.0, 0.0) - offset));
  outColor = (v_texCoord.x < progress) ? to : from;
}
```

---

### 2.9 Text & Graphics → `system9_text_graphics.py`

**AE's approach:**
- Text layers: `comp.layers.addText("text")`
- Text properties: font, size, tracking, leading, alignment
- Text animators: range selector → property (position, scale, rotation, opacity)
- Shape layers: `comp.layers.addShape()`
- Shape properties: fill, stroke, path, transform

**Web app equivalent:**
```typescript
interface TextLayer {
  id: string;
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  tracking: number;       // letter spacing
  leading: number;        // line spacing
  alignment: 'left' | 'center' | 'right';
  color: [number, number, number, number];
  boxText: boolean;       // text box vs point text
  animators: TextAnimator[];
}

interface TextAnimator {
  id: string;
  name: string;
  start: number;          // 0-100% of text
  end: number;            // 0-100% of text
  offset: number;         // 0-100% animation offset
  properties: TextProperty[];
}

interface TextProperty {
  name: 'position' | 'scale' | 'rotation' | 'opacity' | 'tracking';
  value: any;
  keyframes: Keyframe[];
}

interface ShapeLayer {
  id: string;
  type: 'shape';
  shapeType: 'rectangle' | 'ellipse' | 'polygon' | 'star' | 'path';
  fillColor: [number, number, number, number];
  strokeColor: [number, number, number, number];
  strokeWidth: number;
  cornerRadius: number;
  path?: PathData;        // for pen tool paths
  trimPaths?: {           // shape animator
    start: number;
    end: number;
    offset: number;
  };
}
```

**Text rendering in WebGL:**
- Use Canvas 2D to render text to texture
- Upload texture to WebGL
- Apply transform/effects in shader
- For animators: render per-character with offset transforms

---

### 2.10 Keyframe Animation → `system10_graph_editor.py`

**AE's approach:**
- `property.addKey(time)` — add keyframe at time
- `property.setValueAtTime(time, value)` — set value at time
- `property.setTemporalEaseAtKey(keyIndex, inEase, outEase)` — bezier handles
- `property.keyframeInterpolationType` — linear, bezier, hold
- `property.valueAtTime(time, preExpression)` — get interpolated value

**Web app equivalent:**
```typescript
interface Keyframe {
  id: string;
  nodeId: string;
  property: string;        // "Position", "Scale", "Opacity", etc.
  time: number;            // seconds
  value: any;              // number, [x,y], [r,g,b], etc.
  interpolation: 'linear' | 'bezier' | 'hold' | 'ease-in' | 'ease-out' | 'ease-in-out';
  inInfluence?: number;    // 0-1 for bezier handles
  outInfluence?: number;   // 0-1 for bezier handles
  inTemporalEase?: [number, number];  // bezier control point
  outTemporalEase?: [number, number]; // bezier control point
}

// Interpolation functions
function interpolateLinear(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function interpolateBezier(a: number, b: number, t: number, inEase: number, outEase: number): number {
  // Cubic bezier with control points
  const cp1 = a + inEase;
  const cp2 = b - outEase;
  return cubicBezier(a, cp1, cp2, cp2, t);
}

function interpolateHold(a: number, b: number, t: number): number {
  return t < 1 ? a : b;
}

function interpolateEase(t: number, type: 'in' | 'out' | 'in-out'): number {
  switch (type) {
    case 'in': return t * t;
    case 'out': return 1 - (1 - t) * (1 - t);
    case 'in-out': return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}
```

**Graph editor:**
- X axis = time, Y axis = value
- Bezier curves with draggable handles
- Speed graph (velocity over time)
- Value graph (value over time)

---

### 2.11 Render & Export → `system11_render.py` + `render_engine.py`

**AE's approach:**
- `app.project.renderQueue` — render queue
- `renderQueue.items.add(comp)` — add comp to queue
- `renderQueueItem.outputModule(1)` — output settings
- `renderQueue.render()` — start rendering
- `aerender.exe` — headless CLI renderer

**Web app equivalent:**
```typescript
interface RenderJob {
  id: string;
  projectId: string;
  status: 'queued' | 'rendering' | 'done' | 'failed';
  progress: number;        // 0-100
  currentFrame: number;
  totalFrames: number;
  outputPath: string;
  format: OutputFormat;
  settings: RenderSettings;
  startedAt?: string;
  completedAt?: string;
  error?: string;
}

interface RenderSettings {
  format: 'mp4' | 'mov' | 'webm' | 'gif' | 'png_sequence' | 'jpg_sequence';
  codec: 'h264' | 'hevc' | 'prores' | 'dnxhd' | 'vp9' | 'av1';
  resolution: [number, number];
  fps: number;
  quality: 'low' | 'medium' | 'high' | 'ultra';
  bitrate?: number;        // for VBR
  crf?: number;            // for CRF mode (0-51, lower = better)
  audioCodec: 'aac' | 'mp3' | 'opus' | 'pcm';
  audioBitrate: number;    // kbps
  useHardwareEncoding: boolean;  // NVENC on RTX 5050
  multiPass: boolean;      // 2-pass encoding
}
```

**FFmpeg render commands:**
```bash
# H.264 with NVENC (RTX 5050)
ffmpeg -i input.mov -c:v h264_nvenc -preset p7 -rc vbr -cq 22 -b:v 0 \
       -c:a aac -b:a 192k output.mp4

# HEVC with NVENC
ffmpeg -i input.mov -c:v hevc_nvenc -preset p7 -rc vbr -cq 23 -b:v 0 \
       -c:a aac -b:a 192k output.mp4

# ProRes 422
ffmpeg -i input.mov -c:v prores_ks -profile:v 2 -pix_fmt yuv422p10le \
       -c:a pcm_s16le output.mov

# DNxHR
ffmpeg -i input.mov -c:v dnxhd -profile:v dnxhr_hq -pix_fmt yuv422p \
       -c:a pcm_s16le output.mov

# WebM (VP9)
ffmpeg -i input.mov -c:v libvpx-vp9 -crf 30 -b:v 0 -c:a libopus -b:a 128k output.webm

# GIF
ffmpeg -i input.mov -vf "fps=15,scale=480:-1:flags=lanczos" output.gif

# PNG sequence
ffmpeg -i input.mov frame_%04d.png

# Image sequence → video
ffmpeg -framerate 30 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p output.mp4
```

---

### 2.12 Project File Format → `system14_project_format.py`

**AE's approach:**
- `.aep` = binary RIFF format (chunks with 4-char IDs)
- `.aepx` = XML interchange format
- Both store: compositions, layers, effects, keyframes, media references

**Web app equivalent (.cnix — JSON):**
```json
{
  "version": "1.0",
  "created": "2026-09-20T12:00:00Z",
  "project": {
    "name": "My Project",
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "duration": 60,
    "background_color": [0, 0, 0],
    "color_space": "sRGB"
  },
  "media": [
    {
      "id": "m1",
      "filename": "clip.mp4",
      "path": "/path/to/clip.mp4",
      "duration": 10,
      "width": 1920,
      "height": 1080,
      "fps": 30
    }
  ],
  "tracks": [
    {
      "id": "v1",
      "name": "V1",
      "type": "video",
      "clips": [
        {
          "id": "c1",
          "media_id": "m1",
          "start": 0,
          "duration": 5,
          "in_point": 0,
          "out_point": 5,
          "speed": 1.0,
          "opacity": 100,
          "blend_mode": "normal",
          "effects": [
            {
              "name": "Gaussian Blur",
              "params": { "radius": 10 }
            }
          ],
          "keyframes": [
            {
              "property": "Position",
              "time": 0,
              "value": [0, 0],
              "interpolation": "linear"
            }
          ]
        }
      ]
    }
  ],
  "nodes": [
    {
      "id": "n1",
      "type": "media",
      "x": 100,
      "y": 200,
      "properties": { "media_id": "m1" },
      "effects": [],
      "keyframes": []
    }
  ],
  "connections": [
    {
      "from": "n1",
      "from_port": "out",
      "to": "n2",
      "to_port": "in"
    }
  ]
}
```

**Interchange formats:**
- **Premiere Pro XML** — `<Sequence>`, `<Track>`, `<Clip>` elements
- **FCPXML** — `<library>`, `<event>`, `<project>`, `<sequence>` elements
- **DaVinci Resolve XML** — `<Timeline>`, `<Track>`, `<Clip>` elements
- **EDL (CMX)** — Edit Decision List, simple text format
- **AAF** — Advanced Authoring Format, binary

---

## 3. WEBGL COMPOSITING PIPELINE (from `compositor.ts` + `shader-pipeline.ts`)

### 3.1 Rendering Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Canvas (WebGL2 context)                                    │
├─────────────────────────────────────────────────────────────┤
│  Pass 1: Layer Rendering                                    │
│  For each layer:                                            │
│    - Bind framebuffer (texture target)                      │
│    - Vertex shader: position quad, apply model matrix       │
│    - Fragment shader: sample layer texture, apply effects   │
│    - Output: layer texture                                  │
├─────────────────────────────────────────────────────────────┤
│  Pass 2: Compositing                                        │
│  Sort layers by Y (back-to-front)                           │
│  For each layer:                                            │
│    - Bind layer texture                                     │
│    - Apply blend mode (fragment shader)                     │
│    - Apply opacity                                          │
│    - Draw to canvas (or intermediate framebuffer)           │
├─────────────────────────────────────────────────────────────┤
│  Pass 3: Post-Processing (optional)                         │
│  Apply global effects:                                       │
│    - Color grading (LUT, color wheels)                      │
│    - Vignette                                               │
│    - Film grain                                             │
│    - Sharpen                                                │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 Blend Modes (Fragment Shader)

```glsl
vec3 blendNormal(vec3 base, vec3 blend) { return blend; }
vec3 blendMultiply(vec3 base, vec3 blend) { return base * blend; }
vec3 blendScreen(vec3 base, vec3 blend) { return 1.0 - (1.0 - base) * (1.0 - blend); }
vec3 blendOverlay(vec3 base, vec3 blend) {
  return vec3(
    base.r < 0.5 ? 2.0 * base.r * blend.r : 1.0 - 2.0 * (1.0 - base.r) * (1.0 - blend.r),
    base.g < 0.5 ? 2.0 * base.g * blend.g : 1.0 - 2.0 * (1.0 - base.g) * (1.0 - blend.g),
    base.b < 0.5 ? 2.0 * base.b * blend.b : 1.0 - 2.0 * (1.0 - base.b) * (1.0 - blend.b)
  );
}
vec3 blendDarken(vec3 base, vec3 blend) { return min(base, blend); }
vec3 blendLighten(vec3 base, vec3 blend) { return max(base, blend); }
vec3 blendColorDodge(vec3 base, vec3 blend) { return blend == 1.0 ? blend : min(base / (1.0 - blend), 1.0); }
vec3 blendColorBurn(vec3 base, vec3 blend) { return blend == 0.0 ? blend : max(1.0 - (1.0 - base) / blend, 0.0); }
vec3 blendHardLight(vec3 base, vec3 blend) {
  return vec3(
    blend.r < 0.5 ? 2.0 * base.r * blend.r : 1.0 - 2.0 * (1.0 - base.r) * (1.0 - blend.r),
    blend.g < 0.5 ? 2.0 * base.g * blend.g : 1.0 - 2.0 * (1.0 - base.g) * (1.0 - blend.g),
    blend.b < 0.5 ? 2.0 * base.b * blend.b : 1.0 - 2.0 * (1.0 - base.b) * (1.0 - blend.b)
  );
}
vec3 blendSoftLight(vec3 base, vec3 blend) {
  return vec3(
    blend.r < 0.5 ? base.r - (1.0 - 2.0 * blend.r) * base.r * (1.0 - base.r) : base.r + (2.0 * blend.r - 1.0) * (sqrt(base.r) - base.r),
    blend.g < 0.5 ? base.g - (1.0 - 2.0 * blend.g) * base.g * (1.0 - base.g) : base.g + (2.0 * blend.g - 1.0) * (sqrt(base.g) - base.g),
    blend.b < 0.5 ? base.b - (1.0 - 2.0 * blend.b) * base.b * (1.0 - base.b) : base.b + (2.0 * blend.b - 1.0) * (sqrt(base.b) - base.b)
  );
}
vec3 blendDifference(vec3 base, vec3 blend) { return abs(base - blend); }
vec3 blendExclusion(vec3 base, vec3 blend) { return base + blend - 2.0 * base * blend; }
```

### 3.3 Effect Chain Rendering

```typescript
// Each effect renders to a ping-pong framebuffer
class EffectChainRenderer {
  private pingPongFBOs: [WebGLFramebuffer, WebGLFramebuffer];
  private pingPongTextures: [WebGLTexture, WebGLTexture];
  private currentIndex: 0 | 1 = 0;

  render(inputTexture: WebGLTexture, effects: Effect[], outputFBO?: WebGLFramebuffer) {
    let currentTexture = inputTexture;

    for (const effect of effects) {
      if (!effect.enabled) continue;

      const readIndex = this.currentIndex;
      const writeIndex = (1 - this.currentIndex) as 0 | 1;

      // Bind write framebuffer
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingPongFBOs[writeIndex]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pingPongTextures[writeIndex], 0);

      // Render effect: read from readTexture, apply shader, write to writeFBO
      this.renderEffect(effect, currentTexture);

      currentTexture = this.pingPongTextures[writeIndex];
      this.currentIndex = writeIndex;
    }

    // Final output to canvas or specified FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, outputFBO || null);
    // Draw currentTexture to screen
  }
}
```

---

## 4. STATE MANAGEMENT (from `editor-machine.ts` + `editor-store.ts`)

### 4.1 XState v5 Machine

```typescript
type EditorState = 
  | 'idle' 
  | 'playing' 
  | 'paused' 
  | 'scrubbing' 
  | 'rendering' 
  | 'exporting' 
  | 'aiProcessing' 
  | 'error';

interface EditorContext {
  projectId: string | null;
  currentTime: number;
  duration: number;
  fps: number;
  selectedNodeIds: string[];
  selectedClipIds: string[];
  isPlaying: boolean;
  zoom: number;
  panX: number;
  panY: number;
  exportProgress: number;
  aiRunning: boolean;
  error: string | null;
}

type EditorEvent =
  | { type: 'LOAD_PROJECT'; projectId: string }
  | { type: 'NEW_PROJECT'; settings: ProjectSettings }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STOP' }
  | { type: 'SEEK'; time: number }
  | { type: 'SCRUB_START' }
  | { type: 'SCRUB_END' }
  | { type: 'SELECT_NODE'; nodeId: string }
  | { type: 'SELECT_CLIP'; clipId: string }
  | { type: 'START_RENDER' }
  | { type: 'RENDER_PROGRESS'; progress: number }
  | { type: 'RENDER_COMPLETE' }
  | { type: 'RENDER_ERROR'; error: string }
  | { type: 'START_AI'; feature: AIFeature }
  | { type: 'AI_COMPLETE' }
  | { type: 'AI_ERROR'; error: string }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'ERROR'; message: string }
  | { type: 'CLEAR_ERROR' };
```

### 4.2 Zustand Store

```typescript
interface EditorStore extends EditorContext {
  // Actions
  loadProject: (projectId: string) => Promise<void>;
  newProject: (settings: ProjectSettings) => Promise<void>;
  play: () => void;
  pause: () => void;
  stop: () => void;
  seek: (time: number) => void;
  scrubStart: () => void;
  scrubEnd: () => void;
  selectNode: (nodeId: string) => void;
  selectClip: (clipId: string) => void;
  addNode: (type: NodeType, x: number, y: number) => void;
  removeNode: (nodeId: string) => void;
  addClip: (trackId: string, mediaId: string, start: number) => void;
  removeClip: (clipId: string) => void;
  splitClip: (clipId: string, time: number) => void;
  trimClip: (clipId: string, inPoint: number, outPoint: number) => void;
  addKeyframe: (nodeId: string, property: string, time: number, value: any) => void;
  removeKeyframe: (keyframeId: string) => void;
  addEffect: (nodeId: string, effectName: string) => void;
  removeEffect: (effectId: string) => void;
  startRender: (settings: RenderSettings) => Promise<void>;
  undo: () => void;
  redo: () => void;
}
```

---

## 5. PERFORMANCE OPTIMIZATION (RTX 5050 8GB, 16GB RAM)

### 5.1 GPU Memory Budget

| Resource | Budget | Notes |
|----------|--------|-------|
| Frame cache | ~2GB | LRU cache of last N decoded frames |
| WebGL textures | ~2GB | Layer textures, effect chain FBOs |
| Three.js scene | ~1GB | 3D viewport |
| OS + other | ~3GB | Windows + browser + other apps |
| **Total** | **8GB** | Full VRAM |

### 5.2 RAM Budget

| Resource | Budget | Notes |
|----------|--------|-------|
| Browser tabs | ~2GB | Chrome + dev tools |
| Frame cache (RAM) | ~4GB | Decoded frames in memory |
| Project data | ~2GB | Timeline, nodes, effects, keyframes |
| Python backend | ~2GB | Flask + FFmpeg + ML models |
| OS + other | ~6GB | Windows + background |
| **Total** | **16GB** | Full RAM |

### 5.3 Optimization Strategies

1. **Proxy workflow**: Auto-generate 720p proxies, edit in proxy mode, export in full res
2. **NVENC**: Hardware encoding via FFmpeg (`-c:v h264_nvenc`)
3. **NVDEC**: Hardware decoding for preview
4. **Frame cache**: LRU cache of last N frames, max 2GB
5. **Virtual scrolling**: Only render visible timeline clips
6. **Debounced updates**: Throttle property changes
7. **WebGL2**: Float textures, multiple render targets, instanced rendering
8. **Web Workers**: Offload frame processing to worker threads
9. **SharedArrayBuffer**: Zero-copy frame data between threads
10. **RequestAnimationFrame**: Sync rendering with display refresh

---

## 6. BUILD ORDER (Recommended)

```
Phase 1: Foundation (existing — verify it works)
  1. Project management (existing)
  2. Media import + asset browser (extend existing)
  3. Timeline editor (extend existing)

Phase 2: Core editing
  4. Clip operations (split, delete, trim, ripple, slip, slide, nest)
  5. Transitions (implement all transition types)
  6. Audio mixer + audio clips (extend existing)

Phase 3: Compositing
  7. Node-based compositor (extend existing mock into real node types)
  8. Effects engine (extend existing with more effects)
  9. Keyframe animation system (build keyframe data model + editor)

Phase 4: Advanced
  10. Color grading (color wheels, curves, scopes, LUTs)
  11. Text & graphics (text tool, shapes, animators)
  12. 3D layer system (camera, lights, depth of field)

Phase 5: Output
  13. Render & export (extend existing with NVENC, queue, presets)
  14. Project file format (.cnix, interchange formats)

Phase 6: Polish
  15. UI/UX polish (undo/redo, workspaces, themes, tooltips)
  16. Performance optimization (proxies, caching, NVENC)
  17. Testing & QA
```

---

## 7. KEY LESSONS FROM AE SOURCE CODE

### 7.1 From `commandLineRenderer.jsx` (1118 lines)

- **End frame is INCLUSIVE in aerender but EXCLUSIVE in AE** — the code adds +1 to convert
- **Frame time calculation**: `start_time = -comp.displayStartTime + ((start_frame - app.project.displayStartFrame) * comp.frameDuration)`
- **skipFrames = increment - 1** (skipFrames 0 = increment of 1 = render every frame)
- **`app.project.renderQueue.render(true)`** — `true` skips recursive footage checking
- **Error handler**: `app.onError = function(error_string, severity_string)`
- **Cleanup**: stops render if in progress, closes project, restores sound pref

### 7.2 From Frame.io `AfterEffects.jsx` (919 lines)

- **Generate aerender args array** from running AE instance
- **Store JSON metadata in project XMP packet** via `ExternalObject.AdobeXMPScript`
- **Create annotation layer** with text animator for markers
- **Draw annotation shapes** via Masks + Stroke effect
- **Dispatch CEP event** via `ExternalObject("lib:\\PlugPlugExternalObject.dll")`

### 7.3 From VR Comp Editor (3930 lines)

- **6 camera rig** for cubemap rendering
- **Edge blending** via adjustment layer with feather/expansion effects
- **Viewer camera rig** with master null controller
- **Comment markers** like `[VR-MasterCam]`, `[VR-Face1]` for persistent identification

### 7.4 From `PresetEffects.xml` (1116 lines)

- **Parameter types**: Slider, Angle, Color, Point, Point3D, Checkbox, Popup, Layer, Group
- **Effect structure**: `<Effect>` → `<Parameters>` → `<Parameter>` with attributes
- **MatchName**: Internal AE identifier (e.g., `ADBE GaussianBlur`)
- **Parameters have**: `NAME`, `TYPE`, `DEFAULT`, `MIN`, `MAX`, `PRECISION`, `DISPLAYUNIT`

### 7.5 From `Libraries/CSXS/manifest.xml` (24,168 chars)

- **CEF flags**: `--disable-gpu`, `--disable-software-rasterizer`, `--enable-begin-frame-scheduling`
- **Extension lifecycle**: `ExtensionStartup`, `ExtensionShutdown`
- **Hidden extension**: `ExtensionList` → `Extension` with `Hidden="true"`
- **Visible extension**: `ExtensionList` → `Extension` with `Visible="true"`

---

## 8. SUMMARY: WHAT TO IMPLEMENT FIRST

Based on the AE analysis and current Cosmic Nix state:

### Immediate Next Steps (Phase 2 — Core Editing)

1. **Clip operations** — split at playhead, delete, ripple delete, duplicate, slip, slide
2. **Trim handles** — drag clip edges to trim in/out points
3. **Ripple edit** — shift downstream clips when trimming
4. **Transitions** — implement dissolve, wipe, push, slide, iris, zoom, blur
5. **Audio mixer** — faders, EQ, compressor, automation

### Then Phase 3 — Compositing

6. **Node-based compositor** — real node types, wires, properties
7. **Effects engine** — add more effects (blur, color, keying, distortion)
8. **Keyframe animation** — data model, editor, graph, expressions

### Then Phase 4 — Advanced

9. **Color grading** — color wheels, curves, scopes, LUTs
10. **Text & graphics** — text tool, shapes, animators
11. **3D layer system** — camera, lights, depth of field

### Then Phase 5 — Output

12. **Render & export** — NVENC, queue, presets, formats
13. **Project file format** — .cnix JSON, interchange

---

*This document is the definitive bridge between After Effects internals and Cosmic Nix web app implementation.*
*Generated from: AE 2026 installation analysis + Cosmic Nix codebase review + web research.*
*Last updated: 2026-09-24*
