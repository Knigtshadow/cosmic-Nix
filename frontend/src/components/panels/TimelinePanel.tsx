import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { AudioEngine } from '@/engine/AudioEngine';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { formatSmpteTimecode } from './PreviewCanvas';
import { FALLBACK_MEDIA_FILES } from './ProjectBin';
import { GraphEditorPanel } from './GraphEditorPanel';
import { TrackMatteMode } from '@/types/core';

const WAVEFORM_PEAK_COUNT = 120;
const COLOR_CYAN = '#00f0ff';
const COLOR_AMBER = '#f5bd09';
const COLOR_DIM = '#4b5563';

function buildFallbackPeaks(count: number): Float32Array {
  const peaks = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const envelope = 0.55 + 0.35 * Math.sin(i * 0.11) * Math.cos(i * 0.037);
    const texture = 0.12 * Math.sin(i * 1.7) + 0.08 * Math.sin(i * 0.53 + 1.3);
    peaks[i] = Math.max(0.08, Math.min(1, envelope + texture));
  }
  return peaks;
}

const FALLBACK_PEAKS = buildFallbackPeaks(WAVEFORM_PEAK_COUNT);

interface ClipWaveformProps {
  sourceUrl?: string;
  gain?: number;
  dimmed: boolean;
}

const ClipWaveform: React.FC<ClipWaveformProps> = ({ sourceUrl, gain, dimmed }) => {
  const [peaks, setPeaks] = useState<Float32Array | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    if (!sourceUrl) return undefined;

    const engine = AudioEngine.getInstance();
    void engine.decodeAudioFromUrl(sourceUrl).then((buffer) => {
      if (cancelled || !buffer) return;
      setPeaks(engine.extractWaveformPeaks(buffer, WAVEFORM_PEAK_COUNT));
    });

    return () => {
      cancelled = true;
    };
  }, [sourceUrl]);

  const activePeaks = peaks ?? FALLBACK_PEAKS;
  const gainScale = Math.max(0, Math.min(1, gain ?? 1));

  return (
    <svg
      className="absolute inset-x-1 top-1 bottom-1 pointer-events-none"
      style={{ width: 'calc(100% - 8px)', height: 'calc(100% - 8px)' }}
      viewBox={`0 0 ${WAVEFORM_PEAK_COUNT} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from(activePeaks).map((peak, i) => {
        const h = Math.max(3, peak * gainScale * 96);
        return (
          <rect
            key={i}
            x={i + 0.15}
            y={50 - h / 2}
            width={0.7}
            height={h}
            fill={dimmed ? COLOR_DIM : peaks ? COLOR_CYAN : '#34d399'}
            opacity={peaks ? 0.75 : 0.35}
          />
        );
      })}
    </svg>
  );
};

interface TrackControlButtonProps {
  title: string;
  active: boolean;
  activeColor: string;
  onClick: () => void;
  children: React.ReactNode;
}

const TrackControlButton: React.FC<TrackControlButtonProps> = ({
  title,
  active,
  activeColor,
  onClick,
  children,
}) => (
  <button
    type="button"
    title={title}
    aria-pressed={active}
    onClick={onClick}
    style={{
      color: active ? activeColor : COLOR_DIM,
      borderColor: active ? `${activeColor}66` : '#1f2937',
      backgroundColor: active ? `${activeColor}14` : 'transparent',
    }}
    className="min-w-6 min-h-6 px-1.5 py-0.5 flex items-center justify-center rounded border text-xs font-mono font-medium leading-none transition-colors hover:brightness-125"
  >
    {children}
  </button>
);

const EyeIcon: React.FC<{ open: boolean }> = ({ open }) => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <line x1="3" y1="21" x2="21" y2="3" />}
  </svg>
);

const LockIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="10" rx="2" />
    {locked ? <path d="M8 11V7a4 4 0 0 1 8 0v4" /> : <path d="M8 11V7a4 4 0 0 1 7.5-2" />}
  </svg>
);

interface TrackRowMeta {
  id: string;
  code: string;
  label: string;
  kind: 'video' | 'audio';
  zIndexOrder: number;
  accentClass: string;
}

const TRACK_ROWS: TrackRowMeta[] = [
  {
    id: 'track-v3',
    code: 'V3',
    label: 'Titles / Top Overlay',
    kind: 'video',
    zIndexOrder: 3,
    accentClass: 'bg-purple-500/25 border-purple-400/50 text-purple-100',
  },
  {
    id: 'track-v2',
    code: 'V2',
    label: 'FX / B-Roll Composite',
    kind: 'video',
    zIndexOrder: 2,
    accentClass: 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100',
  },
  {
    id: 'track-v1',
    code: 'V1',
    label: 'Primary Picture (Base)',
    kind: 'video',
    zIndexOrder: 1,
    accentClass: 'bg-sky-500/25 border-sky-400/50 text-sky-100',
  },
  {
    id: 'track-a1',
    code: 'A1',
    label: 'Master Stem 48kHz',
    kind: 'audio',
    zIndexOrder: 0,
    accentClass: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100',
  },
];

type ClipDragState =
  | {
      mode: 'move' | 'trim-left' | 'trim-right';
      clipId: string;
      originClientX: number;
      initialStart: number;
      initialDuration: number;
      initialInPoint: number;
    }
  | {
      mode: 'keyframe';
      clipId: string;
      propKey: string;
      keyframeId: string;
    }
  | null;

const TRACK_EXPAND_PROPS = [
  { key: 'opacity', label: 'Opacity' },
  { key: 'position.x', label: 'Pos X' },
  { key: 'scale', label: 'Scale' },
  { key: 'rotation', label: 'Rotation' },
] as const;

export const TimelinePanel: React.FC = () => {
  const trackLaneRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef<boolean>(false);
  const clipDragRef = useRef<ClipDragState>(null);

  const [timelineWidth, setTimelineWidth] = useState<number>(1);
  const [targetTrackId, setTargetTrackId] = useState<string>('track-v2');
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const [expandedTracks, setExpandedTracks] = useState<Record<string, boolean>>({});
  const [exprDraft, setExprDraft] = useState<string>('');
  const [editingExprKey, setEditingExprKey] = useState<string | null>(null);

  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const totalFrames = usePlayheadStore((s) => s.totalFrames);
  const fps = usePlayheadStore((s) => s.fps);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const pause = usePlayheadStore((s) => s.pause);

  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const selectedMediaPath = useStudioStore((s) => s.selectedMediaPath);
  const activeTool = useStudioStore((s) => s.activeTool);
  const showGraphEditor = useStudioStore((s) => s.showGraphEditor);
  const trackFlags = useStudioStore((s) => s.tracks);

  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);
  const addClipToTrack = useStudioStore((s) => s.addClipToTrack);
  const removeClip = useStudioStore((s) => s.removeClip);
  const splitClip = useStudioStore((s) => s.splitClip);
  const moveClipTiming = useStudioStore((s) => s.moveClipTiming);
  const toggleGraphEditor = useStudioStore((s) => s.toggleGraphEditor);
  const togglePropertyStopwatch = useStudioStore((s) => s.togglePropertyStopwatch);
  const updateKeyframe = useStudioStore((s) => s.updateKeyframe);
  const setClipParent = useStudioStore((s) => s.setClipParent);
  const setClipTrackMatte = useStudioStore((s) => s.setClipTrackMatte);
  const toggleClipSwitch = useStudioStore((s) => s.toggleClipSwitch);
  const setClipExpression = useStudioStore((s) => s.setClipExpression);

  useEffect(() => {
    AudioEngine.getInstance();
  }, []);

  useEffect(() => {
    const lane = trackLaneRef.current;
    if (!lane) return;
    const updateWidth = () => {
      setTimelineWidth(Math.max(1, lane.clientWidth));
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(lane);
    return () => observer.disconnect();
  }, [showGraphEditor]);

  const frameFromClientX = useCallback(
    (clientX: number): number => {
      const lane = trackLaneRef.current;
      if (!lane) return currentFrame;
      const rect = lane.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const clampedX = Math.max(0, Math.min(width, clientX - rect.left));
      return Math.round((clampedX / width) * totalFrames);
    },
    [currentFrame, totalFrames]
  );

  const seekFromClientX = useCallback(
    (clientX: number) => {
      setCurrentFrame(frameFromClientX(clientX));
    },
    [frameFromClientX, setCurrentFrame]
  );

  useEffect(() => {
    const safeTotal = Math.max(1, totalFrames);

    const onWindowPointerMove = (e: PointerEvent) => {
      const drag = clipDragRef.current;
      if (drag) {
        if (drag.mode === 'keyframe') {
          const targetFrame = frameFromClientX(e.clientX);
          updateKeyframe(drag.clipId, drag.propKey, drag.keyframeId, { frame: targetFrame });
          return;
        }
        const deltaPx = e.clientX - drag.originClientX;
        const deltaFrames = Math.round((deltaPx / Math.max(1, timelineWidth)) * safeTotal);
        if (drag.mode === 'move') {
          moveClipTiming(drag.clipId, drag.initialStart + deltaFrames, drag.initialDuration);
        } else if (drag.mode === 'trim-left') {
          const clampedDelta = Math.min(drag.initialDuration - 10, Math.max(-drag.initialStart, deltaFrames));
          moveClipTiming(
            drag.clipId,
            drag.initialStart + clampedDelta,
            drag.initialDuration - clampedDelta,
            Math.max(0, drag.initialInPoint + clampedDelta)
          );
        } else if (drag.mode === 'trim-right') {
          moveClipTiming(drag.clipId, drag.initialStart, Math.max(10, drag.initialDuration + deltaFrames));
        }
        return;
      }

      if (!isScrubbingRef.current) return;
      seekFromClientX(e.clientX);
    };

    const onWindowPointerUp = () => {
      isScrubbingRef.current = false;
      clipDragRef.current = null;
    };
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
    };
  }, [frameFromClientX, moveClipTiming, seekFromClientX, timelineWidth, totalFrames, updateKeyframe]);

  const handleAddSelectedToTimeline = () => {
    const chosenPath = selectedMediaPath || FALLBACK_MEDIA_FILES[0].path;
    const filename = chosenPath.split(/[\\/]/).pop() || 'Ingested Clip.mp4';
    const dotIndex = filename.lastIndexOf('.');
    const ext = dotIndex >= 0 ? filename.slice(dotIndex) : '.mp4';

    addClipToTrack({ name: filename, path: chosenPath, ext }, targetTrackId, currentFrame);
  };

  const handleTrackDrop = (e: React.DragEvent<HTMLDivElement>, trackId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTrackId(null);
    if (useStudioStore.getState().tracks[trackId]?.locked) return;

    const rawPayload =
      e.dataTransfer.getData('application/x-cosmic-media') ||
      e.dataTransfer.getData('text/plain');
    if (!rawPayload) return;

    try {
      const parsed = JSON.parse(rawPayload) as { name?: string; path?: string; ext?: string; meta?: any };
      if (parsed && parsed.name && parsed.path) {
        const dropStartFrame = frameFromClientX(e.clientX);
        addClipToTrack(
          {
            name: parsed.name,
            path: parsed.path,
            ext: parsed.ext || '.mp4',
            meta: parsed.meta,
          },
          trackId,
          dropStartFrame
        );
      }
    } catch (_) {
      // Ignore malformed drop payload
    }
  };

  const safeTotalFrames = Math.max(1, totalFrames);
  const playheadX = (currentFrame / safeTotalFrames) * timelineWidth;
  const tickMarks = [0, 150, 300, 450, 600, 750, 900];

  const getClipPropertyValue = (clipId: string, propKey: string): number => {
    const clip = clips.find((c) => c.id === clipId);
    if (!clip) return 1;
    const raw =
      propKey === 'opacity'
        ? clip.transform.opacity
        : propKey === 'position.x'
          ? clip.transform.position[0]
          : propKey === 'scale'
            ? clip.transform.scale[0]
            : propKey === 'rotation'
              ? clip.transform.rotation[2]
              : 0;
    return TimeDatabaseEngine.evaluateKeyframes(clip.keyframes?.[propKey], currentFrame, raw, fps);
  };

  return (
    <section className="col-span-3 h-full w-full bg-[#121922] flex flex-col select-none overflow-hidden">
      {/* Top Timeline Bar */}
      <div className="h-10 px-3 border-b border-[#1f2937] bg-[#0f151d] flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span className="text-xs font-semibold tracking-wide uppercase text-gray-200 whitespace-nowrap">
              {composition.name}
            </span>
            <span className="hidden xl:inline font-mono text-xs text-cyan-300 whitespace-nowrap">
              ({clips.length} layers)
            </span>
          </div>

          <div className="flex items-center gap-1.5 pl-2 border-l border-[#1f2937] min-w-0">
            <select
              value={targetTrackId}
              onChange={(e) => setTargetTrackId(e.target.value)}
              className="bg-[#182230] border border-[#2b394d] rounded py-1 px-2 text-xs font-medium text-gray-200 focus:outline-none"
              title="Target Track for New Clips"
            >
              <option value="track-v1">V1 Base</option>
              <option value="track-v2">V2 Mid</option>
              <option value="track-v3">V3 Top</option>
              <option value="track-a1">A1 Audio</option>
            </select>

            <button
              type="button"
              onClick={handleAddSelectedToTimeline}
              className="py-1 px-2.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-500/40 text-xs font-medium whitespace-nowrap transition-colors"
              title="Instantiate Selected Project Bin File as Clip at Playhead"
            >
              + Add Clip
            </button>

            <button
              type="button"
              onClick={() => selectedClipId && splitClip(selectedClipId, currentFrame)}
              disabled={!selectedClipId}
              title="Split Selected Layer at Playhead (Ctrl+Shift+D)"
              className="py-1 px-2.5 rounded bg-[#182230] hover:bg-[#223042] disabled:opacity-35 text-gray-200 border border-[#2b394d] text-xs font-medium whitespace-nowrap transition-colors"
            >
              ✂ Split
            </button>

            <button
              type="button"
              onClick={toggleGraphEditor}
              aria-pressed={showGraphEditor}
              title="Toggle Interactive Bezier Value / Speed Graph Editor"
              className={`py-1 px-2.5 rounded border text-xs font-medium whitespace-nowrap transition-colors ${
                showGraphEditor
                  ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-300'
                  : 'bg-[#182230] hover:bg-[#223042] border-[#2b394d] text-gray-300'
              }`}
            >
              📈 Graph Editor
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs shrink-0 whitespace-nowrap">
          <span className="hidden xl:inline text-gray-300 font-medium">
            X: <strong className="text-cyan-300">{playheadX.toFixed(0)}px</strong>
          </span>
          <span className="text-xs font-mono text-cyan-300 font-semibold">
            {formatSmpteTimecode(currentFrame, fps)}
          </span>
        </div>
      </div>

      {/* Main Track Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Columns: AV Switches + Layer Hierarchy + Transfer/Parent */}
        <div className="w-[340px] shrink-0 border-r border-[#1f2937] bg-[#0e141c] flex flex-col overflow-y-auto">
          <div className="h-7 px-2.5 border-b border-[#1f2937] flex items-center justify-between text-xs font-medium text-gray-400 shrink-0">
            <span>Layer / Switches</span>
            <span>AV • Parent • Matte</span>
          </div>
          <div className="flex-1 flex flex-col divide-y divide-[#1f2937]">
            {TRACK_ROWS.map((track) => {
              const flags = trackFlags[track.id] ?? { visible: true, muted: false, locked: false, solo: false };
              const trackClips = clips.filter((c) => c.trackId === track.id);
              const primaryClip =
                trackClips.find((c) => c.id === selectedClipId) ?? trackClips[0] ?? null;
              const isExpanded = Boolean(expandedTracks[track.id] && primaryClip);

              return (
                <div key={track.id} className="flex flex-col">
                  <div className="min-h-[44px] px-2 py-1.5 flex items-center justify-between gap-1.5 text-xs hover:bg-[#151e2a] transition-colors">
                    <div className="flex items-center gap-1 min-w-0">
                      {primaryClip ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClipId(primaryClip.id);
                            setExpandedTracks((p) => ({ ...p, [track.id]: !p[track.id] }));
                          }}
                          title="Twirl down layer properties & keyframes"
                          className="w-5 h-5 shrink-0 flex items-center justify-center rounded hover:bg-[#1e293b] text-gray-400"
                        >
                          {isExpanded ? '▾' : '▸'}
                        </button>
                      ) : (
                        <span className="w-5 shrink-0" />
                      )}
                      <span
                        className={`px-1.5 py-0.5 text-xs font-mono font-medium rounded shrink-0 ${
                          track.kind === 'audio'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {track.code}
                      </span>
                      <span
                        className={`truncate text-xs font-medium ${
                          flags.visible ? 'text-gray-200' : 'text-gray-500'
                        }`}
                        title={primaryClip?.name ?? track.label}
                      >
                        {primaryClip?.name ?? track.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <TrackControlButton
                        title={flags.visible ? 'Hide Track' : 'Show Track'}
                        active={flags.visible}
                        activeColor={COLOR_CYAN}
                        onClick={() => useStudioStore.getState().toggleTrackVisibility(track.id)}
                      >
                        <EyeIcon open={flags.visible} />
                      </TrackControlButton>
                      <TrackControlButton
                        title={flags.muted ? 'Unmute Audio' : 'Mute Audio'}
                        active={!flags.muted}
                        activeColor={COLOR_CYAN}
                        onClick={() => useStudioStore.getState().toggleTrackMute(track.id)}
                      >
                        M
                      </TrackControlButton>
                      <TrackControlButton
                        title={flags.solo ? 'Unsolo Track' : 'Solo Track'}
                        active={Boolean(flags.solo)}
                        activeColor="#c084fc"
                        onClick={() => useStudioStore.getState().toggleTrackSolo(track.id)}
                      >
                        S
                      </TrackControlButton>
                      <TrackControlButton
                        title={flags.locked ? 'Unlock Track' : 'Lock Track'}
                        active={flags.locked}
                        activeColor={COLOR_AMBER}
                        onClick={() => useStudioStore.getState().toggleTrackLock(track.id)}
                      >
                        <LockIcon locked={flags.locked} />
                      </TrackControlButton>
                    </div>
                  </div>

                  {/* Expanded Layer Accordion: Switches, Parent @, Track Matte, Keyframes & Expressions */}
                  {isExpanded && primaryClip && (
                    <div className="bg-[#0b1017] px-2.5 py-2 border-t border-[#182230] space-y-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleClipSwitch(primaryClip.id, 'continuouslyRasterize')}
                          title="Continuously Rasterize / Collapse Transformations (Swaps MET <-> TME)"
                          className={`px-1.5 py-0.5 rounded border text-xs font-mono ${
                            primaryClip.switches?.continuouslyRasterize
                              ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                              : 'border-[#2b394d] text-gray-400'
                          }`}
                        >
                          ☀ {primaryClip.switches?.continuouslyRasterize ? 'TME' : 'MET'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleClipSwitch(primaryClip.id, 'is3D')}
                          title="Toggle 3D Layer Switch"
                          className={`px-1.5 py-0.5 rounded border text-xs font-mono ${
                            primaryClip.switches?.is3D
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-300'
                              : 'border-[#2b394d] text-gray-400'
                          }`}
                        >
                          🧊 3D
                        </button>

                        {/* Parent Pick-Whip (@) */}
                        <select
                          value={primaryClip.parentId ?? ''}
                          onChange={(e) => setClipParent(primaryClip.id, e.target.value || null)}
                          title="Parent Pick-Whip (@)"
                          className="bg-[#141c27] border border-[#2b394d] rounded px-1.5 py-0.5 text-xs text-gray-200 max-w-[105px]"
                        >
                          <option value="">@ None</option>
                          {clips
                            .filter((other) => other.id !== primaryClip.id)
                            .map((other) => (
                              <option key={other.id} value={other.id}>
                                @ {other.name}
                              </option>
                            ))}
                        </select>

                        {/* Track Matte */}
                        <select
                          value={primaryClip.trackMatteMode ?? 'none'}
                          onChange={(e) => {
                            const mode = e.target.value as TrackMatteMode;
                            const defaultMatte =
                              clips.find((c) => c.id !== primaryClip.id && c.type !== 'audio')?.id ?? null;
                            setClipTrackMatte(primaryClip.id, mode, primaryClip.trackMatteLayerId ?? defaultMatte);
                          }}
                          title="Track Matte Mode"
                          className="bg-[#141c27] border border-[#2b394d] rounded px-1.5 py-0.5 text-xs text-gray-200 max-w-[92px]"
                        >
                          <option value="none">No Matte</option>
                          <option value="alpha">Alpha</option>
                          <option value="alphaInverted">Alpha Inv</option>
                          <option value="luma">Luma</option>
                          <option value="lumaInverted">Luma Inv</option>
                        </select>
                      </div>

                      {/* Property Keyframe Rows */}
                      {TRACK_EXPAND_PROPS.map((prop) => {
                        const kfs = primaryClip.keyframes?.[prop.key] ?? [];
                        const val = getClipPropertyValue(primaryClip.id, prop.key);
                        const expr = primaryClip.expressions?.[prop.key];
                        const isEditing = editingExprKey === `${primaryClip.id}:${prop.key}`;

                        return (
                          <div key={prop.key} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    togglePropertyStopwatch(primaryClip.id, prop.key, currentFrame, val)
                                  }
                                  title={`Toggle Stopwatch for ${prop.label}`}
                                  className={`w-5 h-5 flex items-center justify-center rounded border text-xs ${
                                    kfs.length > 0
                                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-300'
                                      : 'border-[#2b394d] text-gray-400'
                                  }`}
                                >
                                  ⏱
                                </button>
                                <span className="text-gray-300">{prop.label}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-cyan-300">
                                  {prop.key === 'opacity' || prop.key === 'scale'
                                    ? `${(val * 100).toFixed(0)}%`
                                    : val.toFixed(1)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingExprKey(null);
                                    } else {
                                      setExprDraft(expr ?? '');
                                      setEditingExprKey(`${primaryClip.id}:${prop.key}`);
                                    }
                                  }}
                                  title="Edit JS Expression (time, wiggle, loopOut)"
                                  className={`px-1 rounded border font-mono text-xs ${
                                    expr
                                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                                      : 'border-[#2b394d] text-gray-400'
                                  }`}
                                >
                                  =
                                </button>
                              </div>
                            </div>

                            {isEditing && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  setClipExpression(primaryClip.id, prop.key, exprDraft);
                                  setEditingExprKey(null);
                                }}
                                className="flex items-center gap-1 pl-6"
                              >
                                <input
                                  type="text"
                                  value={exprDraft}
                                  onChange={(e) => setExprDraft(e.target.value)}
                                  placeholder="e.g. wiggle(2, 0.25) or Math.sin(time*2)"
                                  className="flex-1 bg-[#141c27] border border-cyan-500/40 rounded px-2 py-0.5 text-xs font-mono text-amber-200 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="px-2 py-0.5 rounded bg-sky-500/25 text-cyan-300 border border-sky-500/40 text-xs"
                                >
                                  Apply
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Coordinate Canvas OR Interactive Graph Editor */}
        {showGraphEditor ? (
          <GraphEditorPanel />
        ) : (
          <div
            ref={trackLaneRef}
            onPointerDown={(e) => {
              pause();
              isScrubbingRef.current = true;
              seekFromClientX(e.clientX);
            }}
            className="relative flex-1 bg-[#0b1017] flex flex-col cursor-ew-resize overflow-y-auto overflow-x-hidden"
          >
            {/* Timecode Ruler */}
            <div className="relative h-7 border-b border-[#1f2937] bg-[#0f1620] shrink-0">
              {tickMarks.map((tickFrame) => {
                const leftPx = (tickFrame / safeTotalFrames) * timelineWidth;
                return (
                  <div
                    key={tickFrame}
                    style={{ transform: `translateX(${leftPx}px)` }}
                    className="absolute top-0 bottom-0 left-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span className="pl-1.5 pt-0.5 text-xs font-mono text-cyan-300/90">
                      {formatSmpteTimecode(tickFrame, fps)}
                    </span>
                    <div className="w-px h-2 bg-gray-500" />
                  </div>
                );
              })}
            </div>

            {/* Track Lanes */}
            <div className="relative flex-1 flex flex-col divide-y divide-[#182230]">
              {TRACK_ROWS.map((track) => {
                const trackClips = clips.filter((c) => c.trackId === track.id);
                const isDragTarget = dragOverTrackId === track.id;
                const primaryClip =
                  trackClips.find((c) => c.id === selectedClipId) ?? trackClips[0] ?? null;
                const isExpanded = Boolean(expandedTracks[track.id] && primaryClip);

                return (
                  <div
                    key={track.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragOverTrackId !== track.id) setDragOverTrackId(track.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverTrackId === track.id) setDragOverTrackId(null);
                    }}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                    className={`relative flex-1 flex flex-col transition-colors ${
                      isDragTarget ? 'bg-sky-500/15 ring-1 ring-inset ring-sky-400/60' : 'bg-[#0d131c]/80'
                    }`}
                  >
                    <div className="relative min-h-[44px] flex-1">
                      {trackClips.map((clip) => {
                        const clipLeft = (clip.startFrame / safeTotalFrames) * timelineWidth;
                        const clipWidth = Math.max(
                          32,
                          (clip.durationFrames / safeTotalFrames) * timelineWidth
                        );
                        const isSelected = selectedClipId === clip.id;
                        const laneFlags = trackFlags[track.id];
                        const laneHidden = laneFlags?.visible === false;
                        const laneLocked = laneFlags?.locked === true;
                        const laneMuted = laneFlags?.muted === true;

                        return (
                          <div
                            key={clip.id}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedClipId(clip.id);
                              if (activeTool === 'razor') {
                                splitClip(clip.id, frameFromClientX(e.clientX));
                                return;
                              }
                              if (laneLocked) return;
                              clipDragRef.current = {
                                mode: 'move',
                                clipId: clip.id,
                                originClientX: e.clientX,
                                initialStart: clip.startFrame,
                                initialDuration: clip.durationFrames,
                                initialInPoint: clip.inPoint ?? 0,
                              };
                            }}
                            style={{
                              left: `${clipLeft}px`,
                              width: `${clipWidth}px`,
                              opacity: laneHidden || (track.kind === 'audio' && laneMuted) ? 0.45 : 1,
                              ...(laneLocked ? { borderStyle: 'dashed', borderColor: COLOR_AMBER } : {}),
                            }}
                            className={`group absolute top-1.5 bottom-1.5 rounded border px-3 flex items-center justify-between text-xs transition-shadow overflow-hidden ${
                              activeTool === 'razor' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                            } ${track.accentClass} ${isSelected ? 'ring-1 ring-white shadow-md' : ''}`}
                          >
                            {/* Left In-Point Trim Handle */}
                            {!laneLocked && (
                              <div
                                title="Drag to trim clip In-Point"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedClipId(clip.id);
                                  clipDragRef.current = {
                                    mode: 'trim-left',
                                    clipId: clip.id,
                                    originClientX: e.clientX,
                                    initialStart: clip.startFrame,
                                    initialDuration: clip.durationFrames,
                                    initialInPoint: clip.inPoint ?? 0,
                                  };
                                }}
                                className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-white/10 hover:bg-cyan-400/70 z-10"
                              />
                            )}

                            {track.id === 'track-a1' && clip.type === 'audio' && (
                              <ClipWaveform
                                sourceUrl={clip.sourceUrl}
                                gain={clip.gain}
                                dimmed={laneMuted || laneHidden}
                              />
                            )}

                            <span className="relative text-xs font-medium text-gray-200 truncate pl-1">
                              {clip.name}
                            </span>

                            <div className="relative flex items-center gap-1.5 shrink-0 ml-2 pr-1">
                              <span className="text-xs font-mono text-cyan-300">
                                {clip.durationFrames}f
                              </span>
                              {clips.length > 1 && !laneLocked && (
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeClip(clip.id);
                                  }}
                                  title="Remove Clip from Track"
                                  className="py-0.5 px-2 rounded bg-black/50 hover:bg-rose-500/70 text-xs font-medium font-mono text-white"
                                >
                                  ×
                                </button>
                              )}
                            </div>

                            {/* Right Out-Point Trim Handle */}
                            {!laneLocked && (
                              <div
                                title="Drag to trim clip Out-Point"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedClipId(clip.id);
                                  clipDragRef.current = {
                                    mode: 'trim-right',
                                    clipId: clip.id,
                                    originClientX: e.clientX,
                                    initialStart: clip.startFrame,
                                    initialDuration: clip.durationFrames,
                                    initialInPoint: clip.inPoint ?? 0,
                                  };
                                }}
                                className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-white/10 hover:bg-cyan-400/70 z-10"
                              />
                            )}
                          </div>
                        );
                      })}

                      {track.id === 'track-a1' && trackClips.length === 0 && (
                        <div
                          style={{ left: '0px', width: `${timelineWidth}px` }}
                          className="absolute top-1.5 bottom-1.5 rounded border bg-emerald-500/15 border-emerald-500/40 px-3 flex items-center justify-between text-emerald-200 overflow-hidden"
                        >
                          <ClipWaveform
                            dimmed={
                              trackFlags[track.id]?.muted === true ||
                              trackFlags[track.id]?.visible === false
                            }
                          />
                          <span className="relative text-xs font-medium text-gray-200 truncate">
                            Cosmic Sub-Bass Ambience.wav
                          </span>
                          <span className="relative text-xs font-mono text-cyan-300">900f</span>
                        </div>
                      )}
                    </div>

                    {/* Keyframe Diamond Lanes (◆) when Track Layer Properties are Expanded */}
                    {isExpanded && primaryClip && (
                      <div className="bg-[#080c12] border-t border-[#182230] py-1 space-y-1">
                        {TRACK_EXPAND_PROPS.map((prop) => {
                          const kfs = primaryClip.keyframes?.[prop.key] ?? [];
                          return (
                            <div key={prop.key} className="relative h-5 border-b border-[#141c27]/70">
                              {kfs.map((kf) => {
                                const kx = (kf.frame / safeTotalFrames) * timelineWidth;
                                return (
                                  <button
                                    key={kf.id}
                                    type="button"
                                    title={`${prop.label}: ${kf.value} @ F${kf.frame} (${kf.easing})`}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      clipDragRef.current = {
                                        mode: 'keyframe',
                                        clipId: primaryClip.id,
                                        propKey: prop.key,
                                        keyframeId: kf.id,
                                      };
                                    }}
                                    style={{ left: `${kx - 5}px` }}
                                    className="absolute top-1 w-2.5 h-2.5 rotate-45 bg-cyan-300 hover:bg-amber-300 border border-[#0b1017] cursor-ew-resize"
                                  />
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Master Playhead Line */}
            <div
              style={{ transform: `translateX(${playheadX}px)` }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-20"
            >
              <div className="-ml-2 w-4 h-3.5 bg-rose-500 rounded-b-sm shadow flex items-center justify-center">
                <div className="w-1 h-1.5 bg-white/80 rounded-full" />
              </div>
              <div className="w-0.5 h-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default TimelinePanel;
