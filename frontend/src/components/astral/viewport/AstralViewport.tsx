import React, { useState, useRef } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useAnimationStore } from '@/stores/animationStore.ts';

interface AstralViewportProps {
  isMaximized: boolean;
  onToggleMaximize: () => void;
}

export const AstralViewport: React.FC<AstralViewportProps> = ({
  isMaximized,
  onToggleMaximize,
}) => {
  const { currentFrame, selectedLayerId, layersList, duration, playbackRate } = useWorkspaceStore();
  const { properties, addOrUpdateKeyframe } = useAnimationStore();

  const [showGrid, setShowGrid] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [zoomOption, setZoomOption] = useState('fit');
  const [resolution, setResolution] = useState('full');
  const [cameraView, setCameraView] = useState('active');

  // Interactive bounding box drag state
  const [boxPos, setBoxPos] = useState({ x: 50, y: 50 }); // percentage of canvas
  const [isDraggingBox, setIsDraggingBox] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, startX: 50, startY: 50 });

  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];

  // Motion path keyframes from position property
  const posProp = properties[selectedLayer?.id ?? 1]?.['transform.position'];
  const posKeyframes = posProp?.keyframes || [];

  const handlePointerDownBox = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setIsDraggingBox(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: boxPos.x,
      startY: boxPos.y,
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const dx = ((ev.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
      const dy = ((ev.clientY - dragStartRef.current.mouseY) / rect.height) * 100;
      const nextX = Math.max(10, Math.min(90, dragStartRef.current.startX + dx));
      const nextY = Math.max(10, Math.min(90, dragStartRef.current.startY + dy));
      setBoxPos({ x: nextX, y: nextY });
    };

    const onPointerUp = () => {
      setIsDraggingBox(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  return (
    <main className="ast-panel ast-viewport" role="main" aria-label="Composition Viewport">
      <div className="ast-viewport-stage">
        {/* 16:9 Interactive Composition Canvas */}
        <div ref={canvasRef} className="ast-canvas" aria-label="Composition Canvas">
          {/* Subtle Starlight / Nebula Glow Background */}
          <div className="ast-canvas-backdrop" />

          {/* Grid Overlay */}
          {showGrid && <div className="ast-canvas-grid" />}

          {/* Safe Margins Overlay */}
          {showSafeZones && (
            <div className="ast-safe-margins">
              <div className="ast-safe-action" />
              <div className="ast-safe-title" />
            </div>
          )}

          {/* SVG Motion Path Overlay */}
          <svg className="ast-motion-path-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
            {/* Dotted Bezier motion path trajectory */}
            <path
              d="M 20 65 Q 40 20, 60 45 T 80 30"
              fill="none"
              stroke="var(--ast-cyan)"
              strokeWidth="0.8"
              strokeDasharray="1.5, 1.5"
              className="ast-motion-path-line"
            />
            {/* Keyframe dots on motion path */}
            <circle cx="20" cy="65" r="1.2" fill="var(--ast-cyan)" />
            <circle cx="45" cy="30" r="1.2" fill="var(--ast-violet)" />
            <circle cx="60" cy="45" r="1.2" fill="var(--ast-cyan)" />
            <circle cx="80" cy="30" r="1.2" fill="var(--ast-cyan)" />
          </svg>

          {/* Central Animated Celestial Graphic (Glowing Planet / Nebula Ring) */}
          <div
            className="ast-celestial-subject"
            style={{
              left: `${boxPos.x}%`,
              top: `${boxPos.y}%`,
            }}
          >
            <div className="ast-planet-sphere" />
            <div className="ast-planet-ring ast-planet-ring-1" />
            <div className="ast-planet-ring ast-planet-ring-2" />
          </div>

          {/* Transform Gizmo / Bounding Box on Selected Layer */}
          <div
            className={`ast-transform-gizmo ${isDraggingBox ? 'is-dragging' : ''}`}
            style={{
              left: `${boxPos.x}%`,
              top: `${boxPos.y}%`,
            }}
            onPointerDown={handlePointerDownBox}
            title="Drag to reposition layer"
          >
            {/* Center Anchor Point Crosshair */}
            <div className="ast-gizmo-anchor">
              <i className="fa-solid fa-plus" />
            </div>

            {/* 8 Bounding Box Scale Handles */}
            <div className="ast-handle ast-handle-tl" />
            <div className="ast-handle ast-handle-tm" />
            <div className="ast-handle ast-handle-tr" />
            <div className="ast-handle ast-handle-ml" />
            <div className="ast-handle ast-handle-mr" />
            <div className="ast-handle ast-handle-bl" />
            <div className="ast-handle ast-handle-bm" />
            <div className="ast-handle ast-handle-br" />
          </div>

          {/* Canvas Bottom-Left Info Overlay */}
          <span className="ast-canvas-label font-mono">
            {selectedLayer?.name} · 1920 × 1080 · Frame {currentFrame}
          </span>
        </div>
      </div>

      {/* ── Viewport Bottom Toolbar ───────────────────────────────── */}
      <footer className="ast-viewport-bar">
        {/* Zoom Selector */}
        <select
          aria-label="Viewport zoom"
          value={zoomOption}
          onChange={(e) => setZoomOption(e.target.value)}
        >
          <option value="fit">Fit (66%)</option>
          <option value="25">25%</option>
          <option value="50">50%</option>
          <option value="100">100%</option>
          <option value="200">200%</option>
        </select>

        {/* Resolution Preview Mode */}
        <select
          aria-label="Preview resolution"
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
        >
          <option value="full">Full Res</option>
          <option value="half">Half Res</option>
          <option value="quarter">Quarter Res</option>
        </select>

        {/* Camera View Selector */}
        <select
          aria-label="Camera view"
          value={cameraView}
          onChange={(e) => setCameraView(e.target.value)}
        >
          <option value="active">Active Camera</option>
          <option value="top">Top View</option>
          <option value="front">Front View</option>
          <option value="custom3d">Custom 3D Orbit</option>
        </select>

        <span className="ast-bar-spacer" />

        {/* Grid Toggle */}
        <button
          className={`ast-icon-btn ${showGrid ? 'is-active' : ''}`}
          onClick={() => setShowGrid(!showGrid)}
          title="Toggle Alignment Grid"
          aria-label="Toggle grid"
        >
          <i className="fa-solid fa-border-all" />
        </button>

        {/* Safe Margins Toggle */}
        <button
          className={`ast-icon-btn ${showSafeZones ? 'is-active' : ''}`}
          onClick={() => setShowSafeZones(!showSafeZones)}
          title="Toggle Title & Action Safe Margins"
          aria-label="Toggle safe margins"
        >
          <i className="fa-regular fa-square" />
        </button>

        {/* Maximize Viewport Button (or ` shortcut) */}
        <button
          className="ast-icon-btn"
          onClick={onToggleMaximize}
          title="Maximize Viewport (`)"
          aria-label="Maximize viewport"
        >
          <i className={`fa-solid ${isMaximized ? 'fa-compress' : 'fa-expand'}`} />
        </button>
      </footer>
    </main>
  );
};
