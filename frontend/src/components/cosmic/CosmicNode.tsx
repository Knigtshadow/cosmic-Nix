import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore';

/* ── Node Component ─────────────────────────────────────────────────
   Draggable node in the Cosmic workspace.
   Uses pointer events for drag (design file pattern).
   Emits position changes via the workspace store.
   ────────────────────────────────────────────────────────────────── */

interface NodeProps {
  id: string;
  title: string;
  titleIcon: string;
  glowColor: string;          // glow-blue, glow-purple, glow-red, glow-green, glow-white
  dotColor: string;           // dot-blue, dot-green, etc.
  left: number;
  top: number;
  width: number;
  children?: React.ReactNode;
  onPortIn?: (portId: string) => void;
  onPortOut?: (portId: string) => void;
  portPositions?: { id: string; label: string; dotColor: string; y: number; dir: 'in' | 'out' }[];
}

const COSMIC_NODE_ZINDEX = 10;

export const CosmicNode: React.FC<NodeProps> = ({
  id, title, titleIcon, glowColor, dotColor,
  left, top, width, children, portPositions,
}) => {
  const nodeRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, button, .port, .node-dot, .node-header *')) return;
    e.preventDefault();
    setIsDragging(true);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDragOffset({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.stopPropagation();
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging || !nodeRef.current) return;
    const parent = nodeRef.current.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();
    let newLeft = e.clientX - parentRect.left - dragOffset.x;
    let newTop = e.clientY - parentRect.top - dragOffset.y;
    // Clamp to parent bounds
    newLeft = Math.max(0, Math.min(newLeft, parentRect.width - width));
    newTop = Math.max(0, Math.min(newTop, parentRect.height - 80));
    nodeRef.current.style.left = `${newLeft}px`;
    nodeRef.current.style.top = `${newTop}px`;
  }, [isDragging, dragOffset, width]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDragging) return;
    setIsDragging(false);
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
  }, [isDragging]);

  return (
    <div
      ref={nodeRef}
      className="node"
      style={{
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        zIndex: isDragging ? 20 : COSMIC_NODE_ZINDEX,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Glow bar at top */}
      <div className={`node-glow-top ${glowColor}`} />

      {/* Header */}
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name={titleIcon} size={14} className={`text-${glowColor.split('-')[1]}-400`} />
          <span>{title}</span>
        </div>
        <div className={`node-dot ${dotColor}`} />
      </div>

      {/* Body */}
      <div className="px-3 pb-3">
        {children}
      </div>

      {/* Ports */}
      {portPositions && portPositions.map((port) => (
        <div key={port.id} className="p-3 pb-4">
          <div className="flex items-center gap-2 text-[10px] text-[#888]">
            {port.label}
            <div className={`node-dot ${port.dotColor}`} />
          </div>
          <div
            id={port.id}
            className={`port port-${port.dir} ${port.dotColor}`}
            style={{ top: `${port.y}px` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              // Emit port drag start — handled by parent connection layer
              const event = new CustomEvent('port-drag-start', { detail: { portId: port.id, nodeId: id } });
              window.dispatchEvent(event);
            }}
          />
        </div>
      ))}
    </div>
  );
};

/* ── Re-export Icon for inline use ────────────────────────────────── */
function Icon({ name, size = 14 }: { name: string; size?: number }) {
  const [Cmp, setCmp] = React.useState<React.ComponentType<{ size?: number }> | null>(null);
  React.useEffect(() => {
    const lucide = (window as any)?.lucide;
    if (lucide?.icons[name]) setCmp(() => lucide.icons[name]);
  }, [name]);
  return Cmp ? <Cmp size={size} /> : null;
}
