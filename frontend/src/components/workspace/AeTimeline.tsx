import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import type { Clip, Keyframe, TimelineMarker, TrackFlags } from '@/types/core';
import { DAGScheduler } from '@/engine/DAGScheduler';
import TimelineHeader from './timeline/TimelineHeader';
import TimeRulerAndWorkArea from './timeline/TimeRulerAndWorkArea';
import {
  buildSubRowsForLayer,
  LayerOutlineHead,
  LayerOutlineMain,
  LayerOutlineSubRow,
} from './timeline/LayerOutlineRow';
import { LayerBarMain, LayerSubLane } from './timeline/LayerBarLane';
import NoirGraphEditor from './timeline/NoirGraphEditor';
import TimelineFooter from './timeline/TimelineFooter';
import {
  LayerExpandState,
  SelectedKeyframeRef,
  TIMELINE_AUX_DECKS,
  TimelineAuxDeck,
  TransformPropSpec,
} from './timeline/types';

interface AeTimelineProps {
  online: boolean;
  message: string;
}

type ActiveDrag =
  | { kind: 'cti'; rectLeft: number }
  | {
      kind: 'clip-move' | 'clip-trim-in' | 'clip-trim-out';
      clipId: string;
      startX: number;
      initStart: number;
      initDuration: number;
      initInPoint: number;
    }
  | { kind: 'keyframe'; clipId: string; propKey: string; keyframeId: string; startX: number; initFrame: number }
  | { kind: 'marker'; markerId: string; startX: number; initFrame: number }
  | { kind: 'wa-start' | 'wa-end' | 'wa-slide'; startX: number; initStart: number; initEnd: number }
  | { kind: 'prop-scrub'; clip: Clip; prop: TransformPropSpec; startX: number; initVal: number }
  | { kind: 'resize-height'; startY: number; initH: number }
  | { kind: 'resize-outline'; startX: number; initW: number }
  | null;

const TRACK_ORDER = ['track-v3', 'track-v2', 'track-v1', 'track-a1'];

const TimelineCtiHairline: React.FC<{ outlineWidth: number; pxPerFrame: number }> = React.memo(
  ({ outlineWidth, pxPerFrame }) => {
    const ref = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      const update = (frame: number) => {
        if (ref.current) {
          ref.current.style.left = `${outlineWidth + frame * pxPerFrame}px`;
        }
      };
      update(usePlayheadStore.getState().currentFrame);
      return usePlayheadStore.subscribe((state, prev) => {
        if (state.currentFrame !== prev.currentFrame) {
          update(state.currentFrame);
        }
      });
    }, [outlineWidth, pxPerFrame]);

    return (
      <div
        ref={ref}
        className="ae-cti-hairline"
        style={{ left: outlineWidth + usePlayheadStore.getState().currentFrame * pxPerFrame }}
      />
    );
  }
);

const AeTimeline: React.FC<AeTimelineProps> = ({ online, message }) => {
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const tracks = useStudioStore((s) => s.tracks);
  const markers = useStudioStore((s) => s.markers);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const autoKey = useStudioStore((s) => s.autoKeyframe);
  const graphEditor = useStudioStore((s) => s.showGraphEditor);
  const shyMaster = useStudioStore((s) => s.shyMaster);
  const compMotionBlur = useStudioStore((s) => s.compMotionBlur);
  const compFrameBlending = useStudioStore((s) => s.compFrameBlending);
  const lastRenderMs = useStudioStore((s) => s.lastRenderMs);

  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const updateClipTransform = useStudioStore((s) => s.updateClipTransform);
  const moveClipTiming = useStudioStore((s) => s.moveClipTiming);
  const splitClip = useStudioStore((s) => s.splitClip);
  const duplicateClip = useStudioStore((s) => s.duplicateClip);
  const removeClip = useStudioStore((s) => s.removeClip);
  const reorderClipLayer = useStudioStore((s) => s.reorderClipLayer);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const precomposeClip = useStudioStore((s) => s.precomposeClip);
  const setClipParent = useStudioStore((s) => s.setClipParent);
  const setClipTrackMatte = useStudioStore((s) => s.setClipTrackMatte);
  const setClipExpression = useStudioStore((s) => s.setClipExpression);
  const toggleTrackVisibility = useStudioStore((s) => s.toggleTrackVisibility);
  const toggleTrackMute = useStudioStore((s) => s.toggleTrackMute);
  const toggleTrackLock = useStudioStore((s) => s.toggleTrackLock);
  const toggleTrackSolo = useStudioStore((s) => s.toggleTrackSolo);
  const setAutoKey = useStudioStore((s) => s.setAutoKeyframe);
  const toggleGraph = useStudioStore((s) => s.toggleGraphEditor);
  const togglePropertyStopwatch = useStudioStore((s) => s.togglePropertyStopwatch);
  const insertKeyframeAtFrame = useStudioStore((s) => s.insertKeyframeAtFrame);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const updateKeyframe = useStudioStore((s) => s.updateKeyframe);
  const deleteKeyframe = useStudioStore((s) => s.deleteKeyframe);
  const applyKeyframeEasing = useStudioStore((s) => s.applyKeyframeEasing);
  const addMarker = useStudioStore((s) => s.addMarker);
  const updateMarker = useStudioStore((s) => s.updateMarker);
  const removeMarker = useStudioStore((s) => s.removeMarker);
  const toggleShyMaster = useStudioStore((s) => s.toggleShyMaster);
  const toggleCompMotionBlur = useStudioStore((s) => s.toggleCompMotionBlur);
  const toggleCompFrameBlending = useStudioStore((s) => s.toggleCompFrameBlending);

  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const isPlaying = usePlayheadStore((s) => s.isPlaying);
  const ramCacheRevision = usePlayheadStore((s) => s.ramCacheRevision);
  const togglePlay = usePlayheadStore((s) => s.togglePlay);
  const pause = usePlayheadStore((s) => s.pause);
  const workArea = usePlayheadStore((s) => s.workArea);
  const setWorkArea = usePlayheadStore((s) => s.setWorkArea);

  const [zoom, setZoom] = useState(1);
  const [timelineHeight, setTimelineHeight] = useState(248);
  const [customOutlineWidth, setCustomOutlineWidth] = useState<number | null>(null);
  const [sourceNameMode, setSourceNameMode] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuideFrame, setSnapGuideFrame] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [auxDeck, setAuxDeck] = useState<TimelineAuxDeck>('switches');
  const [expanded, setExpanded] = useState<Record<string, LayerExpandState>>({});
  const [graphedProps, setGraphedProps] = useState<Record<string, boolean>>({});
  const [selectedKeyframe, setSelectedKeyframe] = useState<SelectedKeyframeRef | null>(null);
  const [editingExprKey, setEditingExprKey] = useState<string | null>(null);
  const [exprDraft, setExprDraft] = useState('');
  const [pickWhip, setPickWhip] = useState<{
    sourceClipId: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    targetClipId: string | null;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(960);
  const dragRef = useRef<ActiveDrag>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const syncW = () => setViewportWidth(Math.max(480, el.clientWidth));
    syncW();
    const ro = new ResizeObserver(syncW);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const defaultOutlineWidth = Math.round(
    Math.max(auxDeck === 'clean' ? 196 : 244, Math.min(356, viewportWidth * 0.25))
  );
  const outlineWidth =
    customOutlineWidth !== null
      ? Math.max(196, Math.min(Math.round(viewportWidth * 0.45), customOutlineWidth))
      : defaultOutlineWidth;

  const durationFrames = Math.max(1, composition.durationFrames);
  const baseTrackWidth = Math.max(360, viewportWidth - outlineWidth - 6);
  const timelineWidth = Math.max(baseTrackWidth, Math.round(baseTrackWidth * zoom));
  const pxPerFrame = timelineWidth / durationFrames;

  const cachedRanges = useMemo(
    () => DAGScheduler.getCachedFrameRanges(durationFrames),
    [durationFrames, ramCacheRevision]
  );

  const selected = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const layerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...clips]
      .filter((c) => {
        if (shyMaster && c.switches?.shy && c.id !== selectedClipId) return false;
        if (!q) return true;
        if (c.name.toLowerCase().includes(q)) return true;
        if (q === 'keyframes' && c.keyframes && Object.values(c.keyframes).some((l) => l.length > 0)) {
          return true;
        }
        return ['anchor', 'position', 'scale', 'rotation', 'opacity', 'effects', 'masks', 'text', 'audio'].some(
          (kw) => kw.includes(q)
        );
      });
  }, [clips, searchQuery, selectedClipId, shyMaster]);

  const snapCandidate = useCallback(
    (frame: number, ignoreClipId?: string): number => {
      const clamped = Math.max(0, Math.min(durationFrames, Math.round(frame)));
      if (!snapEnabled) {
        setSnapGuideFrame(null);
        return clamped;
      }
      const thresholdFrames = Math.max(2, Math.round(7 / Math.max(0.2, pxPerFrame)));
      const curFrame = usePlayheadStore.getState().currentFrame;
      const targets: number[] = [0, durationFrames, curFrame, workArea[0], workArea[1]];
      for (const m of markers) targets.push(m.frame);
      for (const c of clips) {
        if (c.id === ignoreClipId) continue;
        targets.push(c.startFrame, c.startFrame + c.durationFrames);
      }
      let best = clamped;
      let bestDist = thresholdFrames + 1;
      for (const t of targets) {
        const d = Math.abs(t - clamped);
        if (d < bestDist) {
          bestDist = d;
          best = t;
        }
      }
      setSnapGuideFrame(bestDist <= thresholdFrames ? best : null);
      return best;
    },
    [clips, durationFrames, markers, pxPerFrame, snapEnabled, workArea]
  );

  const keyframeFramesForClip = useCallback((c: Clip): number[] => {
    if (!c.keyframes) return [];
    return [...new Set(Object.values(c.keyframes).flat().map((k) => k.frame))].sort((a, b) => a - b);
  }, []);

  const stepKeyframe = useCallback(
    (dir: -1 | 1, specificProp?: string) => {
      if (!selected) return;
      const curFrame = usePlayheadStore.getState().currentFrame;
      const frames = specificProp
        ? [...new Set((selected.keyframes?.[specificProp] ?? []).map((k) => k.frame))].sort((a, b) => a - b)
        : keyframeFramesForClip(selected);
      const target =
        dir === 1
          ? frames.find((f) => f > curFrame)
          : [...frames].reverse().find((f) => f < curFrame);
      if (target !== undefined) setCurrentFrame(target);
    },
    [keyframeFramesForClip, selected, setCurrentFrame]
  );

  const toggleExpandLayer = useCallback((clipId: string) => {
    setExpanded((prev) => {
      const cur = prev[clipId];
      return {
        ...prev,
        [clipId]: {
          open: !cur?.open,
          transform: cur?.transform ?? true,
          effects: cur?.effects ?? false,
          masks: cur?.masks ?? false,
          audio: cur?.audio ?? false,
          text: cur?.text ?? false,
          onlyKeys: null,
        },
      };
    });
  }, []);

  const revealPropertiesForSelected = useCallback(
    (keys: string[] | null) => {
      if (!selected) return;
      setExpanded((prev) => {
        const cur = prev[selected.id];
        const sameOnly =
          Boolean(cur?.open) &&
          JSON.stringify(cur?.onlyKeys ?? null) === JSON.stringify(keys);
        return {
          ...prev,
          [selected.id]: {
            open: !sameOnly,
            transform: true,
            effects: cur?.effects ?? false,
            masks: cur?.masks ?? false,
            audio: cur?.audio ?? false,
            text: cur?.text ?? false,
            onlyKeys: sameOnly ? null : keys,
          },
        };
      });
    },
    [selected]
  );

  const setLayerIn = useCallback(() => {
    const curFrame = usePlayheadStore.getState().currentFrame;
    if (!selected || curFrame >= selected.startFrame + selected.durationFrames) return;
    const delta = curFrame - selected.startFrame;
    moveClipTiming(
      selected.id,
      curFrame,
      Math.max(1, selected.durationFrames - delta),
      Math.max(0, (selected.inPoint ?? 0) + delta)
    );
  }, [moveClipTiming, selected]);

  const setLayerOut = useCallback(() => {
    const curFrame = usePlayheadStore.getState().currentFrame;
    if (!selected || curFrame <= selected.startFrame) return;
    moveClipTiming(selected.id, selected.startFrame, Math.max(1, curFrame - selected.startFrame));
  }, [moveClipTiming, selected]);

  const toggleSwitchesModes = useCallback(() => {
    setAuxDeck((cur) => (cur === 'switches' ? 'modes' : 'switches'));
  }, []);

  const cycleAuxDeck = useCallback((dir: -1 | 1) => {
    setAuxDeck((cur) => {
      const idx = TIMELINE_AUX_DECKS.findIndex((d) => d.value === cur);
      const nextIdx = (idx + dir + TIMELINE_AUX_DECKS.length) % TIMELINE_AUX_DECKS.length;
      return TIMELINE_AUX_DECKS[nextIdx].value;
    });
  }, []);

  /* Unified global pointer drag lifecycle (CTI, Work Area, Bars, Keyframes, Scrub, Splitters) */
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;

      if (d.kind === 'cti') {
        const frame = Math.round((e.clientX - d.rectLeft) / Math.max(0.05, pxPerFrame));
        setCurrentFrame(snapEnabled && e.shiftKey ? snapCandidate(frame) : Math.max(0, Math.min(durationFrames, frame)));
        return;
      }

      if (d.kind === 'resize-height') {
        const nextH = Math.max(168, Math.min(540, d.initH + (d.startY - e.clientY)));
        setTimelineHeight(nextH);
        return;
      }

      if (d.kind === 'resize-outline') {
        const maxW = Math.round(viewportWidth * 0.45);
        const nextW = Math.max(196, Math.min(maxW, d.initW + (e.clientX - d.startX)));
        setCustomOutlineWidth(nextW);
        return;
      }

      const deltaFrames = Math.round((e.clientX - d.startX) / Math.max(0.05, pxPerFrame));

      if (d.kind === 'clip-move') {
        const target = snapCandidate(Math.max(0, d.initStart + deltaFrames), d.clipId);
        const clampedStart = Math.max(0, Math.min(Math.max(0, durationFrames - d.initDuration), target));
        moveClipTiming(d.clipId, clampedStart, d.initDuration);
      } else if (d.kind === 'clip-trim-in') {
        const rawStart = snapCandidate(d.initStart + deltaFrames, d.clipId);
        const appliedDelta = Math.min(d.initDuration - 8, Math.max(-d.initStart, rawStart - d.initStart));
        moveClipTiming(
          d.clipId,
          d.initStart + appliedDelta,
          d.initDuration - appliedDelta,
          Math.max(0, d.initInPoint + appliedDelta)
        );
      } else if (d.kind === 'clip-trim-out') {
        const rawEnd = snapCandidate(d.initStart + d.initDuration + deltaFrames, d.clipId);
        moveClipTiming(d.clipId, d.initStart, Math.max(8, Math.min(durationFrames - d.initStart, rawEnd - d.initStart)));
      } else if (d.kind === 'keyframe') {
        const targetFrame = snapCandidate(d.initFrame + deltaFrames);
        updateKeyframe(d.clipId, d.propKey, d.keyframeId, { frame: targetFrame });
      } else if (d.kind === 'marker') {
        const targetFrame = snapCandidate(d.initFrame + deltaFrames);
        updateMarker(d.markerId, { frame: targetFrame });
      } else if (d.kind === 'wa-start') {
        const nextStart = Math.max(0, Math.min(d.initEnd - 2, snapCandidate(d.initStart + deltaFrames)));
        setWorkArea(nextStart, d.initEnd);
      } else if (d.kind === 'wa-end') {
        const nextEnd = Math.min(durationFrames, Math.max(d.initStart + 2, snapCandidate(d.initEnd + deltaFrames)));
        setWorkArea(d.initStart, nextEnd);
      } else if (d.kind === 'wa-slide') {
        const span = d.initEnd - d.initStart;
        const nextStart = Math.max(0, Math.min(durationFrames - span, d.initStart + deltaFrames));
        setWorkArea(nextStart, nextStart + span);
      } else if (d.kind === 'prop-scrub') {
        const deltaVal = (e.clientX - d.startX) * d.prop.sensitivity;
        const nextVal = Math.max(d.prop.min, Math.min(d.prop.max, Number((d.initVal + deltaVal).toFixed(3))));
        updateClipTransform(d.clip.id, d.prop.applyScrub(d.clip.transform, nextVal));
      }
    };

    const onPointerUp = () => {
      dragRef.current = null;
      setSnapGuideFrame(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    durationFrames,
    moveClipTiming,
    pxPerFrame,
    setCurrentFrame,
    setWorkArea,
    snapCandidate,
    snapEnabled,
    updateClipTransform,
    updateKeyframe,
    updateMarker,
  ]);

  /* Interactive Pick-Whip Parent Drag Cable lifecycle */
  useEffect(() => {
    if (!pickWhip) return;
    const findLayerAt = (x: number, y: number): string | null => {
      const els = document.elementsFromPoint(x, y);
      for (const el of els) {
        const lid = (el as HTMLElement).getAttribute?.('data-layer-id');
        if (lid && lid !== pickWhip.sourceClipId) return lid;
      }
      return null;
    };
    const onMove = (e: PointerEvent) => {
      const targetId = findLayerAt(e.clientX, e.clientY);
      setPickWhip((prev) =>
        prev ? { ...prev, curX: e.clientX, curY: e.clientY, targetClipId: targetId } : null
      );
    };
    const onUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pickWhip.startX, e.clientY - pickWhip.startY);
      const targetId = findLayerAt(e.clientX, e.clientY);
      if (targetId && targetId !== pickWhip.sourceClipId) {
        setClipParent(pickWhip.sourceClipId, targetId);
      } else if (moved >= 6) {
        setClipParent(pickWhip.sourceClipId, null);
      } else {
        setAuxDeck('parent');
      }
      setPickWhip(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [pickWhip, setClipParent]);

  /* Standard After Effects keyboard shortcuts */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable) return;

      const k = e.key.toLowerCase();

      const curFrame = usePlayheadStore.getState().currentFrame;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'd' && selected) {
        e.preventDefault();
        splitClip(selected.id, curFrame);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'c' && selected) {
        e.preventDefault();
        precomposeClip(selected.id);
        return;
      }
      if (e.key === '*') {
        e.preventDefault();
        addMarker(curFrame);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (e.shiftKey) setAuxDeck((cur) => (cur === 'parent' ? 'switches' : 'parent'));
        else toggleSwitchesModes();
        return;
      }
      if (e.key === 'F3' && e.shiftKey) {
        e.preventDefault();
        toggleGraph();
        return;
      }
      if (e.key === 'F9' && selectedKeyframe) {
        e.preventDefault();
        applyKeyframeEasing(selectedKeyframe.clipId, selectedKeyframe.propKey, selectedKeyframe.keyframeId, 'easeInOut');
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedKeyframe) {
        e.preventDefault();
        deleteKeyframe(selectedKeyframe.clipId, selectedKeyframe.propKey, selectedKeyframe.keyframeId);
        setSelectedKeyframe(null);
        return;
      }
      if (k === '-' || k === '=') {
        setZoom((z) => Math.max(0.5, Math.min(6, Number((z + (k === '=' ? 0.25 : -0.25)).toFixed(2)))));
        return;
      }

      if (!selected) return;
      switch (k) {
        case 'a': revealPropertiesForSelected(['anchorPoint.x']); break;
        case 'p': revealPropertiesForSelected(['position.x', 'position.y']); break;
        case 's': revealPropertiesForSelected(['scale']); break;
        case 'r': revealPropertiesForSelected(['rotation']); break;
        case 't': revealPropertiesForSelected(['opacity']); break;
        case 'u': {
          const animated = Object.keys(selected.keyframes || {}).filter(
            (key) => (selected.keyframes?.[key]?.length ?? 0) > 0
          );
          revealPropertiesForSelected(animated.length > 0 ? animated : null);
          break;
        }
        case 'j': stepKeyframe(-1); break;
        case 'k': stepKeyframe(1); break;
        case 'b': setWorkArea(curFrame, Math.max(curFrame + 1, workArea[1])); break;
        case 'n': setWorkArea(Math.min(workArea[0], curFrame - 1), curFrame); break;
        case 'i': setCurrentFrame(selected.startFrame); break;
        case 'o': setCurrentFrame(selected.startFrame + selected.durationFrames); break;
        case '[': setLayerIn(); break;
        case ']': setLayerOut(); break;
        default: break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    addMarker,
    applyKeyframeEasing,
    deleteKeyframe,
    revealPropertiesForSelected,
    selected,
    selectedKeyframe,
    setCurrentFrame,
    setLayerIn,
    setLayerOut,
    setWorkArea,
    splitClip,
    stepKeyframe,
    toggleGraph,
    toggleSwitchesModes,
    workArea,
  ]);

  const toggleSwitch = (c: Clip, key: keyof NonNullable<Clip['switches']>) => {
    const defaults = {
      continuouslyRasterize: false,
      effectsEnabled: true,
      motionBlur: false,
      adjustmentLayer: false,
      is3D: false,
      ...c.switches,
    };
    updateClip(c.id, { switches: { ...defaults, [key]: !defaults[key] } });
  };

  const handleToggleStopwatch = (c: Clip, propKey: string, val: number, altKey: boolean) => {
    if (altKey) {
      const k = `${c.id}:${propKey}`;
      if (editingExprKey === k) setEditingExprKey(null);
      else {
        setExprDraft(c.expressions?.[propKey] ?? '');
        setEditingExprKey(k);
      }
      return;
    }
    togglePropertyStopwatch(c.id, propKey, usePlayheadStore.getState().currentFrame, val);
  };

  const flagsOf = (c: Clip): TrackFlags | undefined => tracks[c.trackId];

  return (
    <div className="noir-timeline" style={{ height: timelineHeight }}>
      {/* Top Vertical Panel Resize Handle */}
      <div
        className="ae-tl-top-resize"
        title="Drag vertically to resize Timeline panel"
        onPointerDown={(e) => {
          e.preventDefault();
          dragRef.current = { kind: 'resize-height', startY: e.clientY, initH: timelineHeight };
        }}
      />

      {/* Zones 1 & 2: Header, Current-Time Display, Search & Master Switches */}
      <TimelineHeader
        compositionName={composition.name}
        fps={composition.fps}
        totalFrames={durationFrames}
        isPlaying={isPlaying}
        online={online}
        autoKey={autoKey}
        shyMaster={shyMaster}
        compFrameBlending={compFrameBlending}
        compMotionBlur={compMotionBlur}
        snapEnabled={snapEnabled}
        graphEditor={graphEditor}
        hasSelectedLayer={Boolean(selected)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSetFrame={setCurrentFrame}
        onTogglePlay={togglePlay}
        onStepKeyframe={(dir) => stepKeyframe(dir)}
        onToggleAutoKey={() => setAutoKey(!autoKey)}
        onSplitLayer={() => selected && splitClip(selected.id, usePlayheadStore.getState().currentFrame)}
        onAddMarker={() => addMarker(usePlayheadStore.getState().currentFrame)}
        onToggleShyMaster={toggleShyMaster}
        onToggleFrameBlending={toggleCompFrameBlending}
        onToggleMotionBlur={toggleCompMotionBlur}
        onToggleSnap={() => setSnapEnabled((s) => !s)}
        onToggleGraphEditor={toggleGraph}
        onOpenFlowchart={() => window.dispatchEvent(new CustomEvent('cx:flowchart'))}
        onAddLayer={(kind) => addGeneratedLayer(kind, usePlayheadStore.getState().currentFrame)}
        onPrecompose={() => selected && precomposeClip(selected.id)}
      />

      {/* Unified Row-Locked Viewport (Guarantees exact 1:1 vertical sync) */}
      <div ref={viewportRef} className="ae-tl-viewport">
        {/* Sticky Top Header Pair: Left Column Header + Right Ruler & Work Area */}
        <div className="ae-tl-pair ae-tl-pair--head" style={{ width: outlineWidth + timelineWidth }}>
          <LayerOutlineHead
            outlineWidth={outlineWidth}
            auxDeck={auxDeck}
            sourceNameMode={sourceNameMode}
            onToggleSourceNameMode={() => setSourceNameMode((v) => !v)}
            onCycleAuxDeck={cycleAuxDeck}
            onResizeOutlineStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragRef.current = { kind: 'resize-outline', startX: e.clientX, initW: outlineWidth };
            }}
            onResetOutlineWidth={() => setCustomOutlineWidth(null)}
          />

          <TimeRulerAndWorkArea
            timelineWidth={timelineWidth}
            durationFrames={durationFrames}
            fps={composition.fps}
            pxPerFrame={pxPerFrame}
            workArea={workArea}
            cachedRanges={cachedRanges}
            markers={markers}
            onScrubStart={(clientX, rect) => {
              pause();
              const frame = Math.round((clientX - rect.left) / Math.max(0.05, pxPerFrame));
              setCurrentFrame(Math.max(0, Math.min(durationFrames, frame)));
              dragRef.current = { kind: 'cti', rectLeft: rect.left };
            }}
            onWorkAreaPointerDown={(e, mode) => {
              dragRef.current = {
                kind: mode === 'start' ? 'wa-start' : mode === 'end' ? 'wa-end' : 'wa-slide',
                startX: e.clientX,
                initStart: workArea[0],
                initEnd: workArea[1],
              };
            }}
            onWorkAreaReset={() => setWorkArea(0, durationFrames)}
            onMarkerPointerDown={(e, marker: TimelineMarker) => {
              pause();
              setCurrentFrame(marker.frame);
              dragRef.current = { kind: 'marker', markerId: marker.id, startX: e.clientX, initFrame: marker.frame };
            }}
            onMarkerRemove={removeMarker}
          />
        </div>

        {/* Zone 6 OR Zones 3+4+5 Row Pairs */}
        {graphEditor ? (
          <div className="ae-tl-graph-split" style={{ width: outlineWidth + timelineWidth }}>
            <div className="ae-tl-graph-left" style={{ width: outlineWidth }}>
              {layerRows.map((c, idx) => {
                const exp = expanded[c.id];
                const subRows = buildSubRowsForLayer(c, exp, searchQuery, editingExprKey);
                const parentIdx = c.parentId ? layerRows.findIndex((p) => p.id === c.parentId) : -1;
                const isSelected = c.id === selectedClipId;
                return (
                  <React.Fragment key={c.id}>
                    <LayerOutlineMain
                      clip={c}
                      index={idx}
                      allClips={clips}
                      flags={flagsOf(c)}
                      outlineWidth={outlineWidth}
                      auxDeck={auxDeck}
                      sourceNameMode={sourceNameMode}
                      isSelected={isSelected}
                      isExpanded={Boolean(exp?.open || subRows.length > 0)}
                      isPickWhipTarget={pickWhip?.targetClipId === c.id}
                      parentIndexLabel={parentIdx >= 0 ? String(parentIdx + 1) : null}
                      onSelect={() => setSelectedClipId(c.id)}
                      onToggleExpand={() => toggleExpandLayer(c.id)}
                      onToggleVisibility={() => toggleTrackVisibility(c.trackId)}
                      onToggleMute={() => toggleTrackMute(c.trackId)}
                      onToggleSolo={() => toggleTrackSolo(c.trackId)}
                      onToggleLock={() => toggleTrackLock(c.trackId)}
                      onUpdateClip={(patch) => updateClip(c.id, patch)}
                      onToggleSwitch={(key) => toggleSwitch(c, key)}
                      onSetParent={(pid) => setClipParent(c.id, pid)}
                      onPickWhipStart={(e) => {
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setPickWhip({
                          sourceClipId: c.id,
                          startX: rect.left + rect.width / 2,
                          startY: rect.top + rect.height / 2,
                          curX: e.clientX,
                          curY: e.clientY,
                          targetClipId: null,
                        });
                      }}
                      onSetTrackMatte={(mode, mid) => setClipTrackMatte(c.id, mode, mid)}
                      onReorderLayer={(dir) => reorderClipLayer(c.id, dir)}
                      onDuplicateLayer={() => duplicateClip(c.id)}
                      onDeleteLayer={() => removeClip(c.id)}
                      onSplitLayer={() => splitClip(c.id, usePlayheadStore.getState().currentFrame)}
                    />
                    {subRows.map((sub, subIdx) => (
                      <LayerOutlineSubRow
                        key={`${c.id}-graph-${sub.kind}-${sub.prop?.key ?? subIdx}`}
                        clip={c}
                        sub={sub}
                        outlineWidth={outlineWidth}
                        fps={composition.fps}
                        isSelected={isSelected}
                        isTransformOpen={exp?.transform !== false}
                        isGraphed={sub.prop ? (graphedProps[`${c.id}:${sub.prop.key}`] ?? true) : false}
                        editingExpr={Boolean(sub.prop && editingExprKey === `${c.id}:${sub.prop.key}`)}
                        exprDraft={exprDraft}
                        onSelect={() => setSelectedClipId(c.id)}
                        onToggleTransformOpen={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [c.id]: {
                              ...(prev[c.id] ?? { open: true, transform: true, effects: false, masks: false, audio: false, text: false }),
                              transform: prev[c.id]?.transform === false,
                            },
                          }))
                        }
                        onResetTransform={() =>
                          updateClipTransform(c.id, {
                            anchorPoint: [0, 0, 0],
                            position: [0, 0, 0],
                            scale: [1, 1, 1],
                            rotation: [0, 0, 0],
                            opacity: 1,
                          })
                        }
                        onToggleStopwatch={(propKey, val, alt) => handleToggleStopwatch(c, propKey, val, alt)}
                        onToggleKeyframeAtCurrent={(propKey, val) => {
                          const curFrame = usePlayheadStore.getState().currentFrame;
                          const existing = (c.keyframes?.[propKey] ?? []).find((k) => k.frame === curFrame);
                          if (existing) {
                            deleteKeyframe(c.id, propKey, existing.id);
                          } else {
                            upsertKeyframe(c.id, propKey, {
                              id: `kf-${propKey.replace(/\W/g, '')}-${curFrame}-${Date.now().toString(36)}`,
                              frame: curFrame,
                              value: val,
                              easing: 'bezier',
                            });
                          }
                        }}
                        onStepPropKeyframe={(propKey, dir) => {
                          setSelectedClipId(c.id);
                          stepKeyframe(dir, propKey);
                        }}
                        onToggleGraphed={(propKey) =>
                          setGraphedProps((prev) => ({
                            ...prev,
                            [`${c.id}:${propKey}`]: !(prev[`${c.id}:${propKey}`] ?? true),
                          }))
                        }
                        onScrubStart={(e, prop, initVal) => {
                          dragRef.current = { kind: 'prop-scrub', clip: c, prop, startX: e.clientX, initVal };
                        }}
                        onToggleExpr={(propKey, existingExpr) => {
                          const k = `${c.id}:${propKey}`;
                          if (editingExprKey === k) setEditingExprKey(null);
                          else {
                            setExprDraft(existingExpr);
                            setEditingExprKey(k);
                          }
                        }}
                        onExprDraftChange={setExprDraft}
                        onExprSubmit={(propKey) => {
                          setClipExpression(c.id, propKey, exprDraft);
                          setEditingExprKey(null);
                        }}
                      />
                    ))}
                  </React.Fragment>
                );
              })}
            </div>

            <NoirGraphEditor
              clip={selected}
              graphedProps={graphedProps}
              timelineWidth={timelineWidth}
              pxPerFrame={pxPerFrame}
              fps={composition.fps}
              selectedKeyframe={selectedKeyframe}
              onSelectKeyframe={setSelectedKeyframe}
              onUpdateKeyframe={updateKeyframe}
              onApplyEasing={applyKeyframeEasing}
              onInsertKeyframe={(cid, pkey, f) => insertKeyframeAtFrame(cid, pkey, f)}
            />
          </div>
        ) : (
          <div className="ae-tl-rows" style={{ width: outlineWidth + timelineWidth }}>
            {layerRows.length === 0 && (
              <div
                style={{
                  height: 112,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  color: 'rgba(255,255,255,0.42)',
                  fontSize: 11,
                }}
              >
                <span>Timeline is clean — import media (Ctrl+I), draw on the canvas, or add a layer:</span>
                {(['shape', 'text', 'solid'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="ae-mini-btn"
                    onClick={() => addGeneratedLayer(k, usePlayheadStore.getState().currentFrame)}
                  >
                    + {k.charAt(0).toUpperCase() + k.slice(1)} Layer
                  </button>
                ))}
              </div>
            )}
            {layerRows.map((c, idx) => {
              const exp = expanded[c.id];
              const subRows = buildSubRowsForLayer(c, exp, searchQuery, editingExprKey);
              const flags = flagsOf(c);
              const isSelected = c.id === selectedClipId;
              const parentIdx = c.parentId ? layerRows.findIndex((p) => p.id === c.parentId) : -1;

              return (
                <React.Fragment key={c.id}>
                  {/* Main Layer Row Pair */}
                  <div className="ae-tl-pair" data-layer-id={c.id}>
                    <LayerOutlineMain
                      clip={c}
                      index={idx}
                      allClips={clips}
                      flags={flags}
                      outlineWidth={outlineWidth}
                      auxDeck={auxDeck}
                      sourceNameMode={sourceNameMode}
                      isSelected={isSelected}
                      isExpanded={Boolean(exp?.open || subRows.length > 0)}
                      isPickWhipTarget={pickWhip?.targetClipId === c.id}
                      parentIndexLabel={parentIdx >= 0 ? String(parentIdx + 1) : null}
                      onSelect={() => setSelectedClipId(c.id)}
                      onToggleExpand={() => toggleExpandLayer(c.id)}
                      onToggleVisibility={() => toggleTrackVisibility(c.trackId)}
                      onToggleMute={() => toggleTrackMute(c.trackId)}
                      onToggleSolo={() => toggleTrackSolo(c.trackId)}
                      onToggleLock={() => toggleTrackLock(c.trackId)}
                      onUpdateClip={(patch) => updateClip(c.id, patch)}
                      onToggleSwitch={(key) => toggleSwitch(c, key)}
                      onSetParent={(pid) => setClipParent(c.id, pid)}
                      onPickWhipStart={(e) => {
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setPickWhip({
                          sourceClipId: c.id,
                          startX: rect.left + rect.width / 2,
                          startY: rect.top + rect.height / 2,
                          curX: e.clientX,
                          curY: e.clientY,
                          targetClipId: null,
                        });
                      }}
                      onSetTrackMatte={(mode, mid) => setClipTrackMatte(c.id, mode, mid)}
                      onReorderLayer={(dir) => reorderClipLayer(c.id, dir)}
                      onDuplicateLayer={() => duplicateClip(c.id)}
                      onDeleteLayer={() => removeClip(c.id)}
                      onSplitLayer={() => splitClip(c.id, usePlayheadStore.getState().currentFrame)}
                    />

                    <LayerBarMain
                      clip={c}
                      timelineWidth={timelineWidth}
                      pxPerFrame={pxPerFrame}
                      isSelected={isSelected}
                      locked={Boolean(flags?.locked)}
                      muted={Boolean(flags?.muted)}
                      onSelect={() => setSelectedClipId(c.id)}
                      onBarPointerDown={(e, mode) => {
                        dragRef.current = {
                          kind: mode === 'trim-in' ? 'clip-trim-in' : mode === 'trim-out' ? 'clip-trim-out' : 'clip-move',
                          clipId: c.id,
                          startX: e.clientX,
                          initStart: c.startFrame,
                          initDuration: c.durationFrames,
                          initInPoint: c.inPoint ?? 0,
                        };
                      }}
                    />
                  </div>

                  {/* Expanded Property & Keyframe Sub-Row Pairs */}
                  {subRows.map((sub, subIdx) => (
                    <div key={`${c.id}-${sub.kind}-${sub.prop?.key ?? subIdx}`} className="ae-tl-pair">
                      <LayerOutlineSubRow
                        clip={c}
                        sub={sub}
                        outlineWidth={outlineWidth}
                        fps={composition.fps}
                        isSelected={isSelected}
                        isTransformOpen={exp?.transform !== false}
                        isGraphed={sub.prop ? (graphedProps[`${c.id}:${sub.prop.key}`] ?? true) : false}
                        editingExpr={Boolean(sub.prop && editingExprKey === `${c.id}:${sub.prop.key}`)}
                        exprDraft={exprDraft}
                        onSelect={() => setSelectedClipId(c.id)}
                        onToggleTransformOpen={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [c.id]: {
                              ...(prev[c.id] ?? { open: true, transform: true, effects: false, masks: false, audio: false, text: false }),
                              transform: prev[c.id]?.transform === false,
                            },
                          }))
                        }
                        onResetTransform={() =>
                          updateClipTransform(c.id, {
                            anchorPoint: [0, 0, 0],
                            position: [0, 0, 0],
                            scale: [1, 1, 1],
                            rotation: [0, 0, 0],
                            opacity: 1,
                          })
                        }
                        onToggleStopwatch={(propKey, val, alt) => handleToggleStopwatch(c, propKey, val, alt)}
                        onToggleKeyframeAtCurrent={(propKey, val) => {
                          const curFrame = usePlayheadStore.getState().currentFrame;
                          const existing = (c.keyframes?.[propKey] ?? []).find((k) => k.frame === curFrame);
                          if (existing) {
                            deleteKeyframe(c.id, propKey, existing.id);
                          } else {
                            upsertKeyframe(c.id, propKey, {
                              id: `kf-${propKey.replace(/\W/g, '')}-${curFrame}-${Date.now().toString(36)}`,
                              frame: curFrame,
                              value: val,
                              easing: 'bezier',
                            });
                          }
                        }}
                        onStepPropKeyframe={(propKey, dir) => {
                          setSelectedClipId(c.id);
                          stepKeyframe(dir, propKey);
                        }}
                        onToggleGraphed={(propKey) =>
                          setGraphedProps((prev) => ({
                            ...prev,
                            [`${c.id}:${propKey}`]: !(prev[`${c.id}:${propKey}`] ?? true),
                          }))
                        }
                        onScrubStart={(e, prop, initVal) => {
                          dragRef.current = { kind: 'prop-scrub', clip: c, prop, startX: e.clientX, initVal };
                        }}
                        onToggleExpr={(propKey, existingExpr) => {
                          const k = `${c.id}:${propKey}`;
                          if (editingExprKey === k) setEditingExprKey(null);
                          else {
                            setExprDraft(existingExpr);
                            setEditingExprKey(k);
                          }
                        }}
                        onExprDraftChange={setExprDraft}
                        onExprSubmit={(propKey) => {
                          setClipExpression(c.id, propKey, exprDraft);
                          setEditingExprKey(null);
                        }}
                      />

                      <LayerSubLane
                        clip={c}
                        timelineWidth={timelineWidth}
                        pxPerFrame={pxPerFrame}
                        prop={sub.prop}
                        kind={sub.kind}
                        selectedKeyframe={selectedKeyframe}
                        onSelectKeyframe={setSelectedKeyframe}
                        onKeyframePointerDown={(e, propKey, kf: Keyframe<number>) => {
                          dragRef.current = {
                            kind: 'keyframe',
                            clipId: c.id,
                            propKey,
                            keyframeId: kf.id,
                            startX: e.clientX,
                            initFrame: kf.frame,
                          };
                        }}
                        onKeyframeDelete={(propKey, kfId) => {
                          deleteKeyframe(c.id, propKey, kfId);
                          setSelectedKeyframe(null);
                        }}
                      />
                    </div>
                  ))}
                </React.Fragment>
              );
            })}

            {/* Magnetic Snap Guide Line */}
            {snapGuideFrame !== null && (
              <div
                className="ae-snap-guide"
                style={{ left: outlineWidth + snapGuideFrame * pxPerFrame }}
              />
            )}

            {/* Full-Height Current-Time Indicator Hairline */}
            <TimelineCtiHairline outlineWidth={outlineWidth} pxPerFrame={pxPerFrame} />
          </div>
        )}
      </div>

      {/* Zone 7: Footer Barrel Wheel Column Deck Switcher, Frame Render Time & Zoom Mountains */}
      <TimelineFooter
        auxDeck={auxDeck}
        lastRenderMs={lastRenderMs}
        online={online}
        message={message}
        zoom={zoom}
        onChangeAuxDeck={setAuxDeck}
        onToggleSwitchesModes={toggleSwitchesModes}
        onZoomChange={setZoom}
        onFitComp={() => setZoom(1)}
      />

      {/* Interactive Pick-Whip Bezier Rubber-Band Cord */}
      {pickWhip && (
        <svg
          style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 9995 }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="cxPickWhipGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          <path
            d={`M ${pickWhip.startX} ${pickWhip.startY} C ${(pickWhip.startX + pickWhip.curX) * 0.5} ${pickWhip.startY - 18}, ${(pickWhip.startX + pickWhip.curX) * 0.5} ${pickWhip.curY + 18}, ${pickWhip.curX} ${pickWhip.curY}`}
            fill="none"
            stroke="url(#cxPickWhipGrad)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx={pickWhip.startX} cy={pickWhip.startY} r="4" fill="#a855f7" />
          <circle cx={pickWhip.curX} cy={pickWhip.curY} r="5.5" fill="#22d3ee" fillOpacity="0.35" stroke="#22d3ee" strokeWidth="1.6" />
        </svg>
      )}
    </div>
  );
};

export default React.memo(AeTimeline);
