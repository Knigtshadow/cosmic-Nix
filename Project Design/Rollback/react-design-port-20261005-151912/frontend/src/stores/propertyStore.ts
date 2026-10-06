import { create } from 'zustand';
import { apiClient } from '@/api/api-client.ts';
import { useSelectionStore } from './selectionStore.ts';

/* ── Property Store ─────────────────────────────────────────────────
   Manages real property values for the selected object.
   Fetches from backend, caches locally, and syncs changes back.
   ────────────────────────────────────────────────────────────────── */

interface PropertyValue {
  key: string;
  value: unknown;
  type: string;
  dirty: boolean;
}

interface PropertyState {
  values: Record<string, PropertyValue>;
  loading: boolean;
  error: string | null;
  fetchProperties: (type: string, id: number | null) => Promise<void>;
  setProperty: (key: string, value: unknown) => void;
  saveProperties: () => Promise<void>;
  clearProperties: () => void;
}

export const usePropertyStore = create<PropertyState>()((set, get) => ({
  values: {},
  loading: false,
  error: null,

  fetchProperties: async (type, id) => {
    set({ loading: true, error: null });
    try {
      let values: Record<string, PropertyValue> = {};

      // Route to appropriate API based on selection type
      switch (type) {
        case 'project':
        case 'composition': {
          const response = await apiClient.getProject(id ?? 0);
          if (response.success) {
            const project = response.project as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(project)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
          break;
        }
        case 'clip':
        case 'video-layer':
        case 'audio-layer': {
          const response = await apiClient.getTimeline(id ?? 0);
          if (response.success) {
            const timeline = response.timeline as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(timeline)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
          break;
        }
        case 'keyframe': {
          const response = await apiClient.getGraphCurves(id ?? 0);
          if (response.success) {
            const curves = response.curves as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(curves)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
          break;
        }
        case 'effect': {
          const response = await apiClient.browseEffectsVFX();
          if (response.success) {
            const effects = response.effects as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(effects)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
          break;
        }
        case 'render-job': {
          const response = await apiClient.getRenderJob(id ?? 0);
          if (response.success) {
            const job = response.job as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(job)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
          break;
        }
        default:
          // For unsupported types, use project as fallback
          const response = await apiClient.getProject(id ?? 0);
          if (response.success) {
            const project = response.project as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(project)) {
              if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                values[key] = { key, value, type: typeof value, dirty: false };
              }
            }
          }
      }

      set({ values, loading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Unknown error', loading: false });
    }
  },

  setProperty: (key, value) =>
    set((s) => ({
      values: {
        ...s.values,
        [key]: {
          key,
          value,
          type: typeof value,
          dirty: true,
        },
      },
    })),

  saveProperties: async () => {
    const { values } = get();
    const { current } = useSelectionStore.getState();

    // Collect dirty properties
    const dirtyProps: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(values)) {
      if (prop.dirty) {
        dirtyProps[key] = prop.value;
      }
    }

    if (Object.keys(dirtyProps).length === 0) return;

    try {
      // Save to backend
      const response = await apiClient.updateProject(current.id ?? 0, dirtyProps);
      if (response.success) {
        // Mark all as clean
        set((s) => {
          const newValues = { ...s.values };
          for (const key of Object.keys(dirtyProps)) {
            if (newValues[key]) {
              newValues[key] = { ...newValues[key], dirty: false };
            }
          }
          return { values: newValues };
        });
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Save failed' });
    }
  },

  clearProperties: () => set({ values: {}, loading: false, error: null }),
}));

/* ── Hook: Auto-fetch properties on selection change ───────────────── */

let lastFetchedId: number | null = null;

export function useAutoFetchProperties() {
  const { current } = useSelectionStore();
  const { fetchProperties, clearProperties } = usePropertyStore();

  // Trigger fetch when selection changes
  if (current.id !== lastFetchedId) {
    lastFetchedId = current.id;
    if (current.id !== null) {
      fetchProperties(current.type, current.id);
    } else {
      clearProperties();
    }
  }
}
