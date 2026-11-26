import React, { useEffect, useRef } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { CompositorEngine } from '@/engine/CompositorEngine';

const BINS = 64;

function computeFallbackScopes(rgba: Uint8ClampedArray, w: number, h: number) {
  const wave = new Uint32Array(BINS * BINS);
  const parade = new Uint32Array(BINS * BINS * 3);
  const vec = new Uint32Array(BINS * BINS);
  const step = Math.max(1, Math.floor((w * h) / 60000));
  for (let i = 0; i < w * h; i += step) {
    const px = i % w;
    const xBin = Math.min(BINS - 1, Math.floor((px * BINS) / w));
    const r = rgba[i * 4 + 0] / 255;
    const g = rgba[i * 4 + 1] / 255;
    const b = rgba[i * 4 + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const q = (v: number) => Math.min(BINS - 1, Math.max(0, Math.round(v * (BINS - 1))));
    wave[q(luma) * BINS + xBin]++;
    parade[0 * BINS * BINS + q(r) * BINS + xBin]++;
    parade[1 * BINS * BINS + q(g) * BINS + xBin]++;
    parade[2 * BINS * BINS + q(b) * BINS + xBin]++;
    const cb = (b - luma) / 1.8556 + 0.5;
    const cr = (r - luma) / 1.5748 + 0.5;
    vec[q(cr) * BINS + q(cb)]++;
  }
  return { bins: BINS, waveform: wave, paradeRgb: parade, vectorscope: vec };
}

function drawHistogramPlane(
  canvas: HTMLCanvasElement,
  bins: number,
  plane: ArrayLike<number>,
  offset: number,
  color: [number, number, number],
  flipY: boolean
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(bins, bins);
  let maxVal = 1;
  for (let i = 0; i < bins * bins; i++) {
    const v = plane[offset + i];
    if (v > maxVal) maxVal = v;
  }
  const logMax = Math.log1p(maxVal);
  for (let y = 0; y < bins; y++) {
    const dstY = flipY ? bins - 1 - y : y;
    for (let x = 0; x < bins; x++) {
      const count = plane[offset + y * bins + x];
      const intensity = count > 0 ? Math.min(1, Math.log1p(count) / Math.max(1e-5, logMax)) : 0;
      const idx = (dstY * bins + x) * 4;
      img.data[idx + 0] = Math.round(color[0] * intensity);
      img.data[idx + 1] = Math.round(color[1] * intensity);
      img.data[idx + 2] = Math.round(color[2] * intensity);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export const VideoScopesPanel: React.FC = () => {
  const showScopes = useStudioStore((s) => s.showScopes);
  const setShowScopes = useStudioStore((s) => s.setShowScopes);
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const nodeParams = useStudioStore((s) => s.nodeParams);
  const clips = useStudioStore((s) => s.clips);

  const waveRef = useRef<HTMLCanvasElement | null>(null);
  const paradeRRef = useRef<HTMLCanvasElement | null>(null);
  const paradeGRef = useRef<HTMLCanvasElement | null>(null);
  const paradeBRef = useRef<HTMLCanvasElement | null>(null);
  const vectorRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!showScopes) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const w = 192;
      const h = 108;
      const rgba = await CompositorEngine.renderRawFrameRGBA(currentFrame, w, h);
      if (!alive) return;

      let scopes: {
        bins: number;
        waveform: ArrayLike<number>;
        paradeRgb: ArrayLike<number>;
        vectorscope: ArrayLike<number>;
      } = computeFallbackScopes(rgba, w, h);
      if (window.electronAPI?.computeVideoScopes) {
        const res = await window.electronAPI.computeVideoScopes(rgba, w, h, BINS);
        if (
          alive &&
          res?.status === 'success' &&
          res.waveform &&
          res.paradeRgb &&
          res.vectorscope
        ) {
          scopes = {
            bins: res.bins ?? BINS,
            waveform: res.waveform,
            paradeRgb: res.paradeRgb,
            vectorscope: res.vectorscope,
          };
        }
      }
      if (!alive) return;

      const plane = scopes.bins * scopes.bins;
      if (waveRef.current) drawHistogramPlane(waveRef.current, scopes.bins, scopes.waveform, 0, [110, 231, 255], true);
      if (paradeRRef.current) drawHistogramPlane(paradeRRef.current, scopes.bins, scopes.paradeRgb, 0, [255, 92, 92], true);
      if (paradeGRef.current) drawHistogramPlane(paradeGRef.current, scopes.bins, scopes.paradeRgb, plane, [92, 245, 145], true);
      if (paradeBRef.current) drawHistogramPlane(paradeBRef.current, scopes.bins, scopes.paradeRgb, plane * 2, [96, 165, 255], true);
      if (vectorRef.current) drawHistogramPlane(vectorRef.current, scopes.bins, scopes.vectorscope, 0, [196, 181, 253], true);
    }, 60);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [showScopes, currentFrame, nodeParams, clips]);

  if (!showScopes) return null;

  return (
    <div className="border-t border-[#2b394d] bg-[#0a0f16] px-3 py-2 flex items-center gap-3 overflow-x-auto">
      <div className="flex flex-col items-center gap-1 shrink-0">
        <span className="text-[10px] font-mono text-cyan-300">LUMA WAVEFORM</span>
        <canvas ref={waveRef} width={BINS} height={BINS} className="w-28 h-20 rounded border border-[#243244] bg-black" style={{ imageRendering: 'pixelated' }} />
      </div>
      <div className="flex flex-col items-center gap-1 shrink-0">
        <span className="text-[10px] font-mono text-amber-300">RGB PARADE</span>
        <div className="flex gap-1">
          <canvas ref={paradeRRef} width={BINS} height={BINS} className="w-12 h-20 rounded border border-[#243244] bg-black" style={{ imageRendering: 'pixelated' }} />
          <canvas ref={paradeGRef} width={BINS} height={BINS} className="w-12 h-20 rounded border border-[#243244] bg-black" style={{ imageRendering: 'pixelated' }} />
          <canvas ref={paradeBRef} width={BINS} height={BINS} className="w-12 h-20 rounded border border-[#243244] bg-black" style={{ imageRendering: 'pixelated' }} />
        </div>
      </div>
      <div className="flex flex-col items-center gap-1 shrink-0">
        <span className="text-[10px] font-mono text-purple-300">VECTORSCOPE (Cb/Cr)</span>
        <canvas ref={vectorRef} width={BINS} height={BINS} className="w-20 h-20 rounded-full border border-[#243244] bg-black" style={{ imageRendering: 'pixelated' }} />
      </div>
      <button
        type="button"
        onClick={() => setShowScopes(false)}
        className="ml-auto px-2 py-1 rounded text-[11px] text-gray-400 hover:text-white border border-[#2b394d] bg-[#141c27]"
      >
        Hide Scopes
      </button>
    </div>
  );
};

export default VideoScopesPanel;
