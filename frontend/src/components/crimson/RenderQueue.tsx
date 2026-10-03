import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient, RenderJob } from '@/api/api-client.ts';
import { useAppStore } from '@/stores/appStore.ts';
import { getBackendProjectId } from '@/engines/projectEngine.ts';

/* ── Render Queue Panel ────────────────────────────────────────────
   Connects to Flask backend /api/render endpoints.
   Displays render jobs with progress, status, and controls.
   ────────────────────────────────────────────────────────────────── */

interface RenderSettings {
  format: string;
  width: number;
  height: number;
  fps: number;
  quality: string;
  startFrame: number;
  endFrame: number;
}

const DEFAULT_SETTINGS: RenderSettings = {
  format: 'mp4',
  width: 1920,
  height: 1080,
  fps: 23.976,
  quality: 'high',
  startFrame: 0,
  endFrame: 2160,
};

const FORMAT_OPTIONS = [
  { value: 'mp4', label: 'MP4 (H.264)' },
  { value: 'mov', label: 'MOV (ProRes)' },
  { value: 'webm', label: 'WebM (VP9)' },
  { value: 'avi', label: 'AVI' },
  { value: 'mkv', label: 'MKV (H.265)' },
  { value: 'gif', label: 'GIF' },
  { value: 'image_sequence', label: 'Image Sequence' },
];

const QUALITY_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'best', label: 'Best' },
];

export const RenderQueue: React.FC = () => {
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<RenderSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState<Record<string, unknown> | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const projectName = useAppStore((s) => s.projectName);
  const frameRate = useAppStore((s) => s.frameRate);
  const durationFrames = useAppStore((s) => s.durationFrames);

  const fetchCapabilities = useCallback(async () => {
    try {
      const result = await apiClient.getRenderCapabilities();
      setCapabilities(result.capabilities as Record<string, unknown>);
    } catch (e) {
      console.error('Failed to fetch render capabilities:', e);
    }
  }, []);

  const fetchJobs = useCallback(async () => {
    try {
      const result = await apiClient.listRenderJobs();
      setJobs(result.jobs || []);
    } catch (e) {
      console.error('Failed to fetch jobs:', e);
    }
  }, []);

  useEffect(() => {
    fetchCapabilities();
    fetchJobs();

    // Poll for job updates
    pollingRef.current = setInterval(() => {
      fetchJobs();
    }, 2000);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, [fetchCapabilities, fetchJobs]);

  const handleStartRender = async () => {
    const projectId = getBackendProjectId();
    if (!projectId) {
      alert('No project loaded. Open or create a project first.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.startRender({
        project_id: projectId,
        format: settings.format,
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        start_frame: settings.startFrame,
        end_frame: settings.endFrame,
        quality: settings.quality,
      });
      alert(`Render job ${result.job_id} started`);
      setShowSettings(false);
      await fetchJobs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start render');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelJob = async (jobId: number) => {
    try {
      // Cancel endpoint would go here
      alert(`Cancel job ${jobId} - not yet implemented`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to cancel job');
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: 'text-yellow-400',
      rendering: 'text-blue-400',
      completed: 'text-green-400',
      failed: 'text-red-400',
      cancelled: 'text-gray-400',
    };
    return colors[status] || 'text-white/40';
  };

  const getStatusIcon = (status: string) => {
    const icons: Record<string, string> = {
      pending: '⏳',
      rendering: '🔄',
      completed: '✓',
      failed: '✗',
      cancelled: '⊘',
    };
    return icons[status] || '?';
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-white/5">
        <h2 className="text-xs font-bold text-white/80 uppercase tracking-wider">Render Queue</h2>
        <div className="flex gap-1">
          <button
            onClick={fetchJobs}
            className="px-2 py-1 text-[10px] rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white/80 transition-colors"
          >
            Refresh
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="px-2 py-1 text-[10px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-colors"
          >
            New Render
          </button>
        </div>
      </div>

      {/* Capabilities Info */}
      {capabilities && (
        <div className="p-2 border-b border-white/5 bg-white/[0.02]">
          <div className="flex items-center gap-2 text-[9px]">
            <span className="text-green-400">●</span>
            <span className="text-white/40">
              AE {(capabilities.ae_version as string) || 'N/A'} • FFmpeg • GPU
            </span>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mx-3 mt-2 p-2 rounded bg-red-500/10 border border-red-500/20 text-red-400 text-[10px]">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-300 hover:text-red-200">Dismiss</button>
        </div>
      )}

      {/* Render Settings Form */}
      {showSettings && (
        <div className="p-3 border-b border-white/5 bg-white/[0.02]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-white/60 uppercase">Render Settings</span>
              <button
                onClick={() => setShowSettings(false)}
                className="text-white/40 hover:text-white/60 text-xs"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="text-[9px] text-white/40 block mb-1">Format</label>
              <select
                value={settings.format}
                onChange={(e) => setSettings({ ...settings, format: e.target.value })}
                className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
              >
                {FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">Width</label>
                <input
                  type="number"
                  value={settings.width}
                  onChange={(e) => setSettings({ ...settings, width: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                />
              </div>
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">Height</label>
                <input
                  type="number"
                  value={settings.height}
                  onChange={(e) => setSettings({ ...settings, height: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">FPS</label>
                <input
                  type="number"
                  step="0.001"
                  value={settings.fps}
                  onChange={(e) => setSettings({ ...settings, fps: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                />
              </div>
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">Quality</label>
                <select
                  value={settings.quality}
                  onChange={(e) => setSettings({ ...settings, quality: e.target.value })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                >
                  {QUALITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">Start Frame</label>
                <input
                  type="number"
                  value={settings.startFrame}
                  onChange={(e) => setSettings({ ...settings, startFrame: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                />
              </div>
              <div className="flex-1">
                <label className="text-[9px] text-white/40 block mb-1">End Frame</label>
                <input
                  type="number"
                  value={settings.endFrame}
                  onChange={(e) => setSettings({ ...settings, endFrame: Number(e.target.value) })}
                  className="w-full px-2 py-1.5 text-xs rounded bg-white/5 border border-white/10 text-white/80 focus:outline-none focus:border-blue-500/50"
                />
              </div>
            </div>

            <button
              onClick={handleStartRender}
              disabled={loading}
              className="w-full px-3 py-2 text-xs rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Starting...' : 'Start Render'}
            </button>
          </div>
        </div>
      )}

      {/* Jobs List */}
      <div className="flex-1 overflow-y-auto">
        {jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-white/30 text-xs">
            <div className="text-2xl mb-2">🎬</div>
            <div>No render jobs</div>
            <div className="text-[10px] mt-1">Click "New Render" to start</div>
          </div>
        ) : (
          <div className="p-2 space-y-2">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="p-2 rounded bg-white/[0.02] border border-white/5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">{getStatusIcon(job.status)}</span>
                    <div>
                      <div className="text-xs font-medium text-white/80">
                        Job #{job.id}
                      </div>
                      <div className="text-[10px] text-white/40">
                        {job.format.toUpperCase()} • {job.width}x{job.height} @ {job.fps}fps
                      </div>
                    </div>
                  </div>
                  <div className={`text-[10px] font-medium ${getStatusColor(job.status)}`}>
                    {job.status}
                  </div>
                </div>

                {/* Progress Bar */}
                {job.status === 'rendering' && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[9px] text-white/40 mb-1">
                      <span>Progress</span>
                      <span>{job.progress}%</span>
                    </div>
                    <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 transition-all duration-300"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Error Message */}
                {job.error_message && (
                  <div className="mt-2 p-1.5 rounded bg-red-500/10 text-red-400 text-[9px]">
                    {job.error_message}
                  </div>
                )}

                {/* Actions */}
                <div className="mt-2 flex gap-1">
                  {job.status === 'rendering' && (
                    <button
                      onClick={() => handleCancelJob(job.id)}
                      className="px-2 py-1 text-[9px] rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                  {job.status === 'completed' && job.output_path && (
                    <button className="px-2 py-1 text-[9px] rounded bg-green-500/10 hover:bg-green-500/20 text-green-400 transition-colors">
                      Open Output
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-2 border-t border-white/5 bg-white/[0.02]">
        <div className="text-[10px] text-white/40">
          Project: <span className="text-white/60">{projectName || 'Untitled'}</span>
          <span className="ml-2">•</span>
          <span className="ml-2">{frameRate}fps</span>
          <span className="ml-2">•</span>
          <span className="ml-2">{durationFrames} frames</span>
        </div>
      </div>
    </div>
  );
};
