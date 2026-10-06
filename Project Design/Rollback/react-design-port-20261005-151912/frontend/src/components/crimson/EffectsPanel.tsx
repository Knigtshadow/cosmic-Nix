import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/api/api-client.ts';
import { useAppStore } from '@/stores/appStore.ts';

/* ── Effects Panel ─────────────────────────────────────────────────
   Connects to Flask backend /api/effects/list endpoint.
   Displays available effects with categories and parameters.
   ────────────────────────────────────────────────────────────────── */

interface EffectParameter {
  name: string;
  label: string;
  type: string;
  default: number;
  min: number;
  max: number;
  precision: number;
  unit: string;
  visible: boolean;
  animatable: boolean;
}

interface EffectDefinition {
  name: string;
  category: string;
  parameters: EffectParameter[];
}

interface EffectsResponse {
  success: boolean;
  count: number;
  effects: Record<string, EffectDefinition>;
}

export const EffectsPanel: React.FC = () => {
  const [effects, setEffects] = useState<Record<string, EffectDefinition>>({});
  const [categories, setCategories] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEffect, setSelectedEffect] = useState<EffectDefinition | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedClips = useAppStore((s) => s.timeline.selectedClips);

  const fetchEffects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.listEffects();
      setEffects((result as unknown as EffectsResponse).effects);
      const cats = new Set<string>();
      Object.values((result as unknown as EffectsResponse).effects).forEach((e) => {
        cats.add(e.category);
      });
      setCategories(['all', ...Array.from(cats).sort()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load effects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEffects();
  }, [fetchEffects]);

  const filteredEffects = Object.entries(effects).filter(([name, def]) => {
    const matchesCategory = activeCategory === 'all' || def.category === activeCategory;
    const matchesSearch = !searchQuery || name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleApplyEffect = async (effectName: string) => {
    if (selectedClips.length === 0) {
      alert('Select a clip first to apply an effect');
      return;
    }
    try {
      // Apply to first selected clip
      const clipId = selectedClips[0];
      await apiClient.addEffect(Number(clipId), {
        effect_name: effectName,
        effect_type: effects[effectName]?.category || 'unknown',
        parameters: JSON.stringify({}),
        order_index: 0,
      });
      alert(`Effect "${effectName}" applied to clip ${clipId}`);
    } catch (e) {
      alert(`Failed to apply effect: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  };

  const getCategoryIcon = (category: string) => {
    const icons: Record<string, string> = {
      blur_sharpen: 'Blur',
      color_correction: 'Color',
      distort: 'Distort',
      noise_grain: 'Noise',
      stylize: 'Style',
      transition: 'Transition',
      generate: 'Generate',
      keying: 'Key',
      particle: 'Particle',
      audio: 'Audio',
    };
    return icons[category] || category;
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-white/5">
        <h2 className="text-xs font-bold text-white/80 uppercase tracking-wider">Effects</h2>
        <button
          onClick={fetchEffects}
          className="px-2 py-1 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white/80 transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-white/5">
        <input
          type="text"
          placeholder="Search effects..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 placeholder-white/30 focus:outline-none focus:border-blue-500/50"
        />
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-1 p-2 border-b border-white/5">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-2 py-0.5 text-[9px] rounded transition-colors ${
              activeCategory === cat
                ? 'bg-blue-500/20 text-blue-400'
                : 'bg-white/5 text-white/40 hover:text-white/60'
            }`}
          >
            {cat.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div className="mx-3 mt-2 p-2 rounded bg-red-500/10 border border-red-500/20 text-red-400 text-[10px]">
          {error}
        </div>
      )}

      {/* Effects List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            Loading effects...
          </div>
        ) : filteredEffects.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-white/30 text-xs">
            No effects found
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {filteredEffects.map(([name, def]) => (
              <div
                key={name}
                className="group p-2 rounded bg-white/[0.02] hover:bg-white/[0.05] border border-transparent hover:border-white/5 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div
                    className="flex-1 cursor-pointer"
                    onClick={() => setSelectedEffect(selectedEffect?.name === name ? null : def)}
                  >
                    <div className="text-xs font-medium text-white/80">{name}</div>
                    <div className="text-[10px] text-white/40 mt-0.5">
                      {getCategoryIcon(def.category)} • {def.parameters.length} parameters
                    </div>
                  </div>
                  <button
                    onClick={() => handleApplyEffect(name)}
                    className="opacity-0 group-hover:opacity-100 px-2 py-1 text-[10px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-all"
                  >
                    Apply
                  </button>
                </div>

                {/* Expanded Parameters */}
                {selectedEffect?.name === name && (
                  <div className="mt-2 pt-2 border-t border-white/5 space-y-1">
                    {def.parameters.map((param) => (
                      <div key={param.name} className="flex items-center justify-between text-[10px]">
                        <span className="text-white/50">{param.label}</span>
                        <span className="text-white/30 font-mono">
                          {param.default} {param.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="p-2 border-t border-white/5 bg-white/[0.02]">
        <div className="text-[10px] text-white/40">
          {Object.keys(effects).length} effects available
          {selectedClips.length > 0 && (
            <span className="text-blue-400 ml-1">
              • Clip {selectedClips[0]} selected
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
