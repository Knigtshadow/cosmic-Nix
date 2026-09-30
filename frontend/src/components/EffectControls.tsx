// Effect Controls panel — Effect browser, applied effects stack, parameter editing, keyframe controls
import React, { useState, useCallback } from 'react';
import { useAppStore } from '@/stores/appStore.ts';

const EFFECT_CATEGORIES = [
  { id: 'transform', label: 'Transform', icon: 'arrows-move' },
  { id: 'color', label: 'Color Correction', icon: 'droplets' },
  { id: 'blur', label: 'Blur & Sharpen', icon: 'scan' },
  { id: 'keying', label: 'Keying', icon: 'git-branch' },
  { id: 'distortion', label: 'Distortion', icon: 'twisty' },
  { id: 'generative', label: 'Generative', icon: 'sparkles' },
  { id: 'stylize', label: 'Stylize', icon: 'star' },
  { id: 'utility', label: 'Utility', icon: 'wrench' },
];

const SAMPLE_EFFECTS: Record<string, Array<{ id: string; name: string; category: string }>> = {
  transform: [
    { id: 'e1', name: 'Transform', category: 'transform' },
    { id: 'e2', name: 'Transform 3D', category: 'transform' },
    { id: 'e3', name: 'Corner Pin', category: 'transform' },
  ],
  color: [
    { id: 'e4', name: 'Lumetri Color', category: 'color' },
    { id: 'e5', name: 'Color Curves', category: 'color' },
    { id: 'e6', name: 'Color Balance', category: 'color' },
  ],
  blur: [
    { id: 'e7', name: 'Gaussian Blur', category: 'blur' },
    { id: 'e8', name: 'Camera Lens Blur', category: 'blur' },
    { id: 'e9', name: 'Directional Blur', category: 'blur' },
  ],
  keying: [
    { id: 'e10', name: 'Ultra Key', category: 'keying' },
    { id: 'e11', name: 'Color Key', category: 'keying' },
  ],
  distortion: [
    { id: 'e12', name: 'Lens Distortion', category: 'distortion' },
    { id: 'e13', name: 'Spherize', category: 'distortion' },
    { id: 'e14', name: 'Twirl', category: 'distortion' },
  ],
  generative: [
    { id: 'e15', name: 'Fractal Noise', category: 'generative' },
    { id: 'e16', name: 'CC Particle Systems II', category: 'generative' },
  ],
  stylize: [
    { id: 'e17', name: 'Drop Shadow', category: 'stylize' },
    { id: 'e18', name: 'Posterize', category: 'stylize' },
  ],
  utility: [
    { id: 'e19', name: 'Set Matte', category: 'utility' },
    { id: 'e20', name: 'Fill', category: 'utility' },
    { id: 'e21', name: 'Roughen Edges', category: 'utility' },
  ],
};

const EFFECT_CONTROLS: Record<string, Array<{ param: string; label: string; min: number; max: number; default: number; unit: string }>> = {
  'Lumetri Color': [
    { param: 'temperature', label: 'Temperature', min: -100, max: 100, default: 0, unit: '°' },
    { param: 'tint', label: 'Tint', min: -100, max: 100, default: 0, unit: '' },
    { param: 'exposure', label: 'Exposure', min: -5, max: 5, default: 0, unit: 'stops' },
    { param: 'contrast', label: 'Contrast', min: -100, max: 100, default: 0, unit: '%' },
    { param: 'highlights', label: 'Highlights', min: -100, max: 100, default: 0, unit: '%' },
    { param: 'shadows', label: 'Shadows', min: -100, max: 100, default: 0, unit: '%' },
    { param: 'saturation', label: 'Saturation', min: -100, max: 100, default: 0, unit: '%' },
  ],
  'Gaussian Blur': [
    { param: 'blurriness', label: 'Blurriness', min: 0, max: 100, default: 0, unit: 'px' },
    { param: 'blur_dimension', label: 'Dimension', min: 0, max: 1, default: 0, unit: '' },
  ],
  'Transform': [
    { param: 'position_x', label: 'Position X', min: -9999, max: 9999, default: 0, unit: 'px' },
    { param: 'position_y', label: 'Position Y', min: -9999, max: 9999, default: 0, unit: 'px' },
    { param: 'scale', label: 'Scale', min: 0, max: 1000, default: 100, unit: '%' },
    { param: 'rotation', label: 'Rotation', min: -360, max: 360, default: 0, unit: '°' },
    { param: 'opacity', label: 'Opacity', min: 0, max: 100, default: 100, unit: '%' },
  ],
};

const EffectControls: React.FC = () => {
  const { properties, setSelectedLayer, setPreference } = useAppStore();
  const [effectSearch, setEffectSearch] = useState('');
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>('color');
  const [effectParams, setEffectParams] = useState<Record<string, number>>({});

  const selectedLayer = properties.selectedLayer as { name?: string; effects?: Array<{ id: string; name: string; category?: string; parameters?: Record<string, number> }> } | null;
  const appliedEffects = selectedLayer?.effects ?? [];

  const filteredEffects = Object.values(SAMPLE_EFFECTS).flat().filter(e =>
    e.name.toLowerCase().includes(effectSearch.toLowerCase())
  );

  const handleApplyEffect = useCallback((effect: typeof filteredEffects[0]) => {
    if (!selectedLayer) return;
    // In a full implementation, this would call a backend route
    setPreference('lastAppliedEffect', effect.id);
  }, [selectedLayer, setPreference]);

  const handleParamChange = useCallback((param: string, value: number) => {
    setEffectParams(prev => ({ ...prev, [param]: value }));
  }, []);

  const selectedControlDefs = selectedEffectId ? (() => {
    const effect = Object.values(SAMPLE_EFFECTS).flat().find(e => e.id === selectedEffectId);
    return effect ? EFFECT_CONTROLS[effect.name] ?? [] : [];
  })() : [];

  return (
    <div className="effect-controls-dock shrink-0" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-1 border-b border-[var(--border)] bg-[var(--bg-2)] shrink-0" style={{ height: 28 }}>
        <span className="text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">Effect Controls</span>
        {selectedLayer && (
          <span className="text-[9px] text-[var(--accent)] truncate max-w-[120px]">{selectedLayer.name}</span>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: Effect browser */}
        <div className="w-48 border-r border-[var(--border)] flex flex-col overflow-hidden">
          {/* Search */}
          <div className="p-1.5 border-b border-[var(--border)]">
            <input
              type="text"
              placeholder="Search effects..."
              value={effectSearch}
              onChange={e => setEffectSearch(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-[10px] text-[var(--text)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Categories */}
          <div className="flex flex-wrap gap-0.5 p-1 border-b border-[var(--border)]">
            {EFFECT_CATEGORIES.map(cat => (
              <button key={cat.id}
                onClick={() => setExpandedCategory(expandedCategory === cat.id ? null : cat.id)}
                className={`text-[9px] px-1.5 py-0.5 rounded capitalize transition ${expandedCategory === cat.id ? 'bg-[var(--accent)]/20 text-[var(--accent)]' : 'text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-white/5'}`}>
                {cat.label}
              </button>
            ))}
          </div>

          {/* Effect list */}
          <div className="flex-1 overflow-y-auto">
            {EFFECT_CATEGORIES.filter(c => expandedCategory === c.id || !expandedCategory).flatMap(cat =>
              SAMPLE_EFFECTS[cat.id]?.map(effect => (
                <div key={effect.id}
                  onClick={() => setSelectedEffectId(effect.id)}
                  className={`flex items-center gap-1.5 px-2 py-1 text-[10px] cursor-pointer transition ${selectedEffectId === effect.id ? 'bg-[var(--accent)]/15 text-[var(--text)]' : 'text-[var(--text-dim)] hover:bg-white/5'}`}>
                  <span className="text-[9px] text-[var(--text-muted)]">▸</span>
                  {effect.name}
                </div>
              ))
            )}
            {filteredEffects.length === 0 && (
              <div className="text-[9px] text-[var(--text-muted)] text-center py-2">No effects found</div>
            )}
          </div>
        </div>

        {/* Right: Applied effects + parameters */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Applied effects stack */}
          <div className="border-b border-[var(--border)]">
            <div className="flex items-center justify-between px-2 py-1 bg-[var(--bg-2)]">
              <span className="text-[9px] text-[var(--text-dim)] uppercase tracking-wider">Applied Effects</span>
              <span className="text-[9px] text-[var(--text-muted)]">{appliedEffects.length}</span>
            </div>
            <div className="max-h-32 overflow-y-auto">
              {appliedEffects.length === 0 ? (
                <div className="text-[9px] text-[var(--text-muted)] text-center py-2">No effects applied</div>
              ) : (
                appliedEffects.map((fx, i) => (
                  <div key={fx.id}
                    onClick={() => setSelectedEffectId(fx.id)}
                    className={`flex items-center gap-2 px-2 py-0.5 text-[10px] cursor-pointer border-b border-[var(--border)] last:border-0 ${selectedEffectId === fx.id ? 'bg-[var(--accent)]/10 text-[var(--text)]' : 'text-[var(--text-dim)]'}`}>
                    <span className="text-[9px]">▸</span>
                    <span className="flex-1 truncate">{fx.name}</span>
                    <button onClick={e => { e.stopPropagation(); /* remove effect */ }}
                      className="text-[9px] text-red-400 hover:text-red-300">✕</button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Parameter controls */}
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {selectedEffectId ? (
              <>
                <div className="text-[9px] font-semibold text-[var(--accent)] uppercase tracking-wider">
                  {appliedEffects.find(e => e.id === selectedEffectId)?.name ?? 'Effect Controls'}
                </div>
                {selectedControlDefs.map(def => (
                  <div key={def.param} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <label className="text-[var(--text-dim)]">{def.label}</label>
                      <span className="text-[9px] text-[var(--text-muted)] font-mono">
                        {effectParams[def.param] ?? def.default}{def.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={def.min}
                      max={def.max}
                      step={def.max - def.min > 100 ? 1 : 0.1}
                      value={effectParams[def.param] ?? def.default}
                      onChange={e => handleParamChange(def.param, parseFloat(e.target.value))}
                      className="w-full h-1 appearance-none bg-[var(--bg-3)] rounded-full outline-none
                        &::-webkit-slider-thumb { appearance: none; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); cursor: pointer; }"
                    />
                    {/* Keyframe button */}
                    <div className="flex justify-end">
                      <button className="text-[8px] text-[var(--text-muted)] hover:text-[var(--accent)] transition"
                        onClick={() => {/* add keyframe for this param */ }}>
                        + keyframe
                      </button>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <div className="text-[9px] text-[var(--text-muted)] text-center py-4 italic">
                Select an effect to edit parameters
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EffectControls;
