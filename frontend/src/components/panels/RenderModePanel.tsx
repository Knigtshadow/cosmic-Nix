import React, { useEffect, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { RenderDeviceInfo, RenderStats } from '@/store/useStudioStore';

interface NvencPreset {
  codec: string;
  pix_fmt: string;
  profile: string;
  audio_codec: string;
  audio_bitrate: string;
  width?: number;
  height?: number;
  fps?: number;
  description: string;
}

interface RenderCapabilities {
  available: boolean;
  backends?: { cuda: boolean; cpu: boolean };
  nvenc?: { available: boolean; devices: string[] };
  codecs?: { h264_nvenc: boolean; libx264: boolean; prores_ks: boolean; png_seq: boolean };
}

// ── Panel ────────────────────────────────────────────────────────────────────

export const RenderModePanel: React.FC = () => {
  const {
    renderBackend,
    deviceInfo,
    renderStats,
    setRenderBackend,
    setDeviceInfo,
    clearRenderStats,
  } = useStudioStore();

  const [caps, setCaps] = useState<RenderCapabilities | null>(null);
  const [presets, setPresets] = useState<NvencPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    // Probe capabilities
    const probe = async () => {
      try {
        const res = await fetch('/api/render/capabilities');
        if (res.ok) {
          const data = await res.json();
          if (alive) setCaps(data.capabilities ?? data);
        }
        const pres = await fetch('/api/render/nvenc-presets');
        if (pres.ok) {
          const pData = await pres.json();
          if (alive) setPresets(pData.nvenc_presets ?? []);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Probe failed');
      } finally {
        if (alive) setLoading(false);
      }
    };

    probe();

    return () => {
      alive = false;
    };
  }, []);

  const handleBackendChange = (next: 'auto' | 'cuda' | 'cpu') => {
    setRenderBackend(next);
  };

  const canUseCUDA = deviceInfo?.cudaAvailable ?? false;
  const isCUDAEnabled = renderBackend === 'cuda' && canUseCUDA;
  const isAuto = renderBackend === 'auto';

  return (
    <div className="flex flex-col gap-4 h-full p-4 overflow-y-auto">
      <div className="flex items-center gap-2">
        <span className="text-lg">▦</span>
        <h2 className="text-lg font-semibold text-white">Render Mode</h2>
      </div>

      {/* Render Backend Selector */}
      <div className="rounded-lg border border-[#2b394d] bg-[#121922] p-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-sm text-cyan-300">⊞</span>
          <span className="text-sm font-medium text-gray-200">Backend</span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label
              className={`flex items-center gap-2 p-3 rounded-md border cursor-pointer transition-colors ${
                isAuto
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-[#2b394d] bg-[#1a2230] text-gray-300 hover:bg-[#1e2838]'
              }`}
              onClick={() => handleBackendChange('auto')}
            >
              <span className={`w-3 h-3 rounded-full ${isAuto ? 'bg-sky-400' : 'bg-gray-500'}`} />
              <span className="text-xs font-medium">AUTO</span>
            </label>
            <p className="text-[10px] text-gray-500 mt-1">
              CUDA when GPU available, else CPU
            </p>
          </div>

          <div>
            <label
              className={`flex items-center gap-2 p-3 rounded-md border cursor-pointer transition-colors ${
                isCUDAEnabled
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-[#2b394d] bg-[#1a2230] text-gray-300 hover:bg-[#1e2838]'
              }`}
              onClick={() => handleBackendChange('cuda')}
            >
              <span className={`w-3 h-3 rounded-full ${isCUDAEnabled ? 'bg-cyan-400' : 'bg-gray-500'}`} />
              <span className="text-xs font-medium">CUDA</span>
            </label>
            <p className="text-[10px] text-gray-500 mt-1">
              {canUseCUDA ? 'NVIDIA GPU core compute' : 'CUDA not available — falls back to CPU'}
            </p>
          </div>

          <div>
            <label
              className={`flex items-center gap-2 p-3 rounded-md border cursor-pointer transition-colors ${
                renderBackend === 'cpu'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-[#2b394d] bg-[#1a2230] text-gray-300 hover:bg-[#1e2838]'
              }`}
              onClick={() => handleBackendChange('cpu')}
            >
              <span className={`w-3 h-3 rounded-full ${renderBackend === 'cpu' ? 'bg-amber-400' : 'bg-gray-500'}`} />
              <span className="text-xs font-medium">CPU</span>
            </label>
            <p className="text-[10px] text-gray-500 mt-1">
              JS/CPU fallback (no GPU)
            </p>
          </div>
        </div>
      </div>

      {/* Device Info */}
      {deviceInfo && (
        <div className="rounded-lg border border-[#2b394d] bg-[#121922] p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm text-cyan-300">◈</span>
            <span className="text-sm font-medium text-gray-200">Device</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-1">
              <span className="text-gray-400">Backend</span>
              <span className="text-gray-200 font-mono">{deviceInfo.backend || 'unknown'}</span>
            </div>
            <div className="space-y-1">
              <span className="text-gray-400">CUDA compiled</span>
              <span className={`font-mono ${deviceInfo.cudaCompiled ? 'text-green-400' : 'text-gray-500'}`}>
                {deviceInfo.cudaCompiled ? 'yes' : 'no'}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-gray-400">CUDA available</span>
              <span className={`font-mono ${deviceInfo.cudaAvailable ? 'text-green-400' : 'text-gray-500'}`}>
                {deviceInfo.cudaAvailable ? 'yes' : 'no'}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-gray-400">Device count</span>
              <span className="text-gray-200 font-mono">{deviceInfo.deviceCount || 0}</span>
            </div>
            <div className="space-y-1">
              <span className="text-gray-400">Device name</span>
              <span className="text-gray-200 font-mono">{deviceInfo.deviceName || '—'}</span>
            </div>
            <div className="space-y-1">
              <span className="text-gray-400">VRAM</span>
              <span className="text-gray-200 font-mono">
                {(deviceInfo.totalVramMB ?? 0).toLocaleString()} MB
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Render Stats */}
      {renderStats && (
        <div className="rounded-lg border border-[#2b394d] bg-[#121922] p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm text-cyan-300">📊</span>
            <span className="text-sm font-medium text-gray-200">Render Stats</span>
            <button
              type="button"
              onClick={clearRenderStats}
              className="ml-auto text-gray-500 hover:text-gray-300 text-xs"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            <div className="text-center">
              <div className="text-gray-400">Total Frames</div>
              <div className="text-white font-mono">{renderStats.totalFrames}</div>
            </div>
            <div className="text-center">
              <div className="text-gray-400">CUDA</div>
              <div className="text-green-400 font-mono">{renderStats.cudaFrames}</div>
            </div>
            <div className="text-center">
              <div className="text-gray-400">CPU</div>
              <div className="text-amber-400 font-mono">{renderStats.cpuFrames}</div>
            </div>
            <div className="text-center">
              <div className="text-gray-400">JS Fallback</div>
              <div className="text-purple-400 font-mono">{renderStats.jsFallbackFrames}</div>
            </div>
          </div>
          {renderStats.lastFrameMs > 0 && (
            <div className="mt-3 pt-3 border-t border-[#1f2937] text-xs text-gray-400">
              <span className="font-mono text-gray-500">Last frame:</span>{' '}
              <span className="text-gray-200">{renderStats.lastFrameMs.toFixed(2)} ms</span>
              {'  •  Frame '}
              <span className="text-gray-200">#{renderStats.lastFrameFrame}</span>
            </div>
          )}
        </div>
      )}

      {/* NVENC Presets */}
      {presets.length > 0 && (
        <div className="rounded-lg border border-[#2b394d] bg-[#121922] p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm text-cyan-300">🎬</span>
            <span className="text-sm font-medium text-gray-200">NVENC Presets</span>
          </div>
          <div className="space-y-1 text-xs max-h-32 overflow-y-auto">
            {presets.map((p) => (
              <div
                key={p.codec}
                className="p-2 rounded bg-[#1a2230] border border-[#2b394d] hover:border-cyan-500/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-gray-200 font-mono">{p.codec}</span>
                  <span className="text-gray-500">{p.description}</span>
                </div>
                <div className="text-gray-500 mt-0.5">
                  {p.pix_fmt} • profile {p.profile} • {p.audio_codec} {p.audio_bitrate}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(error || loading) && (
        <div className="text-xs text-gray-500">
          {loading ? 'Probing render backends...' : error}
        </div>
      )}
    </div>
  );
};

export default RenderModePanel;
