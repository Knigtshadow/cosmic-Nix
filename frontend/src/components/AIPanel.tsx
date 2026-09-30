// ============================================================
// AIPanel.tsx — AI tools panel (Phase 5)
// ============================================================

import React from 'react';

const AIPanel: React.FC = () => {
  return (
    <div className="floating-panel panel ai-panel w-[320px] h-[300px]"
         style={{ top: '74px', right: '16px', zIndex: 60 }}>
      <div className="panel-header">
        <span className="panel-title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 1a10 10 0 0 1 10 10"/><path d="M12 12h.01"/></svg>
          AI
        </span>
        <button className="panel-collapse-btn" />
      </div>
      <div className="panel-content" style={{ padding: '8px' }}>
        <div style={{ fontSize: '9px', color: '#86868B', marginBottom: '8px' }}>
          AI tools powered by local LLaMA 3.2 3B.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px' }}>
          {['✨ Text to Video', 'Generate Video from Text', 'AI Color Match', 'Scene Detection',
            'Auto Reframe', 'Speech to Text', 'Text to Speech', 'AI Upscale',
            'Object Removal', 'Style Transfer', 'Smart Refine', 'AI Suggestions'
          ].map((label, i) => (
            <button key={i} className="ai-action-btn" style={{
              padding: '4px 8px', height: '24px', border: '1px solid rgba(10,132,255,0.3)',
              background: 'rgba(10,132,255,0.08)', borderRadius: '4px', fontSize: '9px',
              color: '#0A84FF', cursor: 'pointer', whiteSpace: 'nowrap',
            }}>{label}</button>
          ))}
        </div>
        <textarea placeholder="Ask AI to analyze or suggest edits..."
          style={{ width: '100%', height: '50px', padding: '6px 8px', background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)', borderRadius: '4px', fontSize: '10px',
            color: '#F5F5F7', outline: 'none', resize: 'none', fontFamily: 'Inter, sans-serif' }}
        />
        <button style={{
          marginTop: '8px', padding: '6px 12px', background: '#0A84FF', border: 'none',
          borderRadius: '4px', color: 'white', fontSize: '10px', fontWeight: 700, cursor: 'pointer',
        }}>Run AI Analysis</button>
      </div>
    </div>
  );
};

export default AIPanel;