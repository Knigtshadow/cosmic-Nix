// ============================================================
// ExportModal.tsx — Export/Delivery panel
// Phase 5: React UI Architecture
// ============================================================

import React from 'react';

const ExportModal: React.FC = () => {

  return (
    <div className="floating-panel panel deliver-panel w-[320px] h-[280px]"
         style={{ top: '80px', left: '50%', transform: 'translateX(-50%)', zIndex: 60 }}>
      <div className="panel-header">
        <span className="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Deliver
        </span>
        <button className="panel-collapse-btn" />
      </div>
      <div className="panel-content">
        <div className="deliver-body">
          <div className="deliver-row">
            <span className="deliver-label">Format</span>
            <select className="deliver-select">
              <option>ProRes 422 HQ</option>
              <option>H.264</option>
              <option>H.265</option>
              <option>DNxHR</option>
            </select>
          </div>
          <div className="deliver-row">
            <span className="deliver-label">Resolution</span>
            <select className="deliver-select">
              <option>1920 × 1080</option>
              <option>3840 × 2160</option>
            </select>
          </div>
          <div className="deliver-row">
            <span className="deliver-label">Frame Rate</span>
            <select className="deliver-select">
              <option>24 fps</option>
              <option>30 fps</option>
              <option>60 fps</option>
            </select>
          </div>
          <div className="deliver-row">
            <span className="deliver-label">Quality</span>
            <select className="deliver-select">
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
          </div>
          <div className="deliver-row">
            <span className="deliver-label">Audio</span>
            <select className="deliver-select">
              <option>AAC 320 kbps</option>
              <option>AAC 192 kbps</option>
              <option>PCM</option>
            </select>
          </div>
          <div className="deliver-progress">
            <div className="deliver-progress-fill" style={{ width: '35%' }}></div>
          </div>
          <div className="deliver-info">
            <span className="deliver-status-ready">Ready</span>
            <span>~ 2.4 GB estimated</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExportModal;