import React, { useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';

/* ── Floating AI Prompt Panel ────────────────────────────────────────
   The bottom-center glass panel in the Cosmic workspace.
   Gemini Flash Editor — quick prompt input + Gen button.
   ────────────────────────────────────────────────────────────────── */

const PROMPT_PLACEHOLDER = 'Describe a change (e.g., "Make the nebula more purple")';

export const FloatingAIPrompt: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const { setActiveModal } = useWorkspaceStore();

  const handleGen = () => {
    if (!prompt.trim()) return;
    setPrompt('');
    // Trigger AI generation — opens storyboard modal in full implementation
    // For now, update the preview subtitle to show "Processing..."
    const subtitle = document.getElementById('preview-subtitle');
    if (subtitle) subtitle.textContent = 'Processing AI Request...';
    setTimeout(() => {
      if (subtitle) subtitle.textContent = 'AI Generation Applied';
    }, 1500);
  };

  return (
    <div className="fixed bottom-10 left-1/2 -translate-x-1/2 glass-panel p-4 shadow-2xl z-50 w-[480px]">
      {/* Gradient accent line at top */}
      <div className="absolute top-0 left-1/4 right-1/4 h-[1px] bg-gradient-to-r from-transparent via-[#60A5FA]/50 to-transparent" />

      {/* Header */}
      <div className="flex justify-between items-center mb-2">
        <div className="text-[9px] font-bold tracking-wider text-blue-400 uppercase flex items-center gap-1">
          <Icon name="sparkles" size={12} /> Gemini Flash Editor
        </div>
        <div className="text-[9px] text-[#666] font-mono">Model: gemini-3.1-flash</div>
      </div>

      {/* Input row */}
      <div className="flex gap-2">
        <input
          type="search"
          id="quick-ai-prompt"
          className="pro-input flex-1"
          placeholder={PROMPT_PLACEHOLDER}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleGen(); }}
        />
        <button className="btn btn-primary" onClick={handleGen}>
          <Icon name="wand-2" size={14} /> Gen
        </button>
      </div>
    </div>
  );
};
