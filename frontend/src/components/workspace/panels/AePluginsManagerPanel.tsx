import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

export interface AeScannedPlugin {
  id: string;
  name: string;
  filename: string;
  kind: 'aex' | 'ffx' | 'csod' | 'cep' | 'jsx' | 'jsxbin' | 'zxp';
  path: string;
  relativePath: string;
  category: string;
  vendor: string;
  sizeKB: number;
  matchName: string;
  cosmicEngine: 'webgl2' | 'ai-neural' | 'ae-mfr' | 'ae-cep' | 'nix-script' | 'ae-jsxbin' | 'nix-helper';
  gpuAccelerated: boolean;
  installed: boolean;
  source?: string;
  flexAutoImported?: boolean;
  flexProduct?: { name?: string; bundleId?: string; version?: string };
}

interface ScanResponse {
  status: string;
  aeRoot: string;
  aeExists: boolean;
  counts: { aex: number; ffx: number; csod: number; cep: number; zxp?: number; total: number; installed: number };
  categories: string[];
  plugins: AeScannedPlugin[];
}

interface FlexStatus {
  status: string;
  manager: {
    installed: boolean;
    version: string;
    displayVersion: string;
    installPath: string;
    bridgeDir: string;
  };
  counts: { panels: number; effects: number; presets: number; shaders: number; scripts: number; total: number };
  syncedCount: number;
  lastSync: number;
  ignoredCount: number;
  bridgePendingEvents: number;
}

export interface AePluginsManagerPanelProps {
  onApplyPlugin?: (plugin: AeScannedPlugin) => void;
}

type KindFilter = 'all' | 'aex' | 'ffx' | 'cep' | 'flex' | 'zxp' | 'installed';

const ENGINE_LABEL: Record<string, string> = {
  webgl2: 'GPU Shader',
  'ai-neural': 'RTX AI',
  'ae-mfr': 'AE MFR',
  'ae-cep': 'CEP Panel',
  'nix-script': 'Script',
  'ae-jsxbin': 'JSXBIN',
  'nix-helper': 'Nix Helper',
};

const AePluginsManagerPanel: React.FC<AePluginsManagerPanelProps> = ({ onApplyPlugin }) => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const addClipEffect = useStudioStore((s) => s.addClipEffect);
  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);

  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [flex, setFlex] = useState<FlexStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [customPath, setCustomPath] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const fetchScan = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/ae/plugins/scan?limit=1500${force ? '&force=1' : ''}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()) as ScanResponse;
      if (d?.status === 'success') {
        setScan(d);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Plugin scan failed');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchFlex = useCallback(async () => {
    try {
      const res = await fetch('/api/ae/flex/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()) as FlexStatus;
      if (d?.status === 'success') setFlex(d);
    } catch {
      setFlex(null);
    }
  }, []);

  const syncFlex = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ae/flex/sync', { method: 'POST' });
      const d = await res.json();
      if (d?.status === 'success') {
        const parts = [`${d.added || 0} added`, `${d.updated || 0} updated`, `${d.removed || 0} removed`];
        setStatusMsg(`Flex synced into Cosmic Nix — ${parts.join(', ')}`);
        window.dispatchEvent(new CustomEvent('cx:plugins-updated'));
        await fetchScan(true);
        await fetchFlex();
      } else {
        setStatusMsg(d?.message || 'Flex sync failed');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Flex sync failed');
    } finally {
      setLoading(false);
    }
  }, [fetchScan, fetchFlex]);

  useEffect(() => {
    void fetchScan(false);
    void fetchFlex();
  }, [fetchScan, fetchFlex]);

  const installToggle = async (plugin: AeScannedPlugin) => {
    try {
      const endpoint = plugin.installed ? '/api/ae/plugins/uninstall' : '/api/ae/plugins/install';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: plugin.id }),
      });
      const d = await res.json();
      if (d?.status === 'success') {
        setScan((prev) => {
          if (!prev) return prev;
          const nextPlugins = prev.plugins.map((p) =>
            p.id === plugin.id ? { ...p, installed: !plugin.installed } : p
          );
          const installedCount = nextPlugins.filter((p) => p.installed).length;
          return {
            ...prev,
            counts: { ...prev.counts, installed: installedCount },
            plugins: nextPlugins,
          };
        });
        setStatusMsg(plugin.installed ? `Removed ${plugin.name}` : `Installed ${plugin.name} into Cosmic Nix`);
        window.dispatchEvent(new CustomEvent('cx:plugins-updated'));
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Install action failed');
    }
  };

  const handleImportCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPath.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/ae/plugins/import-path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: customPath.trim() }),
      });
      const d = await res.json();
      if (d?.status === 'success') {
        setStatusMsg(`Imported ${d.count} plugin(s) into Cosmic Nix`);
        setCustomPath('');
        window.dispatchEvent(new CustomEvent('cx:plugins-updated'));
        await fetchScan(true);
      } else {
        setStatusMsg(d?.message || 'Import failed');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  const handleZxpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/ae/plugins/install-zxp', { method: 'POST', body: form });
      const d = await res.json();
      if (d?.status === 'success') {
        setStatusMsg(`Installed ZXP “${d.package}” — ${d.count} asset(s) into After Effects`);
        window.dispatchEvent(new CustomEvent('cx:plugins-updated'));
        await fetchScan(true);
      } else {
        setStatusMsg(d?.message || 'ZXP install failed');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'ZXP install failed');
    } finally {
      setLoading(false);
    }
  };

  const applyToSelected = (plugin: AeScannedPlugin) => {
    if (onApplyPlugin) {
      onApplyPlugin(plugin);
      return;
    }
    const target = clips.find((c) => c.id === selectedClipId) ?? clips[0];
    if (!target) {
      setStatusMsg('Select a timeline layer first to apply effect');
      return;
    }
    setSelectedClipId(target.id);
    addClipEffect(target.id, plugin.name, plugin.category, {
      matchName: plugin.matchName,
      sourcePlugin: plugin.path,
    });
    setStatusMsg(`Applied ${plugin.name} -> ${target.name}`);
    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'effect' }));
  };

  const categoryItems = useMemo(() => {
    const cats = ['All', 'Keying', 'AI & Matte', 'Color Correction', 'Blur & Sharpen', 'Stylize', 'Distort'];
    if (scan?.categories) {
      for (const c of scan.categories) {
        if (!cats.includes(c)) cats.push(c);
      }
    }
    return cats.slice(0, 14).map((c) => ({ value: c, label: c }));
  }, [scan?.categories]);

  const filtered = useMemo(() => {
    const list = scan?.plugins ?? [];
    const q = query.trim().toLowerCase();
    return list
      .filter((p) => {
        if (kindFilter === 'installed' && !p.installed) return false;
        if (kindFilter === 'aex' && p.kind !== 'aex') return false;
        if (kindFilter === 'ffx' && p.kind !== 'ffx') return false;
        if (kindFilter === 'cep' && p.kind !== 'cep') return false;
        if (kindFilter === 'flex' && !p.flexAutoImported && p.vendor !== 'Flex Studio') return false;
        if (kindFilter === 'zxp' && p.kind !== 'zxp') return false;
        if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
        if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q) && !p.vendor.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .slice(0, 140);
  }, [scan?.plugins, kindFilter, categoryFilter, query]);

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">After Effects Plugins &amp; Effects Hub</div>

      <div className="ae-fx-card" style={{ padding: '7px 8px' }}>
        <div className="ae-fx-kv">
          <span>AE 2026 Disk Scan</span>
          <b>{scan ? `${scan.counts.aex} .aex · ${scan.counts.ffx} .ffx` : loading ? 'Scanning…' : 'Offline'}</b>
        </div>
        <div className="ae-fx-kv">
          <span>Installed in Cosmic Nix</span>
          <b style={{ color: '#22d3ee' }}>{scan?.counts.installed ?? 0} Active</b>
        </div>
        <div className="ae-fx-kv">
          <span>ZXP Packages</span>
          <b style={{ color: '#a78bfa' }}>{scan?.counts.zxp ?? 0} Installed</b>
        </div>
        <div className="ae-fx-kv">
          <span>Flex Product Manager</span>
          <b style={{ color: flex?.manager.installed ? '#22d3ee' : '#94a3b8' }}>
            {flex
              ? flex.manager.installed
                ? `v${flex.manager.version || '?'} · ${flex.counts.total} assets`
                : 'Not installed'
              : 'Checking…'}
          </b>
        </div>
        <div className="ae-fx-kv">
          <span>Flex ↔ Cosmic Nix</span>
          <b style={{ color: '#34d399' }}>
            {flex?.syncedCount ?? 0} synced
            {flex?.bridgePendingEvents ? ` · ${flex.bridgePendingEvents} queued` : ''}
          </b>
        </div>
      </div>

      <HorizontalBarrelWheelPicker<KindFilter>
        ariaLabel="AE Plugin Kind Filter"
        items={[
          { value: 'all', label: `All (${scan?.counts.total ?? 0})` },
          { value: 'aex', label: `.aex (${scan?.counts.aex ?? 0})` },
          { value: 'ffx', label: `.ffx (${scan?.counts.ffx ?? 0})` },
          { value: 'cep', label: `.cep (${scan?.counts.cep ?? 0})` },
          { value: 'flex', label: `Flex (${flex?.counts.total ?? 0})` },
          { value: 'zxp', label: `.zxp (${scan?.counts.zxp ?? 0})` },
          { value: 'installed', label: `Installed (${scan?.counts.installed ?? 0})` },
        ]}
        value={kindFilter}
        height={24}
        itemWidth={92}
        onChange={(_i, val) => setKindFilter(val)}
      />

      <div style={{ marginTop: 6 }}>
        <HorizontalBarrelWheelPicker<string>
          ariaLabel="AE Plugin Category Filter"
          items={categoryItems}
          value={categoryFilter}
          height={22}
          itemWidth={98}
          onChange={(_i, val) => setCategoryFilter(val)}
        />
      </div>

      <input
        className="noir-input"
        style={{ marginTop: 6 }}
        placeholder="Search AE plugins (e.g. Keylight, DeepGlow, Blur…)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <form onSubmit={handleImportCustom} style={{ display: 'flex', gap: 4, marginTop: 6 }}>
        <input
          className="noir-input"
          placeholder="Install custom .aex / .ffx / .zxp path or folder…"
          value={customPath}
          onChange={(e) => setCustomPath(e.target.value)}
        />
        <button type="submit" className="ae-mini-btn is-primary" disabled={loading || !customPath.trim()}>
          Import
        </button>
        <button type="button" className="ae-mini-btn" title="Rescan After Effects 2026" onClick={() => void fetchScan(true)}>
          ↻
        </button>
        <button
          type="button"
          className="ae-mini-btn"
          title="Read Flex Product Manager installs and register every Flex panel, effect, preset and script in Cosmic Nix"
          onClick={() => void syncFlex()}
          disabled={loading}
        >
          Flex ↻
        </button>
      </form>

      <label
        className="ae-mini-btn"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 6, cursor: loading ? 'default' : 'pointer' }}
        title="Install a signed .zxp package built for After Effects (unpacks .aex / .ffx / CEP / scripts)"
      >
        {loading ? 'Installing…' : '⬆ Install .zxp package'}
        <input
          type="file"
          accept=".zxp"
          hidden
          disabled={loading}
          onChange={(e) => void handleZxpUpload(e)}
        />
      </label>

      {statusMsg && <div className="ae-panel-status" style={{ marginTop: 5 }}>{statusMsg}</div>}

      <div className="noir-plugin-list">
        {filtered.map((p) => (
          <div key={p.id} className={`noir-plugin-row ${p.installed ? 'is-installed' : ''}`}>
            <div className="noir-plugin-main">
              <div className="noir-plugin-name" title={p.path}>{p.name}</div>
              <div className="noir-plugin-meta">
                <span>.{p.kind}</span>
                <span>·</span>
                <span>{p.category}</span>
                <span>·</span>
                <span className={`noir-engine-pill is-${p.cosmicEngine}`}>{ENGINE_LABEL[p.cosmicEngine]}</span>
              </div>
            </div>
            <div className="noir-plugin-actions">
              <button
                type="button"
                className={`ae-mini-btn ${p.installed ? 'is-active' : ''}`}
                onClick={() => void installToggle(p)}
                title={p.installed ? 'Uninstall from Cosmic Nix' : 'Install into Cosmic Nix Effects Browser'}
              >
                {p.installed ? '✓ Installed' : '+ Install'}
              </button>
              <button
                type="button"
                className="ae-mini-btn is-primary"
                onClick={() => applyToSelected(p)}
                title={`Apply ${p.name} directly onto selected layer`}
              >
                Apply
              </button>
            </div>
          </div>
        ))}
        {!loading && filtered.length === 0 && (
          <div className="noir-empty-hint" style={{ marginTop: 14 }}>
            No After Effects plugins match current filter.
          </div>
        )}
      </div>
    </div>
  );
};

export default AePluginsManagerPanel;
