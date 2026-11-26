import React, { useState } from 'react';

/* ═══════════════════════════════════════════════════════════════════════
   Cosmic NIX app logo — the twin-chevron mark + PNG emblem helper.
   ═══════════════════════════════════════════════════════════════════════ */

const AppLogo: React.FC<{ size?: number; gradientId?: string }> = ({ size = 18, gradientId = 'cxAppLogoGrad' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 5 12 20 21 5" stroke={`url(#${gradientId})`} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M8 5 12 12 16 5" stroke={`url(#${gradientId})`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" opacity="0.55" />
    <defs>
      <linearGradient id={gradientId} x1="3" y1="5" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F0ABFC" />
        <stop offset="1" stopColor="#A855F7" />
      </linearGradient>
    </defs>
  </svg>
);

export const BrandEmblem: React.FC<{ size?: number; gradientId?: string; className?: string }> = ({
  size = 38,
  gradientId = 'cxBrandEmblemGrad',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return <AppLogo size={size} gradientId={gradientId} />;
  }

  return (
    <img
      src="./logo-256.png"
      alt="Cosmic NIX"
      width={size}
      height={size}
      draggable={false}
      onError={() => setImgFailed(true)}
      className={`ae-brand-emblem-img ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  );
};

export default AppLogo;
