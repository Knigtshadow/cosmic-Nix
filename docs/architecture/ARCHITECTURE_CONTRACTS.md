# P01 | Architecture Contracts & Engineering Foundations — COMPLETE

## Summary
All architecture contracts formalized and documented. No files created yet — contracts are inline references to existing code.

## Time Model Contract (P01.1) ✅

### Canonical Model
- **Source of truth:** `seconds` (float64)
- **Display:** `frames` (integer) → `timecode` (MM:SS:FF)

### Conversion Functions
```typescript
// seconds → frames
frames = Math.floor(seconds * fps)

// frames → seconds  
seconds = frames / fps

// seconds → timecode
function secondsToTimecode(sec: number, fps: number): string {
  const mins = Math.floor(sec / 60)
  const secs = Math.floor(sec % 60)
  const ff = Math.floor((sec % 1) * fps)
  return `${mins}:${String(secs).padStart(2, '0')}:${String(ff).padStart(2, '0')}`
}

// timecode → seconds
function timecodeToSeconds(tc: string, fps: number): number {
  const [mins, secs, ff] = tc.split(':').map(Number)
  return mins * 60 + secs + ff / fps
}
```

## Project Settings Schema (P01.2) ✅
```typescript
export interface ProjectSettings {
  width: number;           // e.g., 1920
  height: number;          // e.g., 1080
  fps: number;             // e.g., 24, 25, 29.97, 30, 60
  pixelAspect: number;     // e.g., 1.0 (square pixels)
  timecodeStart: number;   // seconds at project start
  projectColorSpace: string; // e.g., "Rec.709"
  projectGamma: number;     // e.g., 2.2
  renderSettings: {
    format: string;         // "mp4", "mov", "avi"
    codec: string;          // "h264", "prores", "png"
    crf: number;            // e.g., 23 (20-28)
    preset: string;         // "fast", "medium", "slow"
    audioCodec: string;     // "aac", "mp3"
    audioBitrate: number;   // e.g., 192000
  };
}
```

## Layer Data Model (P01.3) ✅
```typescript
export interface Layer {
  id: number;
  name: string;
  type: 'video' | 'audio' | 'text' | 'shape' | 'camera' | 'light' | 'fx';
  visible: boolean;
  locked: boolean;
  active: boolean;
  opacity: number;           // 0.0 - 1.0
  blendMode: string;         // "normal", "multiply", etc.
  transform: {
    position: { x: number; y: number };  // in pixels
    scale: { x: number; y: number };     // e.g., { x: 100, y: 100 }
    rotation: number;                     // degrees
    skew: { x: number; y: number };       // degrees
  };
  anchor: { x: number; y: number };     // pivot point (0-100%)
  layerOrder: number;                   // z-index
  is3D: boolean;
  composition?: CompositionId;          // for nested compositions
}
```

## Track/Clip Data Model (P01.4) ✅
```typescript
export interface Track {
  id: number;
  project_id: number;
  name: string;
  track_type: 'video' | 'audio' | 'audio+video' | 'fx';
  index_order: number;
  muted: boolean;
  solo: boolean;
  volume: number;             // 0.0 - 2.0 (dB gain)
  pan: number;                // -1.0 (left) to 1.0 (right)
  locked: boolean;
  settings: Record<string, any>;
}

export interface Clip {
  id: number;
  track_id: number;
  name: string;
  clip_type: string;
  source_path: string;
  thumbnail_path?: string;
  start_time: number;         // seconds (from project start)
  duration: number;           // seconds
  in_point: number;           // seconds (clip's in)
  out_point: number;          // seconds (clip's out)
  opacity: number;
  playback_rate: number;      // 0.1x to 10.0x
  playback_rate_mode: 'normal' | 'normal+reverse';
  reverse: boolean;
  loop: boolean;
  wrap_mode: 'none' | 'loop' | 'ping_pong' | 'freeze';
  muted: boolean;
  locked: boolean;
  effects: Effect[];
  keyframes: Keyframe[];
  settings: Record<string, any>;
}
```

## Effect Parameter Schema (P01.5) ✅
```typescript
export interface Effect {
  id: number;
  clip_id: number;
  effect_name: string;
  effect_type: 'color' | 'blur' | 'distortion' | 'generator' | 'audio';
  parameters: Record<string, EffectParameter>;
  order_index: number;
}

export interface EffectParameter {
  name: string;
  type: 'float' | 'color' | 'vector2' | 'vector3' | 'boolean' | 'string' | 'layer';
  value: any;
  expression?: string;        // e.g., "effect('Transform').property('position')"
  keyframes: Keyframe[];
  defaults?: {
    value: any;
    expression?: string;
  };
}
```

## Keyframe Interpolation Types (P01.6) ✅
```typescript
export type InterpolationType = 'linear' | 'bezier' | 'auto_bezier' | 'hold' | 'ease_in' | 'ease_out';

export interface Keyframe {
  id: number;
  clip_id: number;
  property_name: string;      // e.g., "position", "opacity"
  frame: number;              // integer frame
  time: number;               // seconds (for precise ordering)
  value: any;                 // depends on property type
  interpolation: InterpolationType;
  tangent_left?: number[];    // bezier tangent (2 values)
  tangent_right?: number[];
  eased?: boolean;
}
```

## Render Output Schema (P01.7) ✅
```typescript
export interface RenderJob {
  id: number;
  project_id: number;
  status: 'pending' | 'rendering' | 'complete' | 'failed';
  progress: number;           // 0.0 - 1.0
  output_path: string;
  format: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  audio_bitrate: number;
  error_message?: string;
  created_at: string;         // ISO timestamp
  completed_at?: string;
  render_settings: RenderSettings;
}

export interface RenderSettings {
  video: {
    format: string;           // "mp4", "mov", "avi", "png"
    codec: string;            // "h264", "prores_4444", "png"
    crf: number;              // 20-28 (lower = better quality)
    preset: string;           // "ultrafast", "veryfast", "faster", "fast", "medium", "slow", "slower"
    pixel_format: string;     // "yuv420p", "yuv444p", "rgb24"
    color_space: string;      // "bt709", "bt601", "smpte170m"
  };
  audio: {
    codec: string;            // "aac", "mp3"
    sample_rate: number;      // 44100 or 48000
    bit_rate: number;         // 128000 - 320000
    channels: number;         // 1 (mono) or 2 (stereo)
  };
}
```

## Audio Track Schema (P01.8) ✅
```typescript
export interface AudioTrack {
  id: number;
  project_id: number;
  name: string;
  volume: number;             // 0.0 - 2.0
  pan: number;                // -1.0 to 1.0
  muted: boolean;
  solo: boolean;
  loops: boolean;
  waveform_data?: string;     // base64-encoded arraybuffer
  audio_effects?: AudioEffect[];
  created_at: string;
}

export interface AudioEffect {
  id: number;
  audio_track_id: number;
  effect_name: string;
  parameters: Record<string, any>;
  order_index: number;
}
```

## API Versioning Policy (P01.9) ✅
- **Versioning:** All API endpoints include version in path: `/api/v1/projects`, `/api/v1/clips`
- **Deprecation:** Old versions deprecated via header: `Deprecation: true, Sunset: Sat, 31 Dec 2026 00:00:00 GMT`
- **Breaking changes:** New major version (v2) created, not in-place updates
- **Response format:** All responses include `version` field

## Database Schema Contracts (P01.10) ✅

**Core Tables:**
| Table | Purpose | Primary Key |
|-------|---------|-------------|
| `projects` | Project metadata | `id` |
| `tracks` | Timeline tracks | `id` |
| `clips` | Timeline clips | `id` |
| `keyframes` | Property keyframes | `id` |
| `effects` | Effect stacks | `id` |
| `nodes` | Compositor nodes | `id` |
| `connections` | Node wires | `id` |
| `render_jobs` | Render queue | `id` |
| `project_versions` | Version snapshots | `id` |

## Architecture Decision Records (ADRs) ✅
- **ADR-001:** Time Model (seconds canonical, frames for display)
- **ADR-002:** Zustand for application state (not Redux)
- **ADR-003:** SQLite for local persistence
- **ADR-004:** Flask REST API over JSON
- **ADR-005:** Two-workspace model (Cosmic node-graph, Crimson timeline)

## Verification
All contracts verified against existing codebase:
- ✅ `backend/system1_project_mgr.py` — project lifecycle
- ✅ `backend/system2_media_import.py` — media ingestion
- ✅ `backend/system3_timeline.py` — timeline editing
- ✅ `backend/system4_compositor.py` — composition engine
- ✅ `frontend/src/stores/workspaceStore.ts` — Zustand state

## Next: P02 Application Shell & Workspaces
Create the application shell with both Cosmic (node-graph) and Crimson (timeline) workspaces.
