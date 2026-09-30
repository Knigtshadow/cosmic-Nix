import React, { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { Icon } from '@/components/Icon';

/* ── Node Graph Canvas ──────────────────────────────────────────────
   SVG layer that renders bezier connections between ports.
   Listens for port-drag-start / port-drag-end events to draw
   active wires during connection drag.
   Redraws on any node position change.
   ────────────────────────────────────────────────────────────────── */

const CONNECTION_DEFS = [
  { from: 'port-out-media-v', to: 'port-in-trans', type: 'video-path' },
  { from: 'port-out-trans', to: 'port-in-fx', type: 'video-path' },
  { from: 'port-out-fx', to: 'port-in-comp-v1', type: 'video-path' },
  { from: 'port-out-media-a', to: 'port-in-comp-a', type: 'audio-path' },
  { from: 'port-out-comp', to: 'port-in-preview', type: 'data-path' },
];

const STYLES: Record<string, React.CSSProperties> = {
  'video-path': { stroke: '#60A5FA', strokeDasharray: '4 4' },
  'audio-path': { stroke: '#4ADE80' },
  'data-path': { stroke: '#FACC15' },
};

export const NodeGraphCanvas: React.FC = () => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [connections, setConnections] = useState<Array<{
    fromEl: HTMLElement | null;
    toEl: HTMLElement | null;
    def: typeof CONNECTION_DEFS[0];
  }>>([]);
  const [activeWire, setActiveWire] = useState<{ fromX: number; fromY: number } | null>(null);

  // Redraw connections when DOM layout changes
  const redraw = useCallback(() => {
    if (!svgRef.current) return;
    const svg = svgRef.current;
    const existingPaths = Array.from(svg.querySelectorAll('.connection-path'));
    // Only redraw finished connections (not the active drag wire)
    CONNECTION_DEFS.forEach(def => {
      const fromEl = document.getElementById(def.from);
      const toEl = document.getElementById(def.to);
      const existing = svg.querySelector(`[data-from="${def.from}"][data-to="${def.to}"]`);
      if (!fromEl || !toEl) return;

      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();
      const fromCenter = fromRect.left + fromRect.width / 2;
      const fromY = fromRect.top + fromRect.height / 2;
      const toCenter = toRect.left + toRect.width / 2;
      const toY = toRect.top + toRect.height / 2;

      const dx = Math.abs(toCenter - fromCenter);
      const offset = Math.max(dx * 0.5, 40);

      const d = `M ${fromCenter},${fromY} C ${fromCenter + offset},${fromY} ${toCenter - offset},${toY} ${toCenter},${toY}`;

      if (existing) {
        existing.setAttribute('d', d);
      } else {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        path.setAttribute('class', `connection-path ${def.type}`);
        path.setAttribute('data-from', def.from);
        path.setAttribute('data-to', def.to);
        svg.appendChild(path);
      }
    });
  }, []);

  // Draw active wire while dragging a port
  const drawActiveWire = useCallback((toX: number, toY: number) => {
    if (!svgRef.current || !activeWire) return;
    const { fromX, fromY } = activeWire;
    const dx = Math.abs(toX - fromX);
    const offset = Math.max(dx * 0.5, 40);
    const d = `M ${fromX},${fromY} C ${fromX + offset},${fromY} ${toX - offset},${toY} ${toX},${toY}`;
    let active = svgRef.current.querySelector('.active-wire');
    if (!active) {
      active = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      active.setAttribute('class', 'active-wire');
      svgRef.current?.appendChild(active);
    }
    active.setAttribute('d', d);
  }, [activeWire]);

  // Listen for port drag events
  useEffect(() => {
    const onPortDragStart = (e: CustomEvent) => {
      const fromEl = document.getElementById(e.detail.portId);
      if (!fromEl) return;
      const fromRect = fromEl.getBoundingClientRect();
      setActiveWire({
        fromX: fromRect.left + fromRect.width / 2,
        fromY: fromRect.top + fromRect.height / 2,
      });
      // Clear existing active wire
      const existing = svgRef.current?.querySelector('.active-wire');
      if (existing) existing.remove();
    };
    const onPortDragMove = (e: MouseEvent) => {
      if (!activeWire) return;
      drawActiveWire(e.clientX, e.clientY);
    };
    const onPortDragEnd = () => {
      if (!svgRef.current) return;
      const active = svgRef.current.querySelector('.active-wire');
      if (active) active.remove();
      setActiveWire(null);
    };

    window.addEventListener('port-drag-start', onPortDragStart as EventListener);
    window.addEventListener('mousemove', onPortDragMove);
    window.addEventListener('pointerup', onPortDragEnd);

    return () => {
      window.removeEventListener('port-drag-start', onPortDragStart as EventListener);
      window.removeEventListener('mousemove', onPortDragMove);
      window.removeEventListener('pointerup', onPortDragEnd);
    };
  }, [activeWire, drawActiveWire]);

  // Redraw after any layout change
  useEffect(() => {
    redraw();
    let raf: number;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(redraw);
    });
    document.querySelectorAll('.node').forEach(el => observer.observe(el));
    window.addEventListener('resize', redraw);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', redraw);
      cancelAnimationFrame(raf);
    };
  }, [redraw]);

  // Initial draw
  useEffect(() => {
    requestAnimationFrame(redraw);
  }, [redraw]);

  return (
    <svg
      ref={svgRef}
      className="svg-connections"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 5, opacity: 1 }}
    />
  );
};
