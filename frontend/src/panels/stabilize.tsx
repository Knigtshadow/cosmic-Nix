// ============================================================
// StabilizePanel.tsx — Stabilize panel (WIP placeholder)
// Phase 9, 13: Guidelines + Stabilize
// ============================================================

import React from 'react';

const StabilizePanel: React.FC = () => {
  return (
    <div className="floating-panel panel stabilize-panel w-[320px] h-[400px]"
         style={{ top: '80px', right: '16px', zIndex: 60 }}>
      <div className="panel-header">
        <span className="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          Stabilize
        </span>
        <button className="panel-collapse-btn" />
      </div>
      <div className="panel-content">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div className="section">
            <div className="section-header"><span className="section-title">Method</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Amount</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Smoothness</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Advanced</span></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StabilizePanel;