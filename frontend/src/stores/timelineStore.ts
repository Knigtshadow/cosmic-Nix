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
        const timeline = timelineRes.timeline as { tracks?: TimelineTrack[] };
        set({
          tracks: timeline.tracks ?? [],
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
                  clips: [...t.clips, {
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
