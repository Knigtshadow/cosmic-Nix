// ============================================================
// TabSelector.tsx — Right-panel tab selector
// Phase 5: React UI Architecture
// ============================================================

import React, { useState } from 'react';

const TABS = [
  { id: 'scopes', label: 'Scopes', tooltip: 'Waveform, Parade, Vectorscope, Histogram' },
  { id: 'effects', label: 'FX', tooltip: 'Effects panel' },
  { id: 'color', label: 'Color', tooltip: 'Color correction' },
  { id: 'audio', label: 'Audio', tooltip: 'Audio mixer' },
  { id: 'deliver', label: 'Deliver', tooltip: 'Export & render settings' },
  { id: 'captions', label: 'Captions', tooltip: 'Closed captions' },
  { id: 'ai', label: 'AI', tooltip: 'AI tools & generation' },
  { id: 'scripted', label: 'Scripted', tooltip: 'Scripted/generated captions' },
  { id: 'storyboard', label: 'Storyboard', tooltip: 'Storyboard & camera direction' },
];

export const TabSelector: React.FC<{
  activeTab: string;
  onTabChange: (tab: string) => void;
}> = ({ activeTab, onTabChange }) => {
  return (
    <div className="right-tabs">
      {TABS.map(tab => (
        <button
          key={tab.id}
          className={`workspace-tab ${activeTab === tab.id ? 'active' : ''}`}
          onClick={() => onTabChange(tab.id)}
          title={tab.tooltip}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
            {tab.id === 'scopes' && <><circle cx="12" cy="12" r="10"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/><path d="M2 12h20"/></>}
            {tab.id === 'effects' && <><polygon points="11 5 6 9 2 9 2 17 6 17 11 13 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></>}
            {tab.id === 'color' && <><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 0 20"/><path d="M2 12h20"/></>}
            {tab.id === 'audio' && <><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></>}
            {tab.id === 'deliver' && <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></>}
            {tab.id === 'captions' && <><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 8c1 2.5 3 4 5 4s4-1.5 5-4"/><path d="M14 8c1 2 2 3 4 3s3-1 4-3"/></>}
            {tab.id === 'ai' && <><circle cx="12" cy="12" r="10"/><path d="M12 1a10 10 0 0 1 10 10"/><path d="M12 12h.01"/></>}
            {tab.id === 'scripted' && <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></>}
            {tab.id === 'storyboard' && <><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></>}
          </svg>
          {tab.label}
        </button>
      ))}
    </div>
  );
};

export default TabSelector;