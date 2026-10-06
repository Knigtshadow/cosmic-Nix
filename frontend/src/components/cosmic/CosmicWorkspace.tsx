import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { CosmicNode, PortDef } from './CosmicNode.tsx';
import { StarfieldCanvas } from './StarfieldCanvas.tsx';

/* ── Phoenix Cosmic Workspace ────────────────────────────────────────
   5 node types: Media, Audio, Text, Shape, Camera
   Property ports on rows, gradient wires with pulse animation.
   Astral Inspector slide-out drawer, Layers Hub floating bubble.
   ────────────────────────────────────────────────────────────────── */

const NODE_COLORS: Record<string, string> = {
  media: '#38bdf8',
  audio: '#4ade80',
  text: '#a78bfa',
  shape: '#facc15',
  camera: '#2dd4bf',
};

const NODE_WIDTHS: Record<string, number> = {
  media: 220,
  audio: 220,
  text: 240,
  shape: 240,
  camera: 230,
};

const HEADER_H = 40;
const ROW_H = 36;

interface LayerInfo {
  id: number;
  name: string;
  type: string;
  active: boolean;
  is3D: boolean;
}

interface EffectInfo {
  id: string;
  name: string;
  category: string;
  active: boolean;
  intensity?: number;
  split?: number;
  amount?: number;
  radius?: number;
  contrast?: number;
}

interface LayerProperties {
  camera: { focalLength: number; zoom: number; aperture: number; blurLevel: number; focusDistance: number; pointOfInterestX: number; pointOfInterestY: number; pointOfInterestZ: number; irisShape: string; enableDepthOfField: boolean };
  light: { lightType: string; intensity: number; color: string; coneAngle: number; falloff: string };
  text: { textContent: string; fontFamily: string; fontSize: number; tracking: number; leading: number; baselineShift: number; strokeWidth: number; extrudeDepth: number; fillColor: string; strokeColor: string; opacity: number; positionX: number; positionY: number; scale: number; rotation: number; skew: number; blendMode: string; dropShadow: boolean; textAnimator: string; animator3D: string };
  shape: { shapeType: string; width: number; height: number; size: number; points: number; innerRadius: number; roundness: number; fillColor: string; strokeColor: string; strokeWidth: number; opacity: number; positionX: number; positionY: number; rotation: number; scale: number; dropShadow: boolean };
  adjustment: { exposure: number; contrast: number; saturation: number; tintColor: string; blur: number };
  video: { speed: number; timeScale: number; colorGrade: string; brightness: number; contrast: number };
  audio: { gain: number; eqLow: number; eqMid: number; eqHigh: number; pan: number };
  nullObj: { positionX: number; positionY: number; positionZ: number; scale: number };
}

export const CosmicWorkspace: React.FC = () => {
  const { activeWorkspace, layersList, setLayersList, selectedLayerId, setSelectedLayerId } = useWorkspaceStore();
  const [showLayersModal, setShowLayersModal] = useState(false);
  const [showAstralProps, setShowAstralProps] = useState(false);
  const [activeTabPanel, setActiveTabPanel] = useState<'properties' | 'effects'>('properties');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(4.2);
  const [duration, setDuration] = useState(10.0);
  const [zoom, setZoom] = useState(1.0);
  const [isWiring, setIsWiring] = useState(false);
  const [wiringStart, setWiringStart] = useState<{ node: string; row: number; isOutput: boolean; portId: string } | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [connections, setConnections] = useState<Array<{ fromNode: string; fromRow: number; fromPort: string; toNode: string; toRow: number; toPort: string }>>([
    { fromNode: 'media', fromRow: 0, fromPort: 'out_stream', toNode: 'textNode', toRow: 0, toPort: 'text_string' }
  ]);

  const [effectsList] = useState<EffectInfo[]>([
    { id: 'fx1', name: 'Deep Space Glow', category: 'Stylize', active: true, intensity: 75 },
    { id: 'fx2', name: 'Nebula Chromatic Aberration', category: 'Distort', active: false, split: 12 },
    { id: 'fx3', name: 'Cinematic Film Grain', category: 'Noise & Grain', active: true, amount: 24 },
    { id: 'fx4', name: 'Starfield Lens Blur', category: 'Blur & Sharpen', active: false, radius: 15 },
    { id: 'fx5', name: 'Phoenix Color Grading LUT', category: 'Color Correction', active: true, contrast: 18 },
  ]);

  const [layerProperties, setLayerProperties] = useState<LayerProperties>({
    camera: { focalLength: 50, zoom: 1200, aperture: 2.8, blurLevel: 100, focusDistance: 1250, pointOfInterestX: 960, pointOfInterestY: 540, pointOfInterestZ: 0, irisShape: 'Circular', enableDepthOfField: true },
    light: { lightType: 'Point', intensity: 100, color: '#ffffff', coneAngle: 45, falloff: 'Smooth' },
    text: { textContent: 'DEEP SPACE SUITE', fontFamily: 'Inter', fontSize: 72, tracking: 150, leading: 84, baselineShift: 0, strokeWidth: 2, extrudeDepth: 45, fillColor: '#ffffff', strokeColor: '#38bdf8', opacity: 100, positionX: 0, positionY: 0, scale: 100, rotation: 0, skew: 0, blendMode: 'Normal', dropShadow: true, textAnimator: 'None', animator3D: 'None' },
    shape: { shapeType: 'Star', width: 200, height: 200, size: 150, points: 5, innerRadius: 60, roundness: 0, fillColor: '#6366f1', strokeColor: '#38bdf8', strokeWidth: 4, opacity: 100, positionX: 0, positionY: 0, rotation: 0, scale: 100, dropShadow: true },
    adjustment: { exposure: 0.2, contrast: 15, saturation: 110, tintColor: '#38bdf8', blur: 0 },
    video: { speed: 1.0, timeScale: 100, colorGrade: 'Cinematic', brightness: 0, contrast: 10 },
    audio: { gain: 85, eqLow: 3.5, eqMid: 0.0, eqHigh: -1.2, pan: 0 },
    nullObj: { positionX: 0, positionY: 0, positionZ: 0, scale: 100 },
  });

  const [nodes, setNodes] = useState({
    media: { x: 60, y: 150 },
    textNode: { x: 380, y: 100 },
    shapeNode: { x: 380, y: 300 },
    cameraNode: { x: 740, y: 150 },
    audioNode: { x: 60, y: 300 },
  });

  const draggingNode = useRef<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  const getPortCoords = useCallback((nodeId: string, rowIndex: number, isOutput: boolean) => {
    const node = nodes[nodeId as keyof typeof nodes];
    if (!node) return { x: 0, y: 0 };
    const width = NODE_WIDTHS[nodeId] || 230;
    const x = isOutput ? node.x + width : node.x;
    const y = node.y + HEADER_H + (rowIndex * ROW_H) + (ROW_H / 2);
    return { x, y };
  }, [nodes]);

  const drawElasticWire = useCallback((pOut: { x: number; y: number }, pIn: { x: number; y: number }) => {
    const dx = Math.abs(pIn.x - pOut.x);
    const tensionX = Math.max(dx * 0.5, 50);
    const droop = dx * 0.15;
    return `M ${pOut.x} ${pOut.y} C ${pOut.x + tensionX} ${pOut.y + droop}, ${pIn.x - tensionX} ${pIn.y + droop}, ${pIn.x} ${pIn.y}`;
  }, []);

  const isPortConnected = useCallback((nodeId: string, portId: string, isOutput: boolean) => {
    return connections.some(c =>
      (isOutput && c.fromNode === nodeId && c.fromPort === portId) ||
      (!isOutput && c.toNode === nodeId && c.toPort === portId)
    );
  }, [connections]);

  const isNodeConnected = useCallback((nodeId: string) => {
    return connections.some(c => c.fromNode === nodeId || c.toNode === nodeId);
  }, [connections]);

  const getPortStyle = useCallback((nodeId: string, isActive: boolean) => {
    const color = NODE_COLORS[nodeId];
    return isActive
      ? { borderColor: color, backgroundColor: color, boxShadow: `0 0 10px ${color}` }
      : { borderColor: color, backgroundColor: '#0d0f12' };
  }, []);

  const startWiringFrom = useCallback((e: React.PointerEvent, nodeId: string, rowIndex: number, isOutput: boolean, portId: string) => {
    e.stopPropagation();
    setIsWiring(true);
    setWiringStart({ node: nodeId, row: rowIndex, isOutput, portId });
    setMousePos({ x: e.clientX, y: e.clientY });
  }, []);

  const finishWiringTo = useCallback((e: React.PointerEvent, nodeId: string, rowIndex: number, isOutput: boolean, portId: string) => {
    e.stopPropagation();
    if (isWiring && wiringStart && wiringStart.node !== nodeId) {
      if (wiringStart.isOutput !== isOutput) {
        const newConn = wiringStart.isOutput
          ? { fromNode: wiringStart.node, fromRow: wiringStart.row, fromPort: wiringStart.portId, toNode: nodeId, toRow: rowIndex, toPort: portId }
          : { fromNode: nodeId, fromRow: rowIndex, fromPort: portId, toNode: wiringStart.node, toRow: wiringStart.row, toPort: wiringStart.portId };

        if (!connections.some(c => c.fromNode === newConn.fromNode && c.fromPort === newConn.fromPort && c.toNode === newConn.toNode && c.toPort === newConn.toPort)) {
          setConnections([...connections, newConn]);
        }
      }
    }
    setIsWiring(false);
    setWiringStart(null);
  }, [isWiring, wiringStart, connections]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      setMousePos({ x: e.clientX, y: e.clientY });
    };
    const onMouseUp = () => {
      if (isWiring) {
        setIsWiring(false);
        setWiringStart(null);
      }
      draggingNode.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isWiring]);

  const handleNodeMouseDown = useCallback((e: React.PointerEvent, id: string) => {
    if ((e.target as HTMLElement).classList.contains('property-port') || (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT' || (e.target as HTMLElement).tagName === 'BUTTON') return;
    draggingNode.current = id;
    const nodeRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragOffset.current = { x: e.clientX - nodeRect.left, y: e.clientY - nodeRect.top };
  }, []);

  const handleNodeMouseMove = useCallback((e: React.PointerEvent) => {
    if (!draggingNode.current) return;
    const id = draggingNode.current;
    setNodes(prev => ({
      ...prev,
      [id]: { x: e.clientX - dragOffset.current.x, y: e.clientY - dragOffset.current.y }
    }));
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (isPlaying) {
      timer = setInterval(() => {
        setCurrentTime(prev => prev >= duration ? 0 : prev + 0.033);
      }, 33);
    }
    return () => clearInterval(timer);
  }, [isPlaying, duration]);

  const formatTimecode = useCallback((sec: number) => {
    const totalFrames = Math.floor(sec * 30);
    const mins = Math.floor((totalFrames % 108000) / 1800);
    const secs = Math.floor((totalFrames % 1800) / 30);
    const frames = totalFrames % 30;
    return `${mins}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
  }, []);

  const selectedLayer = layersList.find(l => l.id === selectedLayerId) || layersList[0];

  const mediaPorts: PortDef[] = [
    { id: 'out_stream', label: 'Out Stream', type: 'output', row: 0, color: '#38bdf8' },
  ];

  const audioPorts: PortDef[] = [
    { id: 'audio_gain', label: 'Gain', type: 'input', row: 0, color: '#4ade80' },
    { id: 'audio_eq', label: 'EQ Low', type: 'input', row: 1, color: '#4ade80' },
  ];

  const textPorts: PortDef[] = [
    { id: 'text_string', label: 'String', type: 'input', row: 0, color: '#a78bfa' },
    { id: 'text_size', label: 'Size', type: 'input', row: 1, color: '#a78bfa' },
    { id: 'text_tracking', label: 'Tracking', type: 'input', row: 2, color: '#a78bfa' },
  ];

  const shapePorts: PortDef[] = [
    { id: 'shape_type', label: 'Type', type: 'input', row: 0, color: '#facc15' },
    { id: 'shape_scale', label: 'Scale', type: 'input', row: 1, color: '#facc15' },
  ];

  const cameraPorts: PortDef[] = [
    { id: 'cam_focal', label: 'Focal Len', type: 'input', row: 0, color: '#2dd4bf' },
    { id: 'cam_aperture', label: 'Aperture', type: 'input', row: 1, color: '#2dd4bf' },
  ];

  const updateProp = (layerType: string, key: string, value: unknown) => {
    setLayerProperties(prev => ({
      ...prev,
      [layerType]: { ...(prev as unknown as Record<string, Record<string, unknown>>)[layerType], [key]: value }
    }));
  };

  const PropSlider = ({ label, min, max, step = 1, val, layerType, propKey, unit = '' }: { label: string; min: number; max: number; step?: number; val: number; layerType: string; propKey: string; unit?: string }) => (
    <div className="flex justify-between items-center text-[#94a3b8] text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <div className="flex items-center gap-2 flex-1 justify-end">
        <input type="range" min={min} max={max} step={step} value={val} onChange={(e) => updateProp(layerType, propKey, Number(e.target.value))} className="w-full max-w-[120px]" />
        <span className="font-mono text-indigo-300 w-10 text-right text-[9px]">{val}{unit}</span>
      </div>
    </div>
  );

  const PropColor = ({ label, val, layerType, propKey }: { label: string; val: string; layerType: string; propKey: string }) => (
    <div className="flex justify-between items-center text-[#94a3b8] text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <input type="color" value={val} onChange={(e) => updateProp(layerType, propKey, e.target.value)} className="w-6 h-6 rounded bg-transparent border border-[#242933] cursor-pointer outline-none p-0" />
    </div>
  );

  const PropSelect = ({ label, val, layerType, propKey, options }: { label: string; val: string; layerType: string; propKey: string; options: string[] }) => (
    <div className="flex justify-between items-center text-[#94a3b8] text-[10px]">
      <span className="w-24 truncate">{label}</span>
      <select value={val} onChange={(e) => updateProp(layerType, propKey, e.target.value)} className="bg-black/60 border border-indigo-500/30 text-white text-[9px] rounded px-1.5 py-1 outline-none w-28">
        {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    </div>
  );

  const PropSection = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="mb-4">
      <div className="text-indigo-300 text-[9px] mb-2 font-bold border-b border-indigo-500/20 pb-1 uppercase tracking-wider">{title}</div>
      <div className="space-y-3 pl-1">
        {children}
      </div>
    </div>
  );

  const renderPropertiesUI = () => {
    const type = selectedLayer.type;
    const stateKey = type === 'null' ? 'nullObj' : type;
    const props = (layerProperties as unknown as Record<string, Record<string, unknown>>)[stateKey];
    if (!props) return <div className="text-center py-6 text-[#94a3b8] text-xs">No properties mapped for this layer.</div>;

    return (
      <div className="space-y-2 mt-3 pb-8">
        {type === 'text' && (
          <>
            <PropSection title="Source & Style">
              <input type="text" value={props.textContent as string} onChange={(e) => updateProp(stateKey, 'textContent', e.target.value)} className="w-full bg-black/40 border border-indigo-500/30 rounded px-2.5 py-1.5 text-white text-[11px] outline-none focus:border-indigo-400 mb-2" />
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

  return (
    <div className="absolute inset-0 overflow-hidden">
      <StarfieldCanvas
        focalLength={layerProperties.camera.focalLength}
        isPlaying={isPlaying}
        currentTime={currentTime}
      />

      {/* Layers Hub Floating Bubble */}
      <div className="absolute top-4 left-6 z-50">
        <button onClick={() => setShowLayersModal(!showLayersModal)} className="floating-layers-bubble bg-[#15181e]/90 border border-purple-500/40 text-purple-300 px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs font-semibold cursor-pointer">
          <span className="text-sm">☰</span>
          <span>Layers Hub ({layersList.length})</span>
          <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse"></div>
        </button>

        {showLayersModal && (
          <div className="absolute top-12 left-0 w-80 phoenix-panel p-4 z-50 shadow-2xl border border-[#242933] rounded-xl">
            <div className="flex justify-between items-center pb-3 border-b border-[#242933] mb-3 text-xs font-bold text-white">
              <span className="flex items-center gap-2"><span className="text-purple-400">☰</span> All Composition Layers</span>
              <button onClick={() => setShowLayersModal(false)} className="text-[#94a3b8] hover:text-white">✕</button>
            </div>
            <div className="space-y-1.5 max-h-64 overflow-y-auto text-[11px]">
              {layersList.map(layer => (
                <div key={layer.id} onClick={() => { setSelectedLayerId(layer.id); setShowLayersModal(false); }} className={`flex items-center justify-between px-3 py-2 rounded border cursor-pointer ${selectedLayerId === layer.id ? 'bg-indigo-600/20 border-indigo-500 text-white' : 'bg-[#0d0f12] border-[#242933] text-gray-300 hover:bg-[#1e232d]'}`}>
                  <span>{layer.id}. {layer.name}</span>
                  <span className="text-[9px] font-mono text-[#94a3b8] uppercase bg-black/40 px-2 py-0.5 rounded">{layer.type}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Astral Inspector Toggle */}
      <div className="absolute right-0 top-1/2 -translate-y-1/2 z-50 flex items-center">
        <button
          onClick={() => setShowAstralProps(!showAstralProps)}
          className="bg-[#15181e]/90 border-l border-y border-indigo-500/50 text-indigo-300 px-2.5 py-6 rounded-l-xl hover:bg-[#1e232d] transition-all shadow-2xl flex flex-col items-center gap-3 text-xs font-semibold cursor-pointer backdrop-blur"
          title="Toggle Astral Starry Inspector"
        >
          <span className={`text-indigo-400 animate-pulse ${showAstralProps ? '' : ''}`}>{showAstralProps ? '▶' : '◀'}</span>
          <span style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}>Astral Inspector</span>
        </button>
      </div>

      {/* Astral Inspector Drawer */}
      <div className={`absolute top-0 right-0 w-80 h-full astral-starry-drawer z-50 p-5 flex flex-col overflow-y-auto ${showAstralProps ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0 pointer-events-none'}`}>
        <div className="flex justify-between items-center pb-3 border-b border-indigo-500/30 mb-4 text-xs font-bold text-white">
          <div className="flex gap-4">
            <button onClick={() => setActiveTabPanel('properties')} className={`pb-1 transition-colors ${activeTabPanel === 'properties' ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold' : 'text-[#94a3b8] hover:text-white'}`}>Properties</button>
            <button onClick={() => setActiveTabPanel('effects')} className={`pb-1 transition-colors ${activeTabPanel === 'effects' ? 'text-indigo-400 border-b-2 border-indigo-400 font-bold' : 'text-[#94a3b8] hover:text-white'}`}>Effects Panel</button>
          </div>
          <button onClick={() => setShowAstralProps(false)} className="text-[#94a3b8] hover:text-white">✕</button>
        </div>

        {activeTabPanel === 'properties' ? (
          <div className="space-y-2">
            <div>
              <div className="text-[10px] text-indigo-300 uppercase tracking-wider mb-2 font-mono">Active Target</div>
              <div className="bg-indigo-950/40 border border-indigo-500/30 rounded px-3 py-2 text-[11px] font-mono text-indigo-200 shadow-inner truncate">
                {selectedLayer.name}
              </div>
            </div>
            {renderPropertiesUI()}
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="text-[10px] text-indigo-300 uppercase tracking-wider mb-2 font-mono">Applied Effects & Filters</div>
            {effectsList.map(fx => (
              <div key={fx.id} className="bg-indigo-950/25 border border-indigo-500/25 rounded-lg p-2.5 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-2"><span className="text-indigo-400">✦</span> {fx.name}</span>
                  <input type="checkbox" checked={fx.active} onChange={() => {}} className="cursor-pointer accent-indigo-500" />
                </div>
                <div className="text-[10px] text-[#94a3b8] flex justify-between items-center">
                  <span>Category: {fx.category}</span>
                  <span className="text-indigo-300 font-mono">{fx.intensity || fx.split || fx.amount || fx.radius || fx.contrast}</span>
                </div>
              </div>
            ))}
            <button className="w-full py-2 bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 rounded-lg font-semibold hover:bg-indigo-600/30 transition-colors mt-4">
              + Add New Effect
            </button>
          </div>
        )}
      </div>

      {/* Wire SVG Layer */}
      <div className="absolute inset-0 z-10 p-8 pt-16 pointer-events-none">
        <svg className="wire-svg">
          <defs>
            {connections.map((conn, idx) => {
              const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
              const pIn = getPortCoords(conn.toNode, conn.toRow, false);
              return (
                <linearGradient key={`grad-${idx}`} id={`wire-grad-${idx}`} x1={pOut.x} y1={pOut.y} x2={pIn.x} y2={pIn.y} gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={NODE_COLORS[conn.fromNode]} />
                  <stop offset="100%" stopColor={NODE_COLORS[conn.toNode]} />
                </linearGradient>
              );
            })}
            {isWiring && wiringStart && (
              <linearGradient id="wire-grad-active" x1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).x} y1={getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput).y} x2={mousePos.x} y2={mousePos.y} gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={wiringStart.isOutput ? NODE_COLORS[wiringStart.node] : '#ffffff'} />
                <stop offset="100%" stopColor={wiringStart.isOutput ? '#ffffff' : NODE_COLORS[wiringStart.node]} />
              </linearGradient>
            )}
          </defs>
          {connections.map((conn, idx) => {
            const pOut = getPortCoords(conn.fromNode, conn.fromRow, true);
            const pIn = getPortCoords(conn.toNode, conn.toRow, false);
            return (
              <path key={idx} d={drawElasticWire(pOut, pIn)} className="wire-line" stroke={`url(#wire-grad-${idx})`} />
            );
          })}
          {isWiring && wiringStart && (() => {
            const pStart = getPortCoords(wiringStart.node, wiringStart.row, wiringStart.isOutput);
            const pOut = wiringStart.isOutput ? pStart : mousePos;
            const pIn = wiringStart.isOutput ? mousePos : pStart;
            return (
              <path d={drawElasticWire(pOut, pIn)} stroke="url(#wire-grad-active)" strokeWidth="3" strokeDasharray="6 4" fill="none" />
            );
          })()}
        </svg>

        {/* Media Node */}
        <CosmicNode
          id="media"
          title="Video Source"
          titleIcon="fa-solid fa-film"
          nodeType="media"
          left={nodes.media.x}
          top={nodes.media.y}
          width={220}
          ports={mediaPorts}
          onPortPointerDown={startWiringFrom}
          onPortPointerUp={finishWiringTo}
        >
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group">
            <span className="text-[#94a3b8] group-hover:text-white transition-colors">Out Stream</span>
            <span className="font-mono text-sky-300/70">1_DeepSpace</span>
            <div className="property-port output" style={getPortStyle('media', isPortConnected('media', 'out_stream', true))} onPointerDown={(e) => startWiringFrom(e, 'media', 0, true, 'out_stream')} />
          </div>
          <div className="p-2 bg-black/20 rounded-b-xl flex justify-center">
            <div className="border border-sky-500/30 rounded-lg relative flex items-center justify-center bg-[#090b0e] shadow-inner group w-full h-[110px]">
              <span className="text-sky-400/40 text-3xl group-hover:text-sky-400 transition-colors drop-shadow-lg cursor-pointer">▶</span>
              <div className="absolute bottom-1.5 right-1.5 bg-black/80 px-1 py-0.5 rounded text-[8px] text-sky-200 font-mono pointer-events-none">1920x1080</div>
            </div>
          </div>
        </CosmicNode>

        {/* Audio Node */}
        <CosmicNode
          id="audioNode"
          title="SFX Audio"
          titleIcon="fa-solid fa-volume-high"
          nodeType="audio"
          left={nodes.audioNode.x}
          top={nodes.audioNode.y}
          width={220}
          ports={audioPorts}
          onPortPointerDown={startWiringFrom}
          onPortPointerUp={finishWiringTo}
          headerExtra={
            <div className="mini-waveform">
              <span></span><span></span><span></span><span></span>
            </div>
          }
        >
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('audioNode', isPortConnected('audioNode', 'audio_gain', false))} onPointerDown={(e) => startWiringFrom(e, 'audioNode', 0, false, 'audio_gain')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">Gain</span>
            <input type="range" min="0" max="100" value={layerProperties.audio.gain} onChange={(e) => setLayerProperties({ ...layerProperties, audio: { ...layerProperties.audio, gain: Number(e.target.value) } })} className="w-20 pointer-events-auto" />
            <span className="text-green-300 font-mono w-6 text-right">{layerProperties.audio.gain}</span>
          </div>
          <div className="relative h-9 px-3 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('audioNode', isPortConnected('audioNode', 'audio_eq', false))} onPointerDown={(e) => startWiringFrom(e, 'audioNode', 1, false, 'audio_eq')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">EQ Low</span>
            <input type="range" min="0" max="10" step="0.1" value={layerProperties.audio.eqLow} onChange={(e) => setLayerProperties({ ...layerProperties, audio: { ...layerProperties.audio, eqLow: Number(e.target.value) } })} className="w-20 pointer-events-auto" />
            <span className="text-green-300 font-mono w-6 text-right">{layerProperties.audio.eqLow}</span>
          </div>
        </CosmicNode>

        {/* Text Node */}
        <CosmicNode
          id="textNode"
          title="Typography Layer"
          titleIcon="fa-solid fa-font"
          nodeType="text"
          left={nodes.textNode.x}
          top={nodes.textNode.y}
          width={240}
          ports={textPorts}
          onPortPointerDown={startWiringFrom}
          onPortPointerUp={finishWiringTo}
        >
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('textNode', isPortConnected('textNode', 'text_string', false))} onPointerDown={(e) => startWiringFrom(e, 'textNode', 0, false, 'text_string')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">String</span>
            <input type="text" value={layerProperties.text.textContent} onChange={(e) => setLayerProperties({ ...layerProperties, text: { ...layerProperties.text, textContent: e.target.value } })} className="w-28 bg-black/40 border border-[#242933] rounded px-1.5 py-1 text-white pointer-events-auto outline-none focus:border-purple-500 shadow-inner" />
            <div className="property-port output" style={getPortStyle('textNode', isPortConnected('textNode', 'text_string', true))} onPointerDown={(e) => startWiringFrom(e, 'textNode', 0, true, 'text_string')} />
          </div>
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('textNode', isPortConnected('textNode', 'text_size', false))} onPointerDown={(e) => startWiringFrom(e, 'textNode', 1, false, 'text_size')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">Size</span>
            <input type="range" min="12" max="180" value={layerProperties.text.fontSize} onChange={(e) => setLayerProperties({ ...layerProperties, text: { ...layerProperties.text, fontSize: Number(e.target.value) } })} className="w-20 pointer-events-auto" />
            <span className="text-purple-300 font-mono w-8 text-right">{layerProperties.text.fontSize}</span>
          </div>
          <div className="relative h-9 px-3 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('textNode', isPortConnected('textNode', 'text_tracking', false))} onPointerDown={(e) => startWiringFrom(e, 'textNode', 2, false, 'text_tracking')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">Tracking</span>
            <input type="range" min="0" max="500" value={layerProperties.text.tracking} onChange={(e) => setLayerProperties({ ...layerProperties, text: { ...layerProperties.text, tracking: Number(e.target.value) } })} className="w-20 pointer-events-auto" />
            <span className="text-purple-300 font-mono w-8 text-right">{layerProperties.text.tracking}</span>
          </div>
        </CosmicNode>

        {/* Shape Node */}
        <CosmicNode
          id="shapeNode"
          title="Shape Generator"
          titleIcon="fa-solid fa-shapes"
          nodeType="shape"
          left={nodes.shapeNode.x}
          top={nodes.shapeNode.y}
          width={240}
          ports={shapePorts}
          onPortPointerDown={startWiringFrom}
          onPortPointerUp={finishWiringTo}
          headerExtra={<i className="fa-solid fa-draw-polygon text-yellow-500/50"></i>}
        >
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group bg-yellow-500/5">
            <div className="property-port input" style={getPortStyle('shapeNode', isPortConnected('shapeNode', 'shape_type', false))} onPointerDown={(e) => startWiringFrom(e, 'shapeNode', 0, false, 'shape_type')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">Type</span>
            <div className="flex gap-1 items-center pointer-events-auto">
              {['Rectangle', 'Ellipse', 'Star'].map(type => (
                <button key={type} onClick={() => setLayerProperties({ ...layerProperties, shape: { ...layerProperties.shape, shapeType: type } })}
                  className={`px-2 py-0.5 rounded text-[9px] border transition-colors ${layerProperties.shape.shapeType === type ? 'bg-yellow-500/20 border-yellow-500 text-yellow-300' : 'bg-black/40 border-[#242933] text-[#94a3b8] hover:text-white'}`}>
                  {type.substring(0, 4)}
                </button>
              ))}
            </div>
            <div className="property-port output" style={getPortStyle('shapeNode', isPortConnected('shapeNode', 'shape_type', true))} onPointerDown={(e) => startWiringFrom(e, 'shapeNode', 0, true, 'shape_type')} />
          </div>
          <div className="relative h-9 px-3 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('shapeNode', isPortConnected('shapeNode', 'shape_scale', false))} onPointerDown={(e) => startWiringFrom(e, 'shapeNode', 1, false, 'shape_scale')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-12">Scale</span>
            <input type="range" min="0" max="300" value={layerProperties.shape.scale} onChange={(e) => setLayerProperties({ ...layerProperties, shape: { ...layerProperties.shape, scale: Number(e.target.value) } })} className="w-20 pointer-events-auto" />
            <span className="text-yellow-300 font-mono w-8 text-right">{layerProperties.shape.scale}%</span>
          </div>
        </CosmicNode>

        {/* Camera Node */}
        <CosmicNode
          id="cameraNode"
          title="3D Camera"
          titleIcon="fa-solid fa-camera-retro"
          nodeType="camera"
          left={nodes.cameraNode.x}
          top={nodes.cameraNode.y}
          width={230}
          ports={cameraPorts}
          onPortPointerDown={startWiringFrom}
          onPortPointerUp={finishWiringTo}
          headerExtra={<i className="fa-solid fa-bullseye text-teal-500/50"></i>}
        >
          <div className="relative h-9 px-3 border-b border-white/10 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('cameraNode', isPortConnected('cameraNode', 'cam_focal', false))} onPointerDown={(e) => startWiringFrom(e, 'cameraNode', 0, false, 'cam_focal')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-14">Focal Len</span>
            <input type="range" min="15" max="200" value={layerProperties.camera.focalLength} onChange={(e) => setLayerProperties({ ...layerProperties, camera: { ...layerProperties.camera, focalLength: Number(e.target.value) } })} className="w-16 pointer-events-auto" />
            <span className="text-teal-300 font-mono w-8 text-right">{layerProperties.camera.focalLength}mm</span>
          </div>
          <div className="relative h-9 px-3 flex items-center justify-between text-[10px] group">
            <div className="property-port input" style={getPortStyle('cameraNode', isPortConnected('cameraNode', 'cam_aperture', false))} onPointerDown={(e) => startWiringFrom(e, 'cameraNode', 1, false, 'cam_aperture')} />
            <span className="text-[#94a3b8] group-hover:text-white transition-colors w-14">Aperture</span>
            <input type="range" min="1.0" max="22.0" step="0.1" value={layerProperties.camera.aperture} onChange={(e) => setLayerProperties({ ...layerProperties, camera: { ...layerProperties.camera, aperture: Number(e.target.value) } })} className="w-16 pointer-events-auto" />
            <span className="text-teal-300 font-mono w-8 text-right">f/{layerProperties.camera.aperture}</span>
          </div>
        </CosmicNode>
      </div>
    </div>
  );
};
