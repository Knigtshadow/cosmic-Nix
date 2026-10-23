import React from 'react';
import { ProgramMonitor3D } from '@/components/ProgramMonitor3D.tsx';

export const PreviewPanel: React.FC = React.memo(() => {
  return <ProgramMonitor3D />;
});

PreviewPanel.displayName = 'PreviewPanel';
export default PreviewPanel;
