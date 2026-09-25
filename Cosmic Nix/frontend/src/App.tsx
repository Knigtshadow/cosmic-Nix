import React, { useEffect } from 'react';
import { useAppStore } from '@/stores/appStore';
import CosmicApp from './components/CosmicApp';

function App() {
  const { project, timeline, playback, tools, panels, properties, preferences } = useAppStore();

  useEffect(() => {
    // Load existing project data if available
    const savedProject = localStorage.getItem('cosmic-nix-project');
    if (savedProject) {
      const parsed = JSON.parse(savedProject);
      useAppStore.getState().setProject(parsed);
    }
  }, []);

  return (
    <CosmicApp
      project={project}
      timeline={timeline}
      playback={playback}
      tools={tools}
      panels={panels}
      properties={properties}
      preferences={preferences}
      setProject={useAppStore.getState().setProject}
      setComposition={useAppStore.getState().setComposition}
      addLayer={useAppStore.getState().addLayer}
      setCurrentTime={useAppStore.getState().setCurrentTime}
      togglePlay={useAppStore.getState().togglePlay}
      setTool={useAppStore.getState().setTool}
      togglePanel={useAppStore.getState().togglePanel}
      setSelectedLayer={useAppStore.getState().setSelectedLayer}
      setPreference={useAppStore.getState().setPreference}
    />
  );
}

export default App;
