import React from 'react';
import { useAppStore } from './stores/appStore.ts';
import CosmicApp from './components/CosmicApp.tsx';

// Wire in existing modules so they're compiled into the bundle
import './ui/shadcn-primitives';
import './rendering/three-3d';
import './rendering/3d-viewport';
import './rendering/compositor';
import './rendering/shader-pipeline';
import './rendering/layer-quad';
import './rendering/types';
import './rendering/effects/effect-chain';
import './rendering/proxy-cache';
import './rendering/virtualized-timeline';
import './ai/ai-client';
import './ai/ai-panel';
import './interaction/dnd-timeline';
import './interaction/gsap-helpers';
import './interaction/interact-manager';
import './interaction/panel-resize';
import './media/media-engine';
import './react/react-entry';

function App() {
  // Keep the store active; CosmicApp reads it directly
  useAppStore();
  return <CosmicApp />;
}

export default App;
