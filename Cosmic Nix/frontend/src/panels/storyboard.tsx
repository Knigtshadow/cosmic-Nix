// ============================================================
// CaptionsPanel.tsx — Captions panel
// Phase 5: React UI Architecture
// ============================================================

import React from 'react';

const CaptionsPanel: React.FC = () => {
  return (
    <div className="floating-panel panel scripted-panel w-[340px] h-[320px]"
         style={{ left: '330px', bottom: '80px', zIndex: 60 }}>
      <div className="panel-header">
        <span className="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          Scripted Captions
        </span>
        <button className="panel-collapse-btn" />
      </div>
      <div className="panel-content">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div className="section">
            <div className="section-header"><span className="section-title">Auto-Generate from Audio</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Edit Transcript</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Style Captions</span></div>
          </div>
          <div className="section">
            <div className="section-header"><span className="section-title">Export SRT / TXT</span></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CaptionsPanel;
