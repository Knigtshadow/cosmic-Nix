import type { ClipEffect } from '@/types/core';

export interface EffectParamSchema {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  defaultValue: number;
}

export interface EffectColorSchema {
  key: string;
  label: string;
  defaultHex: string;
}

export type EffectKernelKind =
  | 'keying-chroma'
  | 'keying-luma'
  | 'ai-roto'
  | 'blur-gaussian'
  | 'blur-directional'
  | 'sharpen'
  | 'glow'
  | 'drop-shadow'
  | 'color-grade'
  | 'hue-sat'
  | 'levels'
  | 'tint'
  | 'invert'
  | 'bw'
  | 'posterize'
  | 'threshold'
  | 'vignette'
  | 'grain'
  | 'mosaic'
  | 'chromatic'
  | 'wave-warp'
  | 'spherize'
  | 'find-edges'
  | 'gradient-ramp'
  | 'wipe'
  | 'fractal-noise'
  | 'displace'
  | 'particles'
  | 'shatter'
  | 'wave-world';

export interface EffectSpec {
  kernel: EffectKernelKind;
  engine: 'webgl2' | 'ai-neural';
  category: string;
  matchName: string;
  params: EffectParamSchema[];
  colorParams: EffectColorSchema[];
}

export function resolveEffectSpec(name: string): EffectSpec {
  const lower = name.toLowerCase();

  // AI Background Isolation & Rotoscoping (RTX 5050 ZMQ AI Daemon)
  if (
    lower.includes('roto') ||
    lower.includes('isolate background') ||
    lower.includes('background remov') ||
    lower.includes('object matte') ||
    lower.includes('autofill')
  ) {
    return {
      kernel: 'ai-roto',
      engine: 'ai-neural',
      category: 'AI & Matte',
      matchName: 'CNIX AI Roto Matte',
      params: [
        { key: 'softness', label: 'Edge Softness', min: 0, max: 24, step: 0.5, unit: 'px', defaultValue: 3 },
        { key: 'threshold', label: 'Matte Bias', min: 10, max: 90, step: 1, unit: '%', defaultValue: 50 },
        { key: 'feather', label: 'Feather', min: 0, max: 16, step: 0.5, unit: 'px', defaultValue: 2 },
        { key: 'invertMatte', label: 'Invert Matte (0/1)', min: 0, max: 1, step: 1, defaultValue: 0 },
      ],
      colorParams: [],
    };
  }

  // Luma Key / Extract
  if (lower.includes('luma key') || lower.includes('extract')) {
    return {
      kernel: 'keying-luma',
      engine: 'webgl2',
      category: 'Keying',
      matchName: 'ADBE Luma Key',
      params: [
        { key: 'threshold', label: 'Luma Threshold', min: 0, max: 100, step: 1, unit: '%', defaultValue: 28 },
        { key: 'tolerance', label: 'Tolerance', min: 1, max: 60, step: 1, unit: '%', defaultValue: 18 },
        { key: 'feather', label: 'Edge Feather', min: 0, max: 40, step: 1, unit: '%', defaultValue: 12 },
        { key: 'invertMatte', label: 'Key Brights (0/1)', min: 0, max: 1, step: 1, defaultValue: 0 },
      ],
      colorParams: [],
    };
  }

  // Chroma Keying (Keylight 1.2, Ultra Key, Color Key, Linear Color Key)
  if (
    lower.includes('keylight') ||
    lower.includes('ultra key') ||
    lower.includes('chroma key') ||
    lower.includes('color key') ||
    lower.includes('linear color key') ||
    lower.includes('color range') ||
    lower.includes('color difference') ||
    lower.includes('spill suppressor')
  ) {
    return {
      kernel: 'keying-chroma',
      engine: 'webgl2',
      category: 'Keying',
      matchName: lower.includes('keylight') ? 'Keylight 906' : 'ADBE Color Key',
      params: [
        { key: 'tolerance', label: 'Screen Gain / Tol', min: 1, max: 100, step: 1, unit: '%', defaultValue: 36 },
        { key: 'feather', label: 'Edge Softness', min: 0, max: 60, step: 1, unit: '%', defaultValue: 14 },
        { key: 'despill', label: 'Despill Bias', min: 0, max: 100, step: 1, unit: '%', defaultValue: 70 },
        { key: 'choke', label: 'Clip / Shrink', min: -30, max: 30, step: 1, defaultValue: 0 },
        { key: 'invertMatte', label: 'Invert Matte (0/1)', min: 0, max: 1, step: 1, defaultValue: 0 },
      ],
      colorParams: [
        { key: 'screenColor', label: 'Screen Colour', defaultHex: '#00b140' },
      ],
    };
  }

  // Blurs & Sharpen
  if (lower.includes('directional blur') || lower.includes('motion blur')) {
    return {
      kernel: 'blur-directional',
      engine: 'webgl2',
      category: 'Blur & Sharpen',
      matchName: 'ADBE Motion Blur',
      params: [
        { key: 'angle', label: 'Direction', min: -360, max: 360, step: 1, unit: '°', defaultValue: 0 },
        { key: 'length', label: 'Blur Length', min: 0, max: 120, step: 1, unit: 'px', defaultValue: 22 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('blur')) {
    return {
      kernel: 'blur-gaussian',
      engine: 'webgl2',
      category: 'Blur & Sharpen',
      matchName: 'ADBE Gaussian Blur 2',
      params: [
        { key: 'blurriness', label: 'Blurriness', min: 0, max: 80, step: 0.5, unit: 'px', defaultValue: 14 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('sharpen') || lower.includes('unsharp')) {
    return {
      kernel: 'sharpen',
      engine: 'webgl2',
      category: 'Blur & Sharpen',
      matchName: 'ADBE Sharpen',
      params: [
        { key: 'amount', label: 'Sharpen Amount', min: 0, max: 300, step: 5, unit: '%', defaultValue: 110 },
      ],
      colorParams: [],
    };
  }

  // Glow & Shadow
  if (lower.includes('shadow')) {
    return {
      kernel: 'drop-shadow',
      engine: 'webgl2',
      category: 'Perspective',
      matchName: 'ADBE Drop Shadow',
      params: [
        { key: 'opacity', label: 'Opacity', min: 0, max: 100, step: 1, unit: '%', defaultValue: 75 },
        { key: 'distance', label: 'Distance', min: 0, max: 80, step: 1, unit: 'px', defaultValue: 16 },
        { key: 'softness', label: 'Softness', min: 0, max: 40, step: 1, unit: 'px', defaultValue: 12 },
        { key: 'direction', label: 'Direction', min: -360, max: 360, step: 5, unit: '°', defaultValue: 135 },
      ],
      colorParams: [{ key: 'shadowColor', label: 'Shadow Color', defaultHex: '#000000' }],
    };
  }
  if (lower.includes('glow') || lower.includes('bloom') || lower.includes('glass')) {
    return {
      kernel: 'glow',
      engine: 'webgl2',
      category: 'Stylize',
      matchName: 'ADBE Glo2',
      params: [
        { key: 'threshold', label: 'Glow Threshold', min: 0, max: 100, step: 1, unit: '%', defaultValue: 55 },
        { key: 'radius', label: 'Glow Radius', min: 1, max: 80, step: 1, unit: 'px', defaultValue: 24 },
        { key: 'intensity', label: 'Glow Intensity', min: 0, max: 4, step: 0.05, defaultValue: 1.45 },
      ],
      colorParams: [],
    };
  }

  // Color Correction
  if (lower.includes('hue') || lower.includes('saturation')) {
    return {
      kernel: 'hue-sat',
      engine: 'webgl2',
      category: 'Color Correction',
      matchName: 'ADBE HUE SATURATION',
      params: [
        { key: 'hue', label: 'Master Hue', min: -180, max: 180, step: 1, unit: '°', defaultValue: 0 },
        { key: 'saturation', label: 'Master Saturation', min: -100, max: 100, step: 1, unit: '%', defaultValue: 30 },
        { key: 'lightness', label: 'Master Lightness', min: -100, max: 100, step: 1, unit: '%', defaultValue: 0 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('tint') || lower.includes('tritone')) {
    return {
      kernel: 'tint',
      engine: 'webgl2',
      category: 'Color Correction',
      matchName: 'ADBE Tint',
      params: [
        { key: 'amount', label: 'Amount to Tint', min: 0, max: 100, step: 1, unit: '%', defaultValue: 85 },
      ],
      colorParams: [
        { key: 'mapBlack', label: 'Map Black To', defaultHex: '#0c0820' },
        { key: 'mapWhite', label: 'Map White To', defaultHex: '#c084fc' },
      ],
    };
  }
  if (lower.includes('levels')) {
    return {
      kernel: 'levels',
      engine: 'webgl2',
      category: 'Color Correction',
      matchName: 'ADBE Easy Levels2',
      params: [
        { key: 'blackIn', label: 'Input Black', min: 0, max: 80, step: 1, unit: '%', defaultValue: 8 },
        { key: 'whiteIn', label: 'Input White', min: 20, max: 100, step: 1, unit: '%', defaultValue: 92 },
        { key: 'gamma', label: 'Gamma', min: 0.2, max: 3.0, step: 0.05, defaultValue: 1.0 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('invert')) {
    return {
      kernel: 'invert',
      engine: 'webgl2',
      category: 'Channel',
      matchName: 'ADBE Invert',
      params: [{ key: 'blend', label: 'Blend With Original', min: 0, max: 100, step: 1, unit: '%', defaultValue: 0 }],
      colorParams: [],
    };
  }
  if (lower.includes('black & white') || lower.includes('monochrome')) {
    return {
      kernel: 'bw',
      engine: 'webgl2',
      category: 'Color Correction',
      matchName: 'ADBE Black&White',
      params: [{ key: 'contrast', label: 'Contrast', min: 0.5, max: 2.5, step: 0.05, defaultValue: 1.2 }],
      colorParams: [],
    };
  }
  if (lower.includes('posterize')) {
    return {
      kernel: 'posterize',
      engine: 'webgl2',
      category: 'Stylize',
      matchName: 'ADBE Posterize',
      params: [{ key: 'levels', label: 'Levels', min: 2, max: 32, step: 1, defaultValue: 6 }],
      colorParams: [],
    };
  }
  if (lower.includes('threshold')) {
    return {
      kernel: 'threshold',
      engine: 'webgl2',
      category: 'Stylize',
      matchName: 'ADBE Threshold2',
      params: [{ key: 'level', label: 'Threshold Level', min: 1, max: 99, step: 1, unit: '%', defaultValue: 50 }],
      colorParams: [],
    };
  }

  // Stylize & Distort
  if (lower.includes('mosaic') || lower.includes('pixel')) {
    return {
      kernel: 'mosaic',
      engine: 'webgl2',
      category: 'Stylize',
      matchName: 'ADBE Mosaic',
      params: [{ key: 'blocks', label: 'Blocks Size', min: 4, max: 120, step: 2, unit: 'px', defaultValue: 28 }],
      colorParams: [],
    };
  }
  if (lower.includes('chromatic') || lower.includes('glitch')) {
    return {
      kernel: 'chromatic',
      engine: 'webgl2',
      category: 'Immersive Video',
      matchName: 'ADBE VR Chromatic Aberration',
      params: [
        { key: 'intensity', label: 'Aberration Shift', min: 0, max: 40, step: 0.5, unit: 'px', defaultValue: 10 },
        { key: 'dispersion', label: 'Edge Falloff', min: 0, max: 100, step: 1, unit: '%', defaultValue: 50 },
      ],
      colorParams: [],
    };
  }
  // Simulation: Particle Playground, Shatter, Wave World
  if (lower.includes('particle') || lower.includes('foam') || lower.includes('bubble')) {
    return {
      kernel: 'particles',
      engine: 'webgl2',
      category: 'Simulation',
      matchName: 'CC Particle World',
      params: [
        { key: 'birthRate', label: 'Birth Rate', min: 10, max: 200, step: 2, defaultValue: 85 },
        { key: 'velocity', label: 'Spread Speed', min: 0, max: 100, step: 1, unit: '%', defaultValue: 45 },
        { key: 'size', label: 'Particle Size', min: 1, max: 40, step: 0.5, unit: 'px', defaultValue: 9 },
      ],
      colorParams: [
        { key: 'colorA', label: 'Birth Color', defaultHex: '#f0abfc' },
        { key: 'colorB', label: 'Death Color', defaultHex: '#38bdf8' },
      ],
    };
  }
  if (lower.includes('shatter') || lower.includes('blast') || lower.includes('ballistic')) {
    return {
      kernel: 'shatter',
      engine: 'webgl2',
      category: 'Simulation',
      matchName: 'ADBE Shatter',
      params: [
        { key: 'force', label: 'Blast Force', min: 0, max: 100, step: 1, unit: '%', defaultValue: 40 },
        { key: 'repetitions', label: 'Shard Density', min: 4, max: 32, step: 1, defaultValue: 12 },
        { key: 'gravity', label: 'Gravity', min: 0, max: 100, step: 1, unit: '%', defaultValue: 35 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('wave world') || lower.includes('caustic')) {
    return {
      kernel: 'wave-world',
      engine: 'webgl2',
      category: 'Simulation',
      matchName: 'ADBE Wave World',
      params: [
        { key: 'amplitude', label: 'Wave Height', min: 0, max: 100, step: 1, unit: '%', defaultValue: 55 },
        { key: 'frequency', label: 'Frequency', min: 1, max: 40, step: 1, defaultValue: 14 },
        { key: 'damping', label: 'Damping', min: 0, max: 100, step: 1, unit: '%', defaultValue: 25 },
      ],
      colorParams: [{ key: 'tint', label: 'Specular Tint', defaultHex: '#60a5fa' }],
    };
  }

  // Generate & Transitions: Gradient / Ramp & Wipes
  if (lower.includes('gradient') || lower.includes('ramp') || lower.includes('aurora') || lower.includes('fill')) {
    return {
      kernel: 'gradient-ramp',
      engine: 'webgl2',
      category: 'Generate',
      matchName: 'ADBE Ramp',
      params: [
        { key: 'blend', label: 'Blend With Original', min: 0, max: 100, step: 1, unit: '%', defaultValue: 35 },
        { key: 'angle', label: 'Ramp Angle', min: -180, max: 180, step: 5, unit: '°', defaultValue: 45 },
      ],
      colorParams: [
        { key: 'startColor', label: 'Start Color', defaultHex: '#1e1b4b' },
        { key: 'endColor', label: 'End Color', defaultHex: '#a855f7' },
      ],
    };
  }
  if (lower.includes('wipe') || lower.includes('dissolve') || lower.includes('blinds')) {
    return {
      kernel: 'wipe',
      engine: 'webgl2',
      category: 'Transition',
      matchName: 'ADBE Linear Wipe',
      params: [
        { key: 'completion', label: 'Transition Completion', min: 0, max: 100, step: 1, unit: '%', defaultValue: 28 },
        { key: 'angle', label: 'Wipe Angle', min: -360, max: 360, step: 5, unit: '°', defaultValue: 45 },
        { key: 'feather', label: 'Feather', min: 0, max: 60, step: 1, unit: '%', defaultValue: 12 },
        { key: 'radial', label: 'Radial/Iris (0/1)', min: 0, max: 1, step: 1, defaultValue: lower.includes('radial') || lower.includes('iris') ? 1 : 0 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('displacement') || lower.includes('turbulent')) {
    return {
      kernel: 'displace',
      engine: 'webgl2',
      category: 'Distort',
      matchName: 'ADBE Turbulent Displace',
      params: [
        { key: 'amount', label: 'Amount', min: 0, max: 120, step: 1, unit: 'px', defaultValue: 26 },
        { key: 'size', label: 'Scale', min: 4, max: 80, step: 1, defaultValue: 18 },
        { key: 'evolution', label: 'Evolution Speed', min: 0, max: 10, step: 0.2, defaultValue: 1.5 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('fractal')) {
    return {
      kernel: 'fractal-noise',
      engine: 'webgl2',
      category: 'Noise & Grain',
      matchName: 'ADBE Fractal Noise',
      params: [
        { key: 'contrast', label: 'Contrast', min: 20, max: 300, step: 5, unit: '%', defaultValue: 125 },
        { key: 'scale', label: 'Noise Scale', min: 2, max: 40, step: 1, defaultValue: 10 },
        { key: 'blend', label: 'Blend Overlay', min: 0, max: 100, step: 1, unit: '%', defaultValue: 65 },
      ],
      colorParams: [],
    };
  }

  if (lower.includes('wave') || lower.includes('warp') || lower.includes('ripple') || lower.includes('liquify')) {
    return {
      kernel: 'wave-warp',
      engine: 'webgl2',
      category: 'Distort',
      matchName: 'ADBE Wave Warp',
      params: [
        { key: 'waveHeight', label: 'Wave Height', min: 0, max: 60, step: 1, unit: 'px', defaultValue: 14 },
        { key: 'waveWidth', label: 'Wave Width', min: 10, max: 200, step: 2, unit: 'px', defaultValue: 48 },
        { key: 'speed', label: 'Wave Speed', min: 0, max: 8, step: 0.2, defaultValue: 1.6 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('bulge') || lower.includes('spherize') || lower.includes('optics') || lower.includes('magnify')) {
    return {
      kernel: 'spherize',
      engine: 'webgl2',
      category: 'Distort',
      matchName: 'ADBE Spherize',
      params: [
        { key: 'radius', label: 'Radius', min: 10, max: 100, step: 1, unit: '%', defaultValue: 55 },
        { key: 'bulge', label: 'Curvature', min: -100, max: 100, step: 2, defaultValue: 45 },
      ],
      colorParams: [],
    };
  }
  if (lower.includes('find edges')) {
    return {
      kernel: 'find-edges',
      engine: 'webgl2',
      category: 'Stylize',
      matchName: 'ADBE Find Edges',
      params: [{ key: 'blend', label: 'Blend With Original', min: 0, max: 100, step: 1, unit: '%', defaultValue: 0 }],
      colorParams: [],
    };
  }
  if (lower.includes('vignette')) {
    return {
      kernel: 'vignette',
      engine: 'webgl2',
      category: 'Color Correction',
      matchName: 'CNIX Vignette',
      params: [{ key: 'vignette', label: 'Vignette Amount', min: 0, max: 100, step: 1, unit: '%', defaultValue: 48 }],
      colorParams: [],
    };
  }
  if (lower.includes('grain') || lower.includes('noise')) {
    return {
      kernel: 'grain',
      engine: 'webgl2',
      category: 'Noise & Grain',
      matchName: 'VISINF Grain Implant',
      params: [{ key: 'grain', label: 'Grain Intensity', min: 0, max: 100, step: 1, unit: '%', defaultValue: 32 }],
      colorParams: [],
    };
  }

  // Default: Lumetri / Color Grade
  return {
    kernel: 'color-grade',
    engine: 'webgl2',
    category: 'Color Correction',
    matchName: 'ADBE Lumetri',
    params: [
      { key: 'exposure', label: 'Exposure', min: -4, max: 4, step: 0.05, unit: ' EV', defaultValue: 0.25 },
      { key: 'contrast', label: 'Contrast', min: 0.2, max: 2.5, step: 0.05, defaultValue: 1.18 },
      { key: 'saturation', label: 'Saturation', min: 0, max: 2.5, step: 0.05, defaultValue: 1.12 },
    ],
    colorParams: [],
  };
}

export function createInitialEffectData(
  name: string,
  categoryOverride?: string,
  meta?: { matchName?: string; sourcePlugin?: string }
): Omit<ClipEffect, 'id'> {
  const spec = resolveEffectSpec(name);
  const params: Record<string, number> = {};
  for (const p of spec.params) {
    params[p.key] = p.defaultValue;
  }
  const colorParams: Record<string, string> = {};
  for (const c of spec.colorParams) {
    colorParams[c.key] = c.defaultHex;
  }
  return {
    name,
    category: categoryOverride || spec.category,
    enabled: true,
    params,
    colorParams: Object.keys(colorParams).length > 0 ? colorParams : undefined,
    engine: spec.engine,
    matchName: meta?.matchName || spec.matchName,
    sourcePlugin: meta?.sourcePlugin,
  };
}
