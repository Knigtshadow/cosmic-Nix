import React, { useEffect, useRef, useState } from 'react';
import { useStudioStore, type ShapePrimitiveTool } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { probeMediaMetadata } from '@/engine/MediaProbe';

/* ═══════════════════════════════════════════════════════════════════════
   LAYER QUICK BAR — unified centered toolbar below the AE menu bar,
   in the same line with the AI Sparkle button (centered in the middle,
   left duplicate toolbar removed).
   ═══════════════════════════════════════════════════════════════════════ */

const SvgIcon: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const AiSparkle: React.FC = () => (
  <svg className="ai-mark" viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <linearGradient id="aiGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#7DD3FC" />
        <stop offset="0.55" stopColor="#A855F7" />
        <stop offset="1" stopColor="#F0ABFC" />
      </linearGradient>
    </defs>
    <path className="ai-star ai-star-1" d="M11 3.2 12.7 9 18.5 10.7 12.7 12.4 11 18.2 9.3 12.4 3.5 10.7 9.3 9Z" fill="url(#aiGrad)" />
    <path className="ai-star ai-star-2" d="M18.4 2 19.15 4.85 22 5.6 19.15 6.35 18.4 9.2 17.65 6.35 14.8 5.6 17.65 4.85Z" fill="url(#aiGrad)" />
    <path className="ai-star ai-star-3" d="M6 14.5 6.65 16.85 9 17.5 6.65 18.15 6 20.5 5.35 18.15 3 17.5 5.35 16.85Z" fill="url(#aiGrad)" />
  </svg>
);

const ADD_LAYER_OPTIONS: Array<{
  kind: 'shape' | 'text' | 'solid' | 'adjustment' | 'null' | 'camera' | 'light';
  label: string;
}> = [
  { kind: 'shape', label: 'Shape Layer' },
  { kind: 'text', label: 'Text Layer' },
  { kind: 'solid', label: 'Solid Layer' },
  { kind: 'adjustment', label: 'Adjustment Layer' },
  { kind: 'null', label: 'Null Object' },
  { kind: 'camera', label: '3D Camera' },
  { kind: 'light', label: '3D Light' },
];

const LayerQuickBar: React.FC = () => {
  const [addLayerOpen, setAddLayerOpen] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const activeShapePrimitive = useStudioStore((s) => s.activeShapePrimitive);
  const setActiveShapePrimitive = useStudioStore((s) => s.setActiveShapePrimitive);
  const addShapeLayer = useStudioStore((s) => s.addShapeLayer);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const insertKeyframeAtFrame = useStudioStore((s) => s.insertKeyframeAtFrame);
  const resetCamera3D = useStudioStore((s) => s.resetCamera3D);
  const showGraphEditor = useStudioStore((s) => s.showGraphEditor);
  const toggleGraphEditor = useStudioStore((s) => s.toggleGraphEditor);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const clipsCount = useStudioStore((s) => s.clips.length);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const ramPrebaking = usePlayheadStore((s) => s.ramPrebaking);

  /* AE single-key tool shortcuts (V H Z R Y Q G T B), ignored while typing. */
  useEffect(() => {
    const KEYS: Record<string, string> = {
      v: 'select', h: 'hand', z: 'zoom', r: 'rotate',
      y: 'anchor', q: 'shape', g: 'pen', t: 'text', b: 'paint',
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddLayerOpen(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable) return;
      const tool = KEYS[e.key.toLowerCase()];
      if (tool) setActiveTool(tool as any);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setActiveTool]);

  const handleImportMediaFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const st = useStudioStore.getState();
    const frame = usePlayheadStore.getState().currentFrame;
    for (const file of Array.from(fileList)) {
      const m = file.name.match(/(\.[^.]+)$/);
      const ext = m ? m[1].toLowerCase() : '.mp4';
      const nativePath = (file as unknown as { path?: string }).path;
      const url = nativePath && nativePath.length > 0 ? nativePath : URL.createObjectURL(file);
      const meta = await probeMediaMetadata(url, ext, st.composition.fps);
      useStudioStore.getState().addClipToTrack({ name: file.name, path: url, ext, meta }, undefined, frame);
    }
  };

  const triggerQuickAddShape = (primitive: ShapePrimitiveTool) => {
    const frame = usePlayheadStore.getState().currentFrame;
    addShapeLayer({ primitive, startFrame: frame });
    setActiveShapePrimitive(primitive);
    setActiveTool('shape');
  };

  const triggerQuickKeyframe = () => {
    const st = useStudioStore.getState();
    const target = st.clips.find((c) => c.id === st.selectedClipId) ?? st.clips[0];
    if (!target) return;
    const frame = usePlayheadStore.getState().currentFrame;
    insertKeyframeAtFrame(target.id, st.selectedPropertyKey || 'opacity', frame);
  };

  return (
    <div
      className="lqb"
      onMouseLeave={() => setAddLayerOpen(false)}
    >
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        accept=".mp4,.mov,.webm,.mkv,.avi,.wav,.mp3,.ogg,.png,.jpg,.jpeg,.webp,.svg"
        onChange={(e) => {
          void handleImportMediaFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Centered After Effects Workspace Toolbar */}
      <div className="ae-mb-toolbar lqb-center-toolbar" role="toolbar" aria-label="Primary Workspace Toolbar">
        {/* Core Selection, Navigation & Transform Tools */}
        <div className="ae-mb-toolgroup" aria-label="Core Navigation Tools">
          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'select' ? 'is-active' : ''}`}
            title="Selection Tool (V)"
            onClick={() => setActiveTool('select')}
          >
            <SvgIcon>
              <path d="M5 3l14 9-6.2 1.8L10 20z" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'hand' ? 'is-active' : ''}`}
            title="Hand Tool (H)"
            onClick={() => setActiveTool('hand')}
          >
            <SvgIcon>
              <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0" />
              <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'zoom' ? 'is-active' : ''}`}
            title="Zoom Tool (Z)"
            onClick={() => setActiveTool('zoom')}
          >
            <SvgIcon>
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.35-4.35" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'rotate' ? 'is-active' : ''}`}
            title="Rotation Tool (R)"
            onClick={() => setActiveTool('rotate')}
          >
            <SvgIcon>
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'anchor' ? 'is-active' : ''}`}
            title="Pan Behind / Anchor Point Tool (Y)"
            onClick={() => setActiveTool('anchor')}
          >
            <SvgIcon>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            </SvgIcon>
          </button>
        </div>

        <div className="ae-mb-sep-v" />

        {/* Shape, Pen, Text & Paint Tools */}
        <div className="ae-mb-toolgroup" aria-label="Shape and Drawing Tools">
          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'shape' && activeShapePrimitive === 'rect' ? 'is-active' : ''}`}
            title="Rectangle Tool (Q) — drag on canvas or Shift+Q to cycle"
            onClick={() => {
              setActiveShapePrimitive('rect');
              setActiveTool('shape');
            }}
          >
            <SvgIcon>
              <rect x="4" y="6" width="16" height="12" rx="1.8" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'shape' && activeShapePrimitive === 'ellipse' ? 'is-active' : ''}`}
            title="Ellipse Tool (Q) — drag on canvas or Shift+Q to cycle"
            onClick={() => {
              setActiveShapePrimitive('ellipse');
              setActiveTool('shape');
            }}
          >
            <SvgIcon>
              <circle cx="12" cy="12" r="7.5" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'shape' && activeShapePrimitive === 'polygon' ? 'is-active' : ''}`}
            title="Polygon Tool (Q) — drag on canvas or Shift+Q to cycle"
            onClick={() => {
              setActiveShapePrimitive('polygon');
              setActiveTool('shape');
            }}
          >
            <SvgIcon>
              <polygon points="12,4 19.5,9.5 16.5,19 7.5,19 4.5,9.5" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'pen' ? 'is-active' : ''}`}
            title="Pen Tool (G) — click points to draw custom vector shape (Alt+Click for Mask)"
            onClick={() => setActiveTool('pen')}
          >
            <SvgIcon>
              <path d="M12 19l7-7 3 3-7 7-3-3z" />
              <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
              <circle cx="11" cy="11" r="1.5" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'text' ? 'is-active' : ''}`}
            title="Text Tool (T) — click preview to create text layer"
            onClick={() => setActiveTool('text')}
          >
            <SvgIcon>
              <path d="M5 6V4h14v2" />
              <path d="M12 4v16" />
              <path d="M9 20h6" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'paint' ? 'is-active' : ''}`}
            title="Brush / Paint Tool (B)"
            onClick={() => setActiveTool('paint')}
          >
            <SvgIcon>
              <path d="M18.37 2.63 14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3Z" />
              <path d="M9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'roto' ? 'is-active' : ''}`}
            title="Roto Brush / AI Isolate Background (Alt+W)"
            onClick={() => setActiveTool('roto')}
          >
            <SvgIcon>
              <circle cx="12" cy="12" r="8" />
              <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" fillOpacity="0.3" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'puppet' ? 'is-active' : ''}`}
            title="Puppet Position Pin Tool (Ctrl+P)"
            onClick={() => setActiveTool('puppet')}
          >
            <SvgIcon>
              <circle cx="12" cy="7" r="3" />
              <path d="M12 10v11" />
              <path d="M9 14h6" />
            </SvgIcon>
          </button>
        </div>

        <div className="ae-mb-sep-v" />

        {/* 3D Orbit / Viewport Camera Controls */}
        <div className="ae-mb-toolgroup" aria-label="3D Viewport Camera Controls">
          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'orbit-rotate' ? 'is-active' : ''}`}
            title="3D Orbit Rotate (C / Alt+1) — drag viewport to orbit camera"
            onClick={() => setActiveTool('orbit-rotate')}
          >
            <SvgIcon>
              <path d="M3 12a9 9 0 0 1 15.5-6.3" />
              <path d="M19 3v4h-4" />
              <path d="M21 12a9 9 0 0 1-15.5 6.3" />
              <path d="M5 21v-4h4" />
              <circle cx="12" cy="12" r="2.2" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'orbit-pan' ? 'is-active' : ''}`}
            title="3D Camera Pan (C / Alt+2) — drag viewport to truck/pedestal camera"
            onClick={() => setActiveTool('orbit-pan')}
          >
            <SvgIcon>
              <path d="M12 2v20" />
              <path d="M2 12h20" />
              <path d="M9 5l3-3 3 3" />
              <path d="M9 19l3 3 3-3" />
              <path d="M5 9l-3 3 3 3" />
              <path d="M19 9l3 3-3 3" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className={`ae-mb-tool ${activeTool === 'orbit-zoom' ? 'is-active' : ''}`}
            title="3D Camera Dolly Zoom (C / Alt+3) — drag vertically or scroll to dolly"
            onClick={() => setActiveTool('orbit-zoom')}
          >
            <SvgIcon>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M20 20l-4.2-4.2" />
              <path d="M11 8.5v5" />
              <path d="M8.5 11h5" />
            </SvgIcon>
          </button>

          <button
            type="button"
            className="ae-mb-tool"
            title="Reset 3D Camera (Alt+0)"
            onClick={() => resetCamera3D()}
          >
            <SvgIcon>
              <path d="M3 7V3h4" />
              <path d="M21 7V3h-4" />
              <path d="M3 17v4h4" />
              <path d="M21 17v4h-4" />
              <circle cx="12" cy="12" r="2.5" />
            </SvgIcon>
          </button>
        </div>

        <div className="ae-mb-sep-v" />

        {/* Quick-Access Actions */}
        <div className="ae-mb-toolgroup" aria-label="Quick Actions">
          <button
            type="button"
            className="ae-mb-qbtn"
            title="Import Media Files (Ctrl+I)"
            onClick={() => mediaInputRef.current?.click()}
          >
            <SvgIcon>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="M7 10l5-5 5 5" />
              <path d="M12 5v10" />
            </SvgIcon>
            <span className="ae-mb-qbtn-label">Import</span>
          </button>

          <div className="ae-mb-addlayer-wrap">
            <button
              type="button"
              className={`ae-mb-qbtn ${addLayerOpen ? 'is-active' : ''}`}
              title="Add New Layer (Shift+L for active shape)"
              onClick={() => setAddLayerOpen((v) => !v)}
            >
              <SvgIcon>
                <rect x="4" y="4" width="16" height="16" rx="2.5" />
                <path d="M12 8v8" />
                <path d="M8 12h8" />
              </SvgIcon>
              <span className="ae-mb-qbtn-label">Add Layer</span>
            </button>

            {addLayerOpen && (
              <div className="ae-mb-addlayer-menu" role="menu">
                {ADD_LAYER_OPTIONS.map((opt) => (
                  <button
                    key={opt.kind}
                    type="button"
                    className="ae-mb-dropdown-item"
                    onClick={() => {
                      setAddLayerOpen(false);
                      if (opt.kind === 'shape') {
                        triggerQuickAddShape(activeShapePrimitive);
                      } else {
                        const frame = usePlayheadStore.getState().currentFrame;
                        addGeneratedLayer(opt.kind, frame);
                      }
                    }}
                  >
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="ae-mb-qbtn"
            title="Insert Keyframe at Playhead (Shift+K)"
            disabled={clipsCount === 0 && !selectedClipId}
            onClick={triggerQuickKeyframe}
          >
            <SvgIcon>
              <polygon points="12,3 21,12 12,21 3,12" />
            </SvgIcon>
            <span className="ae-mb-qbtn-label">Keyframe</span>
          </button>

          <button
            type="button"
            className={`ae-mb-qbtn ${showGraphEditor ? 'is-active' : ''}`}
            title="Toggle Graph Editor (Shift+F3)"
            onClick={toggleGraphEditor}
          >
            <SvgIcon>
              <path d="M3 17c4-8 6 4 10-4s4 2 8-6" />
              <circle cx="13" cy="13" r="1.8" />
            </SvgIcon>
            <span className="ae-mb-qbtn-label">Graph</span>
          </button>

          <button
            type="button"
            className={`ae-mb-qbtn ${ramPrebaking ? 'is-active' : ''}`}
            title="Render / RAM Preview (Shift+Space / Numpad 0)"
            disabled={clipsCount === 0}
            onClick={() => window.dispatchEvent(new CustomEvent('cx:ram-preview'))}
          >
            <SvgIcon>
              <polygon points="6,4 20,12 6,20" />
            </SvgIcon>
            <span className="ae-mb-qbtn-label">{ramPrebaking ? 'Caching…' : 'Preview'}</span>
          </button>
        </div>
      </div>

      <div className="lqb-right">
        <button className="lqb-ico" title="Undo (Ctrl+Z)" onClick={undo}>↶</button>
        <button className="lqb-ico" title="Redo (Ctrl+Shift+Z)" onClick={redo}>↷</button>
        <div className="lqb-sep" />
        <button
          className="ai-btn"
          title="Open Cosmic AI Agent (Nous Free + Local RTX)"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'ai-agent' }));
            window.dispatchEvent(new CustomEvent('cx:ai', { detail: 'quick-bar' }));
          }}
        >
          <AiSparkle />
        </button>
      </div>
    </div>
  );
};

export default LayerQuickBar;
