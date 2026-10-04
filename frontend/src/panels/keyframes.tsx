// ============================================================
// KeyframesPanel.tsx — Keyframes panel (WIP placeholder)
// Phase 9, 13: Guidelines + Stabilize
// ============================================================

import React from 'react';

const KeyframesPanel: React.FC = () => {
  return (
    <div className="floating-panel panel keyframes-panel w-[340px] h-[320px]"
         style={{ left: '330px', bottom: '80px', zIndex: 60 }}>
      <div className="panel-header">
        <span className="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          Keyframes
        </span>
        <button className="panel-collapse-btn" />
      </div>
      <div className="panel-content">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div className="section">
            <div className="section-header"><span className="section-title">Keyframe Navigator</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Add Keyframe</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Keyframe Interpolation</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Expressions</span></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KeyframesPanel;