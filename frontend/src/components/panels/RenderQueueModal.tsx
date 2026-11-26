import React, { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { CompositorEngine } from '@/engine/CompositorEngine';
import { WebGL2EffectPipeline } from '@/engine/WebGL2EffectPipeline';
import HorizontalBarrelWheelPicker from '../workspace/ui/HorizontalBarrelWheelPicker';

type RenderEngineMode = 'gpu_nvenc' | 'ae_mfr' | 'cpu_pipe';
type CodecId = 'h264_nvenc' | 'hevc_nvenc' | 'libx264' | 'prores_ks' | 'png_seq';

interface CodecOption {
  value: CodecId;
  label: string;
}

const GPU_CODEC_OPTIONS: ReadonlyArray<CodecOption> = [
  { value: 'h264_nvenc', label: 'H.264 MP4 (NVENC GPU)' },
  { value: 'hevc_nvenc', label: 'HEVC H.265 (NVENC GPU)' },
];

const CPU_CODEC_OPTIONS: ReadonlyArray<CodecOption> = [
  { value: 'libx264', label: 'H.264 MP4 (x264 CPU)' },
  { value: 'prores_ks', label: 'Apple ProRes 4444' },
  { value: 'png_seq', label: 'PNG Sequence (RGBA)' },
];

interface ProbeSummary {
  verified?: boolean;
  width?: number;
  height?: number;
  fps?: number;
  duration_s?: number;
  video_codec?: string | null;
  size_bytes?: number;
}

interface TelemetrySnapshot {
  deviceName?: string;
  totalVramMB?: number;
  usedVramMB?: number;
  gpuTemperatureC?: number | null;
  gpuUtilizationPct?: number | null;
  nvencAvailable?: boolean;
  hevcNvencAvailable?: boolean;
  openclAvailable?: boolean;
  cpuThreads?: number;
  aeInstalled?: boolean;
  aeVersion?: string | null;
  aeMfrSupported?: boolean;
}

export const RenderQueueModal: React.FC = () => {
  const showRenderQueue = useStudioStore((s) => s.showRenderQueue);
  const setShowRenderQueue = useStudioStore((s) => s.setShowRenderQueue);
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const setDeviceInfo = useStudioStore((s) => s.setDeviceInfo);

  const [engineMode, setEngineMode] = useState<RenderEngineMode>('gpu_nvenc');
  const [codec, setCodec] = useState<CodecId>('h264_nvenc');
  const [scale, setScale] = useState<1 | 0.5>(1);
  const [crf, setCrf] = useState<number>(18);
  const [startFrame, setStartFrame] = useState<number>(0);
  const [endFrame, setEndFrame] = useState<number>(Math.max(1, composition.durationFrames - 1));
  const [outputPath, setOutputPath] = useState<string>('');

  // AE 2026 MFR specific options
  const [rsTemplates, setRsTemplates] = useState<string[]>(['Best Settings', 'Current Settings', 'Draft Settings']);
  const [omTemplates, setOmTemplates] = useState<string[]>([
    'H.264 - Match Render Settings - 15 Mbps',
    'H.264 - Match Render Settings - 40 Mbps',
    'Lossless',
  ]);
  const [selectedRs, setSelectedRs] = useState<string>('Best Settings');
  const [selectedOm, setSelectedOm] = useState<string>('H.264 - Match Render Settings - 15 Mbps');
  const [mfrCpuPercent, setMfrCpuPercent] = useState<number>(80);

  const [capabilities, setCapabilities] = useState<{
    available: boolean;
    versionLine?: string;
    codecs?: Record<string, boolean>;
  } | null>(null);
  const [hwTelemetry, setHwTelemetry] = useState<TelemetrySnapshot | null>(null);

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState<string>('Ready to render');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState<string | null>(null);
  const [probeInfo, setProbeInfo] = useState<ProbeSummary | null>(null);

  const cancelledRef = useRef(false);
  const activeJobIdRef = useRef<string | null>(null);
  const aePollRef = useRef<number | null>(null);

  useEffect(() => {
    setEndFrame(Math.max(1, composition.durationFrames - 1));
  }, [composition.durationFrames]);

  useEffect(() => {
    if (!showRenderQueue) return;
    let alive = true;

    window.electronAPI?.getRenderCapabilities?.().then((caps) => {
      if (!alive) return;
      setCapabilities(caps);
      if (caps.codecs && !caps.codecs.h264_nvenc) {
        setEngineMode('cpu_pipe');
        setCodec('libx264');
      }
    }).catch(() => {});

    fetch('/api/system/hardware-telemetry')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        setHwTelemetry(d);
        setDeviceInfo(d);
      })
      .catch(() => {});

    fetch('/api/ae/project/templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.success) return;
        if (Array.isArray(d.render_settings_templates) && d.render_settings_templates.length > 0) {
          setRsTemplates(d.render_settings_templates);
          if (d.defaults?.render_settings) setSelectedRs(d.defaults.render_settings);
        }
        if (Array.isArray(d.output_module_templates) && d.output_module_templates.length > 0) {
          setOmTemplates(d.output_module_templates);
          if (d.defaults?.output_module) setSelectedOm(d.defaults.output_module);
        }
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [showRenderQueue, setDeviceInfo]);

  useEffect(() => {
    if (engineMode === 'gpu_nvenc') {
      if (codec !== 'h264_nvenc' && codec !== 'hevc_nvenc') setCodec('h264_nvenc');
    } else if (engineMode === 'cpu_pipe') {
      if (codec === 'h264_nvenc' || codec === 'hevc_nvenc') setCodec('libx264');
    }
  }, [engineMode, codec]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (aePollRef.current !== null) {
        window.clearInterval(aePollRef.current);
        aePollRef.current = null;
      }
      if (activeJobIdRef.current) {
        if (activeJobIdRef.current.startsWith('ae_')) {
          fetch(`/api/ae/render/cancel/${encodeURIComponent(activeJobIdRef.current)}`, { method: 'DELETE' }).catch(() => {});
        } else {
          window.electronAPI?.cancelRenderSession?.(activeJobIdRef.current).catch(() => {});
        }
      }
    };
  }, []);

  if (!showRenderQueue) return null;

  const targetWidth = Math.max(2, Math.round((composition.width * scale) / 2) * 2);
  const targetHeight = Math.max(2, Math.round((composition.height * scale) / 2) * 2);
  const safeStart = Math.max(0, Math.min(startFrame, composition.durationFrames - 1));
  const safeEnd = Math.max(safeStart, Math.min(endFrame, composition.durationFrames - 1));
  const frameCount = safeEnd - safeStart + 1;

  const glInfo = WebGL2EffectPipeline.getRendererInfo();

  const handleBrowseOutput = async () => {
    setErrorText(null);
    const sug = composition.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'CosmicRender';
    if (engineMode === 'ae_mfr') {
      setOutputPath(`${sug}_AE2026_${Date.now().toString().slice(-5)}.mp4`);
      return;
    }
    const res = await window.electronAPI?.selectRenderOutput?.(codec, sug);
    if (res?.status === 'success' && res.filePath) {
      setOutputPath(res.filePath);
    }
  };

  const buildAeTimelinePayload = () => {
    const fps = Math.max(1, composition.fps || 30);
    const totalDurationSec = Math.max(0.1, Number((frameCount / fps).toFixed(3)));
    const trackGroups: Record<string, any[]> = {};
    for (const c of clips) {
      if (c.startFrame + c.durationFrames < safeStart || c.startFrame > safeEnd) continue;
      const startSec = Math.max(0, (c.startFrame - safeStart) / fps);
      const durSec = Math.max(0.05, Math.min(totalDurationSec - startSec, c.durationFrames / fps));
      const clipEntry = {
        id: c.id,
        name: c.name,
        type: c.type,
        text: c.textConfig?.content,
        source_path: c.sourceUrl || '',
        in_point: (c.inPoint ?? 0) / fps,
        start_time: startSec,
        duration: durSec,
        opacity: Math.round((c.transform?.opacity ?? 1) * 100),
        blend_mode: c.blendMode === 'source-over' ? 'normal' : (c.blendMode || 'normal'),
        solid_color: [18, 22, 36],
        effects: (c.effects ?? [])
          .filter((fx) => fx.enabled)
          .map((fx) => ({ name: fx.name, parameters: fx.params, keyframes: [] })),
        keyframes: [],
      };
      trackGroups[c.trackId] = trackGroups[c.trackId] || [];
      trackGroups[c.trackId].push(clipEntry);
    }

    const tracks = Object.entries(trackGroups).map(([tid, list]) => ({
      type: tid.includes('-a') ? 'audio' : 'video',
      name: tid,
      clips: list,
    }));

    return {
      project_name: composition.name || 'CosmicNixComp',
      width: targetWidth,
      height: targetHeight,
      fps,
      duration_sec: totalDurationSec,
      background_color: [5, 7, 13],
      tracks,
    };
  };

  const handleStartAeRender = async () => {
    cancelledRef.current = false;
    setRendering(true);
    setProgress(5);
    setErrorText(null);
    setDownloadUrl(null);
    setDownloadName(null);
    setProbeInfo(null);
    setStatusText(`Submitting AE 2026 MFR (${selectedRs} · ${mfrCpuPercent}% CPU)...`);

    try {
      const timeline = buildAeTimelinePayload();
      const resp = await fetch('/api/ae/render/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeline,
          output_path: outputPath.trim() || undefined,
          render_template: selectedRs,
          output_template: selectedOm,
          mfr: true,
          mfr_cpu_percent: mfrCpuPercent,
          start_frame: 0,
          end_frame: Math.max(0, frameCount - 1),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success || !data.job_id) {
        throw new Error(data.error || 'Failed queueing After Effects MFR render');
      }

      const jobId: string = data.job_id;
      activeJobIdRef.current = jobId;
      setStatusText(`AE 2026 queued (${jobId}) — Phase 1: Building .aep via AfterFX -noui...`);

      const finishPromise = new Promise<void>((resolve, reject) => {
        const timer = window.setInterval(async () => {
          try {
            if (cancelledRef.current) {
              window.clearInterval(timer);
              aePollRef.current = null;
              reject(new Error('Render canceled'));
              return;
            }
            const stRes = await fetch(`/api/ae/render/status/${encodeURIComponent(jobId)}`);
            const stJson = await stRes.json();
            const job = stJson?.job;
            if (!job) return;

            setProgress(Math.max(5, Math.min(100, Math.round(job.progress_pct || 0))));
            const phaseLabel =
              job.phase === 'building_aep'
                ? 'Phase 1: AfterFX -noui building .aep...'
                : job.phase === 'aerender_mfr'
                  ? `Phase 2: aerender -mfr ON (frame ${job.current_frame || 0}/${job.total_frames || frameCount})...`
                  : job.phase === 'completed'
                    ? 'AE 2026 MFR complete & verified!'
                    : `AE phase: ${job.phase}`;
            setStatusText(phaseLabel);

            if (job.status === 'completed') {
              window.clearInterval(timer);
              aePollRef.current = null;
              setProgress(100);
              setProbeInfo(job.probe || null);
              setDownloadUrl(job.download_url || null);
              setDownloadName(job.filename || 'AE2026_Render.mp4');
              setStatusText(`AE 2026 MFR Complete in ${job.elapsed_sec ?? '?'}s -> ${job.output_path}`);
              resolve();
            } else if (job.status === 'failed' || job.status === 'cancelled') {
              window.clearInterval(timer);
              aePollRef.current = null;
              reject(new Error(job.error || `AE render ${job.status}`));
            }
          } catch (pollErr) {
            window.clearInterval(timer);
            aePollRef.current = null;
            reject(pollErr);
          }
        }, 850);
        aePollRef.current = timer;
      });

      await finishPromise;
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
      setStatusText('AE 2026 render failed');
    } finally {
      setRendering(false);
      activeJobIdRef.current = null;
    }
  };

  const handleStartPipeRender = async () => {
    const api = window.electronAPI;
    if (!api?.startRenderSession || !api.pushRenderFrame || !api.finishRenderSession) {
      setErrorText('Render Queue session bridge unavailable.');
      return;
    }

    let resolvedOut = outputPath.trim();
    if (!resolvedOut) {
      const sel = await api.selectRenderOutput?.(
        codec,
        composition.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'CosmicRender'
      );
      if (sel?.status !== 'success' || !sel.filePath) return;
      resolvedOut = sel.filePath;
      setOutputPath(resolvedOut);
    }

    const jobId = `cnix-render-${Date.now()}`;
    cancelledRef.current = false;
    activeJobIdRef.current = jobId;
    setRendering(true);
    setProgress(0);
    setErrorText(null);
    setDownloadUrl(null);
    setDownloadName(null);
    setProbeInfo(null);
    setStatusText(`Starting FFmpeg (${codec}) ${targetWidth}×${targetHeight} @ ${composition.fps}fps...`);

    const startRes = await api.startRenderSession({
      jobId,
      outputPath: resolvedOut,
      width: targetWidth,
      height: targetHeight,
      fps: composition.fps,
      codec,
      crf,
    });

    if (startRes.status !== 'success') {
      setRendering(false);
      activeJobIdRef.current = null;
      setErrorText(startRes.message || 'Failed to launch FFmpeg encoder');
      return;
    }

    const startedAt = performance.now();
    try {
      for (let idx = 0; idx < frameCount; idx++) {
        if (cancelledRef.current) {
          await api.cancelRenderSession?.(jobId);
          setStatusText('Render canceled');
          setRendering(false);
          activeJobIdRef.current = null;
          return;
        }
        const frameNum = safeStart + idx;
        const rgba = await CompositorEngine.renderRawFrameRGBA(frameNum, targetWidth, targetHeight);
        const pushRes = await api.pushRenderFrame(jobId, rgba);
        if (pushRes.status !== 'success') {
          throw new Error(pushRes.message || `Failed writing frame ${frameNum}`);
        }
        const pct = Math.round(((idx + 1) / frameCount) * 100);
        const elapsedSec = Math.max(0.001, (performance.now() - startedAt) / 1000);
        const fpsActual = ((idx + 1) / elapsedSec).toFixed(1);
        setProgress(pct);
        setStatusText(`Encoding frame ${idx + 1}/${frameCount} (${fpsActual} fps · ${codec})...`);
      }

      setStatusText('Finalizing container & running ffprobe verification...');
      const finishRes = await api.finishRenderSession(jobId);
      if (finishRes.status !== 'success') {
        throw new Error(finishRes.message || 'FFmpeg finalization failed');
      }
      setProgress(100);
      setProbeInfo(finishRes.probe || null);
      setDownloadUrl(finishRes.downloadUrl || null);
      setDownloadName(finishRes.filename || startRes.filename || 'CosmicRender.mp4');
      setStatusText(
        `Complete: ${finishRes.framesWritten ?? frameCount} frames in ${(
          (finishRes.elapsedMs ?? 0) / 1000
        ).toFixed(2)}s -> ${finishRes.outputPath}`
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
      setStatusText('Render failed');
      await api.cancelRenderSession?.(jobId);
    } finally {
      setRendering(false);
      activeJobIdRef.current = null;
    }
  };

  const handleStartRender = async () => {
    if (engineMode === 'ae_mfr') {
      await handleStartAeRender();
    } else {
      await handleStartPipeRender();
    }
  };

  const handleCancelRender = async () => {
    cancelledRef.current = true;
    const jid = activeJobIdRef.current;
    if (!jid) return;
    if (jid.startsWith('ae_')) {
      await fetch(`/api/ae/render/cancel/${encodeURIComponent(jid)}`, { method: 'DELETE' }).catch(() => {});
    } else {
      await window.electronAPI?.cancelRenderSession?.(jid).catch(() => {});
    }
  };

  const codecList = engineMode === 'gpu_nvenc' ? GPU_CODEC_OPTIONS : CPU_CODEC_OPTIONS;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cosmic Nix Render Queue"
    >
      <div className="w-full max-w-2xl rounded-xl border border-purple-500/30 bg-[#090a10] shadow-2xl overflow-hidden text-gray-200">
        <div className="flex items-center justify-between px-4 py-3 border-b border-purple-500/20 bg-[#0e1019]">
          <div>
            <h2 className="text-sm font-semibold text-white">Noir Render Queue · GPU NVENC + AE 2026 MFR</h2>
            <p className="text-[11px] text-gray-400 truncate max-w-lg">
              {capabilities?.available ? capabilities.versionLine : 'FFmpeg Pipe Ready'}
            </p>
          </div>
          <button
            type="button"
            disabled={rendering}
            onClick={() => setShowRenderQueue(false)}
            className="px-2.5 py-1 rounded text-xs text-gray-400 hover:text-white hover:bg-purple-500/15 disabled:opacity-40"
          >
            ✕ Close
          </button>
        </div>

        {/* Live Hardware Telemetry Strip */}
        <div className="px-4 py-2 bg-[#0c0e16] border-b border-white/10 flex flex-wrap items-center gap-2 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/30 text-purple-200">
            GPU: {hwTelemetry?.deviceName || (glInfo.available ? 'WebGL2 GPU' : 'CPU')}
            {hwTelemetry?.totalVramMB ? ` · ${hwTelemetry.totalVramMB} MB` : ''}
            {hwTelemetry?.gpuTemperatureC != null ? ` · ${hwTelemetry.gpuTemperatureC}°C` : ''}
          </span>
          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
            CPU: {hwTelemetry?.cpuThreads ?? navigator.hardwareConcurrency} Threads
          </span>
          <span className={`px-2 py-0.5 rounded border ${hwTelemetry?.nvencAvailable ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' : 'bg-white/5 border-white/10 text-gray-400'}`}>
            NVENC {hwTelemetry?.nvencAvailable ? 'Ready' : 'Offline'}
          </span>
          <span className={`px-2 py-0.5 rounded border ${hwTelemetry?.aeInstalled ? 'bg-indigo-500/20 border-indigo-400/35 text-indigo-200' : 'bg-white/5 border-white/10 text-gray-400'}`}>
            AE 2026 {hwTelemetry?.aeInstalled ? 'MFR Ready' : 'Not Found'}
          </span>
          {glInfo.available && (
            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-sky-200">
              WebGL2 Shader
            </span>
          )}
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Render Engine Barrel Switcher */}
          <div className="space-y-1">
            <span className="text-gray-400 font-medium block">Render Engine</span>
            <HorizontalBarrelWheelPicker<RenderEngineMode>
              ariaLabel="Render Engine"
              disabled={rendering}
              value={engineMode}
              height={30}
              itemWidth={172}
              items={[
                { value: 'gpu_nvenc', label: 'GPU Direct Pipe (NVENC)', disabled: capabilities?.codecs?.h264_nvenc === false },
                { value: 'ae_mfr', label: 'After Effects 2026 MFR', disabled: hwTelemetry?.aeInstalled === false },
                { value: 'cpu_pipe', label: 'Multi-Core CPU Pipe' },
              ]}
              onChange={(_idx, val) => setEngineMode(val)}
            />
          </div>

          {engineMode === 'ae_mfr' ? (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <span className="text-gray-400 font-medium block">AE Render Settings Template</span>
                <HorizontalBarrelWheelPicker<string>
                  ariaLabel="AE Render Settings Template"
                  disabled={rendering}
                  value={selectedRs}
                  height={28}
                  itemWidth={155}
                  items={rsTemplates.map((t) => ({ value: t, label: t }))}
                  onChange={(_idx, val) => setSelectedRs(val)}
                />
              </div>
              <div className="space-y-1">
                <span className="text-gray-400 font-medium block">AE Output Module Template</span>
                <HorizontalBarrelWheelPicker<string>
                  ariaLabel="AE Output Module Template"
                  disabled={rendering}
                  value={selectedOm}
                  height={28}
                  itemWidth={210}
                  items={omTemplates.map((t) => ({ value: t, label: t }))}
                  onChange={(_idx, val) => setSelectedOm(val)}
                />
              </div>
              <label className="flex items-center justify-between gap-3">
                <span className="text-gray-400 font-medium">MFR Max CPU Allocation ({mfrCpuPercent}%)</span>
                <input
                  type="range"
                  className="noir-slider w-48"
                  min={20}
                  max={100}
                  step={5}
                  disabled={rendering}
                  value={mfrCpuPercent}
                  onChange={(e) => setMfrCpuPercent(Number(e.target.value))}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <span className="text-gray-400 font-medium block">Video Codec</span>
                <HorizontalBarrelWheelPicker<CodecId>
                  ariaLabel="Video Codec"
                  disabled={rendering}
                  value={codec}
                  height={30}
                  itemWidth={172}
                  items={codecList.map((opt) => {
                    const supported = capabilities?.codecs ? capabilities.codecs[opt.value] !== false : true;
                    return {
                      value: opt.value,
                      label: supported ? opt.label : `${opt.label} (N/A)`,
                      disabled: !supported,
                    };
                  })}
                  onChange={(_idx, val) => setCodec(val)}
                />
              </div>

              <div className="space-y-1">
                <span className="text-gray-400 font-medium block">Resolution Scale</span>
                <HorizontalBarrelWheelPicker<number>
                  ariaLabel="Render Resolution Scale"
                  disabled={rendering}
                  value={scale}
                  height={28}
                  itemWidth={150}
                  items={[
                    { value: 1, label: `Full (${composition.width}×${composition.height})` },
                    { value: 0.5, label: `Half (${Math.round(composition.width * 0.5)}×${Math.round(composition.height * 0.5)})` },
                  ]}
                  onChange={(_idx, val) => setScale(val as 1 | 0.5)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-gray-400 font-medium">Start Frame</span>
              <input
                type="number"
                min={0}
                max={composition.durationFrames - 1}
                disabled={rendering}
                value={startFrame}
                onChange={(e) => setStartFrame(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded border border-purple-500/25 bg-[#0d1018] px-2.5 py-1.5 font-mono text-gray-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-gray-400 font-medium">End Frame</span>
              <input
                type="number"
                min={0}
                max={composition.durationFrames - 1}
                disabled={rendering}
                value={endFrame}
                onChange={(e) => setEndFrame(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded border border-purple-500/25 bg-[#0d1018] px-2.5 py-1.5 font-mono text-gray-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-gray-400 font-medium">Quality (CQ/CRF)</span>
              <input
                type="number"
                min={0}
                max={36}
                disabled={rendering || engineMode === 'ae_mfr' || codec === 'prores_ks' || codec === 'png_seq'}
                value={crf}
                onChange={(e) => setCrf(Math.max(0, Math.min(36, Number(e.target.value) || 18)))}
                className="w-full rounded border border-purple-500/25 bg-[#0d1018] px-2.5 py-1.5 font-mono text-gray-100 disabled:opacity-40"
              />
            </label>
          </div>

          <div className="space-y-1">
            <span className="text-gray-400 font-medium">Output Destination (optional in Browser — auto-saves to server renders/)</span>
            <div className="flex gap-2">
              <input
                type="text"
                disabled={rendering}
                value={outputPath}
                onChange={(e) => setOutputPath(e.target.value)}
                placeholder="Auto filename or click Auto Name..."
                className="flex-1 rounded border border-purple-500/25 bg-[#0d1018] px-2.5 py-1.5 font-mono text-xs text-gray-300"
              />
              <button
                type="button"
                disabled={rendering}
                onClick={handleBrowseOutput}
                className="px-3 py-1.5 rounded border border-purple-500/30 bg-purple-500/15 hover:bg-purple-500/25 text-cyan-200 font-medium disabled:opacity-40"
              >
                Auto Name
              </button>
            </div>
          </div>

          <div className="rounded border border-purple-500/25 bg-[#0d1018] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-gray-300 truncate pr-2">{statusText}</span>
              <span className="font-mono text-cyan-300 shrink-0">{progress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#181b28] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-cyan-300 transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>

            {downloadUrl && (
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-emerald-300">
                  {probeInfo?.verified
                    ? `Verified: ${probeInfo.video_codec || 'media'} · ${probeInfo.width}×${probeInfo.height} · ${probeInfo.duration_s}s · ${Math.max(1, Math.round((probeInfo.size_bytes || 0) / 1024))} KB`
                    : 'Render saved'}
                </span>
                <a
                  href={downloadUrl}
                  download={downloadName || undefined}
                  className="px-3 py-1 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 font-medium"
                >
                  ⬇ Download {downloadName || 'Output'}
                </a>
              </div>
            )}
          </div>

          {errorText && (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200 text-xs">
              {errorText}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-purple-500/20 bg-[#0e1019]">
          <span className="text-[11px] font-mono text-gray-400">
            {frameCount} frames • {targetWidth}×{targetHeight} • {composition.fps} fps
          </span>
          <div className="flex items-center gap-2">
            {rendering ? (
              <button
                type="button"
                onClick={handleCancelRender}
                className="px-3.5 py-1.5 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                Cancel Render
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRender}
                className="px-4 py-1.5 rounded bg-gradient-to-r from-purple-500 to-cyan-400 hover:brightness-110 text-slate-950 text-xs font-semibold shadow-sm"
              >
                {engineMode === 'ae_mfr' ? 'Render with AE 2026 MFR' : 'Start Render'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RenderQueueModal;
