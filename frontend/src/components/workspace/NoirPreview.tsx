import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { CompositorEngine } from '@/engine/CompositorEngine';
import { DAGScheduler } from '@/engine/DAGScheduler';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { pickTopClipAtPoint } from '@/engine/hitTestLayer';
import { projectPointWithCamera3D } from '@/engine/camera3dOrbit';
import { BarrelSelectPopover } from './ui/HorizontalBarrelWheelPicker';
import type { PreviewDockSide } from './dock/useDockLayout';
import type { Clip } from '@/types/core';

/* ═══════════════════════════════════════════════════════════════════════
   Noir Preview — Zero-Readback WebGL2 GPU Composition Viewport,
   300-Frame RAM Preview Pre-Baker, Adaptive Resolution, Safe Guides & Snapshots
   ═══════════════════════════════════════════════════════════════════════ */

type ZoomMode = 'fit' | 0.25 | 0.5 | 1 | 2;
type GuidesMode = 'off' | 'safe' | 'grid' | 'both';
type ChannelMode = 'rgb' | 'alpha' | 'red' | 'green' | 'blue';
type FastPreviewMode = 'final' | 'adaptive' | 'wireframe';
type CameraViewMode = 'active' | 'front' | 'top' | 'left' | 'perspective';

const ZOOM_STEPS: ZoomMode[] = [0.25, 0.5, 1, 2];

interface SelectedClipGizmoOverlayProps {
  selectedClip: Clip;
  compWidth: number;
  compHeight: number;
  fps: number;
  activeTool: string;
  paintColor: string;
  paintDiameter: number;
  paintOpacity: number;
  livePaintPts: Array<{ x: number; y: number }> | null;
  onPuppetPinPointerDown: (
    pinId: string,
    origDx: number,
    origDy: number,
    clientX: number,
    clientY: number
  ) => void;
}

const SelectedClipGizmoOverlay = React.memo<SelectedClipGizmoOverlayProps>(
  ({
    selectedClip,
    compWidth,
    compHeight,
    fps,
    activeTool,
    paintColor,
    paintDiameter,
    paintOpacity,
    livePaintPts,
    onPuppetPinPointerDown,
  }) => {
    const currentFrame = usePlayheadStore((s) => s.currentFrame);

    const gizmoCenter = useMemo(() => {
      const compW = Math.max(1, compWidth);
      const compH = Math.max(1, compHeight);
      const safeFps = Math.max(1, fps);
      const evalX = TimeDatabaseEngine.evaluateKeyframes(
        selectedClip.keyframes?.['position.x'],
        currentFrame,
        selectedClip.transform.position[0],
        safeFps
      );
      const evalY = TimeDatabaseEngine.evaluateKeyframes(
        selectedClip.keyframes?.['position.y'],
        currentFrame,
        selectedClip.transform.position[1],
        safeFps
      );
      const evalAx = TimeDatabaseEngine.evaluateKeyframes(
        selectedClip.keyframes?.['anchorPoint.x'],
        currentFrame,
        selectedClip.transform.anchorPoint?.[0] ?? 0,
        safeFps
      );
      const evalScale = TimeDatabaseEngine.evaluateKeyframes(
        selectedClip.keyframes?.['scale'],
        currentFrame,
        selectedClip.transform.scale[0] ?? 1,
        safeFps
      );
      const px = 500 + (evalX / compW) * 1000;
      const py = 500 + (evalY / compH) * 1000;
      const ax = px + (evalAx / compW) * 1000;
      const ay = py + ((selectedClip.transform.anchorPoint?.[1] ?? 0) / compH) * 1000;
      const canvasScale = Math.max(0.01, compW / 1280);
      const baseW =
        selectedClip.type === 'shape' && selectedClip.shapeConfig
          ? ((selectedClip.shapeConfig.size[0] || 220) * canvasScale / compW) * 1000
          : 440;
      const baseH =
        selectedClip.type === 'shape' && selectedClip.shapeConfig
          ? ((selectedClip.shapeConfig.size[1] || 220) * canvasScale / compH) * 1000
          : 320;
      const syRatio =
        (selectedClip.transform.scale[1] ?? 1) / Math.max(1e-4, selectedClip.transform.scale[0] ?? 1);
      return {
        x: px,
        y: py,
        ax,
        ay,
        w: Math.max(36, Math.abs(evalScale) * baseW),
        h: Math.max(36, Math.abs(evalScale * syRatio) * baseH),
      };
    }, [selectedClip, compWidth, compHeight, fps, currentFrame]);

    return (
      <svg className="ae-gizmo-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none">
        {(activeTool === 'select' || activeTool === 'rotate' || activeTool === 'anchor') && (
          <>
            <rect
              x={gizmoCenter.x - gizmoCenter.w * 0.5}
              y={gizmoCenter.y - gizmoCenter.h * 0.5}
              width={gizmoCenter.w}
              height={gizmoCenter.h}
              fill="none"
              stroke="rgba(168,85,247,0.72)"
              strokeWidth="1.4"
              strokeDasharray="6 4"
            />
            {[
              [gizmoCenter.x - gizmoCenter.w * 0.5, gizmoCenter.y - gizmoCenter.h * 0.5],
              [gizmoCenter.x + gizmoCenter.w * 0.5, gizmoCenter.y - gizmoCenter.h * 0.5],
              [gizmoCenter.x - gizmoCenter.w * 0.5, gizmoCenter.y + gizmoCenter.h * 0.5],
              [gizmoCenter.x + gizmoCenter.w * 0.5, gizmoCenter.y + gizmoCenter.h * 0.5],
            ].map(([cx, cy], idx) => (
              <rect key={idx} x={cx - 6} y={cy - 6} width={12} height={12} fill="#f0abfc" stroke="#10121a" strokeWidth="1.5" />
            ))}
            <circle cx={gizmoCenter.ax} cy={gizmoCenter.ay} r="9" fill="none" stroke="#22d3ee" strokeWidth="2" />
            <line x1={gizmoCenter.ax - 14} y1={gizmoCenter.ay} x2={gizmoCenter.ax + 14} y2={gizmoCenter.ay} stroke="#22d3ee" strokeWidth="1.5" />
            <line x1={gizmoCenter.ax} y1={gizmoCenter.ay - 14} x2={gizmoCenter.ax} y2={gizmoCenter.ay + 14} stroke="#22d3ee" strokeWidth="1.5" />
          </>
        )}

        {(activeTool === 'pen' || activeTool === 'shape') &&
          (selectedClip.masks ?? []).map((m) => (
            <g key={m.id}>
              {m.points.length >= 2 && (
                <polygon
                  points={m.points.map((pt) => `${pt.x * 1000},${pt.y * 1000}`).join(' ')}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2"
                />
              )}
              {m.points.map((pt, idx) => (
                <circle key={idx} cx={pt.x * 1000} cy={pt.y * 1000} r="6" fill="#fbbf24" stroke="#0b0d14" strokeWidth="1.5" />
              ))}
            </g>
          ))}

        {(activeTool === 'puppet' || (selectedClip.puppetPins?.length ?? 0) > 0) &&
          (selectedClip.puppetPins ?? []).map((pin) => {
            const sx = pin.x * 1000;
            const sy = pin.y * 1000;
            const ex = sx + (pin.dx / Math.max(1, compWidth)) * 1000;
            const ey = sy + (pin.dy / Math.max(1, compHeight)) * 1000;
            return (
              <g key={pin.id}>
                <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#f0abfc" strokeWidth="2" strokeDasharray="4 3" />
                <circle cx={sx} cy={sy} r="5" fill="rgba(255,255,255,0.35)" />
                <circle
                  cx={ex}
                  cy={ey}
                  r="9"
                  fill="#facc15"
                  stroke="#090b10"
                  strokeWidth="2"
                  className="ae-puppet-pin"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    onPuppetPinPointerDown(pin.id, pin.dx, pin.dy, ev.clientX, ev.clientY);
                  }}
                />
              </g>
            );
          })}

        {livePaintPts && livePaintPts.length > 1 && (
          <polyline
            points={livePaintPts.map((pt) => `${pt.x * 1000},${pt.y * 1000}`).join(' ')}
            fill="none"
            stroke={paintColor || '#c084fc'}
            strokeWidth={Math.max(4, paintDiameter)}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={paintOpacity / 100}
          />
        )}
      </svg>
    );
  }
);

export interface NoirPreviewProps {
  dockSide?: PreviewDockSide;
  onChangeDockSide?: (side: PreviewDockSide) => void;
  onStartDragDock?: (e: React.PointerEvent) => void;
}

const NoirPreview: React.FC<NoirPreviewProps> = ({
  dockSide = 'center',
  onChangeDockSide,
  onStartDragDock,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inflightRef = useRef(false);
  const pendingRef = useRef<number | null>(null);
  const lastErrorRef = useRef<string | null>(null);
  const lastHudCommitRef = useRef(0);
  const fpsWindowStartRef = useRef(0);
  const fpsCountRef = useRef(0);
  const prebakeAbortRef = useRef(false);
  const idleGenRef = useRef(0);

  const [box, setBox] = useState({ w: 0, h: 0 });
  const [renderMs, setRenderMs] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Full After Effects Composition Viewport States
  const [viewerLocked, setViewerLocked] = useState(false);
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [guidesMode, setGuidesMode] = useState<GuidesMode>('off');
  const [checkerboard, setCheckerboard] = useState(false);
  const [channelMode, setChannelMode] = useState<ChannelMode>('rgb');
  const [fastPreview, setFastPreview] = useState<FastPreviewMode>('adaptive');
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [livePaintPts, setLivePaintPts] = useState<Array<{ x: number; y: number }> | null>(null);
  const [shapeDraft, setShapeDraft] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const shapeDraftRef = useRef<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const [penDraftPts, setPenDraftPts] = useState<Array<{ x: number; y: number }>>([]);
  const penDraftPtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const interactionRef = useRef<{
    tool: string;
    startClientX: number;
    startClientY: number;
    origValA: number;
    origValB: number;
    origValC: number;
    origValD: number;
    pinId?: string;
    clipId?: string;
    lastClientX?: number;
    lastClientY?: number;
    mode?: 'move' | 'scale';
  } | null>(null);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [compBg, setCompBg] = useState<string>(() => {
    try {
      return window.localStorage.getItem('cosmicnex.compBg') || '#000';
    } catch {
      return '#000';
    }
  });

  useEffect(() => {
    const onBg = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (next) setCompBg(next);
    };
    window.addEventListener('cx:comp-bg', onBg);
    return () => window.removeEventListener('cx:comp-bg', onBg);
  }, []);

  const isPlaying = usePlayheadStore((s) => s.isPlaying);
  const workArea = usePlayheadStore((s) => s.workArea);
  const playbackFps = usePlayheadStore((s) => s.playbackFps);
  const ramPrebaking = usePlayheadStore((s) => s.ramPrebaking);
  const ramCacheRevision = usePlayheadStore((s) => s.ramCacheRevision);
  const play = usePlayheadStore((s) => s.play);
  const pause = usePlayheadStore((s) => s.pause);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const setPlaybackFps = usePlayheadStore((s) => s.setPlaybackFps);
  const setRamPrebaking = usePlayheadStore((s) => s.setRamPrebaking);
  const bumpRamCacheRevision = usePlayheadStore((s) => s.bumpRamCacheRevision);

  const clips = useStudioStore((s) => s.clips);
  const tracks = useStudioStore((s) => s.tracks);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const activeTool = useStudioStore((s) => s.activeTool);
  const activeShapePrimitive = useStudioStore((s) => s.activeShapePrimitive);
  const paintSettings = useStudioStore((s) => s.paint);
  const cameraView = useStudioStore((s) => s.cameraViewMode);
  const camera3D = useStudioStore((s) => s.camera3D);
  const setCameraView = useStudioStore((s) => s.setCameraViewMode);
  const orbitCamera3D = useStudioStore((s) => s.orbitCamera3D);
  const panCamera3D = useStudioStore((s) => s.panCamera3D);
  const zoomCamera3D = useStudioStore((s) => s.zoomCamera3D);
  const resetCamera3D = useStudioStore((s) => s.resetCamera3D);
  const addShapeLayer = useStudioStore((s) => s.addShapeLayer);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const composition = useStudioStore((s) => s.composition);
  const setComposition = useStudioStore((s) => s.setComposition);
  const previewScale = useStudioStore((s) => s.previewScale);
  const setPreviewScale = useStudioStore((s) => s.setPreviewScale);
  const renderBackend = useStudioStore((s) => s.renderBackend);
  const telemetry = useStudioStore((s) => s.telemetry);
  const isPortrait = composition.height > composition.width;
  const toggleOrientation = useCallback(() => {
    const curW = Math.max(64, composition.width);
    const curH = Math.max(64, composition.height);
    if (curW === curH) {
      setComposition({ width: 1080, height: 1920 });
    } else {
      setComposition({ width: curH, height: curW });
    }
  }, [composition.width, composition.height, setComposition]);
  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const commitPenDraft = useCallback(
    (pts: Array<{ x: number; y: number }>, closed: boolean) => {
      if (pts.length < 2) {
        penDraftPtsRef.current = [];
        setPenDraftPts([]);
        return;
      }
      const compW = Math.max(1, composition.width);
      const compH = Math.max(1, composition.height);
      const canvasScale = Math.max(0.01, compW / 1280);
      let minX = pts[0].x;
      let maxX = pts[0].x;
      let minY = pts[0].y;
      let maxY = pts[0].y;
      for (const pt of pts) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      const centerX = Math.round((minX + maxX) * 0.5 - compW * 0.5);
      const centerY = Math.round((minY + maxY) * 0.5 - compH * 0.5);
      const localPts = pts.map((pt) => ({
        x: Math.round(((pt.x - compW * 0.5 - centerX) / canvasScale) * 100) / 100,
        y: Math.round(((pt.y - compH * 0.5 - centerY) / canvasScale) * 100) / 100,
      }));
      addShapeLayer({
        primitive: 'customPath',
        centerX,
        centerY,
        width: Math.max(24, Math.round((maxX - minX) / canvasScale)),
        height: Math.max(24, Math.round((maxY - minY) / canvasScale)),
        customPoints: localPts,
        closed,
        startFrame: usePlayheadStore.getState().currentFrame,
      });
      penDraftPtsRef.current = [];
      setPenDraftPts([]);
    },
    [addShapeLayer, composition.width, composition.height]
  );

  useEffect(() => {
    shapeDraftRef.current = null;
    setShapeDraft(null);
    if (activeTool !== 'pen') {
      penDraftPtsRef.current = [];
      setPenDraftPts([]);
    }
  }, [activeTool]);

  useEffect(() => {
    const onDraftKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (e.key === 'Escape') {
        if (shapeDraftRef.current) {
          shapeDraftRef.current = null;
          setShapeDraft(null);
        }
        if (penDraftPtsRef.current.length > 0) {
          penDraftPtsRef.current = [];
          setPenDraftPts([]);
        }
      } else if (e.key === 'Enter' && activeTool === 'pen' && penDraftPtsRef.current.length >= 2) {
        e.preventDefault();
        commitPenDraft(penDraftPtsRef.current, penDraftPtsRef.current.length >= 3);
      }
    };
    window.addEventListener('keydown', onDraftKey);
    return () => window.removeEventListener('keydown', onDraftKey);
  }, [activeTool, commitPenDraft]);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const fastPreviewRef = useRef(fastPreview);
  fastPreviewRef.current = fastPreview;
  const previewScaleRef = useRef(previewScale);
  previewScaleRef.current = previewScale;

  /* Reset rolling FPS counter on play/pause transitions */
  useEffect(() => {
    if (!isPlaying) {
      fpsCountRef.current = 0;
      fpsWindowStartRef.current = 0;
      setPlaybackFps(0);
    } else {
      fpsWindowStartRef.current = performance.now();
      fpsCountRef.current = 0;
    }
  }, [isPlaying, setPlaybackFps]);

  /* Listen to View menu commands from AeMenuBar */
  useEffect(() => {
    const onView = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === 'fit') {
        setZoom('fit');
        setPanOffset({ x: 0, y: 0 });
      } else if (action === 'zoom-in') {
        setZoom((prev) => {
          if (prev === 'fit') return 1;
          const idx = ZOOM_STEPS.indexOf(prev);
          return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, idx + 1)];
        });
      } else if (action === 'zoom-out') {
        setZoom((prev) => {
          if (prev === 'fit') return 0.5;
          const idx = ZOOM_STEPS.indexOf(prev);
          return ZOOM_STEPS[Math.max(0, idx - 1)];
        });
      } else if (action === 'safe') {
        setGuidesMode((prev) => (prev === 'safe' ? 'off' : prev === 'grid' ? 'both' : prev === 'both' ? 'grid' : 'safe'));
      } else if (action === 'grid' || action === 'guides') {
        setGuidesMode((prev) => (prev === 'grid' ? 'off' : prev === 'safe' ? 'both' : prev === 'both' ? 'safe' : 'grid'));
      } else if (action === 'wireframe') {
        setFastPreview((prev) => (prev === 'wireframe' ? 'adaptive' : 'wireframe'));
      } else if (action === 'export-frame') {
        const c = canvasRef.current;
        if (!c) return;
        try {
          const url = c.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = url;
          a.download = `${useStudioStore.getState().composition.name}_frame_${usePlayheadStore.getState().currentFrame}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener('cx:view', onView);
    return () => window.removeEventListener('cx:view', onView);
  }, []);

  /* Fit the monitor while preserving composition aspect. */
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const aspect = Math.max(1, composition.width) / Math.max(1, composition.height);
    const fit = () => {
      const rect = el.getBoundingClientRect();
      let w = Math.max(2, rect.width - 24);
      let h = w / aspect;
      if (h > rect.height - 24) {
        h = Math.max(2, rect.height - 24);
        w = h * aspect;
      }
      setBox({ w: Math.floor(w), h: Math.floor(h) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [composition.width, composition.height]);

  const paint = useCallback(async (frame: number) => {
    if (inflightRef.current) {
      pendingRef.current = frame;
      return;
    }
    inflightRef.current = true;
    const started = performance.now();
    try {
      const state = useStudioStore.getState();
      if (state.clips.length === 0) {
        const canvas = canvasRef.current;
        if (canvas && canvas.width && canvas.height) {
          canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        }
        setRenderMs(0);
        return;
      }
      const playingNow = isPlayingRef.current;
      const scaleOverride =
        playingNow && fastPreviewRef.current === 'adaptive'
          ? Math.min(previewScaleRef.current, 0.5)
          : previewScaleRef.current;

      const result = await CompositorEngine.evaluateFrame(
        frame,
        state.clips,
        state.nodeParams,
        state.composition.width,
        state.composition.height,
        { scaleOverride, isPlaying: playingNow }
      );
      const canvas = canvasRef.current;
      if (canvas) {
        const targetW = Math.max(2, result.width || result.bitmap?.width || state.composition.width);
        const targetH = Math.max(2, result.height || result.bitmap?.height || state.composition.height);
        if (canvas.width !== targetW) canvas.width = targetW;
        if (canvas.height !== targetH) canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx && result.bitmap) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(result.bitmap as unknown as CanvasImageSource, 0, 0, canvas.width, canvas.height);
        }
      }
      if (!DAGScheduler.ownsBitmap(result.bitmap)) result.bitmap.close();

      const elapsed = Math.round(performance.now() - started);
      const now = performance.now();

      if (playingNow) {
        if (fpsWindowStartRef.current <= 0) fpsWindowStartRef.current = now;
        fpsCountRef.current += 1;
        const winDt = now - fpsWindowStartRef.current;
        if (winDt >= 500) {
          const measured = Math.round((fpsCountRef.current * 1000) / winDt);
          setPlaybackFps(measured);
          fpsWindowStartRef.current = now;
          fpsCountRef.current = 0;
        }
      }

      if (!playingNow || now - lastHudCommitRef.current >= 200) {
        lastHudCommitRef.current = now;
        setRenderMs(elapsed);
        useStudioStore.getState().setLastRenderMs(elapsed);
        bumpRamCacheRevision();
      }

      if (lastErrorRef.current) {
        lastErrorRef.current = null;
        setRenderError(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (lastErrorRef.current !== msg) {
        lastErrorRef.current = msg;
        setRenderError(msg);
        console.error('[NoirPreview] frame render failed:', err);
      }
    } finally {
      inflightRef.current = false;
      const next = pendingRef.current;
      pendingRef.current = null;
      if (next !== null) void paint(next);
    }
  }, [bumpRamCacheRevision, setPlaybackFps]);

  /* Every playhead move, layer edit, resolution change, backend toggle, camera view, or comp change paints one frame. */
  useEffect(() => {
    void paint(usePlayheadStore.getState().currentFrame);
  }, [paint, clips, nodeParams, composition.width, composition.height, previewScale, renderBackend, cameraView, camera3D]);

  useEffect(() => {
    return usePlayheadStore.subscribe((s, prev) => {
      if (s.currentFrame !== prev.currentFrame) {
        void paint(s.currentFrame);
      }
    });
  }, [paint]);

  /* Re-render immediately when async RTX Neural AI Matte finishes computing */
  useEffect(() => {
    const onInvalidate = () => {
      DAGScheduler.clearCache();
      bumpRamCacheRevision();
      void paint(usePlayheadStore.getState().currentFrame);
    };
    window.addEventListener('cx:invalidate-preview', onInvalidate);
    return () => window.removeEventListener('cx:invalidate-preview', onInvalidate);
  }, [bumpRamCacheRevision, paint]);

  /* One-Click & Hotkey GPU RAM Preview Pre-Baker (up to 300 frames across Work Area) */
  const toggleRamPreview = useCallback(async () => {
    if (usePlayheadStore.getState().ramPrebaking) {
      prebakeAbortRef.current = true;
      return;
    }
    const studio = useStudioStore.getState();
    const ph = usePlayheadStore.getState();
    if (studio.clips.length === 0) return;

    if (ph.isPlaying) pause();
    prebakeAbortRef.current = false;
    setRamPrebaking(true);
    idleGenRef.current += 1;

    const targetScale =
      fastPreviewRef.current === 'adaptive'
        ? Math.min(studio.previewScale || 0.5, 0.5)
        : studio.previewScale || 0.5;
    const surfW = Math.max(64, Math.min(1920, Math.round(studio.composition.width * targetScale)));
    const surfH = Math.max(36, Math.min(1080, Math.round(studio.composition.height * targetScale)));

    const waStart = Math.max(0, ph.workArea[0]);
    const waEnd = Math.max(waStart, Math.min(studio.composition.durationFrames - 1, ph.workArea[1] - 1));
    const capEnd = Math.min(waEnd, waStart + 299);

    try {
      let bakedSinceUpdate = 0;
      for (let f = waStart; f <= capEnd; f++) {
        if (prebakeAbortRef.current || usePlayheadStore.getState().isPlaying) break;
        const sNow = useStudioStore.getState();
        if (!DAGScheduler.hasCachedFrame(f, sNow.clips, sNow.nodeParams, surfW, surfH)) {
          await CompositorEngine.prebakeFrame(f, targetScale);
          bakedSinceUpdate += 1;
          if (bakedSinceUpdate >= 4) {
            bakedSinceUpdate = 0;
            bumpRamCacheRevision();
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        }
      }
      bumpRamCacheRevision();
      if (!prebakeAbortRef.current) {
        setCurrentFrame(waStart);
        play();
      }
    } finally {
      setRamPrebaking(false);
    }
  }, [bumpRamCacheRevision, pause, play, setCurrentFrame, setRamPrebaking]);

  /* Listen to AePreviewPanel button & Shift+Space / Numpad0 hotkey */
  useEffect(() => {
    const onRamEvent = () => {
      void toggleRamPreview();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return;
      if ((e.code === 'Space' && e.shiftKey) || e.code === 'Numpad0') {
        e.preventDefault();
        void toggleRamPreview();
      }
    };
    window.addEventListener('cx:ram-preview', onRamEvent);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('cx:ram-preview', onRamEvent);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleRamPreview]);

  /* Gentle idle look-ahead pre-warmer: caches +30 frames ahead while paused */
  useEffect(() => {
    let timer: number | undefined;
    const schedule = (frameNow: number) => {
      const gen = ++idleGenRef.current;
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      if (isPlaying || ramPrebaking || clips.length === 0) return;

      timer = window.setTimeout(async () => {
        const targetScale =
          fastPreviewRef.current === 'adaptive' ? Math.min(previewScale || 0.5, 0.5) : previewScale || 0.5;
        const surfW = Math.max(64, Math.min(1920, Math.round(composition.width * targetScale)));
        const surfH = Math.max(36, Math.min(1080, Math.round(composition.height * targetScale)));
        const maxFrame = Math.min(composition.durationFrames - 1, frameNow + 30);

        let count = 0;
        for (let f = frameNow + 1; f <= maxFrame; f++) {
          if (idleGenRef.current !== gen || isPlayingRef.current || usePlayheadStore.getState().ramPrebaking) {
            return;
          }
          const s = useStudioStore.getState();
          if (!DAGScheduler.hasCachedFrame(f, s.clips, s.nodeParams, surfW, surfH)) {
            await CompositorEngine.prebakeFrame(f, targetScale);
            count += 1;
            if (count % 8 === 0) bumpRamCacheRevision();
            await new Promise<void>((resolve) => setTimeout(resolve, 25));
          }
        }
        if (count > 0 && idleGenRef.current === gen) {
          bumpRamCacheRevision();
        }
      }, 350);
    };

    schedule(usePlayheadStore.getState().currentFrame);
    const unsub = usePlayheadStore.subscribe((s, prev) => {
      if (s.currentFrame !== prev.currentFrame) {
        schedule(s.currentFrame);
      }
    });

    return () => {
      idleGenRef.current += 1;
      unsub();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [
    isPlaying,
    ramPrebaking,
    clips,
    nodeParams,
    composition.width,
    composition.height,
    composition.durationFrames,
    previewScale,
    renderBackend,
    bumpRamCacheRevision,
  ]);

  const ramStats = useMemo(() => {
    const st = DAGScheduler.getStats();
    return { size: st.size, maxSize: st.maxSize, hits: st.hits };
  }, [ramCacheRevision]);

  const displaySize = useMemo(() => {
    if (zoom === 'fit') {
      return { w: box.w || 320, h: box.h || 180 };
    }
    return {
      w: Math.max(64, Math.round(composition.width * zoom)),
      h: Math.max(36, Math.round(composition.height * zoom)),
    };
  }, [zoom, box.w, box.h, composition.width, composition.height]);

  const displaySizeRef = useRef(displaySize);
  displaySizeRef.current = displaySize;

  const handlePuppetPinPointerDown = useCallback(
    (pinId: string, origDx: number, origDy: number, clientX: number, clientY: number) => {
      interactionRef.current = {
        tool: 'puppet',
        startClientX: clientX,
        startClientY: clientY,
        origValA: origDx,
        origValB: origDy,
        origValC: displaySizeRef.current.w,
        origValD: displaySizeRef.current.h,
        pinId,
      };
    },
    []
  );

  const channelFilter =
    channelMode === 'red'
      ? 'url(#ae-ch-red)'
      : channelMode === 'green'
        ? 'url(#ae-ch-green)'
        : channelMode === 'blue'
          ? 'url(#ae-ch-blue)'
          : channelMode === 'alpha'
            ? 'url(#ae-ch-alpha)'
            : undefined;

  const takeSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      setSnapshotUrl(dataUrl);
    } catch {
      /* ignore tainted canvas errors */
    }
  };

  const cycleGuides = () => {
    const order: GuidesMode[] = ['off', 'safe', 'grid', 'both'];
    const idx = order.indexOf(guidesMode);
    setGuidesMode(order[(idx + 1) % order.length]);
  };

  const showSafe = guidesMode === 'safe' || guidesMode === 'both';
  const showGrid = guidesMode === 'grid' || guidesMode === 'both';

  const toCompNorm = (clientX: number, clientY: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny, rect };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewerLocked) return;
    const st = useStudioStore.getState();
    const target = st.clips.find((c) => c.id === st.selectedClipId) ?? st.clips[0] ?? null;
    const { nx, ny, rect } = toCompNorm(e.clientX, e.clientY, e.currentTarget);
    const compX = nx * composition.width;
    const compY = ny * composition.height;

    if (activeTool === 'orbit-rotate' || activeTool === 'orbit-pan' || activeTool === 'orbit-zoom') {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (st.cameraViewMode === 'active') {
        st.setCameraViewMode('perspective');
      }
      interactionRef.current = {
        tool: activeTool,
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        origValA: 0,
        origValB: 0,
        origValC: 0,
        origValD: 0,
      };
      return;
    }

    if (activeTool === 'shape') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const draft = { startX: compX, startY: compY, curX: compX, curY: compY };
      shapeDraftRef.current = draft;
      setShapeDraft(draft);
      interactionRef.current = {
        tool: 'shape',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origValA: compX,
        origValB: compY,
        origValC: 0,
        origValD: 0,
      };
      return;
    }

    if (activeTool === 'pen') {
      if (e.altKey && target) {
        const existingMasks = target.masks && target.masks.length > 0 ? [...target.masks] : [];
        if (existingMasks.length === 0) {
          existingMasks.push({
            id: `mask-${Date.now().toString(36)}`,
            name: 'Mask 1',
            mode: 'add',
            points: [{ x: nx, y: ny }],
            feather: 4,
            opacity: 100,
            expansion: 0,
          });
        } else {
          existingMasks[0] = {
            ...existingMasks[0],
            points: [...existingMasks[0].points, { x: nx, y: ny }],
          };
        }
        st.updateClip(target.id, { masks: existingMasks });
        return;
      }

      const prevPts = penDraftPtsRef.current;
      if (prevPts.length >= 3 && Math.hypot(compX - prevPts[0].x, compY - prevPts[0].y) <= 18) {
        commitPenDraft(prevPts, true);
        return;
      }
      const nextPts = [...prevPts, { x: compX, y: compY }];
      penDraftPtsRef.current = nextPts;
      setPenDraftPts(nextPts);
      return;
    }

    if (activeTool === 'zoom') {
      if (e.altKey || e.shiftKey) {
        setZoom((prev) => (prev === 'fit' ? 0.5 : ZOOM_STEPS[Math.max(0, ZOOM_STEPS.indexOf(prev) - 1)]));
      } else {
        setZoom((prev) => (prev === 'fit' ? 1 : ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, ZOOM_STEPS.indexOf(prev) + 1)]));
      }
      return;
    }

    if (activeTool === 'hand') {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        tool: 'hand',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origValA: panOffset.x,
        origValB: panOffset.y,
        origValC: 0,
        origValD: 0,
      };
      return;
    }

    if (activeTool === 'razor') {
      if (target) st.splitClip(target.id, usePlayheadStore.getState().currentFrame);
      return;
    }

    if (activeTool === 'text') {
      st.addGeneratedLayer('text', usePlayheadStore.getState().currentFrame);
      const newestId = useStudioStore.getState().selectedClipId;
      const newest = useStudioStore.getState().clips.find((c) => c.id === newestId);
      if (newest) {
        st.updateClipTransform(newest.id, {
          position: [
            Math.round((nx - 0.5) * composition.width),
            Math.round((ny - 0.5) * composition.height),
            newest.transform.position[2] ?? 0,
          ],
        });
      }
      window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'character' }));
      return;
    }

    if (activeTool === 'roto') {
      if (target) {
        const hasRoto = (target.effects ?? []).some((fx) => fx.name.toLowerCase().includes('roto'));
        if (!hasRoto) st.addClipEffect(target.id, 'Roto Brush / AI Isolate Background', 'AI & Matte');
        window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'content-aware' }));
      }
      return;
    }

    if (activeTool === 'select') {
      const hit = pickTopClipAtPoint(
        compX,
        compY,
        composition.width,
        composition.height,
        st.clips,
        st.tracks,
        usePlayheadStore.getState().currentFrame,
        composition.fps
      );
      if (!hit) {
        st.setSelectedClipId(null);
        return;
      }
      st.setSelectedClipId(hit.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        tool: 'select',
        clipId: hit.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origValA: hit.transform.position[0] ?? 0,
        origValB: hit.transform.position[1] ?? 0,
        origValC: hit.transform.scale[0] ?? 1,
        origValD: hit.transform.scale[1] ?? 1,
        mode: e.shiftKey ? 'scale' : 'move',
      };
      return;
    }

    if (!target) return;

    if (activeTool === 'paint') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setLivePaintPts([{ x: nx, y: ny }]);
      interactionRef.current = {
        tool: 'paint',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origValA: rect.width,
        origValB: rect.height,
        origValC: 0,
        origValD: 0,
      };
      return;
    }

    if (activeTool === 'puppet') {
      const pinId = `pin-${Date.now().toString(36)}`;
      st.addPuppetPin(target.id, {
        id: pinId,
        name: `Pin ${(target.puppetPins?.length ?? 0) + 1}`,
        x: nx,
        y: ny,
        dx: 0,
        dy: 0,
        stiffness: 65,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        tool: 'puppet',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origValA: 0,
        origValB: 0,
        origValC: rect.width,
        origValD: rect.height,
        pinId,
      };
      return;
    }

    const activeHit =
      pickTopClipAtPoint(
        compX,
        compY,
        composition.width,
        composition.height,
        st.clips,
        st.tracks,
        usePlayheadStore.getState().currentFrame,
        composition.fps
      ) ?? target;
    if (activeHit.id !== st.selectedClipId) {
      st.setSelectedClipId(activeHit.id);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = {
      tool: activeTool,
      clipId: activeHit.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origValA:
        activeTool === 'anchor'
          ? (activeHit.transform.anchorPoint?.[0] ?? 0)
          : activeTool === 'rotate'
            ? (activeHit.transform.rotation[2] ?? 0)
            : (activeHit.transform.position[0] ?? 0),
      origValB:
        activeTool === 'anchor'
          ? (activeHit.transform.anchorPoint?.[1] ?? 0)
          : (activeHit.transform.position[1] ?? 0),
      origValC: activeHit.transform.scale[0] ?? 1,
      origValD: activeHit.transform.scale[1] ?? 1,
      mode: e.shiftKey ? 'scale' : 'move',
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ir = interactionRef.current;
    if (!ir) return;
    const dxPx = e.clientX - ir.startClientX;
    const dyPx = e.clientY - ir.startClientY;

    if (ir.tool === 'orbit-rotate') {
      const incX = e.clientX - (ir.lastClientX ?? ir.startClientX);
      const incY = e.clientY - (ir.lastClientY ?? ir.startClientY);
      ir.lastClientX = e.clientX;
      ir.lastClientY = e.clientY;
      orbitCamera3D(incX * 0.008, incY * 0.008);
      return;
    }

    if (ir.tool === 'orbit-pan') {
      const incX = e.clientX - (ir.lastClientX ?? ir.startClientX);
      const incY = e.clientY - (ir.lastClientY ?? ir.startClientY);
      ir.lastClientX = e.clientX;
      ir.lastClientY = e.clientY;
      panCamera3D(incX, incY, Math.max(1, displaySize.h));
      return;
    }

    if (ir.tool === 'orbit-zoom') {
      const incY = e.clientY - (ir.lastClientY ?? ir.startClientY);
      ir.lastClientY = e.clientY;
      zoomCamera3D(Math.exp(incY * 0.006));
      return;
    }

    if (ir.tool === 'shape') {
      const { nx, ny } = toCompNorm(e.clientX, e.clientY, e.currentTarget);
      const nextDraft = {
        startX: ir.origValA,
        startY: ir.origValB,
        curX: nx * composition.width,
        curY: ny * composition.height,
      };
      shapeDraftRef.current = nextDraft;
      setShapeDraft(nextDraft);
      return;
    }

    if (ir.tool === 'hand') {
      setPanOffset({ x: ir.origValA + dxPx, y: ir.origValB + dyPx });
      return;
    }

    if (ir.tool === 'paint') {
      const { nx, ny } = toCompNorm(e.clientX, e.clientY, e.currentTarget);
      setLivePaintPts((prev) => (prev ? [...prev, { x: nx, y: ny }] : [{ x: nx, y: ny }]));
      return;
    }

    const st = useStudioStore.getState();
    const target =
      (ir.clipId ? st.clips.find((c) => c.id === ir.clipId) : null) ??
      st.clips.find((c) => c.id === st.selectedClipId) ??
      st.clips[0];
    if (!target) return;

    const scaleRatio = composition.width / Math.max(1, displaySize.w);
    if (ir.tool === 'puppet' && ir.pinId) {
      st.movePuppetPin(target.id, ir.pinId, ir.origValA + dxPx * scaleRatio, ir.origValB + dyPx * scaleRatio);
    } else if (ir.tool === 'rotate') {
      st.updateClipTransform(target.id, {
        rotation: [target.transform.rotation[0], target.transform.rotation[1], Math.round(ir.origValA + dxPx * 0.5)],
      });
    } else if (ir.tool === 'anchor') {
      st.updateClipTransform(target.id, {
        anchorPoint: [
          Math.round(ir.origValA + dxPx * scaleRatio),
          Math.round(ir.origValB + dyPx * scaleRatio),
          target.transform.anchorPoint?.[2] ?? 0,
        ],
      });
    } else if (ir.tool === 'select') {
      if (ir.mode === 'scale') {
        const factor = Math.max(0.1, 1 + dxPx * 0.004);
        st.updateClipTransform(target.id, {
          scale: [
            Math.round(ir.origValC * factor * 100) / 100,
            Math.round(ir.origValD * factor * 100) / 100,
            target.transform.scale[2] ?? 1,
          ],
        });
      } else {
        st.updateClipTransform(target.id, {
          position: [
            Math.round(ir.origValA + dxPx * scaleRatio),
            Math.round(ir.origValB + dyPx * scaleRatio),
            target.transform.position[2] ?? 0,
          ],
        });
      }
    }
  };

  const handleStagePointerUp = () => {
    const ir = interactionRef.current;
    interactionRef.current = null;
    if (ir?.tool === 'shape') {
      const draft = shapeDraftRef.current;
      shapeDraftRef.current = null;
      setShapeDraft(null);
      if (draft) {
        const dragW = Math.abs(draft.curX - draft.startX);
        const dragH = Math.abs(draft.curY - draft.startY);
        const canvasScale = Math.max(0.01, composition.width / 1280);
        const isClick = dragW < 8 && dragH < 8;
        const centerX = isClick
          ? Math.round(draft.startX - composition.width * 0.5)
          : Math.round((draft.startX + draft.curX) * 0.5 - composition.width * 0.5);
        const centerY = isClick
          ? Math.round(draft.startY - composition.height * 0.5)
          : Math.round((draft.startY + draft.curY) * 0.5 - composition.height * 0.5);
        const shapeW = isClick ? 220 : Math.max(24, Math.round(dragW / canvasScale));
        const shapeH = isClick ? 220 : Math.max(24, Math.round(dragH / canvasScale));
        addShapeLayer({
          primitive: activeShapePrimitive,
          centerX,
          centerY,
          width: shapeW,
          height: shapeH,
          startFrame: usePlayheadStore.getState().currentFrame,
        });
      }
      return;
    }

    if (ir?.tool === 'paint' && livePaintPts && livePaintPts.length > 0) {
      const st = useStudioStore.getState();
      const target = st.clips.find((c) => c.id === st.selectedClipId) ?? st.clips[0];
      if (target) {
        const frameNow = usePlayheadStore.getState().currentFrame;
        st.addPaintStroke(target.id, {
          id: `stroke-${Date.now().toString(36)}`,
          points: livePaintPts,
          color: paintSettings.color,
          diameter: paintSettings.diameter,
          hardness: paintSettings.hardness,
          opacity: paintSettings.opacity,
          flow: paintSettings.flow,
          channels: paintSettings.channels,
          duration: paintSettings.duration,
          startFrame: frameNow,
          endFrame: Math.min(composition.durationFrames, frameNow + 90),
        });
      }
      setLivePaintPts(null);
    }
  };

  const handleStageDoubleClick = () => {
    if (viewerLocked) return;
    if (activeTool === 'pen' && penDraftPtsRef.current.length >= 2) {
      commitPenDraft(penDraftPtsRef.current, penDraftPtsRef.current.length >= 3);
    } else if (activeTool.startsWith('orbit-')) {
      resetCamera3D();
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (viewerLocked) return;
    if (!activeTool.startsWith('orbit-')) return;
    if (cameraView === 'active') {
      setCameraView('perspective');
    }
    zoomCamera3D(Math.exp(e.deltaY * 0.0012));
  };

  const stageCursor =
    activeTool === 'hand' || activeTool === 'orbit-rotate'
      ? 'grab'
      : activeTool === 'orbit-pan'
        ? 'move'
        : activeTool === 'orbit-zoom'
          ? 'ns-resize'
          : activeTool === 'zoom'
            ? 'zoom-in'
            : activeTool === 'paint' || activeTool === 'pen' || activeTool === 'puppet' || activeTool === 'shape'
              ? 'crosshair'
              : activeTool === 'text'
                ? 'text'
                : 'default';

  const orbitOverlay = useMemo(() => {
    if (!activeTool.startsWith('orbit-') && cameraView !== 'perspective') return null;
    const w = Math.max(1, composition.width);
    const h = Math.max(1, composition.height);
    const toSvg = (pt: [number, number, number]) => {
      const p = projectPointWithCamera3D(pt, camera3D, w, h);
      return p ? { x: (p.x / w) * 1000, y: (p.y / h) * 1000 } : null;
    };

    const gridLines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const extent = 480;
    const step = 240;
    const floorY = -180;
    for (let v = -extent; v <= extent; v += step) {
      const a1 = toSvg([-extent, floorY, v]);
      const a2 = toSvg([extent, floorY, v]);
      if (a1 && a2) gridLines.push({ x1: a1.x, y1: a1.y, x2: a2.x, y2: a2.y });
      const b1 = toSvg([v, floorY, -extent]);
      const b2 = toSvg([v, floorY, extent]);
      if (b1 && b2) gridLines.push({ x1: b1.x, y1: b1.y, x2: b2.x, y2: b2.y });
    }

    const [lx, ly, lz] = camera3D.lookAt;
    const origin = toSvg([lx, ly, lz]);
    const xEnd = toSvg([lx + 140, ly, lz]);
    const yEnd = toSvg([lx, ly + 140, lz]);
    const zEnd = toSvg([lx, ly, lz + 140]);
    return { gridLines, origin, xEnd, yEnd, zEnd };
  }, [activeTool, cameraView, camera3D, composition.width, composition.height]);

  return (
    <div className={`noir-preview ${isPortrait ? 'preview-portrait' : 'preview-landscape'}`} data-orientation={isPortrait ? 'portrait' : 'landscape'} data-dock-side={dockSide}>
      {/* Hidden SVG Color Matrices for RGB / Alpha Channel Inspection */}
      <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
        <defs>
          <filter id="ae-ch-red">
            <feColorMatrix type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 1 0" />
          </filter>
          <filter id="ae-ch-green">
            <feColorMatrix type="matrix" values="0 1 0 0 0  0 1 0 0 0  0 1 0 0 0  0 0 0 1 0" />
          </filter>
          <filter id="ae-ch-blue">
            <feColorMatrix type="matrix" values="0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0" />
          </filter>
          <filter id="ae-ch-alpha">
            <feColorMatrix type="matrix" values="0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 0 1" />
          </filter>
        </defs>
      </svg>

      {/* Top AE Composition Tab & Telemetry Strip */}
      <div className="ae-comp-header">
        <div className="ae-comp-tab-group">
          {onStartDragDock && (
            <button
              type="button"
              className="noir-dock-grip"
              title="Drag Composition Viewport to dock Left, Center, or Right"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onStartDragDock(e);
              }}
            >
              ⋮⋮
            </button>
          )}
          <div className="ae-comp-tab">
            <span className="ae-comp-tab-dot" />
            <span>Composition: {composition.name}</span>
          </div>
          <button
            type="button"
            className={`ae-comp-tool ${viewerLocked ? 'is-on' : ''}`}
            title="Lock / Unlock Active Viewer"
            onClick={() => setViewerLocked((v) => !v)}
          >
            {viewerLocked ? '🔒' : '🔓'}
          </button>
          <button
            type="button"
            className={`ae-comp-tool ${isPortrait ? 'is-on' : ''}`}
            title={`Switch Composition Aspect Ratio (${isPortrait ? 'Portrait 9:16 → Landscape 16:9' : 'Landscape 16:9 → Portrait 9:16'})`}
            onClick={toggleOrientation}
          >
            <span>{isPortrait ? '▯' : '▭'}</span>
            <span>{isPortrait ? 'Portrait' : 'Landscape'}</span>
          </button>
          {onChangeDockSide && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginLeft: 4 }}>
              {(['left', 'center', 'right'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className={`ae-comp-tool ${dockSide === side ? 'is-on' : ''}`}
                  title={`Dock Composition Viewport to ${side.charAt(0).toUpperCase() + side.slice(1)}`}
                  onClick={() => onChangeDockSide(side)}
                  style={{ padding: '1px 5px', fontSize: 9.5 }}
                >
                  {side === 'left' ? '◧ L' : side === 'center' ? '◫ C' : '◨ R'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ae-comp-telemetry">
          {cameraView !== 'active' && <span className="noir-chip">{cameraView.toUpperCase()}</span>}
          <span className="noir-chip">{composition.width}×{composition.height}</span>
          <span className="noir-chip">
            {isPlaying && playbackFps > 0 ? `${playbackFps}/${composition.fps} fps` : `${composition.fps} fps`}
          </span>
          <span className="noir-chip" title={`Pipeline: ${telemetry.rawBackend}`}>{telemetry.backend}</span>
          <span className="noir-chip" title={`RAM Preview Cache: ${ramStats.size}/${ramStats.maxSize} frames (${ramStats.hits} hits)`}>
            RAM {ramStats.size}f
          </span>
          <span className="noir-chip">{isPlaying ? 'Playing' : 'Paused'}</span>
          <span className="noir-chip noir-chip--muted">{renderMs} ms</span>
          {renderError && <span className="noir-chip noir-chip--error" title={renderError}>Render error</span>}
        </div>
      </div>

      {/* Main Viewport Stage */}
      <div ref={mountRef} className="ae-comp-stage" onWheel={handleStageWheel}>
        <div
          className={`ae-comp-frame-box ${checkerboard ? 'ae-checkerboard' : ''}`}
          style={{
            width: displaySize.w,
            height: displaySize.h,
            cursor: stageCursor,
            transform: panOffset.x !== 0 || panOffset.y !== 0 ? `translate(${panOffset.x}px, ${panOffset.y}px)` : undefined,
          }}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onDoubleClick={handleStageDoubleClick}
        >
          <canvas
            ref={canvasRef}
            className={`noir-preview-canvas ${fastPreview === 'wireframe' ? 'ae-wireframe-canvas' : ''}`}
            style={{
              width: displaySize.w,
              height: displaySize.h,
              background: checkerboard ? 'transparent' : compBg,
              filter: channelFilter,
            }}
          />

          {showSnapshot && snapshotUrl && (
            <>
              <img src={snapshotUrl} className="ae-snapshot-img" alt="Composition snapshot reference" />
              <span className="ae-snapshot-badge">SNAPSHOT</span>
            </>
          )}

          {/* Vector Gizmo Overlay: Transform Box, Anchor Reticle, Mask Path, Puppet Pins, Live Paint */}
          {!viewerLocked && selectedClip && (
            <SelectedClipGizmoOverlay
              selectedClip={selectedClip}
              compWidth={composition.width}
              compHeight={composition.height}
              fps={composition.fps}
              activeTool={activeTool}
              paintColor={paintSettings.color}
              paintDiameter={paintSettings.diameter}
              paintOpacity={paintSettings.opacity}
              livePaintPts={livePaintPts}
              onPuppetPinPointerDown={handlePuppetPinPointerDown}
            />
          )}

          {!viewerLocked && (orbitOverlay || shapeDraft || penDraftPts.length > 0) && (
            <svg className="ae-gizmo-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{ pointerEvents: 'none' }}>
              {orbitOverlay && (
                <g opacity={0.85}>
                  {orbitOverlay.gridLines.map((gl, idx) => (
                    <line
                      key={idx}
                      x1={gl.x1}
                      y1={gl.y1}
                      x2={gl.x2}
                      y2={gl.y2}
                      stroke="rgba(148, 163, 184, 0.28)"
                      strokeWidth="1"
                    />
                  ))}
                  {orbitOverlay.origin && orbitOverlay.xEnd && (
                    <line
                      x1={orbitOverlay.origin.x}
                      y1={orbitOverlay.origin.y}
                      x2={orbitOverlay.xEnd.x}
                      y2={orbitOverlay.xEnd.y}
                      stroke="#f87171"
                      strokeWidth="2"
                    />
                  )}
                  {orbitOverlay.origin && orbitOverlay.yEnd && (
                    <line
                      x1={orbitOverlay.origin.x}
                      y1={orbitOverlay.origin.y}
                      x2={orbitOverlay.yEnd.x}
                      y2={orbitOverlay.yEnd.y}
                      stroke="#4ade80"
                      strokeWidth="2"
                    />
                  )}
                  {orbitOverlay.origin && orbitOverlay.zEnd && (
                    <line
                      x1={orbitOverlay.origin.x}
                      y1={orbitOverlay.origin.y}
                      x2={orbitOverlay.zEnd.x}
                      y2={orbitOverlay.zEnd.y}
                      stroke="#60a5fa"
                      strokeWidth="2"
                    />
                  )}
                  {orbitOverlay.origin && (
                    <circle
                      cx={orbitOverlay.origin.x}
                      cy={orbitOverlay.origin.y}
                      r="5"
                      fill="none"
                      stroke="#22d3ee"
                      strokeWidth="1.8"
                    />
                  )}
                </g>
              )}

              {shapeDraft && (() => {
                const compW = Math.max(1, composition.width);
                const compH = Math.max(1, composition.height);
                const sx = (Math.min(shapeDraft.startX, shapeDraft.curX) / compW) * 1000;
                const sy = (Math.min(shapeDraft.startY, shapeDraft.curY) / compH) * 1000;
                const sw = (Math.abs(shapeDraft.curX - shapeDraft.startX) / compW) * 1000;
                const sh = (Math.abs(shapeDraft.curY - shapeDraft.startY) / compH) * 1000;
                if (activeShapePrimitive === 'ellipse') {
                  return (
                    <ellipse
                      cx={sx + sw * 0.5}
                      cy={sy + sh * 0.5}
                      rx={Math.max(1, sw * 0.5)}
                      ry={Math.max(1, sh * 0.5)}
                      fill="rgba(56, 189, 248, 0.14)"
                      stroke="#38bdf8"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                  );
                }
                if (activeShapePrimitive === 'polygon') {
                  const cx = sx + sw * 0.5;
                  const cy = sy + sh * 0.5;
                  const rx = Math.max(1, sw * 0.5);
                  const ry = Math.max(1, sh * 0.5);
                  const pts = Array.from({ length: 6 }, (_, i) => {
                    const angle = -Math.PI * 0.5 + (i / 6) * Math.PI * 2;
                    return `${cx + Math.cos(angle) * rx},${cy + Math.sin(angle) * ry}`;
                  }).join(' ');
                  return (
                    <polygon
                      points={pts}
                      fill="rgba(168, 85, 247, 0.16)"
                      stroke="#c084fc"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                  );
                }
                return (
                  <rect
                    x={sx}
                    y={sy}
                    width={Math.max(1, sw)}
                    height={Math.max(1, sh)}
                    fill="rgba(56, 189, 248, 0.14)"
                    stroke="#38bdf8"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                );
              })()}

              {penDraftPts.length > 0 && (() => {
                const compW = Math.max(1, composition.width);
                const compH = Math.max(1, composition.height);
                const mapped = penDraftPts.map((pt) => ({
                  x: (pt.x / compW) * 1000,
                  y: (pt.y / compH) * 1000,
                }));
                return (
                  <g>
                    {mapped.length >= 2 && (
                      <polyline
                        points={mapped.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="2.2"
                      />
                    )}
                    {mapped.length >= 3 && (
                      <circle
                        cx={mapped[0].x}
                        cy={mapped[0].y}
                        r="11"
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="1.8"
                        strokeDasharray="3 2"
                      />
                    )}
                    {mapped.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={idx === 0 ? 6 : 4.5}
                        fill={idx === 0 ? '#facc15' : '#22d3ee'}
                        stroke="#090b10"
                        strokeWidth="1.5"
                      />
                    ))}
                  </g>
                );
              })()}
            </svg>
          )}

          {(showSafe || showGrid) && (
            <svg className="ae-guides-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
              {showGrid &&
                [1, 2, 3, 4, 5].map((i) => (
                  <React.Fragment key={i}>
                    <line x1={(i * 1000) / 6} y1={0} x2={(i * 1000) / 6} y2={1000} stroke="rgba(168,85,247,0.34)" strokeWidth="1.5" />
                    <line x1={0} y1={(i * 1000) / 6} x2={1000} y2={(i * 1000) / 6} stroke="rgba(168,85,247,0.34)" strokeWidth="1.5" />
                  </React.Fragment>
                ))}
              {showSafe && (
                <>
                  <rect x="50" y="50" width="900" height="900" fill="none" stroke="rgba(34,211,238,0.68)" strokeWidth="1.8" strokeDasharray="8 5" />
                  <rect x="100" y="100" width="800" height="800" fill="none" stroke="rgba(10,132,255,0.75)" strokeWidth="1.8" />
                  <line x1="480" y1="500" x2="520" y2="500" stroke="rgba(34,211,238,0.85)" strokeWidth="2" />
                  <line x1="500" y1="480" x2="500" y2="520" stroke="rgba(34,211,238,0.85)" strokeWidth="2" />
                </>
              )}
            </svg>
          )}
        </div>
      </div>

      {/* Bottom After Effects Composition Panel Controls */}
      <div className="ae-comp-footer">
        <BarrelSelectPopover<ZoomMode>
          compact
          title="Magnification Ratio"
          itemWidth={86}
          items={[
            { value: 'fit', label: 'Fit' },
            { value: 0.25, label: '25%' },
            { value: 0.5, label: '50%' },
            { value: 1, label: '100%' },
            { value: 2, label: '200%' },
          ]}
          value={zoom}
          onChange={(val) => setZoom(val)}
        />

        <button
          type="button"
          className={`ae-comp-tool ${guidesMode !== 'off' ? 'is-on' : ''}`}
          title="Choose Grid and Guide Options (Title/Action Safe · Proportional Grid)"
          onClick={cycleGuides}
        >
          <span>⊞</span>
          <span>{guidesMode === 'off' ? 'Guides' : guidesMode.toUpperCase()}</span>
        </button>

        <button
          type="button"
          className={`ae-comp-tool ${checkerboard ? 'is-on' : ''}`}
          title="Toggle Transparency Grid"
          onClick={() => setCheckerboard((v) => !v)}
        >
          <span>▦</span>
          <span>Alpha Grid</span>
        </button>

        <BarrelSelectPopover<ChannelMode>
          compact
          title="Show Channel"
          itemWidth={82}
          items={[
            { value: 'rgb', label: 'RGB' },
            { value: 'alpha', label: 'Alpha' },
            { value: 'red', label: 'Red' },
            { value: 'green', label: 'Green' },
            { value: 'blue', label: 'Blue' },
          ]}
          value={channelMode}
          onChange={(val) => setChannelMode(val)}
        />

        <BarrelSelectPopover<number>
          compact
          title="Resolution Downsample Factor"
          itemWidth={92}
          items={[
            { value: 1, label: 'Full' },
            { value: 0.5, label: 'Half' },
            { value: 0.25, label: 'Quarter' },
          ]}
          value={previewScale}
          onChange={(val) => setPreviewScale(val as 1 | 0.5 | 0.25)}
        />

        <BarrelSelectPopover<FastPreviewMode>
          compact
          title="Fast Previews"
          itemWidth={92}
          items={[
            { value: 'adaptive', label: 'Adaptive' },
            { value: 'final', label: 'Final' },
            { value: 'wireframe', label: 'Wireframe' },
          ]}
          value={fastPreview}
          onChange={(val) => setFastPreview(val)}
        />

        <BarrelSelectPopover<CameraViewMode>
          compact
          title="3D View Popup"
          itemWidth={102}
          items={[
            { value: 'active', label: 'Active Cam' },
            { value: 'front', label: 'Front' },
            { value: 'top', label: 'Top' },
            { value: 'left', label: 'Left' },
            { value: 'perspective', label: 'Custom 3D' },
          ]}
          value={cameraView}
          onChange={(val) => setCameraView(val)}
        />

        <button
          type="button"
          className={`ae-comp-tool ${ramPrebaking ? 'is-on' : ''}`}
          title="Build GPU RAM Preview & Play (Shift+Space / Numpad0)"
          disabled={clips.length === 0}
          onClick={() => void toggleRamPreview()}
        >
          <span>⚡</span>
          <span>{ramPrebaking ? 'Caching…' : 'RAM Preview'}</span>
        </button>

        <div className="ae-comp-sep" style={{ marginLeft: 'auto' }} />

        <button
          type="button"
          className="ae-comp-tool"
          title="Take Snapshot"
          disabled={clips.length === 0}
          onClick={takeSnapshot}
        >
          📷
        </button>
        <button
          type="button"
          className={`ae-comp-tool ${showSnapshot ? 'is-on' : ''}`}
          title="Show Snapshot (Compare)"
          disabled={!snapshotUrl}
          onClick={() => setShowSnapshot((v) => !v)}
        >
          👁 {showSnapshot ? 'Snapshot' : 'Compare'}
        </button>
      </div>
    </div>
  );
};

export default React.memo(NoirPreview);
