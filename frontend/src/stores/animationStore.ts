import { create } from 'zustand';

/* ── Animation Store (Astral Motion) ─────────────────────────────────
   Manages keyframes, property animation state, layer switches,
   and timeline work area for After Effects-style motion graphics.
   ────────────────────────────────────────────────────────────────── */

export type InterpolationType = 'linear' | 'bezier' | 'hold';

export interface Keyframe {
  id: string;
  frame: number;
  value: number | number[];
  inInterp: InterpolationType;
  outInterp: InterpolationType;
  inTangent?: [number, number];   // [frameOffset, valueOffset]
  outTangent?: [number, number];
  spatialIn?: [number, number];   // Spatial bezier tangent [dx, dy]
  spatialOut?: [number, number];
}

export interface AnimatedProperty {
  path: string;       // e.g. "transform.position" or "transform.opacity"
  name: string;
  animated: boolean;  // stopwatch armed
  keyframes: Keyframe[];
}

export interface LayerSwitches {
  visible: boolean;
  solo: boolean;
  locked: boolean;
  shy: boolean;
  is3D: boolean;
  motionBlur: boolean;
  blendMode: string;
  parentId: number | null;
  labelColor: string;
}

export const DEFAULT_SWITCHES: LayerSwitches = {
  visible: true,
  solo: false,
  locked: false,
  shy: false,
  is3D: false,
  motionBlur: false,
  blendMode: 'Normal',
  parentId: null,
  labelColor: '#38bdf8',
};

interface AnimationStoreState {
  // Layer ID -> (Property Path -> AnimatedProperty)
  properties: Record<number, Record<string, AnimatedProperty>>;

  // Layer ID -> LayerSwitches
  switches: Record<number, LayerSwitches>;

  // Selected keyframe IDs
  selectedKeyframeIds: Set<string>;

  // Timeline work area [startFrame, endFrame]
  workArea: { inFrame: number; outFrame: number };

  // Actions
  toggleStopwatch: (layerId: number, propPath: string, currentFrame: number, defaultValue: number | number[]) => void;
  addOrUpdateKeyframe: (layerId: number, propPath: string, frame: number, value: number | number[]) => void;
  removeKeyframe: (layerId: number, propPath: string, keyframeId: string) => void;
  moveKeyframes: (deltaFrames: number) => void;
  deleteSelectedKeyframes: () => void;
  selectKeyframe: (keyframeId: string, multiSelect?: boolean) => void;
  clearKeyframeSelection: () => void;
  setKeyframeInterpolation: (keyframeId: string, interp: InterpolationType) => void;
  setLayerSwitch: (layerId: number, patch: Partial<LayerSwitches>) => void;
  setWorkArea: (inFrame: number, outFrame: number) => void;
  getLayerSwitches: (layerId: number) => LayerSwitches;
  getAnimatedProperty: (layerId: number, propPath: string) => AnimatedProperty | undefined;
}

export const useAnimationStore = create<AnimationStoreState>((set, get) => ({
  properties: {
    // Seed default animated properties for initial demo layer (Layer 1)
    1: {
      'transform.position': {
        path: 'transform.position',
        name: 'Position',
        animated: true,
        keyframes: [
          { id: 'kf-1', frame: 0, value: [960, 540], inInterp: 'bezier', outInterp: 'bezier' },
          { id: 'kf-2', frame: 48, value: [1120, 480], inInterp: 'bezier', outInterp: 'bezier' },
          { id: 'kf-3', frame: 96, value: [960, 540], inInterp: 'bezier', outInterp: 'bezier' },
        ],
      },
      'transform.scale': {
        path: 'transform.scale',
        name: 'Scale',
        animated: true,
        keyframes: [
          { id: 'kf-4', frame: 0, value: 100, inInterp: 'bezier', outInterp: 'bezier' },
          { id: 'kf-5', frame: 48, value: 125, inInterp: 'bezier', outInterp: 'bezier' },
          { id: 'kf-6', frame: 96, value: 100, inInterp: 'bezier', outInterp: 'bezier' },
        ],
      },
    },
    2: {
      'transform.rotation': {
        path: 'transform.rotation',
        name: 'Rotation',
        animated: true,
        keyframes: [
          { id: 'kf-7', frame: 0, value: 0, inInterp: 'linear', outInterp: 'linear' },
          { id: 'kf-8', frame: 120, value: 360, inInterp: 'linear', outInterp: 'linear' },
        ],
      },
    },
  },

  switches: {
    1: { ...DEFAULT_SWITCHES, is3D: true, motionBlur: true, labelColor: '#38bdf8' },
    2: { ...DEFAULT_SWITCHES, is3D: true, labelColor: '#a855f7' },
    3: { ...DEFAULT_SWITCHES, labelColor: '#ec4899' },
    4: { ...DEFAULT_SWITCHES, labelColor: '#10b981' },
    5: { ...DEFAULT_SWITCHES, labelColor: '#f59e0b' },
    6: { ...DEFAULT_SWITCHES, labelColor: '#6366f1' },
    7: { ...DEFAULT_SWITCHES, labelColor: '#06b6d4' },
    8: { ...DEFAULT_SWITCHES, labelColor: '#8b5cf6' },
  },

  selectedKeyframeIds: new Set(),
  workArea: { inFrame: 0, outFrame: 240 },

  toggleStopwatch: (layerId, propPath, currentFrame, defaultValue) => {
    set((state) => {
      const layerProps = state.properties[layerId] || {};
      const existing = layerProps[propPath];
      const currentlyAnimated = !!existing?.animated;

      if (currentlyAnimated) {
        // Disarm stopwatch: turn off animation, clear keyframes
        return {
          properties: {
            ...state.properties,
            [layerId]: {
              ...layerProps,
              [propPath]: {
                ...existing,
                animated: false,
                keyframes: [],
              },
            },
          },
        };
      } else {
        // Arm stopwatch: drop first keyframe at playhead
        const newKf: Keyframe = {
          id: `kf-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          frame: currentFrame,
          value: defaultValue,
          inInterp: 'bezier',
          outInterp: 'bezier',
        };

        return {
          properties: {
            ...state.properties,
            [layerId]: {
              ...layerProps,
              [propPath]: {
                path: propPath,
                name: propPath.split('.').pop() || propPath,
                animated: true,
                keyframes: [newKf],
              },
            },
          },
        };
      }
    });
  },

  addOrUpdateKeyframe: (layerId, propPath, frame, value) => {
    set((state) => {
      const layerProps = state.properties[layerId] || {};
      const existing = layerProps[propPath] || {
        path: propPath,
        name: propPath.split('.').pop() || propPath,
        animated: true,
        keyframes: [],
      };

      const existingIndex = existing.keyframes.findIndex((k) => k.frame === frame);
      let updatedKeyframes: Keyframe[];

      if (existingIndex >= 0) {
        updatedKeyframes = [...existing.keyframes];
        updatedKeyframes[existingIndex] = {
          ...updatedKeyframes[existingIndex],
          value,
        };
      } else {
        const newKf: Keyframe = {
          id: `kf-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          frame,
          value,
          inInterp: 'bezier',
          outInterp: 'bezier',
        };
        updatedKeyframes = [...existing.keyframes, newKf].sort((a, b) => a.frame - b.frame);
      }

      return {
        properties: {
          ...state.properties,
          [layerId]: {
            ...layerProps,
            [propPath]: {
              ...existing,
              animated: true,
              keyframes: updatedKeyframes,
            },
          },
        },
      };
    });
  },

  removeKeyframe: (layerId, propPath, keyframeId) => {
    set((state) => {
      const layerProps = state.properties[layerId];
      if (!layerProps || !layerProps[propPath]) return state;

      const prop = layerProps[propPath];
      const remaining = prop.keyframes.filter((k) => k.id !== keyframeId);

      return {
        properties: {
          ...state.properties,
          [layerId]: {
            ...layerProps,
            [propPath]: {
              ...prop,
              keyframes: remaining,
              animated: remaining.length > 0,
            },
          },
        },
      };
    });
  },

  moveKeyframes: (deltaFrames) => {
    const { selectedKeyframeIds } = get();
    if (selectedKeyframeIds.size === 0 || deltaFrames === 0) return;

    set((state) => {
      const newProps: Record<number, Record<string, AnimatedProperty>> = {};

      Object.entries(state.properties).forEach(([layerIdStr, props]) => {
        const layerId = Number(layerIdStr);
        newProps[layerId] = {};

        Object.entries(props).forEach(([path, prop]) => {
          newProps[layerId][path] = {
            ...prop,
            keyframes: prop.keyframes
              .map((kf) => (selectedKeyframeIds.has(kf.id) ? { ...kf, frame: Math.max(0, kf.frame + deltaFrames) } : kf))
              .sort((a, b) => a.frame - b.frame),
          };
        });
      });

      return { properties: newProps };
    });
  },

  deleteSelectedKeyframes: () => {
    const { selectedKeyframeIds } = get();
    if (selectedKeyframeIds.size === 0) return;

    set((state) => {
      const newProps: Record<number, Record<string, AnimatedProperty>> = {};

      Object.entries(state.properties).forEach(([layerIdStr, props]) => {
        const layerId = Number(layerIdStr);
        newProps[layerId] = {};

        Object.entries(props).forEach(([path, prop]) => {
          const remaining = prop.keyframes.filter((k) => !selectedKeyframeIds.has(k.id));
          newProps[layerId][path] = {
            ...prop,
            keyframes: remaining,
            animated: remaining.length > 0,
          };
        });
      });

      return {
        properties: newProps,
        selectedKeyframeIds: new Set(),
      };
    });
  },

  selectKeyframe: (keyframeId, multiSelect = false) => {
    set((state) => {
      const next = multiSelect ? new Set(state.selectedKeyframeIds) : new Set<string>();
      if (next.has(keyframeId)) {
        next.delete(keyframeId);
      } else {
        next.add(keyframeId);
      }
      return { selectedKeyframeIds: next };
    });
  },

  clearKeyframeSelection: () => {
    set({ selectedKeyframeIds: new Set() });
  },

  setKeyframeInterpolation: (keyframeId, interp) => {
    set((state) => {
      const newProps: Record<number, Record<string, AnimatedProperty>> = {};

      Object.entries(state.properties).forEach(([layerIdStr, props]) => {
        const layerId = Number(layerIdStr);
        newProps[layerId] = {};

        Object.entries(props).forEach(([path, prop]) => {
          newProps[layerId][path] = {
            ...prop,
            keyframes: prop.keyframes.map((kf) =>
              kf.id === keyframeId ? { ...kf, inInterp: interp, outInterp: interp } : kf
            ),
          };
        });
      });

      return { properties: newProps };
    });
  },

  setLayerSwitch: (layerId, patch) => {
    set((state) => ({
      switches: {
        ...state.switches,
        [layerId]: {
          ...(state.switches[layerId] || DEFAULT_SWITCHES),
          ...patch,
        },
      },
    }));
  },

  setWorkArea: (inFrame, outFrame) => {
    set({ workArea: { inFrame: Math.min(inFrame, outFrame), outFrame: Math.max(inFrame, outFrame) } });
  },

  getLayerSwitches: (layerId) => {
    return get().switches[layerId] || DEFAULT_SWITCHES;
  },

  getAnimatedProperty: (layerId, propPath) => {
    return get().properties[layerId]?.[propPath];
  },
}));
