import React, { useEffect } from 'react';
import { useSelectionStore, SelectionType } from '@/stores/selectionStore.ts';
import { usePropertyStore } from '@/stores/propertyStore.ts';

/* ── Contextual Inspector ──────────────────────────────────────────
   Adapts its displayed properties based on the currently selected
   object type. Only relevant controls are shown — unrelated
   properties remain hidden until relevant.

   Selection Type → Contextual Interface:
   - Text layer    → Typography, character, paragraph, animators, transforms
   - Shape layer   → Geometry, paths, fills, strokes, operators
   - Camera        → Settings, focal length, depth of field, POI
   - Light         → Type, intensity, color, shadows, falloff
   - Audio layer   → Levels, waveform, channel controls
   - Keyframe      → Interpolation, easing, temporal/spatial controls
   - Effect        → Parameters, presets, ordering
   - Mask          → Path, mode, feather, expansion, opacity
   - 3D object     → Spatial transforms, orientation, materials
   ────────────────────────────────────────────────────────────────── */

interface PropertyDef {
  key: string;
  label: string;
  type: 'number' | 'string' | 'boolean' | 'color' | 'select' | 'range' | 'vector2' | 'vector3';
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  section: string;
}

const PROPERTY_REGISTRY: Record<SelectionType, PropertyDef[]> = {
  none: [],
  project: [
    { key: 'name', label: 'Project Name', type: 'string', section: 'General' },
    { key: 'width', label: 'Width', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Composition' },
    { key: 'height', label: 'Height', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Composition' },
    { key: 'fps', label: 'Frame Rate', type: 'number', min: 1, max: 240, unit: 'fps', section: 'Composition' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Composition' },
    { key: 'background', label: 'Background', type: 'color', section: 'Composition' },
  ],
  composition: [
    { key: 'name', label: 'Name', type: 'string', section: 'General' },
    { key: 'width', label: 'Width', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Settings' },
    { key: 'height', label: 'Height', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Settings' },
    { key: 'fps', label: 'Frame Rate', type: 'number', min: 1, max: 240, unit: 'fps', section: 'Settings' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Settings' },
    { key: 'resolution', label: 'Resolution', type: 'select', options: ['Full', 'Half', 'Quarter', 'Custom'], section: 'Settings' },
  ],
  layer: [
    { key: 'name', label: 'Layer Name', type: 'string', section: 'General' },
    { key: 'visible', label: 'Visible', type: 'boolean', section: 'General' },
    { key: 'locked', label: 'Locked', type: 'boolean', section: 'General' },
    { key: 'opacity', label: 'Opacity', type: 'range', min: 0, max: 100, unit: '%', section: 'Appearance' },
    { key: 'blendMode', label: 'Blend Mode', type: 'select', options: ['Normal', 'Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'Color Dodge', 'Color Burn', 'Hard Light', 'Soft Light', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'], section: 'Appearance' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
    { key: 'rotation', label: 'Rotation', type: 'vector3', section: 'Transform' },
    { key: 'scale', label: 'Scale', type: 'vector3', section: 'Transform' },
    { key: 'anchorPoint', label: 'Anchor Point', type: 'vector3', section: 'Transform' },
  ],
  'text-layer': [
    { key: 'text', label: 'Text Content', type: 'string', section: 'Text' },
    { key: 'fontFamily', label: 'Font', type: 'select', options: ['Arial', 'Helvetica', 'Times New Roman', 'Georgia', 'Courier New', 'Verdana', 'Impact', 'Comic Sans MS'], section: 'Typography' },
    { key: 'fontSize', label: 'Font Size', type: 'number', min: 1, max: 1000, unit: 'px', section: 'Typography' },
    { key: 'fontWeight', label: 'Weight', type: 'select', options: ['100', '200', '300', '400', '500', '600', '700', '800', '900'], section: 'Typography' },
    { key: 'fontStyle', label: 'Style', type: 'select', options: ['normal', 'italic', 'oblique'], section: 'Typography' },
    { key: 'textAlign', label: 'Alignment', type: 'select', options: ['left', 'center', 'right', 'justify'], section: 'Paragraph' },
    { key: 'lineHeight', label: 'Line Height', type: 'number', min: 0, max: 10, step: 0.1, unit: 'em', section: 'Paragraph' },
    { key: 'letterSpacing', label: 'Letter Spacing', type: 'number', min: -100, max: 100, unit: 'px', section: 'Paragraph' },
    { key: 'fillColor', label: 'Fill', type: 'color', section: 'Appearance' },
    { key: 'strokeColor', label: 'Stroke', type: 'color', section: 'Appearance' },
    { key: 'strokeWidth', label: 'Stroke Width', type: 'number', min: 0, max: 100, unit: 'px', section: 'Appearance' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
    { key: 'rotation', label: 'Rotation', type: 'vector3', section: 'Transform' },
    { key: 'scale', label: 'Scale', type: 'vector3', section: 'Transform' },
    { key: 'animator', label: 'Text Animator', type: 'select', options: ['None', 'Z-Space', 'Kinetic Wave', 'Flip & Spin', 'Matrix Drop', 'Typewriter', 'Fade In', 'Slide Up'], section: 'Animation' },
  ],
  'shape-layer': [
    { key: 'shapeType', label: 'Shape Type', type: 'select', options: ['Rectangle', 'Ellipse', 'Polygon', 'Star', 'Path'], section: 'Geometry' },
    { key: 'fillEnabled', label: 'Fill Enabled', type: 'boolean', section: 'Fill' },
    { key: 'fillColor', label: 'Fill Color', type: 'color', section: 'Fill' },
    { key: 'fillOpacity', label: 'Fill Opacity', type: 'range', min: 0, max: 100, unit: '%', section: 'Fill' },
    { key: 'strokeEnabled', label: 'Stroke Enabled', type: 'boolean', section: 'Stroke' },
    { key: 'strokeColor', label: 'Stroke Color', type: 'color', section: 'Stroke' },
    { key: 'strokeWidth', label: 'Stroke Width', type: 'number', min: 0, max: 100, unit: 'px', section: 'Stroke' },
    { key: 'strokeOpacity', label: 'Stroke Opacity', type: 'range', min: 0, max: 100, unit: '%', section: 'Stroke' },
    { key: 'cornerRadius', label: 'Corner Radius', type: 'number', min: 0, max: 500, unit: 'px', section: 'Geometry' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
    { key: 'rotation', label: 'Rotation', type: 'vector3', section: 'Transform' },
    { key: 'scale', label: 'Scale', type: 'vector3', section: 'Transform' },
  ],
  camera: [
    { key: 'preset', label: 'Preset', type: 'select', options: ['Custom', '14mm', '24mm', '35mm', '50mm', '85mm', '135mm', '200mm'], section: 'Camera' },
    { key: 'focalLength', label: 'Focal Length', type: 'number', min: 1, max: 2000, unit: 'mm', section: 'Lens' },
    { key: 'zoom', label: 'Zoom', type: 'number', min: 0.1, max: 100, step: 0.1, unit: 'x', section: 'Lens' },
    { key: 'focusDistance', label: 'Focus Distance', type: 'number', min: 0, max: 10000, unit: 'mm', section: 'Depth of Field' },
    { key: 'aperture', label: 'Aperture', type: 'select', options: ['f/1.2', 'f/1.4', 'f/1.8', 'f/2.0', 'f/2.8', 'f/4.0', 'f/5.6', 'f/8.0', 'f/11', 'f/16', 'f/22'], section: 'Depth of Field' },
    { key: 'depthOfField', label: 'Depth of Field', type: 'boolean', section: 'Depth of Field' },
    { key: 'pointOfInterest', label: 'Point of Interest', type: 'vector3', section: 'Camera' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
    { key: 'rotation', label: 'Rotation', type: 'vector3', section: 'Transform' },
  ],
  light: [
    { key: 'lightType', label: 'Light Type', type: 'select', options: ['Point', 'Spot', 'Directional', 'Ambient', 'Area'], section: 'Light' },
    { key: 'intensity', label: 'Intensity', type: 'range', min: 0, max: 200, unit: '%', section: 'Light' },
    { key: 'color', label: 'Color', type: 'color', section: 'Light' },
    { key: 'castShadows', label: 'Cast Shadows', type: 'boolean', section: 'Shadows' },
    { key: 'shadowSoftness', label: 'Shadow Softness', type: 'range', min: 0, max: 100, unit: '%', section: 'Shadows' },
    { key: 'falloff', label: 'Falloff', type: 'select', options: ['None', 'Linear', 'Quadratic', 'Inverse Square'], section: 'Light' },
    { key: 'coneAngle', label: 'Cone Angle', type: 'number', min: 0, max: 180, unit: '°', section: 'Spot' },
    { key: 'coneFeather', label: 'Cone Feather', type: 'number', min: 0, max: 100, unit: '%', section: 'Spot' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
  ],
  'audio-layer': [
    { key: 'volume', label: 'Volume', type: 'range', min: 0, max: 100, unit: '%', section: 'Audio' },
    { key: 'pan', label: 'Pan', type: 'range', min: -100, max: 100, unit: '%', section: 'Audio' },
    { key: 'muted', label: 'Muted', type: 'boolean', section: 'Audio' },
    { key: 'solo', label: 'Solo', type: 'boolean', section: 'Audio' },
    { key: 'startTime', label: 'Start Time', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'fadeIn', label: 'Fade In', type: 'number', min: 0, max: 10000, unit: 'frames', section: 'Fades' },
    { key: 'fadeOut', label: 'Fade Out', type: 'number', min: 0, max: 10000, unit: 'frames', section: 'Fades' },
    { key: 'eqEnabled', label: 'EQ Enabled', type: 'boolean', section: 'Effects' },
    { key: 'compressorEnabled', label: 'Compressor', type: 'boolean', section: 'Effects' },
    { key: 'reverbEnabled', label: 'Reverb', type: 'boolean', section: 'Effects' },
  ],
  'video-layer': [
    { key: 'source', label: 'Source', type: 'string', section: 'Source' },
    { key: 'startTime', label: 'Start Time', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'inPoint', label: 'In Point', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'outPoint', label: 'Out Point', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'speed', label: 'Speed', type: 'number', min: 0, max: 1000, step: 0.1, unit: '%', section: 'Timing' },
    { key: 'opacity', label: 'Opacity', type: 'range', min: 0, max: 100, unit: '%', section: 'Appearance' },
    { key: 'blendMode', label: 'Blend Mode', type: 'select', options: ['Normal', 'Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'Color Dodge', 'Color Burn', 'Hard Light', 'Soft Light', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'], section: 'Appearance' },
    { key: 'position', label: 'Position', type: 'vector3', section: 'Transform' },
    { key: 'rotation', label: 'Rotation', type: 'vector3', section: 'Transform' },
    { key: 'scale', label: 'Scale', type: 'vector3', section: 'Transform' },
  ],
  effect: [
    { key: 'name', label: 'Effect Name', type: 'string', section: 'General' },
    { key: 'enabled', label: 'Enabled', type: 'boolean', section: 'General' },
    { key: 'orderIndex', label: 'Order', type: 'number', min: 0, max: 999, section: 'General' },
    { key: 'blendMode', label: 'Blend Mode', type: 'select', options: ['Normal', 'Add', 'Multiply', 'Screen', 'Overlay'], section: 'Parameters' },
    { key: 'intensity', label: 'Intensity', type: 'range', min: 0, max: 100, unit: '%', section: 'Parameters' },
  ],
  keyframe: [
    { key: 'frame', label: 'Frame', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'value', label: 'Value', type: 'number', section: 'Value' },
    { key: 'interpolation', label: 'Interpolation', type: 'select', options: ['Linear', 'Bezier', 'Hold', 'Ease In', 'Ease Out', 'Ease In Out', 'Auto Bezier', 'Continuous Bezier'], section: 'Interpolation' },
    { key: 'easeIn', label: 'Ease In', type: 'number', min: 0, max: 100, unit: '%', section: 'Easing' },
    { key: 'easeOut', label: 'Ease Out', type: 'number', min: 0, max: 100, unit: '%', section: 'Easing' },
    { key: 'spatialTangent', label: 'Spatial Tangent', type: 'vector2', section: 'Spatial' },
    { key: 'temporalEase', label: 'Temporal Ease', type: 'number', min: 0, max: 100, unit: '%', section: 'Temporal' },
  ],
  mask: [
    { key: 'maskPath', label: 'Path', type: 'string', section: 'Path' },
    { key: 'maskMode', label: 'Mode', type: 'select', options: ['Add', 'Subtract', 'Intersect', 'Difference', 'Lighten', 'Darken'], section: 'Mode' },
    { key: 'maskFeather', label: 'Feather', type: 'number', min: 0, max: 1000, unit: 'px', section: 'Feather' },
    { key: 'maskExpansion', label: 'Expansion', type: 'number', min: -1000, max: 1000, unit: 'px', section: 'Expansion' },
    { key: 'maskOpacity', label: 'Opacity', type: 'range', min: 0, max: 100, unit: '%', section: 'Opacity' },
    { key: 'inverted', label: 'Inverted', type: 'boolean', section: 'Mode' },
  ],
  marker: [
    { key: 'name', label: 'Name', type: 'string', section: 'General' },
    { key: 'frame', label: 'Frame', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'color', label: 'Color', type: 'color', section: 'General' },
    { key: 'note', label: 'Note', type: 'string', section: 'General' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
  ],
  clip: [
    { key: 'name', label: 'Clip Name', type: 'string', section: 'General' },
    { key: 'startFrame', label: 'Start Frame', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'inPoint', label: 'In Point', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'outPoint', label: 'Out Point', type: 'number', min: 0, unit: 'frames', section: 'Timing' },
    { key: 'sourcePath', label: 'Source', type: 'string', section: 'Source' },
    { key: 'color', label: 'Color', type: 'color', section: 'General' },
  ],
  transition: [
    { key: 'name', label: 'Transition', type: 'string', section: 'General' },
    { key: 'duration', label: 'Duration', type: 'number', min: 0, max: 10000, unit: 'frames', section: 'Timing' },
    { key: 'easeIn', label: 'Ease In', type: 'number', min: 0, max: 100, unit: '%', section: 'Easing' },
    { key: 'easeOut', label: 'Ease Out', type: 'number', min: 0, max: 100, unit: '%', section: 'Easing' },
  ],
  'render-job': [
    { key: 'status', label: 'Status', type: 'select', options: ['pending', 'rendering', 'completed', 'failed', 'cancelled'], section: 'Status' },
    { key: 'progress', label: 'Progress', type: 'range', min: 0, max: 100, unit: '%', section: 'Status' },
    { key: 'format', label: 'Format', type: 'select', options: ['mp4', 'mov', 'avi', 'webm', 'prores', 'dnxhd'], section: 'Output' },
    { key: 'width', label: 'Width', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Output' },
    { key: 'height', label: 'Height', type: 'number', min: 1, max: 7680, unit: 'px', section: 'Output' },
    { key: 'fps', label: 'FPS', type: 'number', min: 1, max: 240, unit: 'fps', section: 'Output' },
    { key: 'quality', label: 'Quality', type: 'select', options: ['draft', 'medium', 'high', 'best'], section: 'Output' },
  ],
};

export const ContextualInspector: React.FC = () => {
  const { current } = useSelectionStore();
  const { values, loading, fetchProperties, setProperty, saveProperties } = usePropertyStore();
  const properties = PROPERTY_REGISTRY[current.type] ?? [];

  // Fetch properties when selection changes
  useEffect(() => {
    if (current.id !== null) {
      fetchProperties(current.type, current.id);
    }
  }, [current.id, current.type, fetchProperties]);

  if (current.type === 'none' || properties.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)] text-xs p-4">
        <div className="text-2xl mb-2">🎯</div>
        <div className="text-center">Select an object to inspect its properties</div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)] text-xs p-4">
        <div className="text-2xl mb-2 animate-spin">⏳</div>
        <div className="text-center">Loading properties...</div>
      </div>
    );
  }

  // Group properties by section
  const sections: Record<string, PropertyDef[]> = {};
  for (const prop of properties) {
    if (!sections[prop.section]) sections[prop.section] = [];
    sections[prop.section].push(prop);
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-panel)] bg-[var(--bg-toolbar)]">
        <div className="text-[10px] font-bold text-white uppercase tracking-wider">{current.name}</div>
        <div className="text-[8px] text-[var(--text-muted)] font-mono">{current.type}</div>
      </div>

      {/* Property Sections */}
      {Object.entries(sections).map(([sectionName, props]) => (
        <div key={sectionName} className="border-b border-[var(--border-panel)]">
          <div className="px-3 py-1.5 bg-[var(--bg-toolbar)] text-[9px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
            {sectionName}
          </div>
          <div className="px-3 py-2 space-y-2">
            {props.map((prop) => (
              <PropertyField
                key={prop.key}
                prop={prop}
                value={values[prop.key]?.value}
                onChange={(val) => setProperty(prop.key, val)}
                onBlur={() => saveProperties()}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

/* ── Property Field Renderer ─────────────────────────────────────── */

const PropertyField: React.FC<{
  prop: PropertyDef;
  value?: unknown;
  onChange?: (val: unknown) => void;
  onBlur?: () => void;
}> = ({ prop, value, onChange, onBlur }) => {
  const baseInputClass = "w-full bg-[var(--bg-input)] border border-[var(--border-input)] rounded px-2 py-1 text-[10px] text-white focus:outline-none focus:border-[var(--accent-blue)]";

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (!onChange) return;
    const val = e.target.value;
    if (prop.type === 'number') {
      onChange(parseFloat(val) || 0);
    } else {
      onChange(val);
    }
  };

  switch (prop.type) {
    case 'string':
      return (
        <div>
          <label className="block text-[9px] text-[var(--text-muted)] mb-0.5">{prop.label}</label>
          <input
            type="text"
            className={baseInputClass}
            value={(value as string) ?? ''}
            onChange={handleChange}
            onBlur={onBlur}
            placeholder={`Enter ${prop.label.toLowerCase()}...`}
          />
        </div>
      );

    case 'number':
      return (
        <div>
          <label className="block text-[9px] text-[var(--text-muted)] mb-0.5">{prop.label}</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              className={baseInputClass}
              value={(value as number) ?? 0}
              onChange={handleChange}
              onBlur={onBlur}
              min={prop.min}
              max={prop.max}
              step={prop.step ?? 1}
            />
            {prop.unit && <span className="text-[8px] text-[var(--text-muted)]">{prop.unit}</span>}
          </div>
        </div>
      );

    case 'boolean':
      return (
        <div className="flex items-center justify-between">
          <label className="text-[9px] text-[var(--text-muted)]">{prop.label}</label>
          <button
            className={`w-8 h-4 rounded-full border relative transition-colors hover:border-[var(--accent-blue)] ${
              value ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)]' : 'bg-[var(--bg-input)] border-[var(--border-input)]'
            }`}
            onClick={() => onChange?.(!value)}
          >
            <div className={`w-3 h-3 rounded-full absolute top-0.5 transition-transform ${
              value ? 'left-4 bg-white' : 'left-0.5 bg-[var(--text-muted)]'
            }`} />
          </button>
        </div>
      );

    case 'color':
      return (
        <div className="flex items-center justify-between">
          <label className="text-[9px] text-[var(--text-muted)]">{prop.label}</label>
          <div className="flex items-center gap-1">
            <div
              className="w-6 h-4 rounded border border-[var(--border-input)]"
              style={{ backgroundColor: (value as string) ?? '#FFFFFF' }}
            />
            <input
              type="text"
              className="w-16 bg-[var(--bg-input)] border border-[var(--border-input)] rounded px-1 py-0.5 text-[8px] text-white"
              value={(value as string) ?? '#FFFFFF'}
              onChange={handleChange}
              onBlur={onBlur}
              placeholder="#FFFFFF"
            />
          </div>
        </div>
      );

    case 'select':
      return (
        <div>
          <label className="block text-[9px] text-[var(--text-muted)] mb-0.5">{prop.label}</label>
          <select
            className={baseInputClass}
            value={(value as string) ?? prop.options?.[0] ?? ''}
            onChange={handleChange}
            onBlur={onBlur}
          >
            {prop.options?.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>
      );

    case 'range':
      return (
        <div>
          <div className="flex items-center justify-between mb-0.5">
            <label className="text-[9px] text-[var(--text-muted)]">{prop.label}</label>
            <span className="text-[8px] text-[var(--text-muted)] font-mono">{(value as number) ?? 50}{prop.unit}</span>
          </div>
          <input
            type="range"
            className="w-full h-1 rounded-full appearance-none bg-[var(--bg-input)] accent-[var(--accent-blue)]"
            min={prop.min ?? 0}
            max={prop.max ?? 100}
            step={prop.step ?? 1}
            value={(value as number) ?? 50}
            onChange={handleChange}
            onBlur={onBlur}
          />
        </div>
      );

    case 'vector2':
      return (
        <div>
          <label className="block text-[9px] text-[var(--text-muted)] mb-0.5">{prop.label}</label>
          <div className="flex gap-1">
            <input
              type="number"
              className={baseInputClass}
              value={((value as number[])?.[0]) ?? 0}
              onChange={(e) => {
                const arr = (value as number[]) ?? [0, 0];
                onChange?.([parseFloat(e.target.value) || 0, arr[1]]);
              }}
              onBlur={onBlur}
              placeholder="X"
            />
            <input
              type="number"
              className={baseInputClass}
              value={((value as number[])?.[1]) ?? 0}
              onChange={(e) => {
                const arr = (value as number[]) ?? [0, 0];
                onChange?.([arr[0], parseFloat(e.target.value) || 0]);
              }}
              onBlur={onBlur}
              placeholder="Y"
            />
          </div>
        </div>
      );

    case 'vector3':
      return (
        <div>
          <label className="block text-[9px] text-[var(--text-muted)] mb-0.5">{prop.label}</label>
          <div className="flex gap-1">
            <input
              type="number"
              className={baseInputClass}
              value={((value as number[])?.[0]) ?? 0}
              onChange={(e) => {
                const arr = (value as number[]) ?? [0, 0, 0];
                onChange?.([parseFloat(e.target.value) || 0, arr[1], arr[2]]);
              }}
              onBlur={onBlur}
              placeholder="X"
            />
            <input
              type="number"
              className={baseInputClass}
              value={((value as number[])?.[1]) ?? 0}
              onChange={(e) => {
                const arr = (value as number[]) ?? [0, 0, 0];
                onChange?.([arr[0], parseFloat(e.target.value) || 0, arr[2]]);
              }}
              onBlur={onBlur}
              placeholder="Y"
            />
            <input
              type="number"
              className={baseInputClass}
              value={((value as number[])?.[2]) ?? 0}
              onChange={(e) => {
                const arr = (value as number[]) ?? [0, 0, 0];
                onChange?.([arr[0], arr[1], parseFloat(e.target.value) || 0]);
              }}
              onBlur={onBlur}
              placeholder="Z"
            />
          </div>
        </div>
      );

    default:
      return null;
  }
};
