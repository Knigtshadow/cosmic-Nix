import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';

interface TransformPreviewProps {
  visible: boolean;
  position: [number, number];
  scale: [number, number];
  rotation: number;
  opacity: number;
  layerName: string;
}

/* ── Transform Preview ───────────────────────────────────────────────────
   Live bounding box preview showing position, scale, rotation, opacity.
   ────────────────────────────────────────────────────────────────── */

const TransformPreview: React.FC<TransformPreviewProps> = ({
  visible,
  position,
  scale,
  rotation,
  opacity,
  layerName,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);

  if (!visible) return null;

  const scaledWidth = (position[1] || 0) + scale[0] / 100;
  const scaledHeight = (position[1] || 0) + scale[1] / 100;

  const handleMouseEnter = () => setHover(true);
  const handleMouseLeave = () => setHover(false);

  return (
    <div
      ref={ref}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="absolute pointer-events-none rounded border-2 border-dashed border-white/50 bg-black/10 hover:border-[var(--accent-blue)] transition-colors"
      style={{
        left: position[0],
        top: position[1],
        width: scaledWidth,
        height: scaledHeight,
        transform: `rotate(${rotation}deg)`,
        opacity: opacity / 100,
      }}
    >
      {/* Layer name on hover */}
      {hover && (
        <div className="absolute -top-8 left-0 right-0 text-center">
          <div className="text-[9px] text-white/80 font-medium">{layerName}</div>
          <div className="text-[7px] text-white/50">
            {position[0]}px, {position[1]}px
          </div>
          <div className="text-[7px] text-white/50">
            {scale[0]}% × {scale[1]}%
          </div>
          <div className="text-[7px] text-white/50">
            {rotation}°
          </div>
          <div className="text-[7px] text-white/50">
            {(opacity / 100 * 100).toFixed(0)}%
          </div>
        </div>
      )}
    </div>
  );
};

export default TransformPreview;
