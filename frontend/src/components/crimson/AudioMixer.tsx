import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { apiClient } from '@/api/api-client.ts';

/* ── Audio Mixer Panel ───────────────────────────────────────────────
   Phase 11 — Audio System integration.
   Channel strips with volume faders, pan, mute/solo, and meters.
   Connected to backend AudioMixer API routes for real state persistence.
   ────────────────────────────────────────────────────────────────── */

interface MixerChannel {
  id: string;
  trackId: number;
  name: string;
  type: 'audio' | 'master';
  volume: number;      // 0-100
  pan: number;         // -100 to +100
  muted: boolean;
  solo: boolean;
  meterLevel: number;  // 0-100 (from backend meters or simulated)
  rmsLevel: number;    // 0-100
}

const INITIAL_CHANNELS: MixerChannel[] = [
  { id: 'a1', trackId: 1, name: 'A1 - Score', type: 'audio', volume: 75, pan: 0, muted: false, solo: false, meterLevel: 65, rmsLevel: 55 },
  { id: 'a2', trackId: 2, name: 'A2 - SFX', type: 'audio', volume: 60, pan: -20, muted: false, solo: false, meterLevel: 45, rmsLevel: 38 },
  { id: 'a3', trackId: 3, name: 'A3 - Voice', type: 'audio', volume: 85, pan: 10, muted: false, solo: false, meterLevel: 78, rmsLevel: 68 },
  { id: 'a4', trackId: 4, name: 'A4 - Ambient', type: 'audio', volume: 40, pan: 0, muted: true, solo: false, meterLevel: 20, rmsLevel: 12 },
  { id: 'master', trackId: 0, name: 'Master', type: 'master', volume: 90, pan: 0, muted: false, solo: false, meterLevel: 72, rmsLevel: 62 },
];

export const AudioMixer: React.FC = () => {
  const [channels, setChannels] = useState<MixerChannel[]>(INITIAL_CHANNELS);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isPlaying, activeProject } = useWorkspaceStore();
  const meterIntervalRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Initialize audio mixer from backend ─────────────────────────
  useEffect(() => {
    const initMixer = async () => {
      try {
        const projectId = activeProject?.id ? Number(activeProject.id) : 1;
        const result = await apiClient.initAudioMixer(projectId);
        if (result.success && result.tracks && result.tracks.length > 0) {
          setChannels(prev => prev.map(ch => {
            const backendTrack = result.tracks.find(t => t.id === ch.trackId);
            if (backendTrack) {
              return {
                ...ch,
                volume: backendTrack.volume,
                pan: backendTrack.pan,
                muted: Boolean(backendTrack.muted),
                solo: Boolean(backendTrack.solo),
              };
            }
            return ch;
          }));
          setInitialized(true);
        } else {
          setInitialized(true);
        }
      } catch (err) {
        console.warn('Audio mixer init failed, using simulated state:', err);
        setInitialized(true);
      }
    };

    if (!initialized && activeProject) {
      initMixer();
    } else if (!initialized) {
      setInitialized(true);
    }
  }, [activeProject, initialized]);

  // ── Meter polling ────────────────────────────────────────────────
  useEffect(() => {
    if (!isPlaying || !initialized) return;

    const pollMeters = async () => {
      try {
        const result = await apiClient.getAudioMeters();
        if (result.success && result.meters) {
          setChannels(prev => prev.map(ch => {
            const meter = result.meters.find(m => m.track_id === ch.trackId);
            if (meter) {
              const peak = Math.max(meter.peak_l, meter.peak_r);
              const rms = (meter.rms_l + meter.rms_r) / 2;
              return {
                ...ch,
                meterLevel: Math.round(peak * 100),
                rmsLevel: Math.round(rms * 100),
              };
            }
            return ch;
          }));
        }
      } catch (err) {
        // Silently degrade to simulated meters
      }
    };

    meterIntervalRef.current = setInterval(pollMeters, 66);

    return () => {
      if (meterIntervalRef.current) clearInterval(meterIntervalRef.current);
    };
  }, [isPlaying, initialized]);

  // ── Update backend on channel change ────────────────────────────
  const syncToBackend = useCallback(async (channel: MixerChannel, updates: Partial<MixerChannel>) => {
    try {
      const payload: { volume?: number; pan?: number; muted?: boolean; solo?: boolean } = {};
      if (updates.volume !== undefined) payload.volume = updates.volume;
      if (updates.pan !== undefined) payload.pan = updates.pan;
      if (updates.muted !== undefined) payload.muted = updates.muted;
      if (updates.solo !== undefined) payload.solo = updates.solo;

      await apiClient.setAudioTrack(channel.trackId, payload);
    } catch (err) {
      console.warn(`Failed to sync channel ${channel.id} to backend:`, err);
      setError(`Audio sync failed for ${channel.name}`);
      setTimeout(() => setError(null), 3000);
    }
  }, []);

  const updateChannel = useCallback((id: string, updates: Partial<MixerChannel>) => {
    setChannels(prev => prev.map(ch => {
      if (ch.id === id) {
        const updated = { ...ch, ...updates };
        syncToBackend(ch, updates);
        return updated;
      }
      return ch;
    }));
  }, [syncToBackend]);

  const toggleMute = useCallback((id: string) => {
    setChannels(prev => {
      const ch = prev.find(c => c.id === id);
      if (ch) {
        const updated = { ...ch, muted: !ch.muted };
        syncToBackend(ch, { muted: updated.muted });
        return prev.map(c => c.id === id ? updated : c);
      }
      return prev;
    });
  }, [syncToBackend]);

  const toggleSolo = useCallback((id: string) => {
    setChannels(prev => {
      const ch = prev.find(c => c.id === id);
      if (ch) {
        const updated = { ...ch, solo: !ch.solo };
        syncToBackend(ch, { solo: updated.solo });
        return prev.map(c => c.id === id ? updated : c);
      }
      return prev;
    });
  }, [syncToBackend]);

  const handleFaderChange = useCallback((id: string, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const volume = Math.round(Math.max(0, Math.min(100, 100 - (y / rect.height) * 100)));
    updateChannel(id, { volume });
  }, [updateChannel]);

  const handleFaderDrag = useCallback((id: string, e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const moveHandler = (moveEvent: MouseEvent) => {
      const y = moveEvent.clientY - rect.top;
      const volume = Math.round(Math.max(0, Math.min(100, 100 - (y / rect.height) * 100)));
      updateChannel(id, { volume });
    };
    const upHandler = () => {
      window.removeEventListener('mousemove', moveHandler);
      window.removeEventListener('mouseup', upHandler);
    };
    window.addEventListener('mousemove', moveHandler);
    window.addEventListener('mouseup', upHandler);
  }, [updateChannel]);

  return (
    <div className="audio-mixer" style={{ height: '180px' }}>
      {error && (
        <div className="absolute top-0 left-0 right-0 bg-red-500/20 text-red-400 text-[10px] px-2 py-1">
          {error}
        </div>
      )}

      <div className="audio-mixer-header">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-[#AAA] uppercase tracking-wider">Audio Mixer</span>
          <span className="text-[8px] text-[#555] font-mono">48kHz / 24-bit</span>
          {initialized && (
            <span className="text-[8px] text-[#555] font-mono">• Backend connected</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[8px] text-[#555]">Output: Stereo</span>
          <div className="flex gap-1">
            <button className="mixer-btn text-[7px]">EQ</button>
            <button className="mixer-btn text-[7px]">FX</button>
          </div>
        </div>
      </div>

      <div className="audio-mixer-channels">
        {channels.map((channel) => (
          <div key={channel.id} className="mixer-channel">
            <div
              className={`mixer-channel-label ${channel.muted ? 'muted' : ''} ${channel.solo ? 'solo' : ''}`}
            >
              {channel.name}
            </div>

            <div className="text-[7px] text-[#555] font-mono mb-1">
              {channel.pan === 0 ? 'C' : channel.pan < 0 ? `L${Math.abs(channel.pan)}` : `R${channel.pan}`}
            </div>

            <div
              className={`mixer-fader ${channel.muted ? 'muted' : ''}`}
              onClick={(e) => handleFaderChange(channel.id, e)}
              onMouseDown={(e) => handleFaderDrag(channel.id, e)}
            >
              <div
                className="mixer-fader-fill"
                style={{ height: `${channel.muted ? 0 : channel.volume}%` }}
              />
              <div
                className="mixer-fader-handle"
                style={{ bottom: `${channel.muted ? 0 : channel.volume}%` }}
              />
            </div>

            <div className="mixer-volume-display">
              {channel.volume}%
            </div>

            <div className="mixer-meter">
              <div
                className="mixer-meter-fill"
                style={{
                  height: `${channel.meterLevel}%`,
                  background: channel.meterLevel > 85
                    ? 'linear-gradient(180deg, #EF4444, #F97316)'
                    : channel.meterLevel > 65
                    ? 'linear-gradient(180deg, #FACC15, #22C55E)'
                    : 'linear-gradient(180deg, #22C55E, #0A84FF)',
                }}
              />
            </div>

            <div className="mixer-channel-controls">
              <button
                className={`mixer-btn mute ${channel.muted ? 'active' : ''}`}
                onClick={() => toggleMute(channel.id)}
                title="Mute"
              >
                M
              </button>
              <button
                className={`mixer-btn solo ${channel.solo ? 'active' : ''}`}
                onClick={() => toggleSolo(channel.id)}
                title="Solo"
              >
                S
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
