import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/api/api-client.ts';
import { getBackendProjectId } from '@/engines/projectEngine.ts';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';

interface Composition {
  id: number;
  project_id: number;
  name: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  parent_comp_id: number | null;
  status: string;
  display_offset: number;
  work_area_start: number;
  work_area_end: number;
}

interface CompositionLayer {
  id: number;
  comp_id: number;
  layer_order: number;
  layer_type: string;
  name: string;
  source_comp_id: number | null;
  source_node_id: number | null;
}

/* ── Composition Panel ──────────────────────────────────────────────
   Manages compositions: list, create, select, nest, layers.
   ────────────────────────────────────────────────────────────────── */

export const CompositionPanel: React.FC = () => {
  const { selectedCompId, setSelectedCompId } = useWorkspaceStore();
  const [compositions, setCompositions] = useState<Composition[]>([]);
  const [layers, setLayers] = useState<CompositionLayer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWidth, setNewWidth] = useState(1920);
  const [newHeight, setNewHeight] = useState(1080);
  const [newFps, setNewFps] = useState(30);
  const [newDuration, setNewDuration] = useState(10);
  const [nestParentId, setNestParentId] = useState<number | null>(null);

  const fetchCompositions = useCallback(async () => {
    const projectId = getBackendProjectId();
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.listCompositions(projectId);
      const comps: Composition[] = result.compositions?.map((c: any) => ({
        ...c,
        parent_comp_id: c.parent_comp_id ?? null,
      })) || [];
      setCompositions(comps);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load compositions');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLayers = useCallback(async (compId: number) => {
    try {
      const result = await apiClient.getCompositionLayers(compId);
      const layers: CompositionLayer[] = result.layers?.map((l: any) => ({
        ...l,
        source_comp_id: l.source_comp_id ?? null,
        source_node_id: l.source_node_id ?? null,
      })) || [];
      setLayers(layers);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load layers');
    }
  }, []);

  useEffect(() => {
    fetchCompositions();
  }, [fetchCompositions]);

  useEffect(() => {
    if (selectedCompId) {
      fetchLayers(selectedCompId);
    }
  }, [selectedCompId, fetchLayers]);

  const handleCreate = async () => {
    const projectId = getBackendProjectId();
    if (!projectId) {
      setError('No backend project ID. Save first.');
      return;
    }
    if (!newName.trim()) {
      setError('Composition name is required');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.createComposition(projectId, {
        name: newName.trim(),
        width: newWidth,
        height: newHeight,
        fps: newFps,
        duration: newDuration,
      });
      setShowCreate(false);
      setNewName('');
      await fetchCompositions();
      setSelectedCompId(result.composition_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create composition');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (compId: number) => {
    if (!confirm('Delete this composition?')) return;
    setLoading(true);
    setError(null);
    try {
      await apiClient.deleteComposition(compId);
      if (selectedCompId === compId) {
        setSelectedCompId(null);
        setLayers([]);
      }
      await fetchCompositions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete composition');
    } finally {
      setLoading(false);
    }
  };

  const handleDuplicate = async (compId: number) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.duplicateComposition(compId);
      await fetchCompositions();
      setSelectedCompId(result.composition_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to duplicate composition');
    } finally {
      setLoading(false);
    }
  };

  const handleNest = async () => {
    if (!selectedCompId || !nestParentId) return;
    if (selectedCompId === nestParentId) {
      setError('Cannot nest a composition inside itself');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await apiClient.nestComposition(selectedCompId, nestParentId);
      setNestParentId(null);
      await fetchCompositions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to nest composition');
    } finally {
      setLoading(false);
    }
  };

  const handleAddLayer = async () => {
    if (!selectedCompId) return;
    const layerName = prompt('Layer name:');
    if (!layerName) return;
    const layerType = prompt('Layer type (video/audio/shape/text/effect):', 'video') || 'video';
    setLoading(true);
    setError(null);
    try {
      await apiClient.addCompositionLayer(selectedCompId, {
        layer_type: layerType,
        name: layerName,
      });
      await fetchLayers(selectedCompId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add layer');
    } finally {
      setLoading(false);
    }
  };

  const selectedComp = compositions.find(c => c.id === selectedCompId);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
        <h3 className="text-xs font-semibold text-white/80">Compositions</h3>
        <div className="flex gap-1">
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="px-2 py-0.5 text-[10px] rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 transition-colors"
          >
            + New
          </button>
          <button
            onClick={fetchCompositions}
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
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="Composition name"
              className="w-full px-2 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-indigo-500/50"
            />
            <div className="flex gap-1">
              <input
                type="number"
                value={newWidth}
                onChange={e => setNewWidth(Number(e.target.value))}
                className="w-1/4 px-1.5 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none"
                title="Width"
              />
              <input
                type="number"
                value={newHeight}
                onChange={e => setNewHeight(Number(e.target.value))}
                className="w-1/4 px-1.5 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none"
                title="Height"
              />
              <input
                type="number"
                value={newFps}
                onChange={e => setNewFps(Number(e.target.value))}
                className="w-1/4 px-1.5 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none"
                title="FPS"
              />
              <input
                type="number"
                value={newDuration}
                onChange={e => setNewDuration(Number(e.target.value))}
                className="w-1/4 px-1.5 py-1 text-[10px] rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none"
                title="Duration (s)"
              />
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

      {/* Composition List */}
      <div className="flex-1 overflow-y-auto">
        {loading && compositions.length === 0 ? (
          <div className="flex items-center justify-center h-20">
            <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : compositions.length === 0 ? (
          <div className="flex items-center justify-center h-20 text-[10px] text-white/30">
            No compositions yet
          </div>
        ) : (
          <div className="py-1">
            {compositions.map(comp => (
              <div
                key={comp.id}
                onClick={() => setSelectedCompId(comp.id)}
                className={`group px-3 py-1.5 cursor-pointer transition-colors ${
                  selectedCompId === comp.id
                    ? 'bg-indigo-500/15 border-l-2 border-indigo-500'
                    : 'hover:bg-white/[0.03] border-l-2 border-transparent'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-medium text-white/80 truncate">
                      {comp.name}
                    </span>
                    {comp.parent_comp_id && (
                      <span className="text-[8px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-400">
                        nested
                      </span>
                    )}
                  </div>
                  <div className="hidden group-hover:flex gap-0.5">
                    <button
                      onClick={e => { e.stopPropagation(); handleDuplicate(comp.id); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-white/5 hover:bg-white/10 text-white/50"
                      title="Duplicate"
                    >
                      ⧉
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDelete(comp.id); }}
                      className="px-1 py-0.5 text-[8px] rounded bg-red-500/10 hover:bg-red-500/20 text-red-400"
                      title="Delete"
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <div className="text-[8px] text-white/30 mt-0.5">
                  {comp.width}×{comp.height} · {comp.fps}fps · {comp.duration}s
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Composition Details */}
      {selectedComp && (
        <div className="border-t border-white/5 px-3 py-2">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-[10px] font-semibold text-white/70">Properties</h4>
            <button
              onClick={handleAddLayer}
              className="px-1.5 py-0.5 text-[8px] rounded bg-green-500/20 hover:bg-green-500/30 text-green-400 transition-colors"
            >
              + Layer
            </button>
          </div>

          <div className="space-y-1 text-[9px]">
            <div className="flex justify-between">
              <span className="text-white/40">Resolution</span>
              <span className="text-white/70">{selectedComp.width}×{selectedComp.height}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Frame Rate</span>
              <span className="text-white/70">{selectedComp.fps} fps</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Duration</span>
              <span className="text-white/70">{selectedComp.duration}s</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/40">Layers</span>
              <span className="text-white/70">{layers.length}</span>
            </div>
            {selectedComp.parent_comp_id && (
              <div className="flex justify-between">
                <span className="text-white/40">Parent</span>
                <span className="text-amber-400">Comp #{selectedComp.parent_comp_id}</span>
              </div>
            )}
          </div>

          {/* Nest Controls */}
          <div className="mt-2 pt-2 border-t border-white/5">
            <div className="text-[9px] text-white/40 mb-1">Nest inside:</div>
            <div className="flex gap-1">
              <select
                value={nestParentId || ''}
                onChange={e => setNestParentId(e.target.value ? Number(e.target.value) : null)}
                className="flex-1 px-1.5 py-0.5 text-[9px] rounded bg-white/5 border border-white/10 text-white/70 focus:outline-none"
              >
                <option value="">— Select parent —</option>
                {compositions
                  .filter(c => c.id !== selectedCompId)
                  .map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
              <button
                onClick={handleNest}
                disabled={!nestParentId}
                className="px-1.5 py-0.5 text-[9px] rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 disabled:opacity-30 transition-colors"
              >
                Nest
              </button>
            </div>
          </div>

          {/* Layers */}
          {layers.length > 0 && (
            <div className="mt-2 pt-2 border-t border-white/5">
              <div className="text-[9px] text-white/40 mb-1">Layers</div>
              <div className="space-y-0.5 max-h-24 overflow-y-auto">
                {layers.map(layer => (
                  <div
                    key={layer.id}
                    className="flex items-center justify-between px-1.5 py-0.5 rounded bg-white/[0.03]"
                  >
                    <span className="text-[9px] text-white/60 truncate">{layer.name}</span>
                    <span className="text-[8px] text-white/30">{layer.layer_type}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
