import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { Clip, ClipTransform } from '@/types/core';
import AeEffectsBrowser from './AeEffectsBrowser';
import NoirPreview from './NoirPreview';
import AeTimeline from './AeTimeline';
import VideoScopesPanel from '../panels/VideoScopesPanel';
import { AE_LABEL_COLORS } from './timeline/types';
import TransformPanel from './panels/AeTransformPanel';
import HorizontalBarrelWheelPicker from './ui/HorizontalBarrelWheelPicker';
import NoirDockFrame, { FloatingBubbleHub, FloatingPanelWindow } from './dock/NoirDockFrame';
import { AePanelId, DockSlotId, PANEL_MAP, PreviewDockSide, useDockLayout } from './dock/useDockLayout';
import AeProjectPanel from './panels/AeProjectPanel';
import AePluginsManagerPanel from './panels/AePluginsManagerPanel';
import AiAgentPanel from './panels/AiAgentPanel';
import { resolveEffectSpec } from '@/engine/EffectDefinitions';
import {
  AeTrackerPanel,
  AeContentAwareFillPanel,
  AeMaskInterpolationPanel,
} from './panels/AeTrackerAndAiPanels';
import {
  AeCharacterPanel,
  AeParagraphPanel,
  AeAlignPanel,
} from './panels/AeTypographyAndLayoutPanels';
import {
  AePreviewPanel,
  AeAudioPanel,
  AeMotionSketchPanel,
  AeSmootherPanel,
  AeWigglerPanel,
  AeExpressionsPanel,
} from './panels/AeMotionToolPanels';
import AePhysicsPanel from './panels/AePhysicsPanel';
import {
  AePaintPanel,
  AeBrushesPanel,
  AeEssentialGraphicsPanel,
  AeFlowchartPanel,
  AeMediaBrowserPanel,
  AeLibrariesPanel,
  AeMetadataPanel,
} from './panels/AePaintTemplateMetaPanels';

/* ═══════════════════════════════════════════════════════════════════════
   NOIR EDITOR — Dockable, Splittable & Resizable After Effects Workstation
   ═══════════════════════════════════════════════════════════════════════ */

const I = {
  film: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></svg>,
  text: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M4 6v2M12 6v12M8 18h8" /></svg>,
};

const HYDRATE_PALETTE = ['#e879f9', '#38bdf8', '#c084fc', '#2dd4bf', '#fbbf24', '#34d399'];

const BLEND_MODE_OPTIONS = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'add', label: 'Add' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
];

interface BackendStatus { online: boolean; projectId: number | null; message: string }

const useBackendTimeline = () => {
  const [status, setStatus] = useState<BackendStatus>({ online: false, projectId: null, message: 'Connecting…' });
  const saveTimer = useRef<number | null>(null);
  const clips = useStudioStore((s) => s.clips);
  const composition = useStudioStore((s) => s.composition);
  const PROJECT_ID = 1;

  const hydrateFromBackend = useCallback(() => {
    fetch(`/api/timeline/${PROJECT_ID}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(() => {
        setStatus({ online: true, projectId: PROJECT_ID, message: 'Synced' });
        // Always start with an empty timeline on application launch unless the user explicitly imports or opens a project.
      })
      .catch(() => {
        setStatus({ online: false, projectId: null, message: 'Local' });
      });
  }, [PROJECT_ID]);

  useEffect(() => {
    hydrateFromBackend();
  }, [hydrateFromBackend]);

  const sync = useCallback((nextClips: Clip[]) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      setStatus((prev) => ({ ...prev, message: 'Saving…' }));
      fetch(`/api/timeline/${PROJECT_ID}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fps: composition.fps,
          duration: composition.durationFrames / Math.max(1, composition.fps),
          clips: nextClips.map((c) => ({
            id: c.id,
            name: c.name,
            track: c.trackId,
            type: c.type,
            start_frame: c.startFrame,
            duration_frames: c.durationFrames,
            in_point: c.inPoint ?? 0,
          })),
        }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(() => {
          setStatus({ online: true, projectId: PROJECT_ID, message: 'Synced' });
        })
        .catch(() => {
          setStatus((prev) => ({ ...prev, message: 'Local' }));
        });
    }, 400);
  }, [composition.fps, composition.durationFrames]);

  useEffect(() => { if (status.online) sync(clips); }, [clips, status.online, sync]);
  return status;
};

const PropSlider: React.FC<{
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void; onKeyframe?: () => void; keyed?: boolean;
}> = ({ label, value, min, max, step = 1, unit = '', onChange, onKeyframe, keyed }) => (
  <div className="noir-prop-group">
    <div className="noir-prop-label">
      <span>
        {onKeyframe && (
          <button
            className={`ae-kf-btn ${keyed ? 'is-on' : ''}`}
            title={keyed ? 'Remove keyframe at playhead' : 'Set keyframe at playhead'}
            onClick={onKeyframe}
          >◆</button>
        )}
        {label}
      </span>
      <b>{Number(value.toFixed(2))}{unit}</b>
    </div>
    <input type="range" className="noir-slider" min={min} max={max} step={step} value={value}
      onChange={(e) => onChange(Number(e.target.value))} />
  </div>
);

const EffectParamSlider = React.memo<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  keyframesForParam?: Array<{ frame: number }>;
  onKeyframe: () => void;
  onChange: (v: number) => void;
}>(({ label, value, min, max, step, unit, keyframesForParam, onKeyframe, onChange }) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  return (
    <PropSlider
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      unit={unit}
      keyed={!!keyframesForParam?.some((k) => k.frame === currentFrame)}
      onKeyframe={onKeyframe}
      onChange={onChange}
    />
  );
});

const EngineTimeKv = React.memo<{ durationFrames: number }>(({ durationFrames }) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  return <div className="ae-fx-kv"><span>Time</span><b>{currentFrame} / {durationFrames}</b></div>;
});

type MaximizeTarget = DockSlotId | 'center' | 'timeline' | null;

const NoirEditor: React.FC = () => {
  const backend = useBackendTimeline();
  const dock = useDockLayout();
  const {
    layout,
    setSlotActive,
    movePanelToSlot,
    floatPanel,
    bubbleFloating,
    unbubbleFloating,
    dockAllBubbled,
    setBubblePos,
    setBubbleOpen,
    closeFloating,
    updateFloatingRect,
    focusFloating,
    splitDock,
    mergeDock,
    activatePanel,
    applyWorkspacePreset,
    resetLayout,
    setLeftWidth,
    setRightWidth,
    setLeftSplitPct,
    setRightSplitPct,
    toggleLeftCollapsed,
    toggleRightCollapsed,
    setPreviewDockSide,
  } = dock;

  const dockBodyRef = useRef<HTMLDivElement | null>(null);
  const leftDockRef = useRef<HTMLDivElement | null>(null);
  const centerRef = useRef<HTMLDivElement | null>(null);
  const rightDockRef = useRef<HTMLDivElement | null>(null);
  const hoveredZoneRef = useRef<DockSlotId | 'center' | 'timeline'>('center');

  const [maximizedZone, setMaximizedZone] = useState<MaximizeTarget>(null);
  const [dragDock, setDragDock] = useState<{
    panelId: AePanelId;
    x: number;
    y: number;
    overZone: DockSlotId | 'float' | null;
  } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    x: number;
    y: number;
    overSide: PreviewDockSide;
  } | null>(null);

  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const audioMix = useStudioStore((s) => s.audioMix);
  const telemetry = useStudioStore((s) => s.telemetry);
  const deviceInfo = useStudioStore((s) => s.deviceInfo);
  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const updateClipTransform = useStudioStore((s) => s.updateClipTransform);
  const setNodeParams = useStudioStore((s) => s.setNodeParams);
  const setAudioGain = useStudioStore((s) => s.setAudioGain);
  const autoKey = useStudioStore((s) => s.autoKeyframe);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const deleteKeyframe = useStudioStore((s) => s.deleteKeyframe);
  const addClipEffect = useStudioStore((s) => s.addClipEffect);
  const toggleClipEffect = useStudioStore((s) => s.toggleClipEffect);
  const updateClipEffectParam = useStudioStore((s) => s.updateClipEffectParam);
  const updateClipEffectColorParam = useStudioStore((s) => s.updateClipEffectColorParam);
  const removeClipEffect = useStudioStore((s) => s.removeClipEffect);
  const setShowScopes = useStudioStore((s) => s.setShowScopes);

  useEffect(() => {
    const onWorkspace = (e: Event) => {
      const w = (e as CustomEvent<string>).detail;
      applyWorkspacePreset(w);
      if (w === 'Color & Finish') setShowScopes(true);
    };
    const onPanel = (e: Event) => {
      const p = (e as CustomEvent<string>).detail;
      activatePanel(p);
      if (p === 'scopes') setShowScopes(true);
    };
    const onFlowchart = () => activatePanel('flowchart');
    const onAi = () => activatePanel('ai-agent');

    window.addEventListener('cx:workspace', onWorkspace);
    window.addEventListener('cx:panel', onPanel);
    window.addEventListener('cx:flowchart', onFlowchart);
    window.addEventListener('cx:ai', onAi);
    return () => {
      window.removeEventListener('cx:workspace', onWorkspace);
      window.removeEventListener('cx:panel', onPanel);
      window.removeEventListener('cx:flowchart', onFlowchart);
      window.removeEventListener('cx:ai', onAi);
    };
  }, [activatePanel, applyWorkspacePreset, setShowScopes]);

  /* Classic After Effects ~ (Backquote) toggles full-frame maximize of hovered panel */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return;
      if (e.key === '`' || e.key === '~') {
        e.preventDefault();
        setMaximizedZone((prev) => (prev ? null : hoveredZoneRef.current));
      } else if (e.key === 'Escape' && maximizedZone) {
        setMaximizedZone(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maximizedZone]);

  /* Resizable Horizontal Splitters (Left Dock <-> Center <-> Right Dock) */
  const startHorizontalResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = side === 'left' ? layout.leftWidth : layout.rightWidth;
    const previewSide = layout.previewDockSide ?? 'center';
    const onMove = (ev: PointerEvent) => {
      const delta = ev.clientX - startX;
      if (side === 'left') {
        const sign = previewSide === 'left' ? -1 : 1;
        setLeftWidth(origW + delta * sign);
      } else {
        const sign = previewSide === 'right' ? 1 : -1;
        setRightWidth(origW + delta * sign);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  /* Resizable Vertical Splitters inside Stacked Side Docks */
  const startVerticalSplitResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    const container = side === 'left' ? leftDockRef.current : rightDockRef.current;
    if (!container) return;
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.height <= 40) return;
      const pct = ((ev.clientY - rect.top) / rect.height) * 100;
      if (side === 'left') setLeftSplitPct(pct);
      else setRightSplitPct(pct);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  /* Pointer-Drag Panel Docking across Frames & Floating Windows */
  const resolveDropZone = useCallback(
    (x: number, y: number): DockSlotId | 'float' | null => {
      const hitRect = (el: HTMLDivElement | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? r : null;
      };
      const lRect = hitRect(leftDockRef.current);
      if (lRect) {
        const relY = (y - lRect.top) / Math.max(1, lRect.height);
        if (layout.leftBottom) return relY > layout.leftSplitPct / 100 ? 'leftBottom' : 'leftTop';
        return relY > 0.65 ? 'leftBottom' : 'leftTop';
      }
      const rRect = hitRect(rightDockRef.current);
      if (rRect) {
        const relY = (y - rRect.top) / Math.max(1, rRect.height);
        if (layout.rightBottom) return relY > layout.rightSplitPct / 100 ? 'rightBottom' : 'rightTop';
        return relY > 0.65 ? 'rightBottom' : 'rightTop';
      }
      if (hitRect(centerRef.current)) return 'float';
      return null;
    },
    [layout.leftBottom, layout.leftSplitPct, layout.rightBottom, layout.rightSplitPct]
  );

  const startDragPanel = useCallback(
    (panelId: AePanelId, e: React.PointerEvent) => {
      const startX = e.clientX;
      const startY = e.clientY;
      setDragDock({ panelId, x: startX, y: startY, overZone: null });

      const onMove = (ev: PointerEvent) => {
        const zone = resolveDropZone(ev.clientX, ev.clientY);
        setDragDock({ panelId, x: ev.clientX, y: ev.clientY, overZone: zone });
      };
      const onUp = (ev: PointerEvent) => {
        const zone = resolveDropZone(ev.clientX, ev.clientY);
        setDragDock(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        if (zone === 'float') {
          floatPanel(panelId, ev.clientX - 150, ev.clientY - 16);
        } else if (zone) {
          movePanelToSlot(panelId, zone);
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [floatPanel, movePanelToSlot, resolveDropZone]
  );

  const resolvePreviewDropSide = useCallback(
    (clientX: number): PreviewDockSide => {
      const rect = dockBodyRef.current?.getBoundingClientRect();
      const vw = rect ? rect.width : window.innerWidth;
      const relX = rect ? (clientX - rect.left) / Math.max(1, vw) : clientX / Math.max(1, vw);
      if (relX < 0.33) return 'left';
      if (relX > 0.67) return 'right';
      return 'center';
    },
    []
  );

  const startDragPreviewDock = useCallback(
    (e: React.PointerEvent) => {
      const startX = e.clientX;
      const startY = e.clientY;
      setDragPreview({ x: startX, y: startY, overSide: layout.previewDockSide ?? 'center' });

      const onMove = (ev: PointerEvent) => {
        setDragPreview({
          x: ev.clientX,
          y: ev.clientY,
          overSide: resolvePreviewDropSide(ev.clientX),
        });
      };
      const onUp = (ev: PointerEvent) => {
        const targetSide = resolvePreviewDropSide(ev.clientX);
        setDragPreview(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
        setPreviewDockSide(targetSide);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [layout.previewDockSide, resolvePreviewDropSide, setPreviewDockSide]
  );

  const selected = clips.find((c) => c.id === selectedClipId) ?? null;
  const t: ClipTransform | undefined = selected?.transform;
  const trackLabels: Record<string, string> = { 'track-v3': 'V3', 'track-v2': 'V2', 'track-v1': 'V1', 'track-a1': 'A1' };

  const ensureKeyframe = (prop: string, value: number) => {
    if (!autoKey || !selected) return;
    const currentFrame = usePlayheadStore.getState().currentFrame;
    if (selected.keyframes?.[prop]?.some((k) => k.frame === currentFrame)) return;
    upsertKeyframe(selected.id, prop, {
      id: `kf-${prop.replace(/\W/g, '')}-${currentFrame}-${Date.now().toString(36)}`,
      frame: currentFrame,
      value,
      easing: 'easeInOut',
    });
  };

  const updateTransform = (key: keyof ClipTransform, value: number) => {
    if (!selected) return;
    updateClipTransform(selected.id, {
      [key]: key === 'opacity' ? value : [value, (t as any)?.[key]?.[1] ?? value, (t as any)?.[key]?.[2] ?? value],
    } as Partial<ClipTransform>);
    if (key === 'opacity') ensureKeyframe('opacity', value);
  };

  const updateVec = (key: 'position' | 'rotation' | 'scale', index: number, value: number) => {
    if (!selected || !t) return;
    const next = [...(t[key] as number[])];
    next[index] = value;
    updateClipTransform(selected.id, { [key]: next } as Partial<ClipTransform>);
    const prop = key === 'position' ? (index === 0 ? 'position.x' : 'position.y') : key;
    ensureKeyframe(prop, value);
  };

  const toggleKeyframe = (prop: string, value: number) => {
    if (!selected) return;
    const currentFrame = usePlayheadStore.getState().currentFrame;
    const existing = selected.keyframes?.[prop]?.find((k) => k.frame === currentFrame);
    if (existing) {
      deleteKeyframe(selected.id, prop, existing.id);
    } else {
      upsertKeyframe(selected.id, prop, {
        id: `kf-${prop.replace(/\W/g, '')}-${currentFrame}-${Date.now().toString(36)}`,
        frame: currentFrame,
        value,
        easing: 'easeInOut',
      });
    }
  };

  const renderPanelById = (panelId: AePanelId): React.ReactNode => {
    switch (panelId) {
      case 'projects':
        return <AeProjectPanel />;
      case 'effects':
        return (
          <AeEffectsBrowser
            onApply={(name, kind, meta) => {
              const target = selected ?? clips[0];
              if (!target) return;
              setSelectedClipId(target.id);
              addClipEffect(target.id, name, kind === 'preset' ? 'Animation Presets' : 'Effects', meta);
              activatePanel('effect');
            }}
          />
        );
      case 'plugins':
        return (
          <AePluginsManagerPanel
            onApplyPlugin={(plugin) => {
              const target = selected ?? clips[0];
              if (!target) return;
              setSelectedClipId(target.id);
              addClipEffect(target.id, plugin.name, plugin.category, {
                matchName: plugin.matchName,
                sourcePlugin: plugin.path,
              });
              activatePanel('effect');
            }}
          />
        );
      case 'ai-agent':
        return <AiAgentPanel />;
      case 'media-browser': return <AeMediaBrowserPanel />;
      case 'libraries': return <AeLibrariesPanel />;
      case 'flowchart': return <AeFlowchartPanel />;
      case 'essential-graphics': return <AeEssentialGraphicsPanel />;
      case 'tracker': return <AeTrackerPanel />;
      case 'content-aware': return <AeContentAwareFillPanel />;
      case 'mask-interp': return <AeMaskInterpolationPanel />;
      case 'character': return <AeCharacterPanel />;
      case 'paragraph': return <AeParagraphPanel />;
      case 'align': return <AeAlignPanel />;
      case 'preview': return <AePreviewPanel />;
      case 'audio': return <AeAudioPanel />;
      case 'motion-sketch': return <AeMotionSketchPanel />;
      case 'physics': return <AePhysicsPanel />;
      case 'smoother': return <AeSmootherPanel />;
      case 'wiggler': return <AeWigglerPanel />;
      case 'expressions': return <AeExpressionsPanel />;
      case 'paint': return <AePaintPanel />;
      case 'brushes': return <AeBrushesPanel />;
      case 'metadata': return <AeMetadataPanel />;
      case 'scopes':
        return (
          <div className="noir-side-scroll">
            <div className="noir-side-title">Lumetri Scopes</div>
            <div className="h-72 rounded-lg overflow-hidden border border-white/10">
              <VideoScopesPanel />
            </div>
          </div>
        );
      case 'effect':
        return (
          <div className="noir-side-scroll">
            <div className="noir-side-title">Effect Controls · {selected ? selected.name : 'No layer'}</div>
            {selected ? (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                  <button
                    type="button"
                    className="ae-mini-btn is-primary"
                    onClick={() => addClipEffect(selected.id, 'Keylight 1.2', 'Keying')}
                    title="Apply real-time GPU Chroma Key + Despill"
                  >
                    ⚡ Keylight 1.2
                  </button>
                  <button
                    type="button"
                    className="ae-mini-btn is-primary"
                    onClick={() => addClipEffect(selected.id, 'Roto Brush / AI Isolate Background', 'AI & Matte')}
                    title="Isolate foreground subject on RTX 5050 AI Daemon"
                  >
                    🧠 Isolate BG
                  </button>
                  <button
                    type="button"
                    className="ae-mini-btn"
                    onClick={() => addClipEffect(selected.id, 'Glow', 'Stylize')}
                  >
                    ✨ Glow
                  </button>
                  <button
                    type="button"
                    className="ae-mini-btn"
                    onClick={() => activatePanel('plugins')}
                  >
                    + AE Plugins
                  </button>
                </div>

                {(selected.effects ?? []).map((fx) => {
                  const spec = resolveEffectSpec(fx.name);
                  const badge =
                    fx.engine === 'ai-neural' ? 'AI RTX' : fx.engine === 'ae-mfr' ? 'AE MFR' : 'GPU';
                  return (
                    <div key={fx.id} className="ae-fx-card">
                      <div className="ae-fx-card-head">
                        <input
                          type="checkbox"
                          checked={fx.enabled}
                          onChange={() => toggleClipEffect(selected.id, fx.id)}
                          title="Enable / Disable Effect"
                        />
                        <span className="ae-fx-card-dot" />
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{fx.name}</span>
                        <span className={`noir-engine-pill is-${fx.engine || spec.engine}`}>{badge}</span>
                        <button
                          type="button"
                          className="ae-fx-del"
                          title="Remove Effect"
                          onClick={() => removeClipEffect(selected.id, fx.id)}
                        >×</button>
                      </div>

                      {spec.colorParams.map((cp) => {
                        const hexVal = fx.colorParams?.[cp.key] ?? cp.defaultHex;
                        return (
                          <div key={cp.key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 10 }}>
                            <span style={{ flex: 1, color: 'rgba(255,255,255,0.72)' }}>{cp.label}</span>
                            {['#00b140', '#0047bb', '#ff00ff', '#000000'].map((presetHex) => (
                              <button
                                key={presetHex}
                                type="button"
                                className="ae-label-dot"
                                style={{ width: 12, height: 12, background: presetHex }}
                                title={`Set ${cp.label} to ${presetHex}`}
                                onClick={() => updateClipEffectColorParam(selected.id, fx.id, cp.key, presetHex)}
                              />
                            ))}
                            <input
                              type="color"
                              className="ae-label-custom-input"
                              value={hexVal}
                              onChange={(e) => updateClipEffectColorParam(selected.id, fx.id, cp.key, e.target.value)}
                            />
                          </div>
                        );
                      })}

                      {Object.entries(fx.params).map(([paramKey, val]) => {
                        const pSchema = spec.params.find((s) => s.key === paramKey);
                        const kfKey = `fx:${fx.id}:${paramKey}`;
                        return (
                          <EffectParamSlider
                            key={paramKey}
                            label={pSchema?.label ?? paramKey}
                            value={val}
                            min={pSchema?.min ?? 0}
                            max={pSchema?.max ?? 200}
                            step={pSchema?.step ?? 1}
                            unit={pSchema?.unit ?? ''}
                            keyframesForParam={selected.keyframes?.[kfKey]}
                            onKeyframe={() => toggleKeyframe(kfKey, val)}
                            onChange={(v) => updateClipEffectParam(selected.id, fx.id, paramKey, v)}
                          />
                        );
                      })}
                    </div>
                  );
                })}

                <div className="ae-fx-card">
                  <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Master Color Grading<span className="ae-fx-card-menu">⋯</span></div>
                  <PropSlider label="Exposure" value={nodeParams.exposure} min={-4} max={4} step={0.05} unit=" EV" onChange={(v) => setNodeParams({ exposure: v })} />
                  <PropSlider label="Contrast" value={nodeParams.contrast} min={0.2} max={2.5} step={0.01} onChange={(v) => setNodeParams({ contrast: v })} />
                  <PropSlider label="Saturation" value={nodeParams.saturation} min={0} max={2.5} step={0.01} onChange={(v) => setNodeParams({ saturation: v })} />
                </div>

                <div className="ae-fx-card">
                  <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Blend Mode</div>
                  <HorizontalBarrelWheelPicker
                    ariaLabel="Effect blend mode"
                    items={BLEND_MODE_OPTIONS}
                    value={selected.blendMode || 'source-over'}
                    height={26}
                    itemWidth={82}
                    onChange={(_idx, val) => updateClip(selected.id, { blendMode: val as any })}
                  />
                </div>
                <button className="ae-fx-add" onClick={() => activatePanel('effects')}>+ Add Effect or Preset</button>
              </>
            ) : (
              <div className="noir-empty-hint">Select a layer to see its effect stack.</div>
            )}
          </div>
        );
      case 'info':
        return (
          <div className="noir-side-scroll">
            <div className="noir-side-title">Info</div>
            <div className="ae-fx-card">
              <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Composition</div>
              <div className="ae-fx-kv"><span>Name</span><b>{composition.name}</b></div>
              <div className="ae-fx-kv"><span>Resolution</span><b>{composition.width}×{composition.height}</b></div>
              <div className="ae-fx-kv"><span>Frame Rate</span><b>{composition.fps} fps</b></div>
              <div className="ae-fx-kv"><span>Duration</span><b>{composition.durationFrames} frames</b></div>
            </div>
            <div className="ae-fx-card">
              <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Layer</div>
              {selected ? (
                <>
                  <div className="ae-fx-kv"><span>Name</span><b>{selected.name}</b></div>
                  <div className="ae-fx-kv"><span>Type</span><b>{selected.type}</b></div>
                  <div className="ae-fx-kv"><span>Track</span><b>{trackLabels[selected.trackId] || selected.trackId}</b></div>
                  <div className="ae-fx-kv"><span>Color</span><b>{selected.labelColor || '#a855f7'}</b></div>
                  <div className="ae-fx-kv"><span>In / Out</span><b>{selected.startFrame}f / {selected.startFrame + selected.durationFrames}f</b></div>
                </>
              ) : <div className="noir-empty-hint">No layer selected</div>}
            </div>
            <div className="ae-fx-card">
              <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Engine</div>
              <div className="ae-fx-kv"><span>Compositor</span><b>{telemetry.backend} ({telemetry.latencyMs.toFixed(1)} ms)</b></div>
              <div className="ae-fx-kv"><span>GPU</span><b>{deviceInfo?.deviceName || 'WebGL2 GPU'}</b></div>
              <div className="ae-fx-kv"><span>Backend</span><b>{backend.online ? 'Online' : 'Offline'}</b></div>
              <div className="ae-fx-kv"><span>Timeline Sync</span><b>{backend.message}</b></div>
              <EngineTimeKv durationFrames={composition.durationFrames} />
            </div>
          </div>
        );
      case 'properties':
      default:
        return (
          <div className="noir-side-scroll">
            {selected ? (
              <>
                <div className="noir-side-title">Layer · {selected.type.toUpperCase()}</div>
                <div className="noir-asset-row" style={{ cursor: 'default' }}>
                  <div className="noir-asset-thumb" style={{ background: selected.labelColor || '#7c3aed' }}>
                    {selected.type === 'text' ? I.text : I.film}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="noir-asset-name">{selected.name}</div>
                    <div className="noir-asset-meta">{trackLabels[selected.trackId] || selected.trackId}</div>
                  </div>
                </div>

                <div className="noir-side-title" style={{ marginTop: 12 }}>Layer Color</div>
                <div className="ae-prop-colors">
                  {AE_LABEL_COLORS.slice(0, 8).map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      className={`ae-label-dot ${(selected.labelColor || '').toLowerCase() === c.hex ? 'is-active' : ''}`}
                      style={{ backgroundColor: c.hex }}
                      onClick={() => updateClip(selected.id, { labelColor: c.hex })}
                    />
                  ))}
                  <label className="ae-prop-custom-color" title="Pick Custom Hex Layer Color">
                    <input
                      type="color"
                      value={selected.labelColor || '#a855f7'}
                      onChange={(e) => updateClip(selected.id, { labelColor: e.target.value })}
                    />
                    <span>Custom</span>
                  </label>
                </div>

                <div className="noir-side-title" style={{ marginTop: 14 }}>Transform</div>
                <TransformPanel
                  clip={selected}
                  t={t}
                  onChange={(patch) => updateClipTransform(selected.id, patch)}
                  toggleKey={(prop, value) => toggleKeyframe(prop, value)}
                />

                <div className="noir-side-title" style={{ marginTop: 14 }}>Blend Mode</div>
                <HorizontalBarrelWheelPicker
                  ariaLabel="Layer blend mode"
                  items={BLEND_MODE_OPTIONS}
                  value={selected.blendMode || 'source-over'}
                  height={26}
                  itemWidth={84}
                  onChange={(_idx, val) => updateClip(selected.id, { blendMode: val as any })}
                />

                {selected.type === 'text' && selected.textConfig && (
                  <>
                    <div className="noir-side-title" style={{ marginTop: 14 }}>Text</div>
                    <input className="noir-input" value={selected.textConfig.content} onChange={(e) => updateClip(selected.id, { textConfig: { ...selected.textConfig!, content: e.target.value } })} />
                    <PropSlider label="Font size" value={selected.textConfig.fontSize} min={8} max={200} onChange={(v) => updateClip(selected.id, { textConfig: { ...selected.textConfig!, fontSize: v } })} />
                  </>
                )}

                {selected.type === 'audio' && (
                  <>
                    <div className="noir-side-title" style={{ marginTop: 14 }}>Audio gain</div>
                    <PropSlider label="Master" value={audioMix.master} min={-60} max={6} unit=" dB" onChange={(v) => setAudioGain('master', v)} />
                  </>
                )}
              </>
            ) : (
              <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, textAlign: 'center', marginTop: 40 }}>
                Select a layer in the timeline or Project panel to edit its properties.
              </div>
            )}

            <div className="noir-side-title" style={{ marginTop: 16 }}>Color</div>
            <PropSlider label="Exposure" value={nodeParams.exposure} min={-4} max={4} step={0.05} unit=" EV" onChange={(v) => setNodeParams({ exposure: v })} />
            <PropSlider label="Contrast" value={nodeParams.contrast} min={0.2} max={2.5} step={0.01} onChange={(v) => setNodeParams({ contrast: v })} />
            <PropSlider label="Saturation" value={nodeParams.saturation} min={0} max={2.5} step={0.01} onChange={(v) => setNodeParams({ saturation: v })} />
          </div>
        );
    }
  };

  const hideLeft = maximizedZone && maximizedZone !== 'leftTop' && maximizedZone !== 'leftBottom';
  const hideCenter = maximizedZone && maximizedZone !== 'center';
  const hideRight = maximizedZone && maximizedZone !== 'rightTop' && maximizedZone !== 'rightBottom';
  const hideTimeline = maximizedZone && maximizedZone !== 'timeline';
  const previewSide = layout.previewDockSide ?? 'center';
  const leftOrder = previewSide === 'left' ? 2 : 1;
  const splitLeftOrder = previewSide === 'left' ? 1 : 2;
  const centerOrder = previewSide === 'left' ? 0 : previewSide === 'right' ? 4 : 3;
  const splitRightOrder = previewSide === 'right' ? 3 : 4;
  const rightOrder = previewSide === 'right' ? 2 : 5;

  return (
    <div className="noir-editor">
      <div className="noir-editor-glow" />

      {(!hideLeft || !hideCenter || !hideRight) && (
      <div ref={dockBodyRef} className="noir-dock-body" data-preview-side={previewSide}>
        {/* ═══ LEFT DOCKABLE / SPLITTABLE ZONE ═══════════════════════════ */}
        {!hideLeft && (
          layout.leftCollapsed ? (
            <button
              type="button"
              className="noir-dock-collapsed-strip"
              style={{ order: leftOrder }}
              title="Expand Left Dock"
              onClick={toggleLeftCollapsed}
            >
              »
            </button>
          ) : (
            <aside
              ref={leftDockRef}
              className="noir-dock-side noir-side--left"
              style={
                maximizedZone === 'leftTop' || maximizedZone === 'leftBottom'
                  ? { flex: '1 1 auto', width: '100%', order: leftOrder }
                  : { width: layout.leftWidth, order: leftOrder }
              }
            >
              {maximizedZone !== 'leftBottom' && (
                <NoirDockFrame
                  slotId="leftTop"
                  slot={layout.leftTop}
                  isSplitOpen={layout.leftBottom !== null}
                  isMaximized={maximizedZone === 'leftTop'}
                  canSplit={layout.leftTop.panels.length >= 2}
                  onSelectPanel={(id) => setSlotActive('leftTop', id)}
                  onOpenPanel={activatePanel}
                  onStartDragPanel={startDragPanel}
                  onFloatPanel={(id) => floatPanel(id)}
                  onToggleSplit={() => (layout.leftBottom ? mergeDock('left') : splitDock('left'))}
                  onToggleMaximize={() => setMaximizedZone((p) => (p === 'leftTop' ? null : 'leftTop'))}
                  onRestoreLayout={resetLayout}
                  onHoverZone={(z) => { hoveredZoneRef.current = z; }}
                  style={{
                    height: layout.leftBottom && maximizedZone !== 'leftTop' ? `${layout.leftSplitPct}%` : '100%',
                  }}
                >
                  {layout.leftTop.panels.length > 0 && renderPanelById(layout.leftTop.active)}
                </NoirDockFrame>
              )}

              {layout.leftBottom && maximizedZone !== 'leftTop' && maximizedZone !== 'leftBottom' && (
                <div
                  className="noir-dock-split-v"
                  title="Drag to resize split frames (Double-click to reset)"
                  onPointerDown={(e) => startVerticalSplitResize('left', e)}
                  onDoubleClick={() => setLeftSplitPct(56)}
                />
              )}

              {layout.leftBottom && maximizedZone !== 'leftTop' && (
                <NoirDockFrame
                  slotId="leftBottom"
                  slot={layout.leftBottom}
                  isSplitOpen={true}
                  isMaximized={maximizedZone === 'leftBottom'}
                  canSplit={true}
                  onSelectPanel={(id) => setSlotActive('leftBottom', id)}
                  onOpenPanel={activatePanel}
                  onStartDragPanel={startDragPanel}
                  onFloatPanel={(id) => floatPanel(id)}
                  onToggleSplit={() => mergeDock('left')}
                  onToggleMaximize={() => setMaximizedZone((p) => (p === 'leftBottom' ? null : 'leftBottom'))}
                  onRestoreLayout={resetLayout}
                  onHoverZone={(z) => { hoveredZoneRef.current = z; }}
                  style={{
                    height: maximizedZone === 'leftBottom' ? '100%' : `calc(${100 - layout.leftSplitPct}% - 4px)`,
                  }}
                >
                  {renderPanelById(layout.leftBottom.active)}
                </NoirDockFrame>
              )}

              {dragDock && (
                <div className="noir-drop-overlay" aria-hidden="true">
                  <div className={`noir-drop-zone ${dragDock.overZone === 'leftTop' ? 'is-hot' : ''}`}>
                    <span>Dock Left {layout.leftBottom ? 'Top' : ''}</span>
                  </div>
                  <div className={`noir-drop-zone is-split ${dragDock.overZone === 'leftBottom' ? 'is-hot' : ''}`}>
                    <span>Split Left Bottom</span>
                  </div>
                </div>
              )}
            </aside>
          )
        )}

        {/* Horizontal Resize Splitter: Left Dock ↔ Center */}
        {!hideLeft && !layout.leftCollapsed && !hideCenter && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Left Dock"
            className="noir-dock-split-h"
            style={{ order: splitLeftOrder }}
            title="Drag to resize Left Dock (Double-click to reset)"
            onPointerDown={(e) => startHorizontalResize('left', e)}
            onDoubleClick={() => setLeftWidth(256)}
          >
            <button
              type="button"
              className="noir-dock-collapse-dot"
              title="Collapse Left Dock"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={toggleLeftCollapsed}
            >
              ‹
            </button>
          </div>
        )}

        {/* ═══ CENTER COMPOSITION VIEWPORT ══════════════════════════════ */}
        {!hideCenter && (
          <section
            ref={centerRef}
            className="noir-dock-center"
            style={{ order: centerOrder }}
            onPointerEnter={() => { hoveredZoneRef.current = 'center'; }}
          >
            <NoirPreview
              dockSide={previewSide}
              onChangeDockSide={setPreviewDockSide}
              onStartDragDock={startDragPreviewDock}
            />
            {dragDock && (
              <div className="noir-drop-overlay noir-drop-overlay--float" aria-hidden="true">
                <div className={`noir-drop-zone ${dragDock.overZone === 'float' ? 'is-hot' : ''}`}>
                  <span>Drop Here to Undock Floating Window</span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Horizontal Resize Splitter: Center ↔ Right Dock */}
        {!hideRight && !layout.rightCollapsed && !hideCenter && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Right Dock"
            className="noir-dock-split-h"
            style={{ order: splitRightOrder }}
            title="Drag to resize Right Dock (Double-click to reset)"
            onPointerDown={(e) => startHorizontalResize('right', e)}
            onDoubleClick={() => setRightWidth(284)}
          >
            <button
              type="button"
              className="noir-dock-collapse-dot"
              title="Collapse Right Dock"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={toggleRightCollapsed}
            >
              ›
            </button>
          </div>
        )}

        {/* ═══ RIGHT DOCKABLE / SPLITTABLE ZONE ══════════════════════════ */}
        {!hideRight && (
          layout.rightCollapsed ? (
            <button
              type="button"
              className="noir-dock-collapsed-strip"
              style={{ order: rightOrder }}
              title="Expand Right Dock"
              onClick={toggleRightCollapsed}
            >
              «
            </button>
          ) : (
            <aside
              ref={rightDockRef}
              className="noir-dock-side noir-side--right"
              style={
                maximizedZone === 'rightTop' || maximizedZone === 'rightBottom'
                  ? { flex: '1 1 auto', width: '100%', order: rightOrder }
                  : { width: layout.rightWidth, order: rightOrder }
              }
            >
              {maximizedZone !== 'rightBottom' && (
                <NoirDockFrame
                  slotId="rightTop"
                  slot={layout.rightTop}
                  isSplitOpen={layout.rightBottom !== null}
                  isMaximized={maximizedZone === 'rightTop'}
                  canSplit={layout.rightTop.panels.length >= 2}
                  onSelectPanel={(id) => {
                    setSlotActive('rightTop', id);
                    if (id === 'scopes') setShowScopes(true);
                  }}
                  onOpenPanel={activatePanel}
                  onStartDragPanel={startDragPanel}
                  onFloatPanel={(id) => floatPanel(id)}
                  onToggleSplit={() => (layout.rightBottom ? mergeDock('right') : splitDock('right'))}
                  onToggleMaximize={() => setMaximizedZone((p) => (p === 'rightTop' ? null : 'rightTop'))}
                  onRestoreLayout={resetLayout}
                  onHoverZone={(z) => { hoveredZoneRef.current = z; }}
                  style={{
                    height: layout.rightBottom && maximizedZone !== 'rightTop' ? `${layout.rightSplitPct}%` : '100%',
                  }}
                >
                  {layout.rightTop.panels.length > 0 && renderPanelById(layout.rightTop.active)}
                </NoirDockFrame>
              )}

              {layout.rightBottom && maximizedZone !== 'rightTop' && maximizedZone !== 'rightBottom' && (
                <div
                  className="noir-dock-split-v"
                  title="Drag to resize stacked right panels (Double-click to reset)"
                  onPointerDown={(e) => startVerticalSplitResize('right', e)}
                  onDoubleClick={() => setRightSplitPct(58)}
                />
              )}

              {layout.rightBottom && maximizedZone !== 'rightTop' && (
                <NoirDockFrame
                  slotId="rightBottom"
                  slot={layout.rightBottom}
                  isSplitOpen={true}
                  isMaximized={maximizedZone === 'rightBottom'}
                  canSplit={true}
                  onSelectPanel={(id) => {
                    setSlotActive('rightBottom', id);
                    if (id === 'scopes') setShowScopes(true);
                  }}
                  onOpenPanel={activatePanel}
                  onStartDragPanel={startDragPanel}
                  onFloatPanel={(id) => floatPanel(id)}
                  onToggleSplit={() => mergeDock('right')}
                  onToggleMaximize={() => setMaximizedZone((p) => (p === 'rightBottom' ? null : 'rightBottom'))}
                  onRestoreLayout={resetLayout}
                  onHoverZone={(z) => { hoveredZoneRef.current = z; }}
                  style={{
                    height: maximizedZone === 'rightBottom' ? '100%' : `calc(${100 - layout.rightSplitPct}% - 4px)`,
                  }}
                >
                  {renderPanelById(layout.rightBottom.active)}
                </NoirDockFrame>
              )}

              {dragDock && (
                <div className="noir-drop-overlay" aria-hidden="true">
                  <div className={`noir-drop-zone ${dragDock.overZone === 'rightTop' ? 'is-hot' : ''}`}>
                    <span>Dock Right {layout.rightBottom ? 'Top' : ''}</span>
                  </div>
                  <div className={`noir-drop-zone is-split ${dragDock.overZone === 'rightBottom' ? 'is-hot' : ''}`}>
                    <span>Split Right Bottom</span>
                  </div>
                </div>
              )}
            </aside>
          )
        )}
      </div>
      )}

      {/* Bottom Timeline Zone (supports ~ maximize toggle) */}
      {!hideTimeline && (
        <div
          className={`noir-tl-shell ${maximizedZone === 'timeline' ? 'is-maximized' : ''}`}
          onPointerEnter={() => { hoveredZoneRef.current = 'timeline'; }}
        >
          <AeTimeline online={backend.online} message={backend.message} />
        </div>
      )}

      {/* Draggable & Resizable Floating Undocked Panel Windows */}
      {layout.floating
        .filter((win) => !win.bubbled)
        .map((win) => (
          <FloatingPanelWindow
            key={win.id}
            win={win}
            onFocus={() => focusFloating(win.id)}
            onUpdateRect={(patch) => updateFloatingRect(win.id, patch)}
            onDock={(slot) => movePanelToSlot(win.id, slot)}
            onBubble={() => bubbleFloating(win.id)}
            onClose={() => closeFloating(win.id, 'rightTop')}
          >
            {renderPanelById(win.id)}
          </FloatingPanelWindow>
        ))}

      {/* Grouped Floating Morphing Bubble Hub */}
      <FloatingBubbleHub
        bubbledPanels={layout.floating.filter((win) => Boolean(win.bubbled))}
        pos={layout.bubblePos}
        open={layout.bubbleOpen}
        onMovePos={setBubblePos}
        onSetOpen={setBubbleOpen}
        onExpandPanel={unbubbleFloating}
        onDockAll={() => dockAllBubbled('rightTop')}
      />

      {/* Dragging Ghost Badge following cursor during AE drop-zone docking */}
      {dragDock && (
        <div
          className="noir-dock-ghost"
          style={{ left: dragDock.x + 12, top: dragDock.y - 12 }}
        >
          <span className="noir-dock-ghost-dot" />
          <span>{PANEL_MAP[dragDock.panelId]?.label ?? dragDock.panelId}</span>
        </div>
      )}

      {/* Dragging Ghost Badge & Edge Highlight during Composition Viewport docking */}
      {dragPreview && (
        <>
          <div
            className="noir-dock-ghost"
            style={{ left: dragPreview.x + 12, top: dragPreview.y - 12 }}
          >
            <span className="noir-dock-ghost-dot" />
            <span>
              Dock Composition Viewport →{' '}
              {dragPreview.overSide === 'left'
                ? 'Left Side'
                : dragPreview.overSide === 'right'
                  ? 'Right Side'
                  : 'Center Stage'}
            </span>
          </div>
          <div
            style={{
              position: 'fixed',
              inset: '58px 0 0 0',
              pointerEvents: 'none',
              zIndex: 9990,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: 10,
              padding: 12,
            }}
            aria-hidden="true"
          >
            {(['left', 'center', 'right'] as const).map((side) => (
              <div
                key={side}
                className={`noir-drop-zone ${dragPreview.overSide === side ? 'is-hot' : ''}`}
                style={{ background: dragPreview.overSide === side ? 'rgba(168, 85, 247, 0.22)' : 'rgba(9, 10, 16, 0.35)' }}
              >
                <span>
                  {side === 'left'
                    ? '◧ Dock Composition Left'
                    : side === 'center'
                      ? '◫ Dock Composition Center'
                      : '◨ Dock Composition Right'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default React.memo(NoirEditor);
