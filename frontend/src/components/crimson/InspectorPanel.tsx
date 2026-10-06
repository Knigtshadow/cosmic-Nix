import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { Icon } from '@/components/Icon.tsx';

/* ── Inspector Panel ───────────────────────────────────────────────────
   Right sidebar in Crimson workspace.
   Two tabs: Properties | Effects
   Matches the design file's right sidebar exactly.
   ────────────────────────────────────────────────────────────────── */

const PropSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="mb-4">
    <div className="text-indigo-300 text-[9px] mb-2 font-bold border-b border-indigo-500/20 pb-1 uppercase tracking-wider">{title}</div>
    <div className="space-y-3 pl-1">
      {children}
    </div>
  </div>
);

const PropSlider: React.FC<{
  label: string;
  min: number;
  max: number;
  step?: number;
  val: number;
  layerType: string;
  propKey: string;
  unit?: string;
}> = ({ label, min, max, step = 1, val, layerType, propKey, unit = '' }) => {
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
          className="w-full max-w-[120px]"
        />
        <span className="font-mono text-indigo-300 w-10 text-right text-[9px]">{val}{unit}</span>
      </div>
    </div>
  );
};

const PropColor: React.FC<{
  label: string;
  val: string;
  layerType: string;
  propKey: string;
}> = ({ label, val, layerType, propKey }) => {
  const { updateProp } = useLayerPropertyStore();
  return (
    <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <input
        type="color"
        value={val}
        onChange={(e) => updateProp(layerType, propKey, e.target.value)}
        className="w-6 h-6 rounded bg-transparent border border-phoenix-border cursor-pointer outline-none p-0"
      />
    </div>
  );
};

const PropSelect: React.FC<{
  label: string;
  val: string;
  layerType: string;
  propKey: string;
  options: string[];
}> = ({ label, val, layerType, propKey, options }) => {
  const { updateProp } = useLayerPropertyStore();
  return (
    <div className="flex justify-between items-center text-phoenix-muted text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <select
        value={val}
        onChange={(e) => updateProp(layerType, propKey, e.target.value)}
        className="bg-black/60 border border-indigo-500/30 text-white text-[9px] rounded px-1.5 py-1 outline-none w-28"
      >
        {options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    </div>
  );
};

const renderPropertiesUI = () => {
  const { selectedLayerId, layersList } = useWorkspaceStore();
  const { layerProperties } = useLayerPropertyStore();
  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];
  const type = selectedLayer?.type || 'null';
  const stateKey = type === 'null' ? 'nullObj' : type;
  const props = (layerProperties as unknown as Record<string, Record<string, unknown>>)[stateKey];

  if (!props) return <div className="text-center py-6 text-phoenix-muted text-xs">No properties mapped for this layer.</div>;

  return (
    <div className="space-y-2 mt-3 pb-8">
      {type === 'text' && (
        <>
          <PropSection title="Source & Style">
            <input
              type="text"
              value={props.textContent as string}
              onChange={(e) => useLayerPropertyStore.getState().updateProp(stateKey, 'textContent', e.target.value)}
              className="w-full bg-black/40 border border-indigo-500/30 rounded px-2.5 py-1.5 text-white text-[11px] outline-none focus:border-indigo-400 mb-2"
            />
            <PropSelect label="Font Family" val={props.fontFamily as string} layerType={stateKey} propKey="fontFamily" options={['Inter', 'Roboto', 'JetBrains Mono', 'Cinzel']} />
            <PropSelect label="Blend Mode" val={props.blendMode as string} layerType={stateKey} propKey="blendMode" options={['Normal', 'Multiply', 'Screen', 'Overlay', 'Add']} />
          </PropSection>
          <PropSection title="Typography">
            <PropSlider label="Font Size" min={10} max={300} val={props.fontSize as number} layerType={stateKey} propKey="fontSize" unit="px" />
            <PropSlider label="Tracking" min={-100} max={500} val={props.tracking as number} layerType={stateKey} propKey="tracking" />
            <PropSlider label="Leading" min={0} max={200} val={props.leading as number} layerType={stateKey} propKey="leading" />
            <PropSlider label="Baseline Shift" min={-100} max={100} val={props.baselineShift as number} layerType={stateKey} propKey="baselineShift" />
          </PropSection>
          <PropSection title="Appearance">
            <PropColor label="Fill Color" val={props.fillColor as string} layerType={stateKey} propKey="fillColor" />
            <PropColor label="Stroke Color" val={props.strokeColor as string} layerType={stateKey} propKey="strokeColor" />
            <PropSlider label="Stroke Width" min={0} max={20} val={props.strokeWidth as number} layerType={stateKey} propKey="strokeWidth" unit="px" />
            <PropSlider label="Opacity" min={0} max={100} val={props.opacity as number} layerType={stateKey} propKey="opacity" unit="%" />
          </PropSection>
          <PropSection title="Transform & 3D">
            <PropSlider label="Position X" min={-1000} max={1000} val={props.positionX as number} layerType={stateKey} propKey="positionX" />
            <PropSlider label="Position Y" min={-1000} max={1000} val={props.positionY as number} layerType={stateKey} propKey="positionY" />
            <PropSlider label="Scale" min={0} max={300} val={props.scale as number} layerType={stateKey} propKey="scale" unit="%" />
            <PropSlider label="Rotation" min={-360} max={360} val={props.rotation as number} layerType={stateKey} propKey="rotation" unit="°" />
            <PropSlider label="Skew" min={-90} max={90} val={props.skew as number} layerType={stateKey} propKey="skew" unit="°" />
            <PropSlider label="Extrude Depth" min={0} max={200} val={props.extrudeDepth as number} layerType={stateKey} propKey="extrudeDepth" />
            <PropSelect label="3D Animator" val={props.animator3D as string} layerType={stateKey} propKey="animator3D" options={['None', 'Z-Space Fly-In', '3D Kinetic Wave', 'Flip & Spin 3D', 'Matrix Depth Drop']} />
          </PropSection>
        </>
      )}

      {type === 'camera' && (
        <>
          <PropSection title="Lens">
            <PropSlider label="Focal Length" min={15} max={200} val={props.focalLength as number} layerType={stateKey} propKey="focalLength" unit="mm" />
            <PropSlider label="Zoom" min={100} max={5000} val={props.zoom as number} layerType={stateKey} propKey="zoom" />
            <PropSlider label="Angle of View" min={1} max={179} val={Math.round(2 * Math.atan(36 / (2 * (props.focalLength as number))) * (180 / Math.PI))} layerType={stateKey} propKey="zoom" unit="°" />
          </PropSection>
          <PropSection title="Depth of Field">
            <PropSelect label="Iris Shape" val={props.irisShape as string} layerType={stateKey} propKey="irisShape" options={['Circular', 'Fast Rectangle', 'Triangle', 'Hexagon']} />
            <PropSlider label="Aperture" min={1.0} max={22.0} step={0.1} val={props.aperture as number} layerType={stateKey} propKey="aperture" unit="f" />
            <PropSlider label="Blur Level" min={0} max={200} val={props.blurLevel as number} layerType={stateKey} propKey="blurLevel" unit="%" />
            <PropSlider label="Focus Distance" min={0} max={10000} val={props.focusDistance as number} layerType={stateKey} propKey="focusDistance" />
          </PropSection>
          <PropSection title="Transform">
            <PropSlider label="Point of Interest X" min={-2000} max={2000} val={props.pointOfInterestX as number} layerType={stateKey} propKey="pointOfInterestX" />
            <PropSlider label="Point of Interest Y" min={-2000} max={2000} val={props.pointOfInterestY as number} layerType={stateKey} propKey="pointOfInterestY" />
            <PropSlider label="Point of Interest Z" min={-5000} max={5000} val={props.pointOfInterestZ as number} layerType={stateKey} propKey="pointOfInterestZ" />
          </PropSection>
        </>
      )}

      {type === 'shape' && (
        <>
          <PropSection title="Geometry">
            <PropSelect label="Shape Type" val={props.shapeType as string} layerType={stateKey} propKey="shapeType" options={['Rectangle', 'Ellipse', 'Star', 'Polygon']} />
            <PropSlider label="Width" min={0} max={1000} val={props.width as number} layerType={stateKey} propKey="width" unit="px" />
            <PropSlider label="Height" min={0} max={1000} val={props.height as number} layerType={stateKey} propKey="height" unit="px" />
            <PropSlider label="Size / Radius" min={0} max={500} val={props.size as number} layerType={stateKey} propKey="size" />
            <PropSlider label="Points" min={3} max={20} val={props.points as number} layerType={stateKey} propKey="points" />
            <PropSlider label="Inner Radius" min={0} max={250} val={props.innerRadius as number} layerType={stateKey} propKey="innerRadius" />
            <PropSlider label="Roundness" min={0} max={100} val={props.roundness as number} layerType={stateKey} propKey="roundness" unit="%" />
          </PropSection>
          <PropSection title="Appearance">
            <PropColor label="Fill Color" val={props.fillColor as string} layerType={stateKey} propKey="fillColor" />
            <PropColor label="Stroke Color" val={props.strokeColor as string} layerType={stateKey} propKey="strokeColor" />
            <PropSlider label="Stroke Width" min={0} max={50} val={props.strokeWidth as number} layerType={stateKey} propKey="strokeWidth" unit="px" />
          </PropSection>
          <PropSection title="Transform">
            <PropSlider label="Position X" min={-1000} max={1000} val={props.positionX as number} layerType={stateKey} propKey="positionX" />
            <PropSlider label="Position Y" min={-1000} max={1000} val={props.positionY as number} layerType={stateKey} propKey="positionY" />
            <PropSlider label="Scale" min={0} max={300} val={props.scale as number} layerType={stateKey} propKey="scale" unit="%" />
            <PropSlider label="Rotation" min={-360} max={360} val={props.rotation as number} layerType={stateKey} propKey="rotation" unit="°" />
            <PropSlider label="Opacity" min={0} max={100} val={props.opacity as number} layerType={stateKey} propKey="opacity" unit="%" />
          </PropSection>
        </>
      )}

      {type === 'light' && (
        <>
          <PropSection title="Light Settings">
            <PropSelect label="Light Type" val={props.lightType as string} layerType={stateKey} propKey="lightType" options={['Point', 'Spot', 'Ambient', 'Parallel']} />
            <PropColor label="Color" val={props.color as string} layerType={stateKey} propKey="color" />
            <PropSlider label="Intensity" min={0} max={500} val={props.intensity as number} layerType={stateKey} propKey="intensity" unit="%" />
            <PropSlider label="Cone Angle" min={0} max={180} val={props.coneAngle as number} layerType={stateKey} propKey="coneAngle" unit="°" />
            <PropSelect label="Falloff" val={props.falloff as string} layerType={stateKey} propKey="falloff" options={['None', 'Smooth', 'Inverse Square']} />
          </PropSection>
        </>
      )}

      {type === 'adjustment' && (
        <>
          <PropSection title="Color Grading (Lumetri)">
            <PropSlider label="Exposure" min={-5} max={5} step={0.1} val={props.exposure as number} layerType={stateKey} propKey="exposure" />
            <PropSlider label="Contrast" min={-100} max={100} val={props.contrast as number} layerType={stateKey} propKey="contrast" />
            <PropSlider label="Saturation" min={0} max={200} val={props.saturation as number} layerType={stateKey} propKey="saturation" unit="%" />
            <PropColor label="Tint Color" val={props.tintColor as string} layerType={stateKey} propKey="tintColor" />
          </PropSection>
          <PropSection title="Filters">
            <PropSlider label="Gaussian Blur" min={0} max={100} val={props.blur as number} layerType={stateKey} propKey="blur" unit="px" />
          </PropSection>
        </>
      )}

      {type === 'video' && (
        <>
          <PropSection title="Playback">
            <PropSlider label="Speed" min={0} max={5} step={0.1} val={props.speed as number} layerType={stateKey} propKey="speed" unit="x" />
            <PropSlider label="Time Stretch" min={10} max={500} val={props.timeScale as number} layerType={stateKey} propKey="timeScale" unit="%" />
          </PropSection>
          <PropSection title="Basic Correction">
            <PropSelect label="LUT / Grade" val={props.colorGrade as string} layerType={stateKey} propKey="colorGrade" options={['None', 'Cinematic', 'Blockbuster', 'Vintage', 'Teal & Orange']} />
            <PropSlider label="Brightness" min={-100} max={100} val={props.brightness as number} layerType={stateKey} propKey="brightness" />
            <PropSlider label="Contrast" min={-100} max={100} val={props.contrast as number} layerType={stateKey} propKey="contrast" />
          </PropSection>
        </>
      )}

      {type === 'audio' && (
        <>
          <PropSection title="Audio Levels">
            <PropSlider label="Gain" min={-48} max={15} step={0.5} val={props.gain as number} layerType={stateKey} propKey="gain" unit="dB" />
            <PropSlider label="Pan" min={-100} max={100} val={props.pan as number} layerType={stateKey} propKey="pan" />
          </PropSection>
          <PropSection title="Parametric EQ">
            <PropSlider label="Low (Bass)" min={-24} max={24} step={0.1} val={props.eqLow as number} layerType={stateKey} propKey="eqLow" unit="dB" />
            <PropSlider label="Mid" min={-24} max={24} step={0.1} val={props.eqMid as number} layerType={stateKey} propKey="eqMid" unit="dB" />
            <PropSlider label="High (Treble)" min={-24} max={24} step={0.1} val={props.eqHigh as number} layerType={stateKey} propKey="eqHigh" unit="dB" />
          </PropSection>
        </>
      )}

      {type === 'null' && (
        <>
          <PropSection title="Transform (Control)">
            <PropSlider label="Position X" min={-2000} max={2000} val={props.positionX as number} layerType={stateKey} propKey="positionX" />
            <PropSlider label="Position Y" min={-2000} max={2000} val={props.positionY as number} layerType={stateKey} propKey="positionY" />
            <PropSlider label="Position Z" min={-5000} max={5000} val={props.positionZ as number} layerType={stateKey} propKey="positionZ" />
            <PropSlider label="Scale" min={0} max={500} val={props.scale as number} layerType={stateKey} propKey="scale" unit="%" />
          </PropSection>
        </>
      )}
    </div>
  );
};

const EFFECTS = [
  { id: 'fx1', name: 'Lumetri Color', category: 'Color', active: true, intensity: '75%' },
  { id: 'fx2', name: 'Gaussian Blur', category: 'Blur', active: true, radius: '12px' },
  { id: 'fx3', name: 'Sharpen', category: 'Detail', active: false, amount: '40' },
  { id: 'fx4', name: 'Add', category: 'Blend', active: true, intensity: '50%' },
];

export const InspectorPanel: React.FC = () => {
  const { selectedLayerId, layersList } = useWorkspaceStore();
  const [activeTab, setActiveTab] = React.useState<'properties' | 'effects'>('properties');
  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];

  return (
    <div className="inspector-panel flex flex-col h-full" style={{ width: '320px' }}>
      {/* Tab header */}
      <div className="px-4 py-2.5 border-b border-phoenix-border text-xs font-bold bg-phoenix-bg flex items-center justify-between">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('properties')}
            className={`pb-1 transition-colors ${activeTab === 'properties' ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold' : 'text-phoenix-muted hover:text-white'}`}
          >
            Properties
          </button>
          <button
            onClick={() => setActiveTab('effects')}
            className={`pb-1 transition-colors ${activeTab === 'effects' ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold' : 'text-phoenix-muted hover:text-white'}`}
          >
            Effects
          </button>
        </div>
        <span className="text-[9px] text-indigo-300 font-mono uppercase">{selectedLayer?.type || 'none'}</span>
      </div>

      {/* Tab content — scrollable */}
      <div className="p-4 space-y-4 text-xs overflow-y-auto flex-1 custom-scrollbar">
        {activeTab === 'properties' ? (
          <div className="space-y-2">
            {renderPropertiesUI()}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-[10px] text-phoenix-muted uppercase tracking-wider mb-2">Applied Effects & Filters</div>
            {EFFECTS.map((fx) => (
              <div key={fx.id} className="bg-black/30 border border-phoenix-border rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-2">
                    <Icon name="wand-2" size={12} className="text-indigo-400" />
                    {fx.name}
                  </span>
                  <input type="checkbox" checked={fx.active} className="cursor-pointer" readOnly />
                </div>
                <div className="text-[10px] text-phoenix-muted flex justify-between items-center">
                  <span>Category: {fx.category}</span>
                  <span className="text-indigo-300 font-mono">{fx.intensity || fx.radius || fx.amount}</span>
                </div>
              </div>
            ))}
            <button className="w-full py-2 bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 rounded-lg font-semibold hover:bg-indigo-600/30 transition-colors mt-4">
              <Icon name="plus" size={12} className="mr-1.5" /> Add New Effect
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
