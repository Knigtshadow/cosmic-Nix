import React from 'react';

/**
 * Lucide icon component — lazy-loads from the CDN'd window.lucide.
 * Used throughout the UI to avoid bundling icon SVG data.
 */
export const Icon: React.FC<{ name: string; size?: number; className?: string }> = ({ name, size = 14, className = '' }) => {
  const [Cmp, setCmp] = React.useState<React.ComponentType<{ size?: number; className?: string }> | null>(null);
  React.useEffect(() => {
    const lucide = (window as any)?.lucide;
    if (lucide?.icons[name]) setCmp(() => lucide.icons[name]);
  }, [name]);
  return Cmp ? <Cmp size={size} className={className} /> : null;
};

export default Icon;
