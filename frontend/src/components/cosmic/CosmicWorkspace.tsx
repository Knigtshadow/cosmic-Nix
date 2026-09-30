import React from 'react';
import { MediaNode } from './MediaNode';
import { TransformNode } from './TransformNode';
import { LumetriNode } from './LumetriNode';
import { CompNode } from './CompNode';
import { PreviewNode } from './PreviewNode';
import { NodeGraphCanvas } from './NodeGraphCanvas';
import { FloatingAIPrompt } from './FloatingAIPrompt';

/* ── Cosmic Workspace ────────────────────────────────────────────────
   The node-graph compositor workspace.
   Mirrors the design file's #cosmic-workspace section exactly:
   - 5 draggable nodes (Media → Transform → Lumetri FX → Main Comp → Preview)
   - SVG bezier connections between ports
   - Floating AI prompt bar at bottom center
   - Title overlay at top
   ────────────────────────────────────────────────────────────────── */

export const CosmicWorkspace: React.FC = () => {
  return (
    <div id="cosmic-workspace" className="absolute inset-0">
      {/* Title overlay */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 text-[10px] font-mono tracking-widest text-[#555] uppercase z-0 pointer-events-none">
        Comp 1: Deep Space Sequence • Node Graph Active
      </div>

      {/* SVG connection layer */}
      <NodeGraphCanvas />

      {/* Node: Media Input */}
      <MediaNode />

      {/* Node: Transform */}
      <TransformNode />

      {/* Node: Lumetri Grade */}
      <LumetriNode />

      {/* Node: Main Comp */}
      <CompNode />

      {/* Node: Preview Monitor */}
      <PreviewNode />

      {/* Floating AI Prompt */}
      <FloatingAIPrompt />
    </div>
  );
};
