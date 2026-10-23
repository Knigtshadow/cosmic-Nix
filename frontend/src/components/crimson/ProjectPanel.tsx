import React from 'react';
import { ProjectDataBin } from '@/components/ProjectDataBin.tsx';

export const ProjectPanel: React.FC = React.memo(() => {
  return <ProjectDataBin />;
});

ProjectPanel.displayName = 'ProjectPanel';
export default ProjectPanel;
