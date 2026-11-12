import React, { useMemo, useRef, useState } from 'react';
import { CosmosPlanNode, useStudioStore } from '@/store/useStudioStore';
import { PreviewCanvas } from '@/components/panels/PreviewCanvas';

interface WireEdge {
  id: string;
  from: string;
  to: string;
  color: string;
}

const NODE_WIDTH = 210;
const NODE_HEIGHT = 82;

export const CosmosWorkspace: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const composition = useStudioStore((s) => s.composition);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const telemetry = useStudioStore((s) => s.telemetry);
  const cosmosOffsets = useStudioStore((s) => s.cosmosOffsets);

  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);
  const setCosmosNodePosition = useStudioStore((s) => s.setCosmosNodePosition);
  const toggleClipSwitch = useStudioStore((s) => s.toggleClipSwitch);
  const setAISuperResolution = useStudioStore((s) => s.setAISuperResolution);
  const setAIDenoise = useStudioStore((s) => s.setAIDenoise);

  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 30, y: 24 });
  const [zoom, setZoom] = useState<number>(1);
  const dragRef = useRef<{
    kind: 'pan' | 'node';
    nodeId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const { nodes, edges } = useMemo(() => {
    const outNodes: CosmosPlanNode[] = [];
    const outEdges: WireEdge[] = [];

    const briefPos = cosmosOffsets['node-brief'] ?? { x: 20, y: 20 };
    outNodes.push({
      id: 'node-brief',
      kind: 'brief',
      title: 'Project Brief / Spec',
      subtitle: `${composition.name} • ${composition.width}×${composition.height} @ ${composition.fps}fps`,
      x: briefPos.x,
      y: briefPos.y,
    });

    const lumetriId = 'node-lumetri';
    const aiId = 'node-ai';
    const compId = 'node-comp';
    const renderId = 'node-render';

    const rowHeight = 112;
    const midY = Math.max(150, 140 + ((clips.length - 1) * rowHeight) / 2);

    clips.forEach((clip, idx) => {
      const y = 140 + idx * rowHeight;
      const srcId = `src-${clip.id}`;
      const xfmId = `xfm-${clip.id}`;

      const srcPos = cosmosOffsets[srcId] ?? { x: 20, y };
      const xfmPos = cosmosOffsets[xfmId] ?? { x: 290, y };

      outNodes.push({
        id: srcId,
        kind: 'media',
        title: clip.name,
        subtitle: `${clip.type.toUpperCase()} • ${clip.trackId} • ${clip.durationFrames}f`,
        clipId: clip.id,
        x: srcPos.x,
        y: srcPos.y,
      });

      const orderTag = clip.switches?.continuouslyRasterize ? 'TME' : 'MET';
      const parentTag = clip.parentId ? ' • @Parent' : '';
      outNodes.push({
        id: xfmId,
        kind: 'transform',
        title: `Layer Stack (${orderTag})`,
        subtitle: `Op ${(clip.transform.opacity * 100).toFixed(0)}% • ${clip.blendMode || 'source-over'}${parentTag}`,
        clipId: clip.id,
        x: xfmPos.x,
        y: xfmPos.y,
      });

      outEdges.push({ id: `e-${srcId}-${xfmId}`, from: srcId, to: xfmId, color: '#38bdf8' });

      if (clip.masks && clip.masks.length > 0) {
        const mskId = `msk-${clip.id}`;
        const mskPos = cosmosOffsets[mskId] ?? { x: 430, y: y - 38 };
        outNodes.push({
          id: mskId,
          kind: 'mask',
          title: `Mask (${clip.masks.length})`,
          subtitle: clip.masks[0].mode.toUpperCase(),
          clipId: clip.id,
          x: mskPos.x,
          y: mskPos.y,
        });
      }

      if (clip.parentId) {
        const parentXfm = `xfm-${clip.parentId}`;
        outEdges.push({ id: `parent-${xfmId}`, from: parentXfm, to: xfmId, color: '#f5bd09' });
      }

      outEdges.push({ id: `e-${xfmId}-${lumetriId}`, from: xfmId, to: lumetriId, color: '#60a5fa' });
    });

    const lumPos = cosmosOffsets[lumetriId] ?? { x: 580, y: midY };
    outNodes.push({
      id: lumetriId,
      kind: 'effect',
      title: 'C++/CUDA Color Grade',
      subtitle: `Exp ${nodeParams.exposure.toFixed(1)} • Con ${(nodeParams.contrast * 100).toFixed(0)}% • Blur ${nodeParams.blur.toFixed(1)}`,
      x: lumPos.x,
      y: lumPos.y,
    });

    const aiPos = cosmosOffsets[aiId] ?? { x: 850, y: midY };
    outNodes.push({
      id: aiId,
      kind: 'effect',
      title: 'PyTorch ZMQ AI',
      subtitle: `${nodeParams.aiSuperResolution ? '2x SR ' : ''}${nodeParams.aiDenoise ? 'Denoise' : ''}${!nodeParams.aiSuperResolution && !nodeParams.aiDenoise ? 'Bypass' : ''}`,
      x: aiPos.x,
      y: aiPos.y,
    });

    const compPos = cosmosOffsets[compId] ?? { x: 1120, y: midY };
    outNodes.push({
      id: compId,
      kind: 'comp',
      title: 'Comp Out (DAG)',
      subtitle: `${telemetry.backend} • ${telemetry.latencyMs.toFixed(1)} ms`,
      x: compPos.x,
      y: compPos.y,
    });

    const renPos = cosmosOffsets[renderId] ?? { x: 1120, y: 20 };
    outNodes.push({
      id: renderId,
      kind: 'render',
      title: 'Multi-Aspect Output',
      subtitle: `H.264 / ProRes / .cnix v5`,
      x: renPos.x,
      y: renPos.y,
    });

    outEdges.push({ id: 'e-brief-lum', from: 'node-brief', to: lumetriId, color: '#a78bfa' });
    outEdges.push({ id: 'e-lum-ai', from: lumetriId, to: aiId, color: '#34d399' });
    outEdges.push({ id: 'e-ai-comp', from: aiId, to: compId, color: '#00f0ff' });
    outEdges.push({ id: 'e-comp-ren', from: compId, to: renderId, color: '#f472b6' });

    return { nodes: outNodes, edges: outEdges };
  }, [clips, composition, cosmosOffsets, nodeParams, telemetry]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, CosmosPlanNode>();
    nodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [nodes]);

  const kindColor = (kind: CosmosPlanNode['kind']): string => {
    switch (kind) {
      case 'media':
        return 'border-sky-400/50 bg-[#0f1a28]/95 text-sky-300';
      case 'transform':
        return 'border-cyan-400/50 bg-[#0d1c26]/95 text-cyan-300';
      case 'mask':
        return 'border-amber-400/50 bg-[#1e190e]/95 text-amber-300';
      case 'effect':
        return 'border-emerald-400/50 bg-[#0d1e1a]/95 text-emerald-300';
      case 'brief':
        return 'border-purple-400/50 bg-[#181326]/95 text-purple-300';
      case 'render':
        return 'border-pink-400/50 bg-[#22121d]/95 text-pink-300';
      default:
        return 'border-indigo-400/50 bg-[#121629]/95 text-indigo-300';
    }
  };

  return (
    <div className="h-full w-full grid grid-cols-[minmax(0,1fr)_420px] bg-[#080c12] overflow-hidden">
      {/* Interactive Cosmos Procedural DAG & Asset Graph Canvas */}
      <div
        onPointerDown={(e) => {
          dragRef.current = {
            kind: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = (e.clientX - d.startX) / (d.kind === 'node' ? zoom : 1);
          const dy = (e.clientY - d.startY) / (d.kind === 'node' ? zoom : 1);
          if (d.kind === 'pan') {
            setPan({ x: d.origX + dx, y: d.origY + dy });
          } else if (d.nodeId) {
            setCosmosNodePosition(d.nodeId, Math.round(d.origX + dx), Math.round(d.origY + dy));
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        className="relative h-full w-full overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        {/* Top Graph HUD */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#0f151d]/90 border border-[#2b394d] backdrop-blur-md text-xs"
        >
          <span className="font-semibold uppercase tracking-wide text-purple-300">
            Cosmos Procedural DAG
          </span>
          <span className="font-mono text-cyan-300">
            {nodes.length} nodes • {edges.length} links
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
            className="px-2 py-0.5 rounded bg-[#182230] border border-[#2b394d] text-gray-200"
          >
            −
          </button>
          <span className="font-mono text-gray-300">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            className="px-2 py-0.5 rounded bg-[#182230] border border-[#2b394d] text-gray-200"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setAISuperResolution(!nodeParams.aiSuperResolution)}
            className={`px-2 py-0.5 rounded border text-xs ${
              nodeParams.aiSuperResolution
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-[#182230] border-[#2b394d] text-gray-300'
            }`}
          >
            2x SR
          </button>
          <button
            type="button"
            onClick={() => setAIDenoise(!nodeParams.aiDenoise)}
            className={`px-2 py-0.5 rounded border text-xs ${
              nodeParams.aiDenoise
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-[#182230] border-[#2b394d] text-gray-300'
            }`}
          >
            Denoise
          </button>
        </div>

        {/* Transformed Node + SVG Wire Plane */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0"
        >
          <svg className="overflow-visible pointer-events-none absolute top-0 left-0 w-1 h-1">
            {edges.map((edge) => {
              const a = nodeMap.get(edge.from);
              const b = nodeMap.get(edge.to);
              if (!a || !b) return null;
              const x1 = a.x + NODE_WIDTH;
              const y1 = a.y + NODE_HEIGHT * 0.5;
              const x2 = b.x;
              const y2 = b.y + NODE_HEIGHT * 0.5;
              const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
              return (
                <path
                  key={edge.id}
                  d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`}
                  fill="none"
                  stroke={edge.color}
                  strokeWidth="2"
                  opacity="0.75"
                />
              );
            })}
          </svg>

          {nodes.map((node) => {
            const isSelected = node.clipId && node.clipId === selectedClipId;
            return (
              <div
                key={node.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (node.clipId) setSelectedClipId(node.clipId);
                  dragRef.current = {
                    kind: 'node',
                    nodeId: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: node.x,
                    origY: node.y,
                  };
                }}
                style={{ left: node.x, top: node.y, width: NODE_WIDTH, height: NODE_HEIGHT }}
                className={`absolute rounded-lg border p-2.5 shadow-xl cursor-move backdrop-blur-md transition-shadow ${kindColor(
                  node.kind
                )} ${isSelected ? 'ring-2 ring-white' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{node.title}</span>
                  {node.kind === 'transform' && node.clipId && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => node.clipId && toggleClipSwitch(node.clipId, 'continuouslyRasterize')}
                      title="Toggle MET <-> TME render order"
                      className="px-1.5 py-0.5 rounded bg-black/40 border border-white/15 text-[11px] font-mono text-amber-300"
                    >
                      ☀
                    </button>
                  )}
                </div>
                <div className="mt-1.5 text-xs font-mono text-gray-300 truncate">{node.subtitle}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Synchronized Live Program Monitor Sidecar */}
      <div className="border-l border-[#1f2937] h-full min-h-0 overflow-hidden">
        <PreviewCanvas />
      </div>
    </div>
  );
};

export default CosmosWorkspace;
