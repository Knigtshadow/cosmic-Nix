import React, { useEffect, useRef } from 'react';

/* AI-driven logo reveal: a generative neural particle field whose parameters
   (count, hue drift, convergence, curl-noise) are seeded from the live local
   AI / GPU telemetry. Particles converge into the app emblem, pulse, then hand
   off to the home screen. Pure canvas2d so it runs even without WebGL. */

export interface AiLogoRevealProps {
  seed: number;
  deviceLabel: string;
  aiDevice: string;
  onDone: () => void;
  durationMs?: number;
}

interface Pt {
  x: number;
  y: number;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* Fallback emblem geometry (twin chevron) if the PNG cannot be sampled. */
function chevronTargets(cx: number, cy: number, s: number): Pt[] {
  const pts: Pt[] = [];
  const seg = (x1: number, y1: number, x2: number, y2: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ x: cx + (x1 + (x2 - x1) * t) * s, y: cy + (y1 + (y2 - y1) * t) * s });
    }
  };
  seg(-9, -7, 0, 8, 40);
  seg(0, 8, 9, -7, 40);
  seg(-4, -7, 0, 0, 24);
  seg(0, 0, 4, -7, 24);
  return pts;
}

export const AiLogoReveal: React.FC<AiLogoRevealProps> = ({ seed, deviceLabel, aiDevice, onDone, durationMs = 2600 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onDone();
      return;
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
    };
    resize();
    window.addEventListener('resize', resize);

    const rand = mulberry32(seed);
    const hueBase = 265 + Math.floor(rand() * 60); // purple..magenta band
    const hueDrift = 20 + rand() * 40;
    const noiseFreq = 0.6 + rand() * 1.2;
    const noiseAmp = 26 + rand() * 30;

    let targets: Pt[] = [];
    let raf = 0;
    let start = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      onDone();
    };

    const begin = () => {
      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      const cy = H / 2;
      if (targets.length === 0) targets = chevronTargets(cx, cy, Math.min(W, H) / 34);
      // Cap particle count for performance.
      const maxP = 760;
      if (targets.length > maxP) {
        const stride = Math.ceil(targets.length / maxP);
        targets = targets.filter((_, i) => i % stride === 0);
      }
      const parts = targets.map((t, i) => {
        const ang = rand() * Math.PI * 2;
        const rad = Math.min(W, H) * (0.42 + rand() * 0.35);
        return {
          tx: t.x,
          ty: t.y,
          sx: cx + Math.cos(ang) * rad,
          sy: cy + Math.sin(ang) * rad,
          hue: hueBase + (i / targets.length) * hueDrift,
          ph: rand() * Math.PI * 2,
          sz: 1 + rand() * 1.8,
        };
      });

      start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / durationMs);
        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';

        const conv = easeInOutCubic(Math.min(1, t / 0.68));
        const noiseW = (1 - conv) * noiseAmp * dpr;
        const glow = t > 0.68 ? Math.sin(((t - 0.68) / 0.32) * Math.PI) : 0;
        const fade = t > 0.86 ? 1 - (t - 0.86) / 0.14 : 1;

        for (const p of parts) {
          const nx = Math.sin(now / 1000 * noiseFreq + p.ph) * noiseW;
          const ny = Math.cos(now / 1000 * noiseFreq * 1.3 + p.ph) * noiseW;
          const x = p.sx + (p.tx - p.sx) * conv + nx;
          const y = p.sy + (p.ty - p.sy) * conv + ny;
          const alpha = (0.35 + 0.65 * conv) * fade;
          const r = (p.sz + glow * 1.6) * dpr;
          ctx.fillStyle = `hsla(${p.hue + glow * 30}, 92%, ${62 + glow * 18}%, ${alpha})`;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Emblem core glow once converged.
        if (glow > 0) {
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.3);
          g.addColorStop(0, `hsla(${hueBase}, 95%, 70%, ${0.28 * glow * fade})`);
          g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        }

        if (t >= 1) {
          finish();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    // Sample the real app emblem into convergence targets.
    const img = new Image();
    img.onload = () => {
      try {
        const S = 200;
        const off = document.createElement('canvas');
        off.width = S;
        off.height = S;
        const octx = off.getContext('2d');
        if (octx) {
          octx.drawImage(img, 0, 0, S, S);
          const data = octx.getImageData(0, 0, S, S).data;
          const W = canvas.width;
          const H = canvas.height;
          const scale = (Math.min(W, H) * 0.5) / S;
          const cx = W / 2;
          const cy = H / 2;
          const pts: Pt[] = [];
          for (let y = 0; y < S; y += 2) {
            for (let x = 0; x < S; x += 2) {
              const a = data[(y * S + x) * 4 + 3];
              if (a > 120) pts.push({ x: cx + (x - S / 2) * scale, y: cy + (y - S / 2) * scale });
            }
          }
          if (pts.length > 40) targets = pts;
        }
      } catch {
        /* keep chevron fallback */
      }
      begin();
    };
    img.onerror = () => begin();
    img.src = './logo-256.png';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    const safety = window.setTimeout(finish, durationMs + 600);

    return () => {
      finished = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(safety);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
    };
  }, [seed, durationMs, onDone]);

  return (
    <div className="cx-reveal" onClick={() => !doneRef.current && onDone()} role="presentation">
      <canvas ref={canvasRef} className="cx-reveal-canvas" />
      <div className="cx-reveal-caption">
        <span className="cx-reveal-badge">AI</span>
        <span className="cx-reveal-title">Neural Logo Synthesis</span>
        <span className="cx-reveal-sub">
          {deviceLabel} · {aiDevice} · seed {(seed >>> 0).toString(16).slice(0, 6)}
        </span>
      </div>
    </div>
  );
};

export default AiLogoReveal;
