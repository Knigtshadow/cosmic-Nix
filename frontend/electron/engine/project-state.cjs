'use strict';

/**
 * Authoritative Project State & Immutable Snapshot Undo/Redo Store.
 * Hosted strictly inside the crash-isolated utilityProcess so project state
 * and history never bloat or depend on the Renderer V8 heap.
 */

const crypto = require('crypto');

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createDefaultProject() {
  return {
    id: 'proj_default',
    name: 'Untitled Project',
    colorSpace: {
      workingSpace: 'ACEScg',
      viewTransform: 'sRGB',
      bitDepth: 32,
    },
    activeCompId: 'comp_main',
    compositions: {
      comp_main: {
        id: 'comp_main',
        name: 'Main Comp',
        width: 1920,
        height: 1080,
        fps: 30,
        durationSec: 10,
        backgroundColor: [0.02, 0.024, 0.043, 1.0],
        layers: [],
      },
    },
  };
}

class AuthoritativeProjectStore {
  constructor(maxHistory = 100) {
    this.maxHistory = maxHistory;
    this.state = createDefaultProject();
    this.revision = 1;
    this.undoStack = [];
    this.redoStack = [];
  }

  _pushUndo(label) {
    this.undoStack.push({
      label,
      revision: this.revision,
      snapshot: deepClone(this.state),
    });
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  _bump() {
    this.revision += 1;
    return this.getSummary();
  }

  getSummary() {
    const comp = this.state.compositions[this.state.activeCompId];
    return {
      revision: this.revision,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      activeCompId: this.state.activeCompId,
      layerCount: comp ? comp.layers.length : 0,
    };
  }

  getSnapshot() {
    return {
      ...this.getSummary(),
      project: deepClone(this.state),
    };
  }

  getActiveComp() {
    return this.state.compositions[this.state.activeCompId] || null;
  }

  mutate(action) {
    if (!action || typeof action.type !== 'string') {
      return { ok: false, error: 'Invalid mutation action' };
    }

    const compId = action.compId || this.state.activeCompId;
    const comp = this.state.compositions[compId];

    switch (action.type) {
      case 'LoadProject': {
        this._pushUndo('LoadProject');
        this.state = action.project ? deepClone(action.project) : createDefaultProject();
        return { ok: true, ...this._bump() };
      }

      case 'SetCompSettings': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        this._pushUndo('SetCompSettings');
        const patch = action.settings || {};
        if (Number.isFinite(patch.width)) comp.width = Math.max(16, Math.floor(patch.width));
        if (Number.isFinite(patch.height)) comp.height = Math.max(16, Math.floor(patch.height));
        if (Number.isFinite(patch.fps)) comp.fps = Math.max(1, Number(patch.fps));
        if (Number.isFinite(patch.durationSec)) comp.durationSec = Math.max(0.1, Number(patch.durationSec));
        if (typeof patch.name === 'string') comp.name = patch.name;
        return { ok: true, ...this._bump() };
      }

      case 'AddLayer': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        this._pushUndo('AddLayer');
        const layerInput = action.layer || {};
        const id = layerInput.id || `layer_${crypto.randomBytes(4).toString('hex')}`;
        const layer = {
          id,
          name: layerInput.name || `Layer ${comp.layers.length + 1}`,
          kind: layerInput.kind || 'raster', // 'raster' | 'vector' | 'text' | 'solid' | 'adjustment' | 'precomp'
          continuouslyRasterized: Boolean(
            layerInput.continuouslyRasterized ?? (layerInput.kind === 'vector' || layerInput.kind === 'text')
          ),
          visible: layerInput.visible !== false,
          inPoint: Number(layerInput.inPoint ?? 0),
          outPoint: Number(layerInput.outPoint ?? comp.durationSec),
          blendMode: layerInput.blendMode || 'normal',
          opacity: Number(layerInput.opacity ?? 1.0),
          transform: {
            position: [0, 0],
            anchor: [0, 0],
            scale: [1, 1],
            rotation: 0,
            ...(layerInput.transform || {}),
          },
          masks: Array.isArray(layerInput.masks) ? deepClone(layerInput.masks) : [],
          effects: Array.isArray(layerInput.effects) ? deepClone(layerInput.effects) : [],
          keyframes: layerInput.keyframes ? deepClone(layerInput.keyframes) : {},
          expressions: layerInput.expressions ? deepClone(layerInput.expressions) : {},
          color: layerInput.color || [0.35, 0.55, 0.95, 1.0],
          mediaPath: layerInput.mediaPath || null,
          vectorShapes: Array.isArray(layerInput.vectorShapes) ? deepClone(layerInput.vectorShapes) : [],
        };
        const index = Number.isInteger(action.index)
          ? Math.max(0, Math.min(comp.layers.length, action.index))
          : comp.layers.length;
        comp.layers.splice(index, 0, layer);
        return { ok: true, layerId: id, ...this._bump() };
      }

      case 'UpdateLayer': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        const idx = comp.layers.findIndex((l) => l.id === action.layerId);
        if (idx === -1) return { ok: false, error: `Layer ${action.layerId} not found` };
        this._pushUndo('UpdateLayer');
        const target = comp.layers[idx];
        const patch = action.patch || {};
        if (patch.transform && typeof patch.transform === 'object') {
          target.transform = { ...target.transform, ...patch.transform };
        }
        for (const key of Object.keys(patch)) {
          if (key !== 'transform' && key !== 'id') {
            target[key] = deepClone(patch[key]);
          }
        }
        return { ok: true, layerId: target.id, ...this._bump() };
      }

      case 'RemoveLayer': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        const idx = comp.layers.findIndex((l) => l.id === action.layerId);
        if (idx === -1) return { ok: false, error: `Layer ${action.layerId} not found` };
        this._pushUndo('RemoveLayer');
        comp.layers.splice(idx, 1);
        return { ok: true, ...this._bump() };
      }

      case 'MoveKeyframe': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        const layer = comp.layers.find((l) => l.id === action.layerId);
        if (!layer) return { ok: false, error: `Layer ${action.layerId} not found` };
        this._pushUndo('MoveKeyframe');
        const prop = String(action.property || 'opacity');
        if (!Array.isArray(layer.keyframes[prop])) {
          layer.keyframes[prop] = [];
        }
        const list = layer.keyframes[prop];
        const kfIdx = list.findIndex((k) => k.id === action.keyframeId);
        if (kfIdx >= 0) {
          list[kfIdx].time = Number(action.time);
          if (action.value !== undefined) list[kfIdx].value = deepClone(action.value);
        } else {
          list.push({
            id: action.keyframeId || `kf_${crypto.randomBytes(3).toString('hex')}`,
            time: Number(action.time) || 0,
            value: deepClone(action.value),
            easing: action.easing || 'linear',
          });
        }
        list.sort((a, b) => a.time - b.time);
        return { ok: true, ...this._bump() };
      }

      case 'SetExpression': {
        if (!comp) return { ok: false, error: `Comp ${compId} not found` };
        const layer = comp.layers.find((l) => l.id === action.layerId);
        if (!layer) return { ok: false, error: `Layer ${action.layerId} not found` };
        this._pushUndo('SetExpression');
        if (!layer.expressions) layer.expressions = {};
        if (!action.source) {
          delete layer.expressions[action.property];
        } else {
          layer.expressions[action.property] = String(action.source);
        }
        return { ok: true, ...this._bump() };
      }

      case 'SetColorSpace': {
        this._pushUndo('SetColorSpace');
        this.state.colorSpace = { ...this.state.colorSpace, ...(action.colorSpace || {}) };
        return { ok: true, ...this._bump() };
      }

      default:
        return { ok: false, error: `Unknown mutation type: ${action.type}` };
    }
  }

  undo() {
    if (this.undoStack.length === 0) {
      return { ok: false, error: 'Nothing to undo', ...this.getSummary() };
    }
    const prev = this.undoStack.pop();
    this.redoStack.push({
      label: prev.label,
      revision: this.revision,
      snapshot: deepClone(this.state),
    });
    this.state = prev.snapshot;
    this.revision += 1;
    return { ok: true, undone: prev.label, ...this.getSummary() };
  }

  redo() {
    if (this.redoStack.length === 0) {
      return { ok: false, error: 'Nothing to redo', ...this.getSummary() };
    }
    const next = this.redoStack.pop();
    this.undoStack.push({
      label: next.label,
      revision: this.revision,
      snapshot: deepClone(this.state),
    });
    this.state = next.snapshot;
    this.revision += 1;
    return { ok: true, redone: next.label, ...this.getSummary() };
  }
}

module.exports = {
  AuthoritativeProjectStore,
  createDefaultProject,
};
