/**
 * Audio Waveform Rendering Engine
 *
 * Ported from D:/AI learn/07 - Audio Waveform Display research
 * Phase 7 — Waveform Rendering, Click-to-Seek, Peak Indicators
 *
 * Canvas-based high-performance audio waveform visualization.
 */

export interface WaveformConfig {
  normalColor: string;
  peakColor: string;
  clipColor: string;
  samplesPerPixel: number;
}

export const defaultConfig: WaveformConfig = {
  normalColor: '#28BC4E',
  peakColor: '#FF453A',
  clipColor: '#0A84FF',
  samplesPerPixel: 2,
};

export interface WaveformData {
  data: Float32Array;       // Amplitude values (-1.0 to 1.0)
  peak: number;             // Maximum absolute amplitude
  peakPosition: number;     // Frame number of peak
  sampleRate: number;       // Samples per second
  durationFrames: number;   // Duration in frames
  isMock: boolean;          // True if generated procedurally
}

/**
 * Seeded pseudo-random number generator for deterministic mock waveforms.
 */
function createSeededRandom(seed: string): () => number {
  let a = 0;
  for (let i = 0; i < seed.length; i++) a = (a + seed.charCodeAt(i)) | 0;
  return function () {
    a = (a * 1103515245 + 12345) & 0x7fffffff;
    return a / 0x7fffffff;
  };
}

/**
 * Generate a procedural mock waveform using sine waves + noise bursts.
 * Deterministic based on clip name + duration.
 */
export const generateMockWaveform = (
  clipName: string,
  durationFrames: number,
  frameRate: number = 23.976
): WaveformData => {
  const totalSeconds = durationFrames / frameRate;
  const sampleRate = 48000; // standard audio sample rate
  const totalSamples = Math.floor(totalSeconds * sampleRate);
  const samplesPerPixel = Math.max(1, Math.floor(totalSamples / (durationFrames * 4)));
  const dataLength = Math.max(10, Math.floor(totalSamples / samplesPerPixel));

  const data = new Float32Array(dataLength);
  const rng = createSeededRandom(clipName);

  // Base sine wave at varying frequencies
  const baseFreq = 0.5 + rng() * 2;
  const modFreq = 0.05 + rng() * 0.2;

  let peak = 0;
  let peakPosition = 0;

  for (let i = 0; i < dataLength; i++) {
    // Sine wave + modulation
    const t = (i / dataLength) * totalSeconds;
    const sine = Math.sin(t * baseFreq * Math.PI * 2) * (0.3 + rng() * 0.2);
    const mod = Math.sin(t * modFreq * Math.PI * 2) * 0.2;

    // Occasional noise bursts (simulating transients)
    const noise = (rng() - 0.5) * 0.3;
    const burst = rng() < 0.05 ? (rng() - 0.5) * 0.8 : 0;

    const value = sine + mod + noise + burst;
    data[i] = Math.max(-1, Math.min(1, value));

    if (Math.abs(value) > peak) {
      peak = Math.abs(value);
      peakPosition = i;
    }
  }

  return {
    data,
    peak: Math.max(0.1, peak),
    peakPosition: Math.floor((peakPosition / dataLength) * durationFrames),
    sampleRate,
    durationFrames,
    isMock: true,
  };
};

/**
 * Calculate peak amplitude from waveform data.
 */
export const calculatePeak = (waveformData: WaveformData): number => {
  let peak = 0;
  for (let i = 0; i < waveformData.data.length; i++) {
    const abs = Math.abs(waveformData.data[i]);
    if (abs > peak) peak = abs;
  }
  return peak;
};

/**
 * Find the frame position of peak amplitude.
 */
export const findPeakPosition = (waveformData: WaveformData): number => {
  let peak = 0;
  let peakIdx = 0;
  for (let i = 0; i < waveformData.data.length; i++) {
    const abs = Math.abs(waveformData.data[i]);
    if (abs > peak) {
      peak = abs;
      peakIdx = i;
    }
  }
  return Math.floor((peakIdx / waveformData.data.length) * waveformData.durationFrames);
};

/**
 * Render a waveform to a Canvas 2D context.
 * Handles zoom and scroll for timeline integration.
 */
export const renderWaveform = (
  canvas: HTMLCanvasElement,
  waveform: WaveformData,
  config: WaveformConfig = defaultConfig,
  options: {
    width: number;
    height: number;
    zoom?: number;
    scrollX?: number;
    durationFrames?: number;
    peakColor?: string;
  } = { width: canvas.width, height: canvas.height }
): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height, zoom = 1, durationFrames = 1000 } = options;

  // Clear canvas
  ctx.clearRect(0, 0, width, height);

  // Fill background
  ctx.fillStyle = '#0b0c10';
  ctx.fillRect(0, 0, width, height);

  const centerY = height / 2;
  const data = waveform.data;
  const dataLen = data.length;

  // Calculate how many data points fit in the visible width
  const samplesPerPixel = Math.max(1, Math.floor(dataLen / width));
  const visibleStart = 0; // Could add scroll offset here
  const visibleEnd = dataLen;

  ctx.beginPath();
  ctx.strokeStyle = config.normalColor;
  ctx.lineWidth = 1;

  const step = Math.max(1, samplesPerPixel);
  const pointsPerPixel = Math.ceil(dataLen / width / step);

  for (let px = 0; px < width; px++) {
    const dataIndex = Math.floor((px / width) * dataLen);
    if (dataIndex >= dataLen) break;

    // Find min/max in this pixel column
    let min = 1;
    let max = -1;
    for (let s = 0; s < step && dataIndex + s < dataLen; s++) {
      const val = data[dataIndex + s];
      if (val < min) min = val;
      if (val > max) max = val;
    }

    const x = px;
    const yTop = centerY - max * centerY;
    const yBottom = centerY - min * centerY;

    if (px === 0) {
      ctx.moveTo(x, yBottom);
    }
    ctx.lineTo(x, yTop);
    ctx.lineTo(x, yBottom);
  }

  ctx.stroke();

  // Draw center line
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, centerY);
  ctx.lineTo(width, centerY);
  ctx.stroke();

  // Draw grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const y = (height / 4) * i;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Peak indicator
  if (waveform.peak > 0.1) {
    const peakFrameRatio = waveform.peakPosition / (waveform.durationFrames || 1);
    const peakX = peakFrameRatio * width;
    const peakIntensity = waveform.peak;

    let peakLineColor: string;
    if (peakIntensity > 0.8) {
      peakLineColor = config.peakColor; // red
    } else if (peakIntensity > 0.5) {
      peakLineColor = '#FF9F1C'; // orange
    } else {
      peakLineColor = config.clipColor; // blue
    }

    ctx.strokeStyle = peakLineColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(peakX, 0);
    ctx.lineTo(peakX, height);
    ctx.stroke();
    ctx.setLineDash([]);
  }
};

/**
 * Export waveform to PNG as data URL with metadata.
 */
export const exportWaveformPNG = (
  waveform: WaveformData,
  clipName: string,
  width: number = 400,
  height: number = 200
): string => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#0b0c10';
  ctx.fillRect(0, 0, width, height);

  // Render waveform
  renderWaveform(canvas, waveform, defaultConfig, { width, height });

  // Add metadata footer
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.font = '10px monospace';
  const footer = `COSMIC-NIX-WAVEFORM-V1 | ${clipName} | pk:${waveform.peak.toFixed(2)}`;
  ctx.fillText(footer, 4, height - 4);

  return canvas.toDataURL('image/png');
};

/**
 * Cache for waveform data per clip
 */
const waveformCache = new Map<string, WaveformData>();

export const getCachedWaveform = (clipId: string): WaveformData | null =>
  waveformCache.get(clipId) || null;

export const setCachedWaveform = (clipId: string, data: WaveformData): void => {
  waveformCache.set(clipId, data);
};

/**
 * Generate or retrieve cached waveform for a clip
 */
export const generateWaveformForClip = (
  clipId: string,
  clipName: string,
  durationFrames: number,
  frameRate: number = 23.976
): WaveformData => {
  const cached = waveformCache.get(clipId);
  if (cached) return cached;

  const waveform = generateMockWaveform(clipName, durationFrames, frameRate);
  waveformCache.set(clipId, waveform);
  return waveform;
};
