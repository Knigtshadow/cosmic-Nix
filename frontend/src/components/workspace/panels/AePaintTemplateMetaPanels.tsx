import React, { useEffect, useState } from 'react';
import { RenderDeviceInfo, useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { WebGL2EffectPipeline } from '@/engine/WebGL2EffectPipeline';
import { AE_LABEL_COLORS } from '../timeline/types';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

export const AePaintPanel: React.FC = () => {
  const paint = useStudioStore((s) => s.paint);
  const setPaint = useStudioStore((s) => s.setPaint);
  const { opacity, flow, color, channels, duration } = paint;

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Paint Settings</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Stroke Properties</div>
        <label className="ae-panel-field">
          <span>Foreground Color</span>
          <input type="color" className="ae-color-wide" value={color} onChange={(e) => setPaint({ color: e.target.value })} />
        </label>
        <label className="ae-panel-field" style={{ marginTop: 8 }}>
          <span>Opacity ({opacity}%)</span>
          <input type="range" className="noir-slider" min={0} max={100} value={opacity} onChange={(e) => setPaint({ opacity: Number(e.target.value) })} />
        </label>
        <label className="ae-panel-field">
          <span>Flow ({flow}%)</span>
          <input type="range" className="noir-slider" min={1} max={100} value={flow} onChange={(e) => setPaint({ flow: Number(e.target.value) })} />
        </label>
        <div className="ae-panel-field" style={{ marginTop: 6 }}>
          <span>Channels</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Paint channels"
            items={['RGBA', 'RGB', 'Alpha']}
            value={channels}
            height={26}
            itemWidth={82}
            onChange={(_idx, val) => setPaint({ channels: val as any })}
          />
        </div>
        <div className="ae-panel-field" style={{ marginTop: 6 }}>
          <span>Duration</span>
          <HorizontalBarrelWheelPicker
            ariaLabel="Paint stroke duration"
            items={['Constant', 'Single Frame', 'Write On', 'Custom']}
            value={duration}
            height={26}
            itemWidth={86}
            onChange={(_idx, val) => setPaint({ duration: val as any })}
          />
        </div>
      </div>
    </div>
  );
};

export const AeBrushesPanel: React.FC = () => {
  const paint = useStudioStore((s) => s.paint);
  const setPaint = useStudioStore((s) => s.setPaint);
  const { diameter, hardness, spacing, roundness, angle, flow } = paint;

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Brushes</div>
      <div className="ae-fx-card">
        <div className="ae-grid-4">
          {[
            { name: 'Hard', d: 18, h: 100 },
            { name: 'Soft', d: 42, h: 25 },
            { name: 'Air', d: 64, h: 10 },
            { name: 'Chisel', d: 28, h: 95 },
          ].map((preset) => (
            <button
              key={preset.name}
              type="button"
              className="ae-mini-btn"
              onClick={() => setPaint({ diameter: preset.d, hardness: preset.h })}
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="ae-brush-preview">
          {/* Spacing produces overlapping dabs along a stroke — the real brush physics. */}
          {Array.from({ length: Math.max(2, Math.ceil(100 / Math.max(1, spacing))) }).map((_, i) => (
            <div
              key={i}
              className="ae-brush-dab"
              style={{
                position: 'absolute',
                left: `${6 + i * Math.max(3, spacing * 0.45)}px`,
                width: Math.min(54, Math.max(8, diameter)),
                height: Math.min(54, Math.max(8, Math.round(diameter * (roundness / 100)))),
                opacity: Math.max(0.25, Math.min(1, flow / 100)),
                transform: `rotate(${angle}deg)`,
                boxShadow: `0 0 ${Math.round((100 - hardness) * 0.25)}px ${paint.color}`,
                background: paint.color,
              }}
            />
          ))}
        </div>

        <label className="ae-panel-field"><span>Diameter ({diameter}px)</span><input type="range" className="noir-slider" min={1} max={120} value={diameter} onChange={(e) => setPaint({ diameter: Number(e.target.value) })} /></label>
        <label className="ae-panel-field"><span>Hardness ({hardness}%)</span><input type="range" className="noir-slider" min={0} max={100} value={hardness} onChange={(e) => setPaint({ hardness: Number(e.target.value) })} /></label>
        <label className="ae-panel-field"><span>Roundness ({roundness}%)</span><input type="range" className="noir-slider" min={10} max={100} value={roundness} onChange={(e) => setPaint({ roundness: Number(e.target.value) })} /></label>
        <label className="ae-panel-field"><span>Angle ({angle}°)</span><input type="range" className="noir-slider" min={-180} max={180} value={angle} onChange={(e) => setPaint({ angle: Number(e.target.value) })} /></label>
        <label className="ae-panel-field"><span>Spacing ({spacing}%)</span><input type="range" className="noir-slider" min={1} max={100} value={spacing} onChange={(e) => setPaint({ spacing: Number(e.target.value) })} /></label>
      </div>
    </div>
  );
};

export const AeEssentialGraphicsPanel: React.FC = () => {
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const setNodeParams = useStudioStore((s) => s.setNodeParams);
  const updateClip = useStudioStore((s) => s.updateClip);
  const [status, setStatus] = useState('Package Essential Properties for MOGRT export');
  const titleClip = clips.find((c) => c.type === 'text');

  const exportMogrt = () => {
    const json = JSON.stringify(
      {
        magic: 'CNIX_MOGRT_V1',
        masterComp: composition.name,
        controls: [
          { label: 'Main Title', value: titleClip?.textConfig?.content ?? '' },
          { label: 'Exposure EV', value: nodeParams.exposure },
          { label: 'Contrast', value: nodeParams.contrast },
        ],
      },
      null,
      2
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${composition.name.replace(/\s+/g, '_')}.mogrt.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Exported Motion Graphics Template (.mogrt.json)');
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Essential Graphics</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Master: {composition.name}</div>
        {titleClip?.textConfig && (
          <label className="ae-panel-field">
            <span>Primary Title Source</span>
            <input
              className="noir-input"
              value={titleClip.textConfig.content}
              onChange={(e) => updateClip(titleClip.id, { textConfig: { ...titleClip.textConfig!, content: e.target.value } })}
            />
          </label>
        )}
        <label className="ae-panel-field" style={{ marginTop: 8 }}>
          <span>Master Exposure ({nodeParams.exposure.toFixed(2)} EV)</span>
          <input type="range" className="noir-slider" min={-4} max={4} step={0.05} value={nodeParams.exposure} onChange={(e) => setNodeParams({ exposure: Number(e.target.value) })} />
        </label>
        <button type="button" className="ae-mini-btn is-primary" style={{ width: '100%', marginTop: 10 }} onClick={exportMogrt}>
          Export Motion Graphics Template
        </button>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};

export const AeFlowchartPanel: React.FC = () => {
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const setSelectedClipId = useStudioStore((s) => s.setSelectedClipId);

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Composition Flowchart</div>
      <div className="ae-flowchart-root">
        <div className="ae-flow-comp">{composition.name} ({clips.length} layers)</div>
        <div className="ae-flow-children">
          {clips.map((c, idx) => {
            const parent = clips.find((p) => p.id === c.parentId);
            return (
              <button
                key={c.id}
                type="button"
                className={`ae-flow-node ${c.id === selectedClipId ? 'is-selected' : ''}`}
                style={{ borderLeft: `3px solid ${c.labelColor || '#a855f7'}` }}
                onClick={() => setSelectedClipId(c.id)}
              >
                <span>#{idx + 1} {c.name}</span>
                {parent && <em>@ {parent.name}</em>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const AeMediaBrowserPanelInner: React.FC = () => {
  const addClipToTrack = useStudioStore((s) => s.addClipToTrack);
  const [files, setFiles] = useState<Array<{ name: string; path: string; ext: string; sizeBytes: number }>>([]);
  const [dir, setDir] = useState('');
  const [dirInput, setDirInput] = useState('');

  const browseDirectory = React.useCallback(async (targetDir?: string) => {
    try {
      if (window.electronAPI?.readDir) {
        const res = await window.electronAPI.readDir(targetDir);
        if (res.status === 'success') {
          setFiles(res.files);
          setDir(res.directory);
          return;
        }
      }
    } catch {
      /* fallback to Flask bridge */
    }
    try {
      const r = await fetch('/api/bridge/read-dir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetDir ? { dirPath: targetDir } : {}),
      });
      const d = await r.json();
      if (d?.status === 'success') {
        setFiles(d.files || []);
        setDir(d.directory || '');
      }
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void browseDirectory();
  }, [browseDirectory]);

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Media Browser · {dir ? dir.split(/[\\/]/).pop() : 'Uploads'}</div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        <input
          type="text"
          className="noir-input"
          placeholder={dir || 'Folder path…'}
          value={dirInput}
          onChange={(e) => setDirInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void browseDirectory(dirInput.trim() || undefined); }}
        />
        <button type="button" className="ae-mini-btn" onClick={() => void browseDirectory(dirInput.trim() || undefined)}>
          Go
        </button>
      </div>
      {files.length === 0 ? (
        <div className="noir-empty-hint">No local media files indexed in directory yet.</div>
      ) : (
        files.map((f) => (
          <div key={f.path} className="noir-asset-row" onClick={() => addClipToTrack({ name: f.name, path: f.path, ext: f.ext }, 'track-v2', usePlayheadStore.getState().currentFrame)}>
            <div className="noir-asset-thumb" style={{ background: 'linear-gradient(135deg,#0e7490,#22d3ee)' }}>+</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="noir-asset-name">{f.name}</div>
              <div className="noir-asset-meta">{(f.sizeBytes / 1024).toFixed(0)} KB · Click to add</div>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

export const AeMediaBrowserPanel = React.memo(AeMediaBrowserPanelInner);

const AeLibrariesPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Libraries &amp; Layer Palette</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Apply Label Color</div>
        <div className="ae-lib-swatches">
          {AE_LABEL_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              title={`${c.name} (${c.hex})`}
              className="ae-lib-swatch"
              style={{ backgroundColor: c.hex }}
              onClick={() => selected && updateClip(selected.id, { labelColor: c.hex })}
            />
          ))}
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Quick Layer Generators</div>
        <div className="ae-grid-2">
          {(['text', 'solid', 'shape', 'null', 'adjustment'] as const).map((kind) => (
            <button key={kind} type="button" className="ae-mini-btn" onClick={() => addGeneratedLayer(kind, usePlayheadStore.getState().currentFrame)}>
              + New {kind.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AeLibrariesPanel = React.memo(AeLibrariesPanelInner);

interface EngineAuditItem {
  id: string;
  name: string;
  status: 'ready' | 'partial' | 'missing';
  detail: string;
}

interface EngineAuditReport {
  summary: { readyCount: number; partialCount: number; missingCount: number; totalEngines: number };
  engines: EngineAuditItem[];
  missingModels: string[];
  missingPackages: string[];
}

export const AeMetadataPanel: React.FC = () => {
  const composition = useStudioStore((s) => s.composition);
  const renderBackend = useStudioStore((s) => s.renderBackend);
  const setRenderBackend = useStudioStore((s) => s.setRenderBackend);
  const deviceInfo = useStudioStore((s) => s.deviceInfo);
  const setDeviceInfo = useStudioStore((s) => s.setDeviceInfo);
  const telemetry = useStudioStore((s) => s.telemetry);
  const renderStats = useStudioStore((s) => s.renderStats);
  const setComposition = useStudioStore((s) => s.setComposition);

  const [hw, setHw] = useState<RenderDeviceInfo | null>(deviceInfo);
  const [audit, setAudit] = useState<EngineAuditReport | null>(null);
  const [author, setAuthor] = useState('Cosmic Nix Studio');
  const [tags, setTags] = useState('noir, compositor, ae-parity');
  const [benchStatus, setBenchStatus] = useState<string | null>(null);
  const [benching, setBenching] = useState(false);

  const glInfo = WebGL2EffectPipeline.getRendererInfo();

  useEffect(() => {
    let alive = true;
    fetch('/api/system/engines-audit')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.status === 'success') setAudit(d as EngineAuditReport);
      })
      .catch(() => {});

    const poll = async () => {
      try {
        const res = await fetch('/api/system/hardware-telemetry');
        if (res.ok) {
          const data = (await res.json()) as RenderDeviceInfo;
          if (!alive) return;
          const merged: RenderDeviceInfo = {
            ...data,
            webglRenderer: glInfo.available ? glInfo.renderer : 'Unavailable',
          };
          setHw(merged);
          setDeviceInfo(merged);
          return;
        }
      } catch {
        // Fallback to electronAPI probe below
      }
      window.electronAPI?.getEngineDeviceInfo?.().then((res) => {
        if (!alive || res.status !== 'success') return;
        const fallbackInfo: RenderDeviceInfo = {
          backend: res.backend || 'webgl2-gpu',
          cudaCompiled: Boolean(res.cudaCompiled),
          cudaAvailable: Boolean(res.cudaAvailable),
          deviceCount: res.cudaAvailable ? 1 : 0,
          deviceName: res.deviceName || glInfo.renderer || 'CPU',
          computeCapability: res.computeCapability || '',
          totalVramMB: res.totalVramMB || 0,
          freeVramMB: res.freeVramMB || 0,
          usedVramMB: res.usedVramMB || 0,
          cpuThreads: res.cpuThreads || navigator.hardwareConcurrency || 1,
          openclAvailable: res.openclAvailable,
          openclDevice: res.openclDevice,
          nvencAvailable: res.nvencAvailable,
          hevcNvencAvailable: res.hevcNvencAvailable,
          driverVersion: res.driverVersion,
          gpuUtilizationPct: res.gpuUtilizationPct,
          gpuTemperatureC: res.gpuTemperatureC,
          aeInstalled: res.aeInstalled,
          aeVersion: res.aeVersion,
          aeMfrSupported: res.aeMfrSupported,
          aiDaemonOnline: res.aiDaemonOnline,
          aiDevice: res.aiDevice,
          webglRenderer: glInfo.available ? glInfo.renderer : 'Unavailable',
        };
        setHw(fallbackInfo);
        setDeviceInfo(fallbackInfo);
      }).catch(() => {});
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [glInfo.available, glInfo.renderer, setDeviceInfo]);

  const runNvencBenchmark = async () => {
    setBenching(true);
    setBenchStatus('Benchmarking RTX 5050 NVENC (1080p)...');
    try {
      const r = await fetch('/api/performance/gpu/encode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codec: 'h264_nvenc' }),
      });
      const d = await r.json();
      if (d?.success && d.result) {
        setBenchStatus(`${d.result.encoder}: ${d.result.fps} fps (${d.result.elapsed_ms} ms / 10f 1080p)`);
      } else {
        setBenchStatus(d?.error || 'Benchmark unavailable');
      }
    } catch (err) {
      setBenchStatus(err instanceof Error ? err.message : 'Benchmark failed');
    } finally {
      setBenching(false);
    }
  };

  const totalVram = hw?.totalVramMB || 0;
  const usedVram = hw?.usedVramMB || 0;
  const vramPct = totalVram > 0 ? Math.min(100, Math.round((usedVram / totalVram) * 100)) : 0;

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Engine Telemetry &amp; Metadata</div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Compute Backend Switcher</div>
        <HorizontalBarrelWheelPicker<'auto' | 'cuda' | 'cpu'>
          ariaLabel="Compute Backend Mode"
          items={[
            { value: 'auto', label: 'Auto (GPU)' },
            { value: 'cuda', label: 'GPU Shader' },
            { value: 'cpu', label: 'CPU Only' },
          ]}
          value={renderBackend}
          height={26}
          itemWidth={96}
          onChange={(_idx, val) => setRenderBackend(val)}
        />
        <div className="ae-fx-kv" style={{ marginTop: 6 }}>
          <span>Active Stage</span>
          <b>{telemetry.backend} · {telemetry.latencyMs.toFixed(1)} ms</b>
        </div>
        <div className="ae-fx-kv">
          <span>Frames (GPU / CPU)</span>
          <b>{renderStats.cudaFrames} / {renderStats.cpuFrames + renderStats.jsFallbackFrames}</b>
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />GPU Hardware (RTX / WebGL2)</div>
        <div className="ae-fx-kv"><span>GPU</span><b>{hw?.deviceName || glInfo.renderer || 'CPU'}</b></div>
        {hw?.driverVersion && (
          <div className="ae-fx-kv"><span>Driver / SM</span><b>{hw.driverVersion}{hw.computeCapability ? ` · SM ${hw.computeCapability}` : ''}</b></div>
        )}
        <div className="ae-fx-kv">
          <span>VRAM</span>
          <b>{totalVram > 0 ? `${usedVram} / ${totalVram} MB (${vramPct}%)` : 'Probing…'}</b>
        </div>
        {totalVram > 0 && (
          <div style={{ width: '100%', height: 5, borderRadius: 4, background: '#181b28', overflow: 'hidden', margin: '4px 0 6px' }}>
            <div style={{ width: `${vramPct}%`, height: '100%', background: 'linear-gradient(90deg, #a855f7, #22d3ee)' }} />
          </div>
        )}
        <div className="ae-fx-kv">
          <span>Load / Temp</span>
          <b>
            {hw?.gpuUtilizationPct != null ? `${hw.gpuUtilizationPct}%` : '—'} ·{' '}
            {hw?.gpuTemperatureC != null ? `${hw.gpuTemperatureC}°C` : '—'}
          </b>
        </div>
        <div className="ae-fx-kv"><span>WebGL2 Shader</span><b>{glInfo.available ? 'Active' : 'Offline'}</b></div>
        <div className="ae-fx-kv"><span>OpenCL UMat</span><b>{hw?.openclAvailable ? 'Ready' : 'Offline'}</b></div>
        <div className="ae-fx-kv">
          <span>NVENC Encode</span>
          <b>{hw?.nvencAvailable ? (hw?.hevcNvencAvailable ? 'H.264 + HEVC' : 'H.264 Ready') : 'Software'}</b>
        </div>
        <button
          type="button"
          className="ae-mini-btn is-primary"
          style={{ width: '100%', marginTop: 8 }}
          disabled={benching}
          onClick={runNvencBenchmark}
        >
          {benching ? 'Running NVENC Benchmark…' : 'Benchmark RTX 5050 NVENC'}
        </button>
        {benchStatus && <div className="ae-panel-status" style={{ marginTop: 4 }}>{benchStatus}</div>}
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />CPU, AE 2026 MFR &amp; AI Daemon</div>
        <div className="ae-fx-kv"><span>CPU Threads</span><b>{hw?.cpuThreads ?? navigator.hardwareConcurrency} Threads</b></div>
        <div className="ae-fx-kv"><span>After Effects 2026</span><b>{hw?.aeInstalled ? 'MFR Ready (aerender)' : 'Not Installed'}</b></div>
        <div className="ae-fx-kv"><span>AI ZeroMQ (:5555)</span><b>{hw?.aiDaemonOnline ? (hw?.aiDevice || 'Online') : 'Offline'}</b></div>
      </div>

      {audit && (
        <div className="ae-fx-card">
          <div className="ae-fx-card-head">
            <span className="ae-fx-card-dot" />
            <span>Backend Engine Audit</span>
            <span style={{ marginLeft: 'auto', fontSize: 10, fontFamily: 'monospace', color: '#94a3b8' }}>
              {audit.summary.readyCount}R · {audit.summary.partialCount}P · {audit.summary.missingCount}M
            </span>
          </div>
          {audit.engines.map((eng) => {
            const dotColor =
              eng.status === 'ready' ? '#34d399' : eng.status === 'partial' ? '#fbbf24' : '#f87171';
            return (
              <div key={eng.id} style={{ padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: '#e2e8f0' }}>{eng.name}</span>
                  <span style={{ fontSize: 9, fontFamily: 'monospace', textTransform: 'uppercase', color: dotColor }}>
                    {eng.status}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', paddingLeft: 12, marginTop: 1 }}>{eng.detail}</div>
              </div>
            );
          })}
        </div>
      )}

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />XMP Schema</div>
        <label className="ae-panel-field"><span>Creator</span><input className="noir-input" value={composition.creator ?? author} onChange={(e) => { setAuthor(e.target.value); setComposition({ creator: e.target.value }); }} /></label>
        <label className="ae-panel-field" style={{ marginTop: 6 }}><span>Keywords</span><input className="noir-input" value={composition.keywords ?? tags} onChange={(e) => { setTags(e.target.value); setComposition({ keywords: e.target.value }); }} /></label>
        <div className="ae-fx-kv" style={{ marginTop: 6 }}><span>Schema</span><b>CNIX_V5</b></div>
        <div className="ae-fx-kv"><span>Format</span><b>{composition.width}×{composition.height} · {composition.fps}fps</b></div>
      </div>
    </div>
  );
};
