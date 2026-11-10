import React, { useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { useStudioStore } from '@/store/useStudioStore.ts';

/* ── Reorderable Properties, Modifiers & Behaviors Inspector ─────────────
   Strictly adheres to React Hook Rules (Zero React Error #300):
   - <ModifierOrderBar />, <PropertiesUI />, <EffectsModifiersUI />, and
     <BehaviorsUI /> are standalone top-level React.memo components.
   ────────────────────────────────────────────────────────────────────────── */

const PropSection: React.FC<{ title: string; children: React.ReactNode }> = React.memo(({ title, children }) => (
  <div className="mb-3.5">
    <div className="text-indigo-300 text-[9px] mb-2 font-bold border-b border-indigo-500/20 pb-1 uppercase tracking-wider font-mono">
      {title}
    </div>
    <div className="space-y-2.5 pl-1">{children}</div>
  </div>
));
PropSection.displayName = 'PropSection';

const PropSlider: React.FC<{
  label: string;
  min: number;
  max: number;
  step?: number;
  val: number;
  layerType: string;
  propKey: string;
  unit?: string;
}> = React.memo(({ label, min, max, step = 1, val, layerType, propKey, unit = '' }) => {
  const { updateProp } = useLayerPropertyStore();
  return (
    <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <div className="flex items-center gap-2 flex-1 justify-end">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={val}
          onChange={(e) => updateProp(layerType, propKey, Number(e.target.value))}
          className="w-full max-w-[115px]"
        />
        <span className="font-mono text-indigo-300 w-11 text-right text-[9px]">
          {val}
          {unit}
        </span>
      </div>
    </div>
  );
});
PropSlider.displayName = 'PropSlider';

const PropColor: React.FC<{
  label: string;
  val: string;
  layerType: string;
  propKey: string;
}> = React.memo(({ label, val, layerType, propKey }) => {
  const { updateProp } = useLayerPropertyStore();
  return (
    <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[9px] text-slate-400">{val}</span>
        <input
          type="color"
          value={val}
          onChange={(e) => updateProp(layerType, propKey, e.target.value)}
          className="w-6 h-6 rounded bg-transparent border border-phoenix-border cursor-pointer outline-none p-0"
        />
      </div>
    </div>
  );
});
PropColor.displayName = 'PropColor';

const PropSelect: React.FC<{
  label: string;
  val: string;
  layerType: string;
  propKey: string;
  options: string[];
}> = React.memo(({ label, val, layerType, propKey, options }) => {
  const { updateProp } = useLayerPropertyStore();
  return (
    <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <select
        value={val}
        onChange={(e) => updateProp(layerType, propKey, e.target.value)}
        className="bg-black/60 border border-indigo-500/30 text-white text-[9px] rounded px-1.5 py-1 outline-none w-32 cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
});
PropSelect.displayName = 'PropSelect';

/* ── Inline Reorderable Render Order Pipeline Bar (MET vs. TME) ─────── */
export const ModifierOrderBar: React.FC = React.memo(() => {
  const {
    layers,
    selectedLayerId,
    modifierPipelines,
    toggleContinuouslyRasterize,
    reorderLayerModifiers,
  } = useStudioStore();

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];
  const stages = modifierPipelines[selectedLayer?.id || 3] || ['Source', 'Masks', 'Effects', 'Transform'];

  return (
    <div className="px-3 py-2 bg-[#0b0e15] border-b border-phoenix-border space-y-1.5">
      <div className="flex items-center justify-between text-[9px] font-mono">
        <span className="text-slate-400 uppercase tracking-wider">
          Per-Layer Render Order ({selectedLayer?.continuouslyRasterizeTME ? 'Vector TME' : 'Raster MET'})
        </span>
        <button
          onClick={() => toggleContinuouslyRasterize(selectedLayer.id)}
          className={`px-2 py-0.5 rounded border font-bold transition-all cursor-pointer flex items-center gap-1 ${
            selectedLayer?.continuouslyRasterizeTME
              ? 'bg-amber-500/20 border-amber-400/60 text-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.3)]'
              : 'bg-black/40 border-phoenix-border text-phoenix-muted hover:text-white'
          }`}
          title="Toggle Continuously Rasterize / Collapse Transformations (Swaps Transform before Effects)"
        >
          <span>☀</span>
          <span>{selectedLayer?.continuouslyRasterizeTME ? 'TME Active' : 'Enable TME'}</span>
        </button>
      </div>

      {/* Interactive Reorderable Stage Pills */}
      <div className="flex flex-wrap items-center gap-1">
        {stages.map((stage, idx) => (
          <React.Fragment key={stage}>
            <div className="flex items-center bg-[#151924] border border-indigo-500/30 rounded px-1.5 py-0.5 text-[9px] font-mono text-indigo-200 group">
              <span className="text-indigo-400 mr-1">{idx + 1}.</span>
              <span>{stage}</span>
              {idx > 1 && (
                <button
                  onClick={() => reorderLayerModifiers(selectedLayer.id, idx, idx - 1)}
                  className="ml-1 text-slate-400 hover:text-sky-300 cursor-pointer"
                  title="Move stage earlier in pipeline"
                >
                  ◀
                </button>
              )}
              {idx > 0 && idx < stages.length - 1 && (
                <button
                  onClick={() => reorderLayerModifiers(selectedLayer.id, idx, idx + 1)}
                  className="ml-0.5 text-slate-400 hover:text-sky-300 cursor-pointer"
                  title="Move stage later in pipeline"
                >
                  ▶
                </button>
              )}
            </div>
            {idx < stages.length - 1 && <span className="text-[9px] text-slate-500">➔</span>}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
});
ModifierOrderBar.displayName = 'ModifierOrderBar';

/* ── Standalone Properties Tab Component ────────────────────────────── */
export const PropertiesUI: React.FC = React.memo(() => {
  const { layers, selectedLayerId, csvRows, selectedCsvRowIndex, selectCsvRow } = useStudioStore();
  const { layerProperties, updateProp } = useLayerPropertyStore();

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];
  const type = selectedLayer?.type || 'text';
  const stateKey = type === 'null' ? 'nullObj' : type;
  const props = layerProperties[stateKey as keyof typeof layerProperties];

  if (!props) {
    return <div className="text-center py-6 text-phoenix-muted text-xs">No properties mapped for this layer.</div>;
  }

  return (
    <div className="space-y-2 mt-1 pb-6">
      {type === 'text' && (
        <>
          <PropSection title="Source & CSV Data Binding">
            <input
              type="text"
              value={(props as typeof layerProperties.text).textContent}
              onChange={(e) => updateProp('text', 'textContent', e.target.value)}
              className="w-full bg-black/50 border border-indigo-500/30 rounded px-2.5 py-1.5 text-white text-[11px] font-semibold outline-none focus:border-indigo-400 mb-1.5"
            />
            <div className="flex items-center justify-between bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1 mb-2 text-[9px] font-mono">
              <span className="text-amber-300">🔗 CSV Column:</span>
              <div className="flex gap-1">
                {csvRows.map((r, i) => (
                  <button
                    key={r.id}
                    onClick={() => selectCsvRow(i)}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      selectedCsvRowIndex === i
                        ? 'bg-amber-400 text-black font-bold'
                        : 'bg-black/40 text-amber-200 hover:bg-black/60'
                    }`}
                  >
                    {r.lang}
                  </button>
                ))}
              </div>
            </div>
            <PropSelect
              label="Font Family"
              val={(props as typeof layerProperties.text).fontFamily}
              layerType="text"
              propKey="fontFamily"
              options={['Cinzel', 'Inter', 'Roboto', 'JetBrains Mono']}
            />
            <PropSelect
              label="Blend Mode"
              val={(props as typeof layerProperties.text).blendMode}
              layerType="text"
              propKey="blendMode"
              options={['Normal', 'Multiply', 'Screen', 'Overlay', 'Add']}
            />
          </PropSection>

          <PropSection title="Typography">
            <PropSlider label="Font Size" min={10} max={300} val={(props as typeof layerProperties.text).fontSize} layerType="text" propKey="fontSize" unit="px" />
            <PropSlider label="Tracking" min={-100} max={500} val={(props as typeof layerProperties.text).tracking} layerType="text" propKey="tracking" />
            <PropSlider label="Leading" min={0} max={200} val={(props as typeof layerProperties.text).leading} layerType="text" propKey="leading" />
            <PropSlider label="Baseline Shift" min={-100} max={100} val={(props as typeof layerProperties.text).baselineShift} layerType="text" propKey="baselineShift" />
          </PropSection>

          <PropSection title="Appearance">
            <PropColor label="Fill Color" val={(props as typeof layerProperties.text).fillColor} layerType="text" propKey="fillColor" />
            <PropColor label="Stroke Color" val={(props as typeof layerProperties.text).strokeColor} layerType="text" propKey="strokeColor" />
            <PropSlider label="Stroke Width" min={0} max={20} val={(props as typeof layerProperties.text).strokeWidth} layerType="text" propKey="strokeWidth" unit="px" />
            <PropSlider label="Opacity" min={0} max={100} val={(props as typeof layerProperties.text).opacity} layerType="text" propKey="opacity" unit="%" />
          </PropSection>

          <PropSection title="Transform & 3D Extrusion">
            <PropSlider label="Position X" min={-1000} max={1000} val={(props as typeof layerProperties.text).positionX} layerType="text" propKey="positionX" />
            <PropSlider label="Position Y" min={-1000} max={1000} val={(props as typeof layerProperties.text).positionY} layerType="text" propKey="positionY" />
            <PropSlider label="Scale" min={0} max={300} val={(props as typeof layerProperties.text).scale} layerType="text" propKey="scale" unit="%" />
            <PropSlider label="Rotation" min={-360} max={360} val={(props as typeof layerProperties.text).rotation} layerType="text" propKey="rotation" unit="°" />
            <PropSlider label="Skew" min={-90} max={90} val={(props as typeof layerProperties.text).skew} layerType="text" propKey="skew" unit="°" />
            <PropSlider label="Extrude Depth" min={0} max={200} val={(props as typeof layerProperties.text).extrudeDepth} layerType="text" propKey="extrudeDepth" />
            <PropSelect
              label="3D Animator"
              val={(props as typeof layerProperties.text).animator3D}
              layerType="text"
              propKey="animator3D"
              options={['None', 'Z-Space Fly-In', '3D Kinetic Wave', 'Flip & Spin 3D', 'Matrix Depth Drop']}
            />
          </PropSection>
        </>
      )}

      {type === 'camera' && (
        <>
          <PropSection title="Lens">
            <PropSlider label="Focal Length" min={15} max={200} val={(props as typeof layerProperties.camera).focalLength} layerType="camera" propKey="focalLength" unit="mm" />
            <PropSlider label="Zoom" min={100} max={5000} val={(props as typeof layerProperties.camera).zoom} layerType="camera" propKey="zoom" />
            <PropSlider
              label="Angle of View"
              min={1}
              max={179}
              val={Math.round(2 * Math.atan(36 / (2 * (props as typeof layerProperties.camera).focalLength)) * (180 / Math.PI))}
              layerType="camera"
              propKey="zoom"
              unit="°"
            />
          </PropSection>
          <PropSection title="Depth of Field">
            <PropSelect
              label="Iris Shape"
              val={(props as typeof layerProperties.camera).irisShape}
              layerType="camera"
              propKey="irisShape"
              options={['Circular', 'Fast Rectangle', 'Triangle', 'Hexagon']}
            />
            <PropSlider label="Aperture" min={1.0} max={22.0} step={0.1} val={(props as typeof layerProperties.camera).aperture} layerType="camera" propKey="aperture" unit="f" />
            <PropSlider label="Blur Level" min={0} max={200} val={(props as typeof layerProperties.camera).blurLevel} layerType="camera" propKey="blurLevel" unit="%" />
            <PropSlider label="Focus Distance" min={0} max={10000} val={(props as typeof layerProperties.camera).focusDistance} layerType="camera" propKey="focusDistance" />
          </PropSection>
          <PropSection title="Transform">
            <PropSlider label="POI X" min={-2000} max={2000} val={(props as typeof layerProperties.camera).pointOfInterestX} layerType="camera" propKey="pointOfInterestX" />
            <PropSlider label="POI Y" min={-2000} max={2000} val={(props as typeof layerProperties.camera).pointOfInterestY} layerType="camera" propKey="pointOfInterestY" />
            <PropSlider label="POI Z" min={-5000} max={5000} val={(props as typeof layerProperties.camera).pointOfInterestZ} layerType="camera" propKey="pointOfInterestZ" />
          </PropSection>
        </>
      )}

      {type === 'shape' && (
        <>
          <PropSection title="Parametric Geometry">
            <PropSelect
              label="Shape Type"
              val={(props as typeof layerProperties.shape).shapeType}
              layerType="shape"
              propKey="shapeType"
              options={['Rectangle', 'Ellipse', 'Star', 'Polygon']}
            />
            <PropSlider label="Width" min={0} max={1000} val={(props as typeof layerProperties.shape).width} layerType="shape" propKey="width" unit="px" />
            <PropSlider label="Height" min={0} max={1000} val={(props as typeof layerProperties.shape).height} layerType="shape" propKey="height" unit="px" />
            <PropSlider label="Size / Radius" min={0} max={500} val={(props as typeof layerProperties.shape).size} layerType="shape" propKey="size" />
            <PropSlider label="Points" min={3} max={20} val={(props as typeof layerProperties.shape).points} layerType="shape" propKey="points" />
            <PropSlider label="Inner Radius" min={0} max={250} val={(props as typeof layerProperties.shape).innerRadius} layerType="shape" propKey="innerRadius" />
            <PropSlider label="Roundness" min={0} max={100} val={(props as typeof layerProperties.shape).roundness} layerType="shape" propKey="roundness" unit="%" />
          </PropSection>
          <PropSection title="Appearance">
            <PropColor label="Fill Color" val={(props as typeof layerProperties.shape).fillColor} layerType="shape" propKey="fillColor" />
            <PropColor label="Stroke Color" val={(props as typeof layerProperties.shape).strokeColor} layerType="shape" propKey="strokeColor" />
            <PropSlider label="Stroke Width" min={0} max={50} val={(props as typeof layerProperties.shape).strokeWidth} layerType="shape" propKey="strokeWidth" unit="px" />
          </PropSection>
          <PropSection title="Transform">
            <PropSlider label="Position X" min={-1000} max={1000} val={(props as typeof layerProperties.shape).positionX} layerType="shape" propKey="positionX" />
            <PropSlider label="Position Y" min={-1000} max={1000} val={(props as typeof layerProperties.shape).positionY} layerType="shape" propKey="positionY" />
            <PropSlider label="Scale" min={0} max={300} val={(props as typeof layerProperties.shape).scale} layerType="shape" propKey="scale" unit="%" />
            <PropSlider label="Rotation" min={-360} max={360} val={(props as typeof layerProperties.shape).rotation} layerType="shape" propKey="rotation" unit="°" />
            <PropSlider label="Opacity" min={0} max={100} val={(props as typeof layerProperties.shape).opacity} layerType="shape" propKey="opacity" unit="%" />
          </PropSection>
        </>
      )}

      {type === 'light' && (
        <PropSection title="Light Settings">
          <PropSelect
            label="Light Type"
            val={(props as typeof layerProperties.light).lightType}
            layerType="light"
            propKey="lightType"
            options={['Point', 'Spot', 'Ambient', 'Parallel']}
          />
          <PropColor label="Color" val={(props as typeof layerProperties.light).color} layerType="light" propKey="color" />
          <PropSlider label="Intensity" min={0} max={500} val={(props as typeof layerProperties.light).intensity} layerType="light" propKey="intensity" unit="%" />
          <PropSlider label="Cone Angle" min={0} max={180} val={(props as typeof layerProperties.light).coneAngle} layerType="light" propKey="coneAngle" unit="°" />
          <PropSelect
            label="Falloff"
            val={(props as typeof layerProperties.light).falloff}
            layerType="light"
            propKey="falloff"
            options={['None', 'Smooth', 'Inverse Square']}
          />
        </PropSection>
      )}

      {type === 'adjustment' && (
        <>
          <PropSection title="Color Grading (Lumetri)">
            <PropSlider label="Exposure" min={-5} max={5} step={0.1} val={(props as typeof layerProperties.adjustment).exposure} layerType="adjustment" propKey="exposure" />
            <PropSlider label="Contrast" min={-100} max={100} val={(props as typeof layerProperties.adjustment).contrast} layerType="adjustment" propKey="contrast" />
            <PropSlider label="Saturation" min={0} max={200} val={(props as typeof layerProperties.adjustment).saturation} layerType="adjustment" propKey="saturation" unit="%" />
            <PropColor label="Tint Color" val={(props as typeof layerProperties.adjustment).tintColor} layerType="adjustment" propKey="tintColor" />
          </PropSection>
          <PropSection title="Filters">
            <PropSlider label="Gaussian Blur" min={0} max={100} val={(props as typeof layerProperties.adjustment).blur} layerType="adjustment" propKey="blur" unit="px" />
          </PropSection>
        </>
      )}

      {type === 'video' && (
        <>
          <PropSection title="Playback">
            <PropSlider label="Speed" min={0} max={5} step={0.1} val={(props as typeof layerProperties.video).speed} layerType="video" propKey="speed" unit="x" />
            <PropSlider label="Time Stretch" min={10} max={500} val={(props as typeof layerProperties.video).timeScale} layerType="video" propKey="timeScale" unit="%" />
          </PropSection>
          <PropSection title="Basic Correction">
            <PropSelect
              label="LUT / Grade"
              val={(props as typeof layerProperties.video).colorGrade}
              layerType="video"
              propKey="colorGrade"
              options={['None', 'Cinematic', 'Blockbuster', 'Vintage', 'Teal & Orange']}
            />
            <PropSlider label="Brightness" min={-100} max={100} val={(props as typeof layerProperties.video).brightness} layerType="video" propKey="brightness" />
            <PropSlider label="Contrast" min={-100} max={100} val={(props as typeof layerProperties.video).contrast} layerType="video" propKey="contrast" />
          </PropSection>
        </>
      )}

      {type === 'audio' && (
        <>
          <PropSection title="Audio Levels">
            <PropSlider label="Gain" min={-48} max={15} step={0.5} val={(props as typeof layerProperties.audio).gain} layerType="audio" propKey="gain" unit="dB" />
            <PropSlider label="Pan" min={-100} max={100} val={(props as typeof layerProperties.audio).pan} layerType="audio" propKey="pan" />
          </PropSection>
          <PropSection title="Parametric EQ">
            <PropSlider label="Low (Bass)" min={-24} max={24} step={0.1} val={(props as typeof layerProperties.audio).eqLow} layerType="audio" propKey="eqLow" unit="dB" />
            <PropSlider label="Mid" min={-24} max={24} step={0.1} val={(props as typeof layerProperties.audio).eqMid} layerType="audio" propKey="eqMid" unit="dB" />
            <PropSlider label="High (Treble)" min={-24} max={24} step={0.1} val={(props as typeof layerProperties.audio).eqHigh} layerType="audio" propKey="eqHigh" unit="dB" />
          </PropSection>
        </>
      )}

      {type === 'null' && (
        <PropSection title="Transform (Master Orbit Rig)">
          <PropSlider label="Position X" min={-2000} max={2000} val={(props as typeof layerProperties.nullObj).positionX} layerType="nullObj" propKey="positionX" />
          <PropSlider label="Position Y" min={-2000} max={2000} val={(props as typeof layerProperties.nullObj).positionY} layerType="nullObj" propKey="positionY" />
          <PropSlider label="Position Z" min={-5000} max={5000} val={(props as typeof layerProperties.nullObj).positionZ} layerType="nullObj" propKey="positionZ" />
          <PropSlider label="Scale" min={0} max={500} val={(props as typeof layerProperties.nullObj).scale} layerType="nullObj" propKey="scale" unit="%" />
        </PropSection>
      )}
    </div>
  );
});
PropertiesUI.displayName = 'PropertiesUI';

/* ── Standalone Effects & Modifiers Tab Component ───────────────────── */
export const EffectsModifiersUI: React.FC = React.memo(() => {
  const { effectsList, toggleEffect, setEffectsList } = useWorkspaceStore();

  const handleAddEffect = () => {
    const nextId = `fx-${Date.now()}`;
    setEffectsList([
      ...effectsList,
      {
        id: nextId,
        name: `WebGPU Bloom Pass #${effectsList.length + 1}`,
        category: 'Stylize',
        active: true,
        intensity: 60,
      },
    ]);
  };

  return (
    <div className="space-y-2.5 pb-6">
      <div className="flex items-center justify-between text-[10px] text-phoenix-muted uppercase tracking-wider font-mono">
        <span>Applied Effects &amp; Modifiers</span>
        <span className="text-emerald-400">GPU 0.4ms</span>
      </div>
      {effectsList.map((fx, idx) => (
        <div
          key={fx.id}
          className={`border rounded-lg p-2.5 space-y-2 transition-all ${
            fx.active
              ? 'bg-indigo-950/20 border-indigo-500/35'
              : 'bg-black/25 border-phoenix-border opacity-60'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-2 text-[11px]">
              <i className="fa-solid fa-wand-magic-sparkles text-indigo-400"></i>
              <span>
                {idx + 1}. {fx.name}
              </span>
            </span>
            <input
              type="checkbox"
              checked={fx.active}
              onChange={() => toggleEffect(fx.id)}
              className="cursor-pointer accent-indigo-500"
            />
          </div>
          <div className="text-[10px] text-phoenix-muted flex justify-between items-center font-mono">
            <span>Category: {fx.category}</span>
            <span className="text-indigo-300 bg-black/40 px-1.5 py-0.5 rounded">
              Val: {fx.intensity || fx.split || fx.amount || fx.radius || fx.contrast}
            </span>
          </div>
        </div>
      ))}
      <button
        onClick={handleAddEffect}
        className="w-full py-2 bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 rounded-lg font-semibold hover:bg-indigo-600/30 transition-colors mt-2 cursor-pointer text-xs"
      >
        <i className="fa-solid fa-plus mr-1.5"></i> Add Modifier / OFX Shader
      </button>
    </div>
  );
});
EffectsModifiersUI.displayName = 'EffectsModifiersUI';

/* ── Standalone Cavalry-Style Procedural Behaviors Tab Component ───── */
export const BehaviorsUI: React.FC = React.memo(() => {
  const { behaviors, toggleBehavior, updateBehaviorParam } = useStudioStore();

  return (
    <div className="space-y-3 pb-6">
      <div className="text-[10px] text-rose-300 uppercase tracking-wider font-mono">
        Procedural Behaviors (Non-Keyframe Drivers)
      </div>
      {behaviors.map((bhv) => (
        <div
          key={bhv.id}
          className={`border rounded-lg p-2.5 space-y-2 transition-all ${
            bhv.active
              ? 'bg-rose-950/20 border-rose-500/40 shadow-sm'
              : 'bg-black/30 border-phoenix-border opacity-60'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-white text-[11px] flex items-center gap-1.5">
                <i className="fa-solid fa-wave-square text-rose-400"></i>
                <span>{bhv.name}</span>
              </div>
              <div className="text-[9px] font-mono text-phoenix-muted">Target: {bhv.targetProperty}</div>
            </div>
            <input
              type="checkbox"
              checked={bhv.active}
              onChange={() => toggleBehavior(bhv.id)}
              className="cursor-pointer accent-rose-500"
            />
          </div>

          <div className="space-y-1.5 pt-1 border-t border-white/5 text-[10px]">
            <div className="flex items-center justify-between text-phoenix-muted">
              <span>Frequency</span>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0.1}
                  max={10}
                  step={0.1}
                  value={bhv.frequency}
                  onChange={(e) => updateBehaviorParam(bhv.id, 'frequency', Number(e.target.value))}
                  className="w-24"
                />
                <span className="font-mono text-rose-300 w-10 text-right">{bhv.frequency}Hz</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-phoenix-muted">
              <span>Amplitude</span>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={1}
                  value={bhv.amplitude}
                  onChange={(e) => updateBehaviorParam(bhv.id, 'amplitude', Number(e.target.value))}
                  className="w-24"
                />
                <span className="font-mono text-rose-300 w-10 text-right">{bhv.amplitude}</span>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
});
BehaviorsUI.displayName = 'BehaviorsUI';

/* ── Standalone Motion Tracker Tab Component (After Effects 2D Tracker) ─── */
export const MotionTrackerUI: React.FC = React.memo(() => {
  const { layers, selectedLayerId } = useStudioStore();
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];

  const [trackType, setTrackType] = useState<'transform' | 'stabilize' | 'cornerPin'>('transform');
  const [trackPosition, setTrackPosition] = useState(true);
  const [trackRotation, setTrackRotation] = useState(true);
  const [trackScale, setTrackScale] = useState(false);
  const [targetLayerId, setTargetLayerId] = useState<number>(selectedLayer?.parentId || 8);
  const [isTracking, setIsTracking] = useState(false);
  const [confidence, setConfidence] = useState(98.6);

  const handleTrackForward = () => {
    setIsTracking(true);
    setTimeout(() => {
      setIsTracking(false);
      setConfidence(99.1);
    }, 800);
  };

  const handleTrackReverse = () => {
    setIsTracking(true);
    setTimeout(() => {
      setIsTracking(false);
      setConfidence(97.8);
    }, 800);
  };

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-center justify-between text-[10px] text-phoenix-muted uppercase tracking-wider font-mono">
        <span>Motion Tracker Engine</span>
        <span className="text-emerald-400 font-bold">{confidence}% Conf</span>
      </div>

      {/* Tracker HUD / Status */}
      <div className="p-2.5 rounded-lg bg-indigo-950/20 border border-indigo-500/30 space-y-2">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-bold text-white flex items-center gap-1.5">
            <i className="fa-solid fa-crosshairs text-sky-400"></i>
            Point Tracker 1
          </span>
          <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
            {isTracking ? 'TRACKING...' : 'LOCKED'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 font-mono text-[9px]">
          <div className="bg-black/50 p-1.5 rounded border border-white/5">
            <span className="text-slate-500 block">SOURCE</span>
            <span className="text-white font-medium truncate block">{selectedLayer?.name}</span>
          </div>
          <div className="bg-black/50 p-1.5 rounded border border-white/5">
            <span className="text-slate-500 block">SEARCH REGION</span>
            <span className="text-indigo-300 font-bold block">48 × 48 px</span>
          </div>
        </div>

        {/* Track Execution Buttons */}
        <div className="flex items-center gap-1 pt-1">
          <button
            type="button"
            onClick={handleTrackReverse}
            disabled={isTracking}
            className="flex-1 py-1 rounded bg-[#131722] hover:bg-[#1a2030] border border-white/10 text-[9px] font-mono text-slate-300 flex items-center justify-center gap-1 cursor-pointer"
          >
            <i className="fa-solid fa-backward-step"></i> Track Rev
          </button>
          <button
            type="button"
            onClick={handleTrackForward}
            disabled={isTracking}
            className="flex-1 py-1 rounded bg-indigo-600 hover:bg-indigo-500 border border-indigo-400 text-[9px] font-mono text-white font-bold flex items-center justify-center gap-1 cursor-pointer shadow-sm"
          >
            <i className="fa-solid fa-forward-step"></i> Track Fwd
          </button>
        </div>
      </div>

      {/* Track Type & Options */}
      <PropSection title="Track Options">
        <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
          <span className="w-24">Track Type</span>
          <select
            value={trackType}
            onChange={(e) => setTrackType(e.target.value as any)}
            className="bg-black/60 border border-indigo-500/30 text-white text-[9px] rounded px-1.5 py-1 outline-none w-32 cursor-pointer"
          >
            <option value="transform">Transform (Position/Rot)</option>
            <option value="stabilize">Stabilize Motion</option>
            <option value="cornerPin">Raw 4-Point Perspective</option>
          </select>
        </div>

        <div className="flex justify-between items-center text-phoenix-muted text-[10px] pt-1">
          <span className="w-24">Dimensions</span>
          <div className="flex gap-2.5 text-[9px]">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={trackPosition}
                onChange={(e) => setTrackPosition(e.target.checked)}
                className="accent-indigo-500"
              />
              Position
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={trackRotation}
                onChange={(e) => setTrackRotation(e.target.checked)}
                className="accent-indigo-500"
              />
              Rotation
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={trackScale}
                onChange={(e) => setTrackScale(e.target.checked)}
                className="accent-indigo-500"
              />
              Scale
            </label>
          </div>
        </div>
      </PropSection>

      {/* Target Application Section */}
      <PropSection title="Target Binding">
        <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
          <span className="w-24">Apply Target</span>
          <select
            value={targetLayerId}
            onChange={(e) => setTargetLayerId(Number(e.target.value))}
            className="bg-black/60 border border-indigo-500/30 text-white text-[9px] rounded px-1.5 py-1 outline-none w-32 cursor-pointer"
          >
            {layers.map((l) => (
              <option key={l.id} value={l.id}>
                #{l.id} {l.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            alert(`Motion tracking data baked & applied to Layer #${targetLayerId}!`);
          }}
          className="w-full mt-2 py-1.5 rounded bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-300 text-[10px] font-semibold transition-all cursor-pointer"
        >
          Apply Tracking to Target Layer
        </button>
      </PropSection>
    </div>
  );
});
MotionTrackerUI.displayName = 'MotionTrackerUI';

/* ── Main Inspector Panel Container ─────────────────────────────────── */
export const InspectorPanel: React.FC = React.memo(() => {
  const { layers, selectedLayerId } = useStudioStore();
  const [activeTab, setActiveTab] = useState<'properties' | 'effects' | 'behaviors' | 'tracker'>('properties');
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];

  return (
    <div className="inspector-panel flex flex-col h-full w-full min-w-0 select-none bg-[#0b0e15]">
      {/* Compact 28px Tab Header */}
      <div className="h-7 px-2.5 border-b border-[#1e2330] text-[10px] font-bold bg-[#080a10] flex items-center justify-between shrink-0">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('properties')}
            className={`pb-0.5 transition-colors cursor-pointer ${
              activeTab === 'properties'
                ? 'text-indigo-400 border-b border-indigo-400 font-bold'
                : 'text-phoenix-muted hover:text-white'
            }`}
          >
            Properties
          </button>
          <button
            onClick={() => setActiveTab('effects')}
            className={`pb-0.5 transition-colors cursor-pointer ${
              activeTab === 'effects'
                ? 'text-indigo-400 border-b border-indigo-400 font-bold'
                : 'text-phoenix-muted hover:text-white'
            }`}
          >
            Modifiers
          </button>
          <button
            onClick={() => setActiveTab('behaviors')}
            className={`pb-0.5 transition-colors cursor-pointer ${
              activeTab === 'behaviors'
                ? 'text-rose-400 border-b border-rose-400 font-bold'
                : 'text-phoenix-muted hover:text-white'
            }`}
          >
            Behaviors
          </button>
          <button
            onClick={() => setActiveTab('tracker')}
            className={`pb-0.5 transition-colors cursor-pointer ${
              activeTab === 'tracker'
                ? 'text-sky-400 border-b border-sky-400 font-bold'
                : 'text-phoenix-muted hover:text-white'
            }`}
          >
            Tracker
          </button>
        </div>
        <span className="text-[8px] text-indigo-300 font-mono uppercase bg-indigo-500/15 px-1.5 py-0 rounded border border-indigo-500/30">
          {selectedLayer?.type || 'none'}
        </span>
      </div>

      {/* Inline Draggable/Reorderable Render Order Pipeline Bar */}
      <ModifierOrderBar />

      {/* Scrollable Tab Content */}
      <div className="p-2.5 text-[10px] overflow-y-auto flex-1 custom-scrollbar">
        {activeTab === 'properties' && <PropertiesUI />}
        {activeTab === 'effects' && <EffectsModifiersUI />}
        {activeTab === 'behaviors' && <BehaviorsUI />}
        {activeTab === 'tracker' && <MotionTrackerUI />}
      </div>
    </div>
  );
});

InspectorPanel.displayName = 'InspectorPanel';
export default InspectorPanel;
