import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { AepProjectImporter } from '@/engine/AepProjectImporter';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { ClipMask, TextAnimatorConfig } from '@/types/core';

interface PendingPatch {
  scale?: number;
  posX?: number;
  posY?: number;
  exposure?: number;
  contrast?: number;
  saturation?: number;
  blur?: number;
}

type InspectorTab = 'properties' | 'text' | 'masks';
type SectionId = 'transform' | 'color' | 'ai' | 'advanced';
type BlendModeValue = NonNullable<CanvasRenderingContext2D['globalCompositeOperation']>;

const BLEND_MODE_OPTIONS: ReadonlyArray<{ value: BlendModeValue; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'lighter', label: 'Add / Lighter' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'difference', label: 'Difference' },
];

const DEFAULT_SCALE = 1;
const DEFAULT_POS = 0;
const DEFAULT_EXPOSURE = 0;
const DEFAULT_CONTRAST = 1;
const DEFAULT_SATURATION = 1;
const DEFAULT_BLUR = 0;

interface SliderRowProps {
  label: string;
  tooltip: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue: number;
  accentClass: string;
  hasKeyframes?: boolean;
  onToggleStopwatch?: () => void;
  onChange: (value: number) => void;
  onReset: () => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  tooltip,
  display,
  min,
  max,
  step,
  value,
  defaultValue,
  accentClass,
  hasKeyframes,
  onToggleStopwatch,
  onChange,
  onReset,
}) => {
  const notchFraction = Math.max(0, Math.min(1, (defaultValue - min) / (max - min)));
  const isDefault = Math.abs(value - defaultValue) < step / 2;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {onToggleStopwatch && (
            <button
              type="button"
              onClick={onToggleStopwatch}
              title={`Toggle keyframe stopwatch for ${label}`}
              className={`w-6 h-6 shrink-0 flex items-center justify-center rounded border text-xs transition-colors ${
                hasKeyframes
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-300'
                  : 'border-[#2b394d] bg-[#182230] text-gray-400 hover:text-gray-200'
              }`}
            >
              ⏱
            </button>
          )}
          <span className="text-xs font-medium text-gray-300 truncate" title={tooltip}>
            {label}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-mono text-cyan-300 tabular-nums">{display}</span>
          <button
            type="button"
            onClick={onReset}
            disabled={isDefault}
            title={`Reset ${label}`}
            aria-label={`Reset ${label}`}
            className="w-6 h-6 flex items-center justify-center rounded border border-[#2b394d] bg-[#182230] hover:bg-[#223042] disabled:opacity-30 text-xs text-gray-300 transition-colors"
          >
            ↺
          </button>
        </div>
      </div>
      <div className="relative h-6 flex items-center" title={tooltip}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          onDoubleClick={onReset}
          className={`w-full ${accentClass} cursor-pointer h-1.5 bg-[#1b2636] rounded-lg`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-0.5 rounded bg-gray-400/80"
          style={{ left: `calc(8px + (100% - 16px) * ${notchFraction})` }}
        />
      </div>
    </div>
  );
};

interface AccordionCardProps {
  title: string;
  hint: string;
  accentClass: string;
  open: boolean;
  onToggle: () => void;
  onReset?: () => void;
  resetLabel?: string;
  children: React.ReactNode;
}

const AccordionCard: React.FC<AccordionCardProps> = ({
  title,
  hint,
  accentClass,
  open,
  onToggle,
  onReset,
  resetLabel,
  children,
}) => (
  <section className="bg-[#0e141c] border border-[#1f2937] rounded-md overflow-hidden">
    <div className="flex items-center justify-between gap-2 pr-2 bg-[#101822]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={hint}
        className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 text-left hover:bg-[#15202d] transition-colors"
      >
        <span
          aria-hidden="true"
          className={`inline-block text-xs text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}
        >
          ▶
        </span>
        <span className={`text-sm font-semibold tracking-wide uppercase truncate ${accentClass}`}>
          {title}
        </span>
      </button>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          title={resetLabel ?? `Reset ${title}`}
          className="shrink-0 py-1.5 px-3 rounded bg-[#182230] hover:bg-[#223042] text-xs font-medium text-gray-300 border border-[#2b394d] transition-colors"
        >
          ↺ Reset
        </button>
      )}
    </div>
    {open && <div className="px-3 py-3 space-y-4 border-t border-[#1f2937]">{children}</div>}
  </section>
);

interface ToggleCardProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleCard: React.FC<ToggleCardProps> = ({ label, description, checked, onChange }) => (
  <label
    className="flex items-start justify-between gap-3 p-3 rounded bg-[#131d2a] border border-[#1f2d40] cursor-pointer hover:border-emerald-500/50 transition-colors"
    title={description}
  >
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="text-xs font-medium text-gray-200">{label}</span>
      <span className="text-xs text-gray-400 leading-snug">{description}</span>
    </div>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-5 w-5 shrink-0 rounded accent-emerald-500 cursor-pointer"
    />
  </label>
);

export const InspectorPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('properties');
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const telemetry = useStudioStore((s) => s.telemetry);
  const composition = useStudioStore((s) => s.composition);
  const resetNodeParams = useStudioStore((s) => s.resetNodeParams);
  const setClipBlendMode = useStudioStore((s) => s.setClipBlendMode);
  const setAISuperResolution = useStudioStore((s) => s.setAISuperResolution);
  const setAIDenoise = useStudioStore((s) => s.setAIDenoise);
  const updateClip = useStudioStore((s) => s.updateClip);
  const toggleClipSwitch = useStudioStore((s) => s.toggleClipSwitch);
  const togglePropertyStopwatch = useStudioStore((s) => s.togglePropertyStopwatch);

  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;

  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>({
    transform: true,
    color: true,
    ai: true,
    advanced: false,
  });

  const [scale, setScale] = useState<number>(nodeParams.transform.scale[0]);
  const [posX, setPosX] = useState<number>(nodeParams.transform.position[0]);
  const [posY, setPosY] = useState<number>(nodeParams.transform.position[1]);
  const [exposure, setExposure] = useState<number>(nodeParams.exposure);
  const [contrast, setContrast] = useState<number>(nodeParams.contrast);
  const [saturation, setSaturation] = useState<number>(nodeParams.saturation);
  const [blur, setBlur] = useState<number>(nodeParams.blur);

  const rafIdRef = useRef<number | null>(null);
  const pendingRef = useRef<PendingPatch>({});

  useEffect(() => {
    const fps = composition.fps || 30;
    const clipScale = selectedClip
      ? TimeDatabaseEngine.evaluateKeyframes(
          selectedClip.keyframes?.scale,
          currentFrame,
          selectedClip.transform.scale[0],
          fps
        )
      : nodeParams.transform.scale[0];
    const clipPosX = selectedClip
      ? TimeDatabaseEngine.evaluateKeyframes(
          selectedClip.keyframes?.['position.x'],
          currentFrame,
          selectedClip.transform.position[0],
          fps
        )
      : nodeParams.transform.position[0];
    const clipPosY = selectedClip
      ? TimeDatabaseEngine.evaluateKeyframes(
          selectedClip.keyframes?.['position.y'],
          currentFrame,
          selectedClip.transform.position[1],
          fps
        )
      : nodeParams.transform.position[1];

    setScale(clipScale);
    setPosX(clipPosX);
    setPosY(clipPosY);
    setExposure(nodeParams.exposure);
    setContrast(nodeParams.contrast);
    setSaturation(nodeParams.saturation);
    setBlur(nodeParams.blur);
  }, [
    selectedClip,
    currentFrame,
    composition.fps,
    nodeParams.transform.scale,
    nodeParams.transform.position,
    nodeParams.exposure,
    nodeParams.contrast,
    nodeParams.saturation,
    nodeParams.blur,
  ]);

  const flushPendingToStore = useCallback(() => {
    rafIdRef.current = null;
    const patch = pendingRef.current;
    pendingRef.current = {};

    const state = useStudioStore.getState();
    const frameNow = Math.round(usePlayheadStore.getState().currentFrame);
    const activeClip = state.clips.find((c) => c.id === state.selectedClipId) ?? null;
    const currentTransform = activeClip?.transform ?? state.nodeParams.transform;

    if (patch.scale !== undefined || patch.posX !== undefined || patch.posY !== undefined) {
      const nextScale = patch.scale ?? currentTransform.scale[0];
      const nextX = patch.posX ?? currentTransform.position[0];
      const nextY = patch.posY ?? currentTransform.position[1];
      state.setTransform({
        scale: [nextScale, nextScale, 1],
        position: [nextX, nextY, currentTransform.position[2]],
      });

      if (activeClip) {
        state.updateClipTransform(activeClip.id, {
          scale: [nextScale, nextScale, 1],
          position: [nextX, nextY, activeClip.transform.position[2]],
        });

        const autoKeyframeIfArmed = (propKey: 'scale' | 'position.x' | 'position.y', val: number) => {
          const list = activeClip.keyframes?.[propKey];
          if (!list || list.length === 0) return;
          const existingAtFrame = list.find((k) => k.frame === frameNow);
          state.upsertKeyframe(activeClip.id, propKey, {
            id: existingAtFrame?.id ?? `kf-${propKey}-${frameNow}-${Date.now()}`,
            frame: frameNow,
            value: val,
            easing: existingAtFrame?.easing ?? 'bezier',
          });
        };

        if (patch.scale !== undefined) autoKeyframeIfArmed('scale', nextScale);
        if (patch.posX !== undefined) autoKeyframeIfArmed('position.x', nextX);
        if (patch.posY !== undefined) autoKeyframeIfArmed('position.y', nextY);
      }
    }

    const colorPatch: Record<string, number> = {};
    if (patch.exposure !== undefined) colorPatch.exposure = patch.exposure;
    if (patch.contrast !== undefined) colorPatch.contrast = patch.contrast;
    if (patch.saturation !== undefined) colorPatch.saturation = patch.saturation;
    if (patch.blur !== undefined) colorPatch.blur = patch.blur;
    if (Object.keys(colorPatch).length > 0) {
      state.setNodeParams(colorPatch);
    }
  }, []);

  const schedulePatch = useCallback(
    (partial: PendingPatch) => {
      pendingRef.current = { ...pendingRef.current, ...partial };
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(flushPendingToStore);
      }
    },
    [flushPendingToStore]
  );

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const toggleSection = (id: SectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const cancelPendingPatch = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    pendingRef.current = {};
  };

  const handleResetAll = () => {
    cancelPendingPatch();
    resetNodeParams();
    if (selectedClip && selectedClip.type !== 'audio') {
      setClipBlendMode(selectedClip.id, 'source-over');
    }
  };

  const handleResetTransform = () => {
    cancelPendingPatch();
    const current = useStudioStore.getState().nodeParams.transform;
    useStudioStore.getState().setTransform({
      scale: [DEFAULT_SCALE, DEFAULT_SCALE, 1],
      position: [DEFAULT_POS, DEFAULT_POS, current.position[2]],
    });
    if (selectedClip && selectedClip.type !== 'audio') {
      setClipBlendMode(selectedClip.id, 'source-over');
    }
  };

  const handleResetColor = () => {
    cancelPendingPatch();
    useStudioStore.getState().setNodeParams({
      exposure: DEFAULT_EXPOSURE,
      contrast: DEFAULT_CONTRAST,
      saturation: DEFAULT_SATURATION,
      blur: DEFAULT_BLUR,
    });
  };

  const handleResetAI = () => {
    useStudioStore.getState().setAIParams({ aiSuperResolution: false, aiDenoise: false });
  };

  const updateTextConfig = (partial: Partial<TextAnimatorConfig>) => {
    if (!selectedClip) return;
    const base: TextAnimatorConfig = selectedClip.textConfig ?? {
      content: selectedClip.name.replace(/\.[^.]+$/, '').toUpperCase(),
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 52,
      fontWeight: 700,
      color: '#ffffff',
      tracking: 2,
      leading: 1.15,
      extrude3D: false,
      rangeStartPct: 0,
      rangeEndPct: 100,
      rangeOffsetPct: 0,
      offsetY: 0,
    };
    updateClip(selectedClip.id, { textConfig: { ...base, ...partial } });
  };

  const handleAddDiamondMask = () => {
    if (!selectedClip) return;
    const mask: ClipMask = {
      id: `mask-${Date.now()}`,
      name: `Mask ${(selectedClip.masks?.length ?? 0) + 1}`,
      mode: 'add',
      points: [
        { x: 0.5, y: 0.12 },
        { x: 0.88, y: 0.5 },
        { x: 0.5, y: 0.88 },
        { x: 0.12, y: 0.5 },
      ],
      feather: 0,
      opacity: 1,
      expansion: 0,
    };
    updateClip(selectedClip.id, { masks: [...(selectedClip.masks ?? []), mask] });
  };

  const handleExportCnix = async () => {
    const json = AepProjectImporter.serializeCnix(composition, clips, nodeParams);
    if (window.electronAPI?.saveCnixProject) {
      await window.electronAPI.saveCnixProject(
        json,
        `${composition.name.replace(/\s+/g, '_')}.cnix`
      );
    }
  };

  const exposureDisplay = `${exposure >= 0 ? '+' : ''}${exposure.toFixed(2)} EV`;
  const aiEnabled = nodeParams.aiSuperResolution || nodeParams.aiDenoise;
  const textCfg = selectedClip?.textConfig;

  return (
    <aside className="h-full w-full bg-[#121922] border-l border-[#1f2937] flex flex-col select-none overflow-hidden">
      {/* Header + Tabs */}
      <div className="h-11 px-3 border-b border-[#1f2937] bg-[#0f151d] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          {(
            [
              { id: 'properties', label: 'Props' },
              { id: 'text', label: 'Text 3D' },
              { id: 'masks', label: 'Masks' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`py-1 px-2 rounded text-xs font-semibold uppercase tracking-wide transition-colors ${
                activeTab === t.id
                  ? 'bg-sky-500/20 text-cyan-300 border border-sky-500/40'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleResetAll}
          title="Reset every Transform, Color and Blur setting to its default"
          className="shrink-0 py-1 px-2.5 rounded bg-[#182230] hover:bg-[#223042] text-xs font-medium text-gray-300 border border-[#2b394d] transition-colors"
        >
          ↺ Reset
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeTab === 'properties' && (
          <>
            <AccordionCard
              title="Transform"
              hint="Resize and reposition the picture inside the frame"
              accentClass="text-sky-300"
              open={openSections.transform}
              onToggle={() => toggleSection('transform')}
              onReset={handleResetTransform}
              resetLabel="Reset Size and Position"
            >
              <SliderRow
                label="Size (%)"
                tooltip="Makes the picture bigger or smaller. 100% is the original size."
                display={`${(scale * 100).toFixed(0)}%`}
                min={0.25}
                max={2.5}
                step={0.01}
                value={scale}
                defaultValue={DEFAULT_SCALE}
                accentClass="accent-sky-400"
                hasKeyframes={Boolean(selectedClip?.keyframes?.scale?.length)}
                onToggleStopwatch={
                  selectedClip
                    ? () => togglePropertyStopwatch(selectedClip.id, 'scale', currentFrame, selectedClip.transform.scale[0])
                    : undefined
                }
                onChange={(v) => {
                  setScale(v);
                  schedulePatch({ scale: v });
                }}
                onReset={() => {
                  setScale(DEFAULT_SCALE);
                  schedulePatch({ scale: DEFAULT_SCALE });
                }}
              />
              <SliderRow
                label="Move Horizontal"
                tooltip="Slides the picture left (negative) or right (positive)."
                display={`${posX.toFixed(0)} px`}
                min={-320}
                max={320}
                step={1}
                value={posX}
                defaultValue={DEFAULT_POS}
                accentClass="accent-sky-400"
                hasKeyframes={Boolean(selectedClip?.keyframes?.['position.x']?.length)}
                onToggleStopwatch={
                  selectedClip
                    ? () => togglePropertyStopwatch(selectedClip.id, 'position.x', currentFrame, selectedClip.transform.position[0])
                    : undefined
                }
                onChange={(v) => {
                  setPosX(v);
                  schedulePatch({ posX: v });
                }}
                onReset={() => {
                  setPosX(DEFAULT_POS);
                  schedulePatch({ posX: DEFAULT_POS });
                }}
              />
              <SliderRow
                label="Move Vertical"
                tooltip="Slides the picture up (negative) or down (positive)."
                display={`${posY.toFixed(0)} px`}
                min={-180}
                max={180}
                step={1}
                value={posY}
                defaultValue={DEFAULT_POS}
                accentClass="accent-sky-400"
                hasKeyframes={Boolean(selectedClip?.keyframes?.['position.y']?.length)}
                onToggleStopwatch={
                  selectedClip
                    ? () => togglePropertyStopwatch(selectedClip.id, 'position.y', currentFrame, selectedClip.transform.position[1])
                    : undefined
                }
                onChange={(v) => {
                  setPosY(v);
                  schedulePatch({ posY: v });
                }}
                onReset={() => {
                  setPosY(DEFAULT_POS);
                  schedulePatch({ posY: DEFAULT_POS });
                }}
              />
              {selectedClip && selectedClip.type !== 'audio' && (
                <div className="pt-2 border-t border-[#1f2937] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspector-blend-mode"
                      className="text-xs font-medium text-gray-300 truncate"
                      title={`Controls how "${selectedClip.name}" blends with layers underneath`}
                    >
                      Blend Mode
                    </label>
                    <span
                      className="text-xs font-mono text-cyan-300 truncate max-w-[160px]"
                      title={selectedClip.name}
                    >
                      {selectedClip.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      id="inspector-blend-mode"
                      value={selectedClip.blendMode ?? 'source-over'}
                      onChange={(e) =>
                        setClipBlendMode(selectedClip.id, e.target.value as BlendModeValue)
                      }
                      className="flex-1 bg-[#182230] border border-[#2b394d] rounded py-1.5 px-3 text-xs font-medium text-gray-200 focus:outline-none focus:border-cyan-400"
                    >
                      {BLEND_MODE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setClipBlendMode(selectedClip.id, 'source-over')}
                      disabled={(selectedClip.blendMode ?? 'source-over') === 'source-over'}
                      title="Reset Blend Mode to Normal"
                      aria-label="Reset Blend Mode"
                      className="w-8 h-8 shrink-0 flex items-center justify-center rounded border border-[#2b394d] bg-[#182230] hover:bg-[#223042] disabled:opacity-30 text-xs text-gray-300 transition-colors"
                    >
                      ↺
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-gray-400">
                      Render Order: <strong className="text-cyan-300">{selectedClip.switches?.continuouslyRasterize ? 'TME (Collapsed)' : 'MET (Raster)'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleClipSwitch(selectedClip.id, 'continuouslyRasterize')}
                      title="Continuously Rasterize / Collapse Transformations (Swaps MET <-> TME)"
                      className={`py-1 px-2.5 rounded border text-xs font-medium transition-colors ${
                        selectedClip.switches?.continuouslyRasterize
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                          : 'border-[#2b394d] bg-[#182230] text-gray-300'
                      }`}
                    >
                      ☀ Collapse
                    </button>
                  </div>
                </div>
              )}
            </AccordionCard>

            <AccordionCard
              title="Color & Lighting"
              hint="Adjust how bright, punchy and colorful the picture looks"
              accentClass="text-amber-300"
              open={openSections.color}
              onToggle={() => toggleSection('color')}
              onReset={handleResetColor}
              resetLabel="Reset Color and Lighting"
            >
              <SliderRow
                label="Brightness (Exposure)"
                tooltip="Makes the whole picture lighter or darker."
                display={exposureDisplay}
                min={-3}
                max={3}
                step={0.05}
                value={exposure}
                defaultValue={DEFAULT_EXPOSURE}
                accentClass="accent-amber-400"
                onChange={(v) => {
                  setExposure(v);
                  schedulePatch({ exposure: v });
                }}
                onReset={() => {
                  setExposure(DEFAULT_EXPOSURE);
                  schedulePatch({ exposure: DEFAULT_EXPOSURE });
                }}
              />
              <SliderRow
                label="Contrast"
                tooltip="Widens or narrows the gap between darks and lights."
                display={`${(contrast * 100).toFixed(0)}%`}
                min={0.2}
                max={2.5}
                step={0.02}
                value={contrast}
                defaultValue={DEFAULT_CONTRAST}
                accentClass="accent-amber-400"
                onChange={(v) => {
                  setContrast(v);
                  schedulePatch({ contrast: v });
                }}
                onReset={() => {
                  setContrast(DEFAULT_CONTRAST);
                  schedulePatch({ contrast: DEFAULT_CONTRAST });
                }}
              />
              <SliderRow
                label="Color Vibrance (Saturation)"
                tooltip="Controls how rich the colors are."
                display={`${(saturation * 100).toFixed(0)}%`}
                min={0}
                max={2.5}
                step={0.02}
                value={saturation}
                defaultValue={DEFAULT_SATURATION}
                accentClass="accent-amber-400"
                onChange={(v) => {
                  setSaturation(v);
                  schedulePatch({ saturation: v });
                }}
                onReset={() => {
                  setSaturation(DEFAULT_SATURATION);
                  schedulePatch({ saturation: DEFAULT_SATURATION });
                }}
              />
              <SliderRow
                label="Softness (Blur)"
                tooltip="Softens the picture."
                display={`${blur.toFixed(1)} px`}
                min={0}
                max={12}
                step={0.2}
                value={blur}
                defaultValue={DEFAULT_BLUR}
                accentClass="accent-purple-400"
                onChange={(v) => {
                  setBlur(v);
                  schedulePatch({ blur: v });
                }}
                onReset={() => {
                  setBlur(DEFAULT_BLUR);
                  schedulePatch({ blur: DEFAULT_BLUR });
                }}
              />
            </AccordionCard>

            <AccordionCard
              title="AI Enhancements"
              hint="One-click neural tools that improve picture quality"
              accentClass="text-emerald-300"
              open={openSections.ai}
              onToggle={() => toggleSection('ai')}
              onReset={handleResetAI}
              resetLabel="Turn Off All AI Enhancements"
            >
              <ToggleCard
                label="2x Super-Resolution"
                description="Doubles video sharpness and resolution using PyTorch AI"
                checked={nodeParams.aiSuperResolution}
                onChange={setAISuperResolution}
              />
              <ToggleCard
                label="Noise Clean (Denoise)"
                description="Removes low-light grain and camera sensor noise"
                checked={nodeParams.aiDenoise}
                onChange={setAIDenoise}
              />
              {aiEnabled && telemetry.aiOffline && (
                <p className="text-xs text-amber-300 leading-snug rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2">
                  The AI engine isn&apos;t running right now, so these enhancements are skipped until it comes back online.
                </p>
              )}
            </AccordionCard>

            <AccordionCard
              title="Advanced"
              hint="Technical render diagnostics for troubleshooting"
              accentClass="text-gray-300"
              open={openSections.advanced}
              onToggle={() => toggleSection('advanced')}
            >
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-xs">
                <dt className="font-medium text-gray-300">Render engine</dt>
                <dd className="font-mono text-cyan-300 text-right">{telemetry.backend}</dd>
                <dt className="font-medium text-gray-300">Frame time</dt>
                <dd className="font-mono text-cyan-300 text-right">{telemetry.latencyMs.toFixed(1)} ms</dd>
                <dt className="font-medium text-gray-300">Output size</dt>
                <dd className="font-mono text-cyan-300 text-right">
                  {telemetry.width}×{telemetry.height}
                </dd>
                <dt className="font-medium text-gray-300">Frame cache</dt>
                <dd className="font-mono text-cyan-300 text-right">
                  {telemetry.cacheHit ? 'Reused' : 'Rendered'} ({telemetry.cacheSize ?? 0}/60)
                </dd>
              </dl>
            </AccordionCard>
          </>
        )}

        {activeTab === 'text' && (
          <div className="space-y-3 bg-[#0e141c] border border-[#1f2937] rounded-md p-3">
            <div className="text-sm font-semibold uppercase tracking-wide text-purple-300">
              Text & 3D Animator
            </div>
            {selectedClip?.type !== 'text' ? (
              <p className="text-xs text-gray-400">
                Select a Text layer on V3 (or create one from Layer → New Text Layer) to edit 3D extrusion &amp; Range Selectors.
              </p>
            ) : (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-gray-300">Title Content</span>
                  <input
                    type="text"
                    value={textCfg?.content ?? 'COSMIC NIX PHOENIX'}
                    onChange={(e) => updateTextConfig({ content: e.target.value })}
                    className="w-full bg-[#182230] border border-[#2b394d] rounded px-3 py-1.5 text-xs text-gray-100 focus:outline-none focus:border-cyan-400"
                  />
                </label>
                <SliderRow
                  label="Font Size"
                  tooltip="Controls character height in pixels"
                  display={`${textCfg?.fontSize ?? 54} px`}
                  min={18}
                  max={120}
                  step={1}
                  value={textCfg?.fontSize ?? 54}
                  defaultValue={54}
                  accentClass="accent-purple-400"
                  onChange={(v) => updateTextConfig({ fontSize: v })}
                  onReset={() => updateTextConfig({ fontSize: 54 })}
                />
                <SliderRow
                  label="Tracking"
                  tooltip="Letter spacing between glyphs"
                  display={`${textCfg?.tracking ?? 4} px`}
                  min={-6}
                  max={30}
                  step={0.5}
                  value={textCfg?.tracking ?? 4}
                  defaultValue={4}
                  accentClass="accent-purple-400"
                  onChange={(v) => updateTextConfig({ tracking: v })}
                  onReset={() => updateTextConfig({ tracking: 4 })}
                />
                <SliderRow
                  label="Range Selector Offset Y"
                  tooltip="Vertical per-character bounce inside active Range Start/End"
                  display={`${textCfg?.offsetY ?? 0} px`}
                  min={-80}
                  max={80}
                  step={1}
                  value={textCfg?.offsetY ?? 0}
                  defaultValue={0}
                  accentClass="accent-cyan-400"
                  onChange={(v) => updateTextConfig({ offsetY: v })}
                  onReset={() => updateTextConfig({ offsetY: 0 })}
                />
                <SliderRow
                  label="Range End (%)"
                  tooltip="Upper bound of Range Selector glyph coverage"
                  display={`${textCfg?.rangeEndPct ?? 100}%`}
                  min={0}
                  max={100}
                  step={1}
                  value={textCfg?.rangeEndPct ?? 100}
                  defaultValue={100}
                  accentClass="accent-cyan-400"
                  onChange={(v) => updateTextConfig({ rangeEndPct: v })}
                  onReset={() => updateTextConfig({ rangeEndPct: 100 })}
                />
                <ToggleCard
                  label="3D Extruded Bevel Stack"
                  description="Renders multi-plane extruded depth behind every glyph"
                  checked={Boolean(textCfg?.extrude3D || selectedClip.switches?.is3D)}
                  onChange={(checked) => updateTextConfig({ extrude3D: checked })}
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'masks' && (
          <div className="space-y-3 bg-[#0e141c] border border-[#1f2937] rounded-md p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold uppercase tracking-wide text-cyan-300">
                Masks &amp; Save .cnix
              </span>
              {selectedClip && selectedClip.type !== 'audio' && (
                <button
                  type="button"
                  onClick={handleAddDiamondMask}
                  className="py-1 px-2.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-cyan-300 border border-sky-500/40 text-xs font-medium"
                >
                  + Diamond Mask
                </button>
              )}
            </div>

            {selectedClip?.masks && selectedClip.masks.length > 0 ? (
              <div className="space-y-2">
                {selectedClip.masks.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded border border-[#2b394d] bg-[#131d2a] flex items-center justify-between text-xs"
                  >
                    <span className="text-gray-200 font-medium">{m.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateClip(selectedClip.id, {
                          masks: (selectedClip.masks ?? []).filter((x) => x.id !== m.id),
                        })
                      }
                      className="py-1 px-2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-400">
                No masks on this layer. Click &ldquo;+ Diamond Mask&rdquo; to test MSK vector clipping (or toggle Track Matte in the Timeline).
              </p>
            )}

            <div className="pt-3 border-t border-[#1f2937]">
              <button
                type="button"
                onClick={() => void handleExportCnix()}
                className="w-full py-2 px-3 rounded bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-500/40 text-xs font-medium transition-colors"
              >
                Save Signature-Free Project (.cnix v5)
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

export default InspectorPanel;
