import React, { useRef, useState } from 'react';
import { useAtelierStore, AtelierElement } from '../stores/atelierStore.ts';

export const CanvasArea: React.FC = () => {
  const {
    canvasPan,
    setCanvasPan,
    canvasZoom,
    setCanvasZoom,
    snapToGrid,
    gridSize,
    previewMode,
    elements,
    selectedElementId,
    selectElement,
    updateElement,
  } = useAtelierStore();

  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; elX: number; elY: number }>({
    mouseX: 0,
    mouseY: 0,
    elX: 0,
    elY: 0,
  });

  const [resizingId, setResizingId] = useState<string | null>(null);
  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; w: number; h: number; handle: string }>({
    mouseX: 0,
    mouseY: 0,
    w: 0,
    h: 0,
    handle: 'se',
  });

  // Canvas Pan Handlers
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && e.target === e.currentTarget)) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - canvasPan.x, y: e.clientY - canvasPan.y };
      e.preventDefault();
      selectElement(null);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setCanvasPan({
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
      return;
    }

    if (draggingId) {
      const dx = (e.clientX - dragStartRef.current.mouseX) / canvasZoom;
      const dy = (e.clientY - dragStartRef.current.mouseY) / canvasZoom;
      let nextX = dragStartRef.current.elX + dx;
      let nextY = dragStartRef.current.elY + dy;
      if (snapToGrid) {
        nextX = Math.round(nextX / gridSize) * gridSize;
        nextY = Math.round(nextY / gridSize) * gridSize;
      }
      updateElement(draggingId, { x: nextX, y: nextY });
      return;
    }

    if (resizingId) {
      const dx = (e.clientX - resizeStartRef.current.mouseX) / canvasZoom;
      const dy = (e.clientY - resizeStartRef.current.mouseY) / canvasZoom;
      let nextW = Math.max(30, resizeStartRef.current.w + dx);
      let nextH = Math.max(16, resizeStartRef.current.h + dy);
      if (snapToGrid) {
        nextW = Math.round(nextW / gridSize) * gridSize;
        nextH = Math.round(nextH / gridSize) * gridSize;
      }
      updateElement(resizingId, { width: nextW, height: nextH });
    }
  };

  const handleCanvasMouseUp = () => {
    setIsPanning(false);
    setDraggingId(null);
    setResizingId(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      setCanvasZoom((prev) => prev * zoomFactor);
    } else {
      setCanvasPan((prev) => ({
        x: prev.x - e.deltaX * 0.8,
        y: prev.y - e.deltaY * 0.8,
      }));
    }
  };

  const handleElementMouseDown = (e: React.MouseEvent, el: AtelierElement) => {
    if (previewMode) return;
    e.stopPropagation();
    selectElement(el.id);

    if (e.button === 0) {
      setDraggingId(el.id);
      dragStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        elX: el.x,
        elY: el.y,
      };
    }
  };

  const handleResizeStart = (e: React.MouseEvent, el: AtelierElement, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    setResizingId(el.id);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      w: el.width,
      h: el.height,
      handle,
    };
  };

  return (
    <div
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleCanvasMouseMove}
      onMouseUp={handleCanvasMouseUp}
      onWheel={handleWheel}
      className="flex-1 relative overflow-hidden bg-[#0a0c13] cursor-default select-none"
      style={{
        backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.07) 1px, transparent 1px)`,
        backgroundSize: `${gridSize * canvasZoom * 2}px ${gridSize * canvasZoom * 2}px`,
        backgroundPosition: `${canvasPan.x}px ${canvasPan.y}px`,
      }}
    >
      {/* Transformation Layer */}
      <div
        style={{
          transform: `translate(${canvasPan.x}px, ${canvasPan.y}px) scale(${canvasZoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute top-0 left-0"
      >
        {elements.map((el) => {
          const isSelected = el.id === selectedElementId && !previewMode;

          return (
            <div
              key={el.id}
              onMouseDown={(e) => handleElementMouseDown(e, el)}
              style={{
                position: 'absolute',
                left: `${el.x}px`,
                top: `${el.y}px`,
                width: `${el.width}px`,
                height: `${el.height}px`,
                backgroundColor: el.fill,
                border: el.strokeWidth > 0 ? `${el.strokeWidth}px solid ${el.stroke}` : 'none',
                borderRadius: `${el.borderRadius}px`,
                opacity: el.opacity,
                boxShadow: el.boxShadow || 'none',
              }}
              className={`transition-shadow ${
                isSelected
                  ? 'ring-2 ring-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.5)] z-30'
                  : 'z-10'
              } ${previewMode ? '' : 'cursor-move'}`}
            >
              {/* Figma-Style Label Tag when Selected */}
              {isSelected && (
                <div className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 font-mono text-[9px] font-bold whitespace-nowrap pointer-events-none flex items-center gap-1 shadow-md">
                  <span>{el.name}</span>
                  <span className="text-slate-800">
                    ({Math.round(el.width)}×{Math.round(el.height)})
                  </span>
                  {el.tokenBinding && (
                    <span className="bg-indigo-900 text-indigo-200 px-1 rounded text-[7px]">
                      {el.tokenBinding}
                    </span>
                  )}
                </div>
              )}

              {/* Text Element */}
              {el.type === 'text' && (
                <div
                  style={{
                    fontSize: `${el.fontSize || 12}px`,
                    fontWeight: el.fontWeight || 'normal',
                    color: el.textColor || '#f8fafc',
                    fontFamily: el.fontFamily === 'mono' ? 'monospace' : 'inherit',
                  }}
                  className="w-full h-full p-1 leading-tight select-none overflow-hidden"
                >
                  {el.textContent || el.name}
                </div>
              )}

              {/* Button Element */}
              {el.type === 'button' && (
                <button
                  onClick={() => {
                    if (previewMode && el.backendEndpoint) {
                      alert(`[Prototype Action Triggered]\nRoute: ${el.backendMethod || 'POST'} ${el.backendEndpoint}`);
                    }
                  }}
                  style={{
                    fontSize: `${el.fontSize || 11}px`,
                    fontWeight: el.fontWeight || 'bold',
                    color: el.textColor || '#ffffff',
                  }}
                  className={`w-full h-full flex items-center justify-center font-sans tracking-wide ${
                    previewMode
                      ? 'cursor-pointer hover:brightness-110 active:scale-95 transition-transform'
                      : ''
                  }`}
                >
                  {el.textContent || 'Button'}
                </button>
              )}

              {/* Input Field */}
              {el.type === 'input' && (
                <div className="w-full h-full px-2 flex items-center text-[10px] text-slate-400">
                  {previewMode ? (
                    <input
                      type="text"
                      defaultValue={el.textContent || ''}
                      className="w-full h-full bg-transparent outline-none text-white font-mono"
                    />
                  ) : (
                    <span>{el.textContent || 'Input field...'}</span>
                  )}
                </div>
              )}

              {/* Parameter Slider */}
              {el.type === 'slider' && (
                <div className="w-full h-full px-2 flex items-center justify-between font-mono text-[10px] text-sky-300">
                  <span>{el.textContent || 'Parameter'}</span>
                  <div className="w-16 h-1.5 rounded-full bg-sky-500/30 overflow-hidden">
                    <div className="w-3/5 h-full bg-sky-400" />
                  </div>
                </div>
              )}

              {/* Audio Waveform / Timeline Strip */}
              {el.type === 'waveform' && (
                <div className="w-full h-full flex items-center gap-[2px] px-1 overflow-hidden opacity-80">
                  {Array.from({ length: 48 }).map((_, i) => (
                    <div
                      key={i}
                      style={{ height: `${Math.max(15, Math.sin(i * 0.35) * 85)}%` }}
                      className="flex-1 bg-emerald-400/80 rounded-full"
                    />
                  ))}
                </div>
              )}

              {/* Resize Handles (SE, E, S) */}
              {isSelected && (
                <>
                  <div
                    onMouseDown={(e) => handleResizeStart(e, el, 'se')}
                    className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border border-sky-500 rounded-sm cursor-se-resize z-40 shadow-sm"
                  />
                  <div
                    onMouseDown={(e) => handleResizeStart(e, el, 'e')}
                    className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-2.5 bg-white border border-sky-500 rounded-sm cursor-e-resize z-40 shadow-sm"
                  />
                  <div
                    onMouseDown={(e) => handleResizeStart(e, el, 's')}
                    className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2 bg-white border border-sky-500 rounded-sm cursor-s-resize z-40 shadow-sm"
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
