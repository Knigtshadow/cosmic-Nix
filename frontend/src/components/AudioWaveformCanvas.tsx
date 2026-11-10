import React, { useEffect, useRef } from 'react';
import { getAudioWaveformPeaks } from '@/engines/aeTimelineEngine.ts';

/* ── High-DPI Audio Waveform Canvas (`BEE_AudioTrackWaveform`) ─────────────
   Renders crisp stereo/mono peak bars directly inside Audio clip bars and
   expanded Audio Waveform property lanes.
   ────────────────────────────────────────────────────────────────────────── */

export const AudioWaveformCanvas: React.FC<{
  clipId: string;
  widthPx: number;
  heightPx?: number;
  color?: string;
}> = React.memo(({ clipId, widthPx, heightPx = 16, color = '#10b981' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = Math.max(24, Math.min(2400, Math.round(widthPx)));
    const h = heightPx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const numBars = Math.max(12, Math.min(360, Math.floor(w / 3)));
    const peaks = getAudioWaveformPeaks(clipId, numBars);
    const midY = h / 2;
    const barW = Math.max(1, w / numBars - 1);

    ctx.fillStyle = color;
    ctx.globalAlpha = 0.65;

    for (let i = 0; i < numBars; i++) {
      const amp = peaks[i] * (h * 0.45);
      const x = (i / numBars) * w;
      ctx.fillRect(x, midY - amp, barW, Math.max(1.5, amp * 2));
    }

    // Center zero-crossing reference line
    ctx.globalAlpha = 0.25;
    ctx.fillRect(0, midY - 0.5, w, 1);
  }, [clipId, widthPx, heightPx, color]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${Math.max(24, Math.round(widthPx))}px`, height: `${heightPx}px` }}
      className="pointer-events-none block opacity-85"
    />
  );
});

AudioWaveformCanvas.displayName = 'AudioWaveformCanvas';
export default AudioWaveformCanvas;
