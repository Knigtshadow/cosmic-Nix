import React, { useMemo } from 'react';
import { useAppStore } from './stores/appStore';
import CosmicApp from './components/CosmicApp';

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

// Phase 9 (React full adoption): wire the React entry alongside the vanilla app
import './react/react-entry';

function App() {
  const store = useAppStore();

  // Memoize actions to avoid recreating them on every render
  const actions = useMemo(() => ({
    setProject: store.setProject,
    setComposition: store.setComposition,
    addLayer: store.addLayer,
    setCurrentTime: store.setCurrentTime,
    togglePlay: store.togglePlay,
    setTool: store.setTool,
    togglePanel: store.togglePanel,
    setSelectedLayer: store.setSelectedLayer,
    setPreference: store.setPreference,
  }), [store]);

  return (
    <CosmicApp
      {...store}
      {...actions}
    />
  );
}

export default App;
