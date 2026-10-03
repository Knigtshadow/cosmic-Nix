import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';

/* ── Phoenix Node Graph Canvas ───────────────────────────────────────
   SVG layer that renders gradient bezier connections between ports.
   Listens for port-drag-start / port-drag-end events to draw
   active wires during connection drag.
   Redraws on any node position change.
   ────────────────────────────────────────────────────────────────── */

const NODE_COLORS: Record<string, string> = {
  media: '#38bdf8',
  audio: '#4ade80',
  text: '#a78bfa',
  shape: '#facc15',
  camera: '#2dd4bf',
};

const NODE_WIDTHS: Record<string, number> = {
  media: 220,
  audio: 220,
  text: 240,
  shape: 240,
  camera: 230,
};

const HEADER_H = 40;
const ROW_H = 36;

interface Connection {
  fromNode: string;
  fromRow: number;
  fromPort: string;
  toNode: string;
  toRow: number;
  toPort: string;
}

const DEFAULT_CONNECTIONS: Connection[] = [
  { fromNode: 'media', fromRow: 0, fromPort: 'out_stream', toNode: 'text', toRow: 0, toPort: 'text_string' },
];

export const NodeGraphCanvas: React.FC<{
  connections: Connection[];
  nodes: Record<string, { x: number; y: number }>;
  isWiring: boolean;
  wiringStart: { node: string; row: number; isOutput: boolean; portId: string } | null;
  mousePos: { x: number; y: number };
}> = ({ connections, nodes, isWiring, wiringStart, mousePos }) => {
  const svgRef = useRef<SVGSVGElement>(null);

  const getPortCoords = useCallback((nodeId: string, rowIndex: number, isOutput: boolean) => {
    const node = nodes[nodeId];
    if (!node) return { x: 0, y: 0 };
    const width = NODE_WIDTHS[nodeId] || 230;
    const x = isOutput ? node.x + width : node.x;
    const y = node.y + HEADER_H + (rowIndex * ROW_H) + (ROW_H / 2);
    return { x, y };
  }, [nodes]);

  const drawElasticWire = useCallback((pOut: { x: number; y: number }, pIn: { x: number; y: number }) => {
    const dx = Math.abs(pIn.x - pOut.x);
    const tensionX = Math.max(dx * 0.5, 50);
    const droop = dx * 0.15;
    return `M ${pOut.x} ${pOut.y} C ${pOut.x + tensionX} ${pOut.y + droop}, ${pIn.x - tensionX} ${pIn.y + droop}, ${pIn.x} ${pIn.y}`;
  }, []);

  return (
    <svg
      ref={svgRef}
      className="wire-svg"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 5, overflow: 'visible' }}
    >
      <defs>
        {connections.map((conn, idx) => {
          const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
          const pIn = getPortCoords(conn.toNode, conn.toRow, false);
          return (
            <linearGradient key={`grad-${idx}`} id={`wire-grad-${idx}`} x1={pOut.x} y1={pOut.y} x2={pIn.x} y2={pIn.y} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={NODE_COLORS[conn.fromNode]} />
              <stop offset="100%" stopColor={NODE_COLORS[conn.toNode]} />
            </linearGradient>
          );
        })}
        {isWiring && wiringStart && (
          <linearGradient id="wire-grad-active" x1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).x} y1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).y} x2={mousePos.x} y2={mousePos.y} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={wiringStart.isOutput ? NODE_COLORS[wiringStart.node] : '#ffffff'} />
            <stop offset="100%" stopColor={wiringStart.isOutput ? '#ffffff' : NODE_COLORS[wiringStart.node]} />
          </linearGradient>
        )}
      </defs>
      {connections.map((conn, idx) => {
        const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
        const pIn = getPortCoords(conn.toNode, conn.toRow, false);
        return (
          <path key={idx} d={drawElasticWire(pOut, pIn)} className="wire-line" stroke={`url(#wire-grad-${idx})`} />
        );
      })}
      {isWiring && wiringStart && (() => {
        const pStart = getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput);
        const pOut = wiringStart.isOutput ? pStart : mousePos;
        const pIn = wiringStart.isOutput ? mousePos : pStart;
        return (
          <path d={drawElasticWire(pOut, pIn)} stroke="url(#wire-grad-active)" strokeWidth="3" strokeDasharray="6 4" fill="none" />
        );
      })()}
    </svg>
  );
};
