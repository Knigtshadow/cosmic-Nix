import React, { useMemo } from 'react';
import { useAppStore } from './stores/appStore.ts';
import CosmicApp from './components/CosmicApp';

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
