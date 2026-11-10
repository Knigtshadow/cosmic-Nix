import React from 'react';
import { TimelineAndGraphPanel, DualCurveGraphEditor } from '@/components/TimelineAndGraphPanel.tsx';

export { DualCurveGraphEditor };

export const TimelineShell: React.FC = React.memo(() => {
  return <TimelineAndGraphPanel />;
});

TimelineShell.displayName = 'TimelineShell';
export default TimelineShell;
