import * as opentype from 'opentype.js';
import { TextAnimatorConfig } from '@/types/core';

export interface ShapedGlyphCluster {
  text: string;
  advanceX: number;
  offsetX: number;
  offsetY: number;
  logicalIndex: number;
  rtl: boolean;
}

const RTL_CHAR_REGEX = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

const loadedFonts = new Map<string, opentype.Font>();

/**
 * Loads an external TrueType/OpenType font buffer for HarfBuzz/OpenType metric shaping.
 */
export function registerOpenTypeFont(familyKey: string, buffer: ArrayBuffer): boolean {
  try {
    const font = opentype.parse(buffer);
    loadedFonts.set(familyKey.toLowerCase(), font);
    return true;
  } catch {
    return false;
  }
}

export function detectTextDirection(
  text: string,
  hint: 'auto' | 'ltr' | 'rtl' = 'auto'
): 'ltr' | 'rtl' {
  if (hint === 'ltr' || hint === 'rtl') return hint;
  for (const ch of text) {
    if (RTL_CHAR_REGEX.test(ch)) return 'rtl';
    if (/[A-Za-z]/.test(ch)) return 'ltr';
  }
  return 'ltr';
}

/**
 * Resolves logical Unicode clusters into visual left-to-right display order,
 * preserving BiDi neutral characters cleanly for Arabic/Hebrew/Latin runs.
 */
export function shapeTextRunVisual(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number,
  fontSizePx: number,
  fontFamily: string,
  directionHint: 'auto' | 'ltr' | 'rtl' = 'auto'
): ShapedGlyphCluster[] {
  const baseDir = detectTextDirection(text, directionHint);
  const chars = Array.from(text);
  const otFont = loadedFonts.get(fontFamily.toLowerCase()) ?? null;

  const logical: ShapedGlyphCluster[] = chars.map((ch, idx) => {
    const isRtl = RTL_CHAR_REGEX.test(ch);
    let advance = ctx.measureText(ch).width;
    if (otFont) {
      const glyph = otFont.charToGlyph(ch);
      if (glyph && glyph.advanceWidth) {
        advance = (glyph.advanceWidth / otFont.unitsPerEm) * fontSizePx;
      }
    }
    return {
      text: ch,
      advanceX: advance + trackingPx,
      offsetX: 0,
      offsetY: 0,
      logicalIndex: idx,
      rtl: isRtl || (baseDir === 'rtl' && !/[A-Za-z0-9]/.test(ch)),
    };
  });

  if (baseDir === 'ltr') {
    // Reorder embedded RTL islands inside LTR base lines
    const out: ShapedGlyphCluster[] = [];
    let i = 0;
    while (i < logical.length) {
      if (!logical[i].rtl) {
        out.push(logical[i++]);
      } else {
        const start = i;
        while (i < logical.length && (logical[i].rtl || logical[i].text === ' ')) i++;
        let end = i;
        while (end > start && logical[end - 1].text === ' ') end--;
        out.push(...logical.slice(start, end).reverse());
        while (end < i) out.push(logical[end++]);
      }
    }
    return out;
  }

  // Base RTL paragraph: reverse overall run while keeping embedded LTR word runs forward
  const out: ShapedGlyphCluster[] = [];
  let i = logical.length - 1;
  while (i >= 0) {
    if (logical[i].rtl) {
      out.push(logical[i--]);
    } else {
      const end = i;
      while (i >= 0 && !logical[i].rtl) i--;
      out.push(...logical.slice(i + 1, end + 1));
    }
  }
  return out;
}

/**
 * Renders a BiDi-aware animated Text Layer with Range Selector ramp and 3D bevel extrusion.
 */
export function renderAnimatedText2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headline: string,
  cfg: TextAnimatorConfig | undefined,
  is3DLayer: boolean
): void {
  const fontSize = Math.max(14, Math.round((cfg?.fontSize ?? 52) * (width / 1280)));
  const trackingPx = (cfg?.tracking ?? 2) * (width / 1280);
  const fontFamily = cfg?.fontFamily ?? 'Inter, system-ui, sans-serif';
  const fontSpec = `${cfg?.fontWeight ?? 700} ${fontSize}px ${fontFamily}`;

  ctx.save();
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = headline.split(/\r?\n/);
  const lineHeight = fontSize * (cfg?.leading ?? 1.15);
  const scaleFactor = width / 1280;
  const indentPx = (cfg?.indentLeft ?? 0) * scaleFactor;
  const spaceBeforePx = (cfg?.spaceBefore ?? 0) * (height / 720);
  const align = cfg?.textAlign ?? 'center';
  const startY = height * 0.46 + spaceBeforePx - ((lines.length - 1) * lineHeight) * 0.5;
  const extrudeLayers = cfg?.extrude3D || is3DLayer ? 6 : 0;

  const rStart = ((cfg?.rangeStartPct ?? 0) + (cfg?.rangeOffsetPct ?? 0)) / 100;
  const rEnd = ((cfg?.rangeEndPct ?? 100) + (cfg?.rangeOffsetPct ?? 0)) / 100;
  const lo = Math.min(rStart, rEnd);
  const hi = Math.max(rStart, rEnd);
  const baseAlpha = ctx.globalAlpha;

  lines.forEach((lineText, lineIdx) => {
    const clusters = shapeTextRunVisual(
      ctx,
      lineText,
      trackingPx,
      fontSize,
      fontFamily,
      cfg?.direction ?? 'auto'
    );
    const totalWidth = clusters.reduce((acc, g) => acc + g.advanceX, 0);
    const marginX = width * 0.08 + indentPx;
    let cursorX = width * 0.5 - totalWidth * 0.5 + indentPx * 0.5;
    let extraClusterGap = 0;
    if (align === 'left') {
      cursorX = marginX;
    } else if (align === 'right') {
      cursorX = width - marginX - totalWidth;
    } else if (align === 'full' && clusters.length > 1) {
      const boxW = Math.max(totalWidth, width - marginX * 2);
      cursorX = marginX;
      extraClusterGap = Math.max(0, (boxW - totalWidth) / (clusters.length - 1));
    }
    const cy = startY + lineIdx * lineHeight;

    clusters.forEach((cluster) => {
      const charNorm =
        clusters.length <= 1 ? 0.5 : cluster.logicalIndex / (clusters.length - 1);
      const inRange = charNorm >= lo && charNorm <= hi ? 1 : 0;
      const charYOffset = inRange * (cfg?.offsetY ?? 0) * (height / 720);
      const charScale = inRange && cfg?.scalePct !== undefined ? cfg.scalePct / 100 : 1;
      const charRot = inRange && cfg?.rotationDeg ? (cfg.rotationDeg * Math.PI) / 180 : 0;
      const charOpacity =
        inRange && cfg?.opacityPct !== undefined ? Math.max(0, Math.min(1, cfg.opacityPct / 100)) : 1;

      const charCenterX = cursorX + cluster.advanceX * 0.5 + cluster.offsetX;
      const charCenterY = cy - 8 + charYOffset + cluster.offsetY;

      ctx.save();
      ctx.globalAlpha = baseAlpha * charOpacity;
      ctx.translate(charCenterX, charCenterY);
      if (charRot !== 0) ctx.rotate(charRot);
      if (charScale !== 1) ctx.scale(charScale, charScale);

      for (let d = extrudeLayers; d >= 1; d--) {
        ctx.fillStyle =
          d === extrudeLayers ? 'rgba(14, 165, 233, 0.35)' : 'rgba(30, 58, 138, 0.65)';
        ctx.fillText(cluster.text, d * 1.4, d * 1.4);
      }

      ctx.shadowColor = 'rgba(59, 130, 246, 0.75)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = cfg?.color || '#ffffff';
      ctx.fillText(cluster.text, 0, 0);
      ctx.restore();

      cursorX += cluster.advanceX + extraClusterGap;
    });
  });

  ctx.restore();
}
