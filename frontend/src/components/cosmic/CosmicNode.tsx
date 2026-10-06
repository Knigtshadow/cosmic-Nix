import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useSelectionStore } from '@/stores/selectionStore.ts';

/* ── Phoenix Node Component ──────────────────────────────────────────
   Draggable node with property ports on rows (design reference pattern).
   Uses pointer events for drag, emits position changes via window events.
   ────────────────────────────────────────────────────────────────── */

export interface PortDef {
  id: string;
  label: string;
  type: 'input' | 'output';
  row: number;
  color: string;
}

interface NodeProps {
  id: string;
  title: string;
  titleIcon: string;
  nodeType: 'media' | 'audio' | 'text' | 'shape' | 'camera';
  left: number;
  top: number;
  width: number;
  children?: React.ReactNode;
  ports?: PortDef[];
  headerExtra?: React.ReactNode;
  onPortPointerDown?: (e: React.PointerEvent, nodeId: string, row: number, isOutput: boolean, portId: string) => void;
  onPortPointerUp?: (e: React.PointerEvent, nodeId: string, row: number, isOutput: boolean, portId: string) => void;
}

const NODE_COLORS: Record<string, string> = {
  media: '#38bdf8',
  audio: '#4ade80',
  text: '#a78bfa',
  shape: '#facc15',
  camera: '#2dd4bf',
};

const HEADER_H = 40;
const ROW_H = 36;

export const CosmicNode: React.FC<NodeProps> = ({
  id, title, titleIcon, nodeType, left, top, width, children, ports = [], headerExtra,
  onPortPointerDown, onPortPointerUp,
}) => {
  const nodeRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [position, setPosition] = useState({ left, top });
  const color = NODE_COLORS[nodeType] || '#38bdf8';
  const { setSelection } = useSelectionStore();

  const NODE_TYPE_TO_SELECTION: Record<string, string> = {
    media: 'video-layer',
    audio: 'audio-layer',
    text: 'text-layer',
    shape: 'shape-layer',
    camera: 'camera',
  };

  const handleClick = useCallback(() => {
    const selType = NODE_TYPE_TO_SELECTION[nodeType] || 'layer';
    setSelection({
      type: selType as any,
      id: parseInt(id, 10) || null,
      name: title,
    });
  }, [id, title, nodeType, setSelection]);

  useEffect(() => {
    setPosition({ left, top });
  }, [left, top]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, button, .property-port, .node-header *')) return;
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
    newLeft = Math.max(0, Math.min(newLeft, parentRect.width - width));
    newTop = Math.max(0, Math.min(newTop, parentRect.height - 80));
    setPosition({ left: newLeft, top: newTop });
    nodeRef.current.style.left = `${newLeft}px`;
    nodeRef.current.style.top = `${newTop}px`;
  }, [isDragging, dragOffset, width]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDragging) return;
    setIsDragging(false);
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) {
      window.dispatchEvent(new CustomEvent('node-position-changed', { detail: { nodeId: id } }));
    }
  }, [position, isDragging, id]);

  return (
    <div
      ref={nodeRef}
      className={`phoenix-node cosmos-node cosmos-node-${nodeType}`}
      style={{
        left: `${position.left}px`,
        top: `${position.top}px`,
        width: `${width}px`,
        zIndex: isDragging ? 20 : 10,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={handleClick}
    >
      {/* Header */}
      <div className="node-header h-10 px-3 border-b border-white/10 flex items-center justify-between text-[11px] font-bold bg-black/20 rounded-t-xl">
        <span className="flex items-center gap-2 text-white">
          <span style={{ color }}><Icon name={titleIcon} size={14} /></span>
          {title}
        </span>
        {headerExtra}
      </div>

      {/* Body */}
      <div className="px-3 pb-3">
        {children}
      </div>

      {/* Property Ports */}
      {ports.map((port) => {
        const isOutput = port.type === 'output';
        return (
          <div
            key={port.id}
            className={`property-port ${isOutput ? 'output' : 'input'}`}
            style={{
              top: `${HEADER_H + (port.row * ROW_H) + (ROW_H / 2)}px`,
              borderColor: port.color,
              backgroundColor: '#0d0f12',
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              onPortPointerDown?.(e, id, port.row, isOutput, port.id);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onPortPointerUp?.(e, id, port.row, isOutput, port.id);
            }}
          />
        );
      })}
    </div>
  );
};

/* ── Icon Helper ──────────────────────────────────────────────────── */
function Icon({ name, size = 14 }: { name: string; size?: number }) {
  return <i className={name} style={{ fontSize: `${size}px` }} />;
}
