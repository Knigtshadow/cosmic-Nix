import { useEffect, useMemo, useState } from 'react';

/* Live boot manifest: streams the real backend engine / tool / effect / model
   readiness into an After-Effects-style loading console. Items start as
   "loading" and flip to their true status as each probe resolves. */

export type BootItemStatus = 'loading' | 'ready' | 'partial' | 'missing';

export interface BootItem {
  id: string;
  group: string;
  label: string;
  detail: string;
  status: BootItemStatus;
}

export interface BootMeta {
  backendLive: boolean;
  deviceLabel: string;
  effectsCount: number;
  presetsCount: number;
  modelsLoaded: number;
  modelsTotal: number;
  systemsReady: number;
  aiDevice: string;
  seed: number;
}

const CATALOG: ReadonlyArray<Omit<BootItem, 'status'>> = [
  { id: 'flask_api', group: 'Core', label: 'Flask Standalone Backend API', detail: 'local sidecar' },
  { id: 'systems_1_25', group: 'Core', label: 'Modular Subsystems system1–system25', detail: '25 modules' },
  { id: 'renderer_webgl2', group: 'Core', label: 'WebGL2 / GPU Shader Renderer', detail: 'probing context' },
  { id: 'host_bridge', group: 'Core', label: 'Electron Native Host Bridge', detail: 'N-API bridge' },
  { id: 'cpp_napi_addon', group: 'Engines', label: 'Native C++ N-API Addon (cosmic_engine)', detail: 'CUDA / CPU' },
  { id: 'cuda_sdk_torch', group: 'Engines', label: 'CUDA Toolkit & PyTorch CUDA', detail: 'nvcc / nvrtc' },
  { id: 'ai_daemon_zmq', group: 'Engines', label: 'ZeroMQ AI Daemon (:5555)', detail: 'neural tasks' },
  { id: 'onnx_ml_engine', group: 'Engines', label: 'ONNX Runtime & Neural Weights', detail: '13 models' },
  { id: 'ai_agent_router', group: 'Engines', label: 'Hybrid Local + Cloud AI Agent', detail: 'planner' },
  { id: 'ffmpeg_nvenc', group: 'Media', label: 'FFmpeg Hardware Pipe (NVENC/NVDEC)', detail: 'codecs' },
  { id: 'opencl_gpu', group: 'Media', label: 'OpenCV OpenCL GPU Compute (UMat)', detail: 'UMat' },
  { id: 'after_effects_mfr', group: 'Media', label: 'After Effects MFR + Plugin Scanner', detail: '.aex / .ffx' },
  { id: 'effects_registry', group: 'Effects', label: 'Effects & Animation Preset Registry', detail: 'shaders' },
  { id: 'neural_weights', group: 'Effects', label: 'Neural Model Weights (SR / Roto / Depth)', detail: 'TorchScript + ONNX' },
  { id: 'runtime_libs', group: 'Effects', label: 'Runtime Libraries (torch / zmq / cv2 / av)', detail: 'python deps' },
];

const INITIAL_META: BootMeta = {
  backendLive: false,
  deviceLabel: 'Probing compute…',
  effectsCount: 0,
  presetsCount: 0,
  modelsLoaded: 0,
  modelsTotal: 13,
  systemsReady: 0,
  aiDevice: 'local',
  seed: 1,
};

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export function useBootManifest(active: boolean) {
  const [items, setItems] = useState<BootItem[]>(() => CATALOG.map((c) => ({ ...c, status: 'loading' as BootItemStatus })));
  const [meta, setMeta] = useState<BootMeta>(INITIAL_META);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const ac = new AbortController();
    const timers: number[] = [];

    const patch = (id: string, status: BootItemStatus, detail?: string, delay = 0) => {
      const apply = () => {
        if (!alive) return;
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status, detail: detail ?? it.detail } : it)));
      };
      if (delay > 0) timers.push(window.setTimeout(apply, delay));
      else apply();
    };

    // Local probes resolve immediately.
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      patch('renderer_webgl2', gl ? 'ready' : 'partial', gl ? 'WebGL2 hardware' : 'Canvas2D fallback');
    } catch {
      patch('renderer_webgl2', 'partial', 'Canvas2D fallback');
    }
    if (window.electronAPI?.getEngineDeviceInfo) {
      window.electronAPI
        .getEngineDeviceInfo()
        .then((info) => patch('host_bridge', info ? 'ready' : 'partial', info?.nativeLoaded ? 'native CUDA/C++' : 'host bridge'))
        .catch(() => patch('host_bridge', 'partial', 'standalone UI'));
    } else {
      patch('host_bridge', 'partial', 'standalone UI');
    }

    // Effects registry.
    fetch('/api/effects-vfx/browser', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return patch('effects_registry', 'missing', 'registry offline');
        const n = Array.isArray(d.effects) ? d.effects.length : 0;
        const presets = Array.isArray(d.presets) ? d.presets.length : 622;
        setMeta((m) => ({ ...m, effectsCount: n, presetsCount: presets }));
        patch('effects_registry', n > 0 ? 'ready' : 'partial', `${n} effects · ${presets} presets`, 120);
      })
      .catch(() => patch('effects_registry', 'missing', 'registry offline'));

    // Engine audit (engines + systems + models + packages).
    fetch('/api/system/engines-audit', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        setMeta((m) => ({
          ...m,
          backendLive: true,
          modelsLoaded: Array.isArray(d.presentModels) ? d.presentModels.length : 0,
          systemsReady: typeof d.systemsReady === 'number' ? d.systemsReady : 0,
        }));
        const engines: Array<{ id: string; status: string; detail?: string }> = Array.isArray(d.engines) ? d.engines : [];
        engines.forEach((e, i) => {
          const status: BootItemStatus = e.status === 'ready' ? 'ready' : e.status === 'partial' ? 'partial' : 'missing';
          patch(e.id, status, e.detail, 60 * i);
        });
        const present = Array.isArray(d.presentModels) ? d.presentModels.length : 0;
        patch('neural_weights', present >= 13 ? 'ready' : present > 0 ? 'partial' : 'missing', `${present}/13 weights`, 200);
        const missingPk: string[] = Array.isArray(d.missingPackages) ? d.missingPackages : [];
        patch('runtime_libs', missingPk.length === 0 ? 'ready' : 'partial', missingPk.length === 0 ? 'all present' : `missing ${missingPk.join(', ')}`, 260);
      })
      .catch(() => {
        ['flask_api', 'systems_1_25', 'cpp_napi_addon', 'cuda_sdk_torch', 'ai_daemon_zmq', 'onnx_ml_engine', 'ai_agent_router', 'ffmpeg_nvenc', 'opencl_gpu', 'after_effects_mfr', 'neural_weights', 'runtime_libs'].forEach((id) =>
          patch(id, 'missing', 'backend offline'),
        );
      });

    // Device telemetry -> label + AI seed.
    fetch('/api/bridge/device-info', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        const label = d.deviceName || (d.cudaAvailable ? 'NVIDIA CUDA Engine' : 'CPU Compute');
        const seed = hashSeed(`${label}|${d.cpuThreads || 0}|${d.totalVramMB || 0}|${d.aiDevice || ''}`);
        setMeta((m) => ({ ...m, backendLive: true, deviceLabel: String(label), aiDevice: String(d.aiDevice || 'local'), seed }));
      })
      .catch(() => {});

    // Safety: never hang the boot: force-resolve stragglers.
    timers.push(
      window.setTimeout(() => {
        if (!alive) return;
        setItems((prev) => prev.map((it) => (it.status === 'loading' ? { ...it, status: 'partial', detail: 'timeout · fallback' } : it)));
      }, 8000),
    );

    return () => {
      alive = false;
      ac.abort();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [active]);

  const { progress, bootDone } = useMemo(() => {
    const total = items.length || 1;
    const resolved = items.filter((i) => i.status !== 'loading').length;
    return { progress: Math.round((resolved / total) * 100), bootDone: resolved >= total };
  }, [items]);

  return { items, meta, progress, bootDone };
}

export default useBootManifest;
