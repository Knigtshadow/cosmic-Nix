import { create } from 'zustand';
import { apiClient } from '@/api/api-client.ts';

/* ── Timeline Store ─────────────────────────────────────────────────
   Manages timeline state connected to the real backend API.
   Replaces hardcoded TimelineShell data with live backend state.
   ────────────────────────────────────────────────────────────────── */

export interface TimelineTrack {
  id: number;
  name: string;
  track_type: string;
  index: number;
  clips: TimelineClip[];
}

export interface TimelineClip {
  id: number;
  track_id: number;
  name: string;
  start_frame: number;
  duration_frames: number;
  in_point?: number;
  out_point?: number;
  source_path?: string;
}

export interface TimelineMarker {
  id: number;
  name: string;
  frame: number;
  color?: string;
  note?: string;
}

/* ── Canonical time model ────────────────────────────────────────────
   The backend stores clip timing as CONTINUOUS SECONDS (`start_time`,
   `duration`) while the timeline UI works in FRAMES. Frames are the single
   canonical unit inside the frontend; conversion happens exactly once, here
   at the API boundary, so no component ever mixes the two.
   ------------------------------------------------------------------ */

export const DEFAULT_FPS = 24;

/** Convert seconds to whole frames at the given frame rate. */
export function secondsToFrames(seconds: number, fps: number): number {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return 0;
  const rate = Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FPS;
  return Math.round(s * rate);
}

/** Convert frames back to seconds (used when writing to the backend). */
export function framesToSeconds(frames: number, fps: number): number {
  const f = Number(frames);
  if (!Number.isFinite(f) || f <= 0) return 0;
  const rate = Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FPS;
  return f / rate;
}

/**
 * Normalise a raw `/api/timeline/<id>` payload into the frontend domain model.
 *
 * The backend returns tracks WITHOUT a `clips` key and a separate FLAT clip
 * list keyed by `track_id`, with timing in seconds. Reading `track.clips.map()`
 * straight off the wire therefore throws
 * "Cannot read properties of undefined (reading 'map')".
 * This function is the single place that bridges the two shapes.
 */
export function normalizeTimeline(raw: unknown): { tracks: TimelineTrack[]; fps: number } {
  const src = (raw ?? {}) as {
    tracks?: unknown;
    clips?: unknown;
    fps?: unknown;
  };

  const fps = Number(src.fps) > 0 ? Number(src.fps) : DEFAULT_FPS;
  const rawTracks = Array.isArray(src.tracks) ? src.tracks : [];
  const rawClips = Array.isArray(src.clips) ? src.clips : [];

  // Group the flat clip list by track_id.
  const clipsByTrack = new Map<number, TimelineClip[]>();
  for (const c of rawClips as Record<string, unknown>[]) {
    const trackId = Number(c?.track_id);
    if (!Number.isFinite(trackId)) continue;
    const list = clipsByTrack.get(trackId) ?? [];
    list.push({
      id: Number(c.id),
      track_id: trackId,
      name: String(c.name ?? 'Clip'),
      start_frame: secondsToFrames(Number(c.start_time), fps),
      duration_frames: secondsToFrames(Number(c.duration), fps),
      in_point: Number.isFinite(Number(c.in_point)) ? Number(c.in_point) : undefined,
      out_point: Number.isFinite(Number(c.out_point)) ? Number(c.out_point) : undefined,
      source_path: typeof c.source_path === 'string' ? c.source_path : undefined,
    });
    clipsByTrack.set(trackId, list);
  }

  const tracks: TimelineTrack[] = (rawTracks as Record<string, unknown>[]).map((t, i) => {
    const id = Number(t.id);
    const order = Number(t.index_order);
    return {
      id,
      name: String(t.name ?? `Track ${i + 1}`),
      track_type: String(t.track_type ?? 'video'),
      // Backend calls this `index_order`; the UI calls it `index`.
      index: Number.isFinite(order) ? order : i,
      clips: clipsByTrack.get(id) ?? [],
    };
  });

  return { tracks, fps };
}

interface TimelineState {
  projectId: number | null;
  tracks: TimelineTrack[];
  markers: TimelineMarker[];
  currentFrame: number;
  durationFrames: number;
  isPlaying: boolean;
  playbackRate: number;
  loading: boolean;
  error: string | null;

  // Actions
  loadTimeline: (projectId: number) => Promise<void>;
  setPlayhead: (frame: number) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  stop: () => Promise<void>;
  step: (frames: number) => Promise<void>;
  addTrack: (name: string, trackType: string) => Promise<void>;
  addClip: (trackId: number, name: string, startFrame: number, durationFrames: number) => Promise<void>;
  splitClip: (clipId: number, frame: number) => Promise<void>;
  rippleDelete: (trackId: number, startFrame: number, durationFrames: number) => Promise<void>;
  addMarker: (name: string, frame: number, color?: string) => Promise<void>;
  clearError: () => void;
}

export const useTimelineStore = create<TimelineState>()((set, get) => ({
  projectId: null,
  tracks: [],
  markers: [],
  currentFrame: 0,
  durationFrames: 3600,
  isPlaying: false,
  playbackRate: 1,
  loading: false,
  error: null,

  loadTimeline: async (projectId) => {
    set({ loading: true, error: null, projectId });
    try {
      const [timelineRes, markersRes, durationRes] = await Promise.all([
        apiClient.getTimeline(projectId),
        apiClient.getTimelineMarkers(projectId),
        apiClient.getTimelineDuration(projectId),
      ]);

      if (timelineRes.success) {
        // Single bridge from the wire format (flat clips, seconds, index_order)
        // to the frontend domain model (nested clips, frames, index).
        const { tracks } = normalizeTimeline(timelineRes.timeline);
        set({
          tracks,
          markers: markersRes.success ? (markersRes.markers as TimelineMarker[]) : [],
          durationFrames: durationRes.success ? durationRes.duration_frames : 3600,
          loading: false,
        });
      } else {
        set({ error: 'Failed to load timeline', loading: false });
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Unknown error', loading: false });
    }
  },

  setPlayhead: async (frame) => {
    set({ currentFrame: frame });
    const { projectId } = get();
    if (projectId !== null) {
      try {
        await apiClient.setPlayhead(projectId, frame);
      } catch {
        // Silent fail for playhead updates (high frequency)
      }
    }
  },

  play: async () => {
    set({ isPlaying: true });
    const { projectId } = get();
    if (projectId !== null) {
      try {
        await apiClient.playTimeline(projectId);
      } catch {
        // Silent fail
      }
    }
  },

  pause: async () => {
    set({ isPlaying: false });
    const { projectId } = get();
    if (projectId !== null) {
      try {
        await apiClient.pauseTimeline(projectId);
      } catch {
        // Silent fail
      }
    }
  },

  stop: async () => {
    set({ isPlaying: false, currentFrame: 0 });
    const { projectId } = get();
    if (projectId !== null) {
      try {
        await apiClient.stopTimeline(projectId);
      } catch {
        // Silent fail
      }
    }
  },

  step: async (frames) => {
    const { currentFrame, durationFrames } = get();
    const newFrame = Math.max(0, Math.min(durationFrames, currentFrame + frames));
    await get().setPlayhead(newFrame);
  },

  addTrack: async (name, trackType) => {
    const { projectId, tracks } = get();
    if (projectId === null) return;
    try {
      const response = await apiClient.addTimelineTrack(projectId, {
        name,
        track_type: trackType,
        index: tracks.length,
      });
      if (response.success) {
        set((s) => ({
          tracks: [...s.tracks, {
            id: response.track_id,
            name,
            track_type: trackType,
            index: tracks.length,
            clips: [],
          }],
        }));
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to add track' });
    }
  },

  addClip: async (trackId, name, startFrame, durationFrames) => {
    const { projectId } = get();
    if (projectId === null) return;
    try {
      const response = await apiClient.addTimelineClip(projectId, {
        track_id: trackId,
        name,
        start_frame: startFrame,
        duration_frames: durationFrames,
      });
      if (response.success) {
        set((s) => ({
          tracks: s.tracks.map((t) =>
            t.id === trackId
              ? {
                  ...t,
                  clips: [...(t.clips ?? []), {
                    id: response.clip_id,
                    track_id: trackId,
                    name,
                    start_frame: startFrame,
                    duration_frames: durationFrames,
                  }],
                }
              : t
          ),
        }));
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to add clip' });
    }
  },

  splitClip: async (clipId, frame) => {
    const { projectId } = get();
    if (projectId === null) return;
    try {
      await apiClient.splitTimelineClip(projectId, clipId, frame);
      // Reload timeline to get updated clips
      await get().loadTimeline(projectId);
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to split clip' });
    }
  },

  rippleDelete: async (trackId, startFrame, durationFrames) => {
    const { projectId } = get();
    if (projectId === null) return;
    try {
      await apiClient.rippleDelete(projectId, trackId, startFrame, durationFrames);
      await get().loadTimeline(projectId);
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to ripple delete' });
    }
  },

  addMarker: async (name, frame, color) => {
    const { projectId } = get();
    if (projectId === null) return;
    try {
      const response = await apiClient.addTimelineMarker(projectId, { name, frame, color });
      if (response.success) {
        set((s) => ({
          markers: [...s.markers, { id: response.marker_id, name, frame, color }],
        }));
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to add marker' });
    }
  },

  clearError: () => set({ error: null }),
}));
