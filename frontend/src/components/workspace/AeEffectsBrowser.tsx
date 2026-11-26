import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AE_EFFECT_CATEGORIES, AE_PRESET_FOLDERS } from '@/data/aeUiData';
import HorizontalBarrelWheelPicker from './ui/HorizontalBarrelWheelPicker';
import type { AeScannedPlugin } from './panels/AePluginsManagerPanel';

/* ═══════════════════════════════════════════════════════════════════════
   Effects & Presets browser — mirrors AE's Effects & Presets panel.
   Shows real GPU/AI effects + user-installed AE 2026 (.aex / .ffx) plugins
   loaded live from `/api/ae/plugins/installed`.
   ═══════════════════════════════════════════════════════════════════════ */

interface BackendEffect {
  name: string;
  category: string;
  notes?: string;
  params?: Array<{ label?: string; type?: string; animatable?: boolean }>;
}

export interface AeEffectsBrowserProps {
  onApply?: (
    name: string,
    kind: 'effect' | 'preset',
    meta?: { matchName?: string; sourcePlugin?: string }
  ) => void;
}

const localEffectCount = Object.values(AE_EFFECT_CATEGORIES).reduce((n, a) => n + a.length, 0);
const totalPresets = AE_PRESET_FOLDERS.reduce((n, f) => n + f.count, 0);

const AeEffectsBrowser: React.FC<AeEffectsBrowserProps> = ({ onApply }) => {
  const [mode, setMode] = useState<'effects' | 'presets'>('effects');
  const [query, setQuery] = useState('');
  const [backendEffects, setBackendEffects] = useState<BackendEffect[] | null>(null);
  const [installedPlugins, setInstalledPlugins] = useState<AeScannedPlugin[]>([]);
  const [source, setSource] = useState<'loading' | 'engine' | 'local'>('loading');
  const [open, setOpen] = useState<Record<string, boolean>>({
    'Installed AE Plugins': true,
    'AI & Matte': true,
    Keying: true,
    Transform: true,
    Behaviors: true,
    Text: true,
  });

  const loadInstalled = useCallback(() => {
    fetch('/api/ae/plugins/installed')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.status === 'success' && Array.isArray(d.installed)) {
          setInstalledPlugins(d.installed);
        }
      })
      .catch(() => {});
  }, []);

  /* Live backend engine catalog + installed AE 2026 plugins */
  useEffect(() => {
    let alive = true;
    fetch('/api/effects-vfx/browser')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!alive) return;
        if (d.success && Array.isArray(d.effects) && d.effects.length) {
          setBackendEffects(d.effects);
          setSource('engine');
        } else setSource('local');
      })
      .catch(() => { if (alive) setSource('local'); });

    loadInstalled();
    const onUpdated = () => loadInstalled();
    window.addEventListener('cx:plugins-updated', onUpdated);
    return () => {
      alive = false;
      window.removeEventListener('cx:plugins-updated', onUpdated);
    };
  }, [loadInstalled]);

  const q = query.toLowerCase().trim();

  const matchingInstalled = useMemo(() => {
    return installedPlugins.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [installedPlugins, q]);

  const effectGroups = useMemo(() => {
    const out: Record<string, Array<{ name: string; effect?: BackendEffect }>> = {
      'AI & Matte': [
        { name: 'Roto Brush / AI Isolate Background' },
        { name: 'AI Background Remover' },
        { name: 'Object Matte' },
      ].filter((e) => !q || e.name.toLowerCase().includes(q) || 'ai matte'.includes(q)),
    };
    if (out['AI & Matte'].length === 0) delete out['AI & Matte'];

    if (backendEffects?.length) {
      for (const e of backendEffects) {
        if (q && !e.name.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) continue;
        (out[e.category] ??= []).push({ name: e.name, effect: e });
      }
    } else {
      for (const [cat, items] of Object.entries(AE_EFFECT_CATEGORIES)) {
        const match = q ? items.filter((i) => i.toLowerCase().includes(q)) : items;
        for (const name of match) (out[cat] ??= []).push({ name });
      }
    }
    return out;
  }, [backendEffects, q]);

  const presetGroups = useMemo(() => {
    const out: Array<{ name: string; count: number; examples: string[] }> = [];
    for (const f of AE_PRESET_FOLDERS) {
      const examples = q ? f.examples.filter((e) => e.toLowerCase().includes(q)) : f.examples;
      if (q && !f.name.toLowerCase().includes(q) && examples.length === 0) continue;
      out.push({ name: f.name, count: f.count, examples });
    }
    return out;
  }, [q]);

  const totalEffects = backendEffects?.length ?? localEffectCount;
  const resultCount = mode === 'effects'
    ? Object.values(effectGroups).reduce((n, a) => n + a.length, 0) + matchingInstalled.length
    : presetGroups.reduce((n, g) => n + g.count, 0);

  return (
    <div className="noir-side-scroll">
      <HorizontalBarrelWheelPicker
        ariaLabel="Effects or Presets mode"
        items={[
          { value: 'effects', label: `Effects (${totalEffects})` },
          { value: 'presets', label: `Presets (${totalPresets})` },
        ]}
        value={mode}
        height={26}
        itemWidth={98}
        onChange={(_idx, val) => setMode(val as 'effects' | 'presets')}
      />
      <div className="ae-fx-source" style={{ justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span className={`noir-live-dot ${source === 'engine' ? '' : 'is-off'}`} />
          {source === 'engine' ? 'GPU/AI Engine · live' : source === 'loading' ? 'Connecting…' : 'AE catalog'}
        </span>
        <button
          type="button"
          className="ae-mini-btn is-primary"
          style={{ height: 18, fontSize: 9.5, padding: '0 6px' }}
          onClick={() => window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'plugins' }))}
          title="Scan & install real After Effects 2026 .aex / .ffx plugins"
        >
          + AE Plugins ({installedPlugins.length})
        </button>
      </div>

      <input
        className="noir-input"
        placeholder={mode === 'effects' ? 'Search effects, keying, AI roto…' : 'Search animation presets…'}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginTop: 8 }}
      />
      <div className="noir-side-title" style={{ marginTop: 10 }}>{resultCount} results</div>

      {mode === 'effects' && matchingInstalled.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <button
            className="ae-fx-cat"
            onClick={() => setOpen((o) => ({ ...o, 'Installed AE Plugins': !o['Installed AE Plugins'] }))}
          >
            <span className="ae-fx-caret">{open['Installed AE Plugins'] ? '▾' : '▸'}</span>
            <span style={{ flex: 1, textAlign: 'left', color: '#22d3ee' }}>Installed AE Plugins</span>
            <span className="ae-fx-count">{matchingInstalled.length}</span>
          </button>
          {open['Installed AE Plugins'] && (
            <div className="ae-fx-items">
              {matchingInstalled.map((p) => (
                <button
                  key={p.id}
                  className="ae-fx-item"
                  onClick={() =>
                    onApply?.(p.name, p.kind === 'ffx' ? 'preset' : 'effect', {
                      matchName: p.matchName,
                      sourcePlugin: p.path,
                    })
                  }
                  title={`AE ${p.kind.toUpperCase()}: ${p.filename} (${p.category})`}
                >
                  <span className="ae-fx-dot" style={{ background: '#22d3ee' }} />
                  <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.name}
                  </span>
                  <span className="ae-fx-count">.{p.kind}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'effects' && Object.entries(effectGroups).map(([cat, items]) => (
        <div key={cat} style={{ marginBottom: 6 }}>
          <button className="ae-fx-cat" onClick={() => setOpen((o) => ({ ...o, [cat]: !o[cat] }))}>
            <span className="ae-fx-caret">{open[cat] ? '▾' : '▸'}</span>
            <span style={{ flex: 1, textAlign: 'left' }}>{cat}</span>
            <span className="ae-fx-count">{items.length}</span>
          </button>
          {open[cat] && (
            <div className="ae-fx-items">
              {items.map(({ name, effect }) => (
                <button
                  key={name}
                  className="ae-fx-item"
                  onClick={() => onApply?.(name, 'effect')}
                  title={effect?.params?.length ? `${effect.params.length} parameters · ${effect.notes || name}` : `Apply ${name}`}
                >
                  <span className="ae-fx-dot" />
                  <span>{name}</span>
                  {effect?.params?.length ? <span className="ae-fx-count">{effect.params.length}</span> : null}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      {mode === 'presets' && presetGroups.map((folder) => (
        <div key={folder.name} style={{ marginBottom: 6 }}>
          <button className="ae-fx-cat" onClick={() => setOpen((o) => ({ ...o, [folder.name]: !o[folder.name] }))}>
            <span className="ae-fx-caret">{open[folder.name] ? '▾' : '▸'}</span>
            <span style={{ flex: 1, textAlign: 'left' }}>{folder.name}</span>
            <span className="ae-fx-count">{folder.count}</span>
          </button>
          {open[folder.name] && (
            <div className="ae-fx-items">
              {folder.examples.map((name) => (
                <button key={name} className="ae-fx-item" onClick={() => onApply?.(name, 'preset')} title={`Apply ${name}`}>
                  <span className="ae-fx-dot ae-fx-dot--preset" />
                  <span>{name.replace(/\.ffx$/, '')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      {resultCount === 0 && (
        <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, textAlign: 'center', marginTop: 20 }}>
          No {mode} match “{query}”
        </div>
      )}
    </div>
  );
};

export default AeEffectsBrowser;
