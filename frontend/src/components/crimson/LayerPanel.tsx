import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/api/api-client.ts';

interface Layer {
  id: number;
  comp_id: number;
  name: string;
  layer_type: string;
  layer_order: number;
  parent_id: number | null;
  source_asset_id: string | null;
  source_comp_id: number | null;
  in_point: number;
  out_point: number;
  start_time: number;
  stretch: number;
  visible: boolean;
  locked: boolean;
  solo: boolean;
  audio_enabled: boolean;
  shy: boolean;
  quality: boolean;
  guide: boolean;
  is_adjustment: boolean;
  is_3d: boolean;
  motion_blur: boolean;
  continuous_rasterize: boolean;
  collapse_transformation: boolean;
  label: string;
  comment: string;
  blend_mode: string;
}

interface LayerPanelProps {
  compId: number;
  selectedLayerId: number | null;
  onSelectLayer: (layerId: number | null) => void;
}

/* ── Layer Panel ───────────────────────────────────────────────────
   Displays layers in a composition with switches, hierarchy, and CRUD.
   ────────────────────────────────────────────────────────────────── */

const LAYER_TYPE_ICONS: Record<string, string> = {
  footage: '🎬',
  image: '🖼',
  solid: '⬛',
  null: '○',
  text: 'T',
  shape: '◆',
  camera: '📷',
  light: '💡',
  adjustment: '⚙',
  audio: '🎵',
  composition: '📁',
};

const SWITCHES = [
  { key: 'visible', icon: '👁', title: 'Visible' },
  { key: 'locked', icon: '🔒', title: 'Locked' },
  { key: 'solo', icon: '◉', title: 'Solo' },
  { key: 'audio', icon: '🔊', title: 'Audio' },
  { key: 'shy', icon: '🙈', title: 'Shy' },
  { key: 'quality', icon: '⚡', title: 'Quality' },
  { key: 'guide', icon: '📐', title: 'Guide' },
  { key: 'is_adjustment', icon: '⚙', title: 'Adjustment' },
  { key: 'is_3d', icon: '🧊', title: '3D' },
  { key: 'motion_blur', icon: '💨', title: 'Motion Blur' },
  { key: 'continuous_rasterize', icon: '📐', title: 'Continuous Rasterize' },
  { key: 'collapse_transformation', icon: '📦', title: 'Collapse Transformation' },
];

export const LayerPanel: React.FC<LayerPanelProps> = ({ compId, selectedLayerId, onSelectLayer }) => {
  const [layers, setLayers] = useState<Layer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newLayerName, setNewLayerName] = useState('');
  const [newLayerType, setNewLayerType] = useState('footage');
  const [dragLayerId, setDragLayerId] = useState<number | null>(null);

  const fetchLayers = useCallback(async () => {
    if (!compId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.listLayers(compId, true);
      const layers: Layer[] = result.layers?.map((l: any) => ({
        ...l,
        parent_id: l.parent_id ?? null,
        source_comp_id: l.source_comp_id ?? null,
      })) || [];
      setLayers(layers);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load layers');
    } finally {
      setLoading(false);
    }
  }, [compId]);

  useEffect(() => {
    fetchLayers();
  }, [fetchLayers]);

  const handleCreate = async () => {
    if (!newLayerName.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await apiClient.createLayer(compId, {
        name: newLayerName.trim(),
        layer_type: newLayerType,
      });
      setShowCreate(false);
      setNewLayerName('');
      setNewLayerType('footage');
      await fetchLayers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create layer');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (layerId: number) => {
    if (!confirm('Delete this layer?')) return;
    setLoading(true);
    try {
      await apiClient.deleteLayer(layerId);
      if (selectedLayerId === layerId) onSelectLayer(null);
      await fetchLayers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete layer');
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicate = async (layerId: number) => {
    setLoading(true);
    try {
      await apiClient.duplicateLayer(layerId);
      await fetchLayers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to duplicate layer');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSwitch = async (layerId: number, switchName: string) => {
    try {
      await apiClient.toggleLayerSwitch(layerId, switchId(switchName));
      await fetchLayers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to toggle switch');
    }
  };

  const switchId = (switchName: string): string => {
    const map: Record<string, string> = {
      visible: 'visible',
      locked: 'locked',
      solo: 'solo',
      audio: 'audio',
      shy: 'shy',
      quality: 'quality',
      guide: 'guide',
      is_adjustment: 'adjustment',
      is_3d: 'is_3d',
      motion_blur: 'motion_blur',
      continuous_rasterize: 'continuous_rasterize',
      collapse_transformation: 'collapse_transformation',
    };
    return map[switchName] || switchName;
  };

  const handleMoveLayer = async (layerId: number, direction: 'up' | 'down') => {
    const ids = layers.map(l => l.id);
    const idx = ids.indexOf(layerId);
    if (direction === 'up' && idx > 0) {
      [ids[idx], ids[idx - 1]] = [ids[idx - 1], ids[idx]];
    } else if (direction === 'down' && idx < ids.length - 1) {
      [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
    } else {
      return;
    }
    setLoading(true);
    try {
      await apiClient.reorderLayers(compId, ids);
      await fetchLayers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reorder layers');
    } finally {
      setLoading(false);
    }
  };

  const handleDragStart = (layerId: number) => {
    setDragLayerId(layerId);
  };

  const handleDragOver = (e: React.DragEvent, targetId: number) => {
    e.preventDefault();
    if (dragLayerId === null || dragLayerId === targetId) return;
    const ids = layers.map(l => l.id);
    const fromIdx = ids.indexOf(dragLayerId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragLayerId);
    setLayers(prev => {
      const newLayers = [...prev];
      const sorted = ids.map(id => newLayers.find(l => l.id === id)!).filter(Boolean);
      return sorted;
    });
  };

  const handleDragEnd = async () => {
    if (dragLayerId === null) return;
    setDragLayerId(null);
    try {
      await apiClient.reorderLayers(compId, layers.map(l => l.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save layer order');
    }
  };

  const selectedLayer = layers.find(l => l.id === selectedLayerId);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
        <h3 className="text-xs font-semibold text-white/80">Layers</h3>
        <div className="flex gap-1">
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="px-2 py-0.5 text-[10px] rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 transition-colors"
          >
            + New
          </button>
          <button
            onClick={fetchLayers}
            className="px-2 py-0.5 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
          >
            ↻
          </button>
        </div>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="px-3 py-2 border-b border-white/5 bg-white/[0.02]">
          <div className="space-y-1.5">
            <input
              type="text"
              value={newLayerName}
              onChange={e => setNewLayerName(e.target.value)}
              placeholder="Layer name"
              className="w-full px-2 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-indigo-500/50"
            />
            <div className="flex gap-1">
              <select
                value={newLayerType}
                onChange={e => setNewLayerType(e.target.value)}
                className="flex-1 px-1.5 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/70 focus:outline-none"
              >
                <option value="footage">Footage</option>
                <option value="image">Image</option>
                <option value="solid">Solid</option>
                <option value="null">Null</option>
                <option value="text">Text</option>
                <option value="shape">Shape</option>
                <option value="camera">Camera</option>
                <option value="light">Light</option>
                <option value="adjustment">Adjustment</option>
                <option value="audio">Audio</option>
                <option value="composition">Composition</option>
              </select>
            </div>
            <div className="flex gap-1">
              <button
                onClick={handleCreate}
                disabled={loading}
                className="flex-1 px-2 py-1 text-[10px] rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 disabled:opacity-30 transition-colors"
              >
                Create
              </button>
              <button
                onClick={() => setShowCreate(false)}
                className="px-2 py-1 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-3 py-1.5 text-[10px] text-red-400 bg-red-500/10 border-b border-red-500/20">
          {error}
        </div>
      )}

      {/* Layer List */}
      <div className="flex-1 overflow-y-auto">
        {loading && layers.length === 0 ? (
          <div className="flex items-center justify-center h-20">
            <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : layers.length === 0 ? (
          <div className="flex items-center justify-center h-20 text-[10px] text-white/30">
            No layers yet
          </div>
        ) : (
          <div className="py-1">
            {layers.map((layer) => (
              <div
                key={layer.id}
                draggable
                onDragStart={() => handleDragStart(layer.id)}
                onDragOver={(e) => handleDragOver(e, layer.id)}
                onDragEnd={handleDragEnd}
                onClick={() => onSelectLayer(layer.id === selectedLayerId ? null : layer.id)}
                className={`group px-2 py-1 cursor-pointer transition-colors border-l-2 ${
                  selectedLayerId === layer.id
                    ? 'bg-indigo-500/15 border-indigo-500'
                    : 'hover:bg-white/[0.03] border-transparent'
                } ${layer.shy ? 'opacity-40' : ''}`}
              >
                <div className="flex items-center gap-1.5">
                  {/* Type Icon */}
                  <span className="text-[10px] w-4 text-center">
                    {LAYER_TYPE_ICONS[layer.layer_type] || '?'}
                  </span>

                  {/* Name */}
                  <span className="flex-1 text-[10px] font-medium text-white/80 truncate">
                    {layer.name}
                  </span>

                  {/* Actions */}
                  <div className="hidden group-hover:flex gap-0.5">
                    <button
                      onClick={e => { e.stopPropagation(); handleMoveLayer(layer.id, 'up'); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-white/5 hover:bg-white/10 text-white/50"
                      title="Move up"
                    >
                      ↑
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleMoveLayer(layer.id, 'down'); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-white/5 hover:bg-white/10 text-white/50"
                      title="Move down"
                    >
                      ↓
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDuplicate(layer.id); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-white/5 hover:bg-white/10 text-white/50"
                      title="Duplicate"
                    >
                      ⧉
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDelete(layer.id); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-red-500/10 hover:bg-red-500/20 text-red-400"
                      title="Delete"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Switches */}
                <div className="flex gap-0.5 mt-1 ml-5">
                  {SWITCHES.map(sw => {
                    const isActive = layer[sw.key as keyof Layer] as boolean;
                    return (
                      <button
                        key={sw.key}
                        onClick={e => { e.stopPropagation(); handleToggleSwitch(layer.id, sw.key); }}
                        className={`w-3.5 h-3.5 text-[7px] rounded flex items-center justify-center transition-colors ${
                          isActive
                            ? 'bg-indigo-500/30 text-indigo-300'
                            : 'bg-white/5 text-white/20 hover:bg-white/10'
                        }`}
                        title={sw.title}
                      >
                        {sw.icon}
                      </button>
                    );
                  })}
                </div>

                {/* Parent indicator */}
                {layer.parent_id && (
                  <div className="text-[8px] text-amber-400/60 ml-5 mt-0.5">
                    ↳ Child of Layer #{layer.parent_id}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Layer Details */}
      {selectedLayer && (
        <div className="border-t border-white/5 px-3 py-2">
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-[10px] font-semibold text-white/70">Properties</h4>
            <span className="text-[8px] text-white/30">ID: {selectedLayer.id}</span>
          </div>

          <div className="space-y-1 text-[9px]">
            <div className="flex justify-between">
              <span className="text-white/40">Type</span>
              <span className="text-white/70">{selectedLayer.layer_type}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">In/Out</span>
              <span className="text-white/70">{selectedLayer.in_point.toFixed(1)}s / {selectedLayer.out_point.toFixed(1)}s</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Start</span>
              <span className="text-white/70">{selectedLayer.start_time.toFixed(1)}s</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Stretch</span>
              <span className="text-white/70">{selectedLayer.stretch}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Blend Mode</span>
              <span className="text-white/70">{selectedLayer.blend_mode}</span>
            </div>
            {selectedLayer.source_asset_id && (
              <div className="flex justify-between">
                <span className="text-white/40">Source Asset</span>
                <span className="text-white/70 truncate max-w-[120px]">{selectedLayer.source_asset_id}</span>
              </div>
            )}
            {selectedLayer.source_comp_id && (
              <div className="flex justify-between">
                <span className="text-white/40">Source Comp</span>
                <span className="text-white/70">Comp #{selectedLayer.source_comp_id}</span>
              </div>
            )}
          </div>

          {/* Label & Comment */}
          <div className="mt-2 space-y-1">
            <input
              type="text"
              value={selectedLayer.label}
              onChange={e => {
                const updated = layers.map(l =>
                  l.id === selectedLayer.id ? { ...l, label: e.target.value } : l
                );
                setLayers(updated);
              }}
              onBlur={e => apiClient.updateLayer(selectedLayer.id, { label: e.target.value })}
              placeholder="Label..."
              className="w-full px-1.5 py-0.5 text-[9px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none"
            />
            <input
              type="text"
              value={selectedLayer.comment}
              onChange={e => {
                const updated = layers.map(l =>
                  l.id === selectedLayer.id ? { ...l, comment: e.target.value } : l
                );
                setLayers(updated);
              }}
              onBlur={e => apiClient.updateLayer(selectedLayer.id, { comment: e.target.value })}
              placeholder="Comment..."
              className="w-full px-1.5 py-0.5 text-[9px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
};
