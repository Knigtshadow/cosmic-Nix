import React from 'react';
import {
  InspectorPanel as MainInspectorPanel,
  PropertiesUI,
  EffectsModifiersUI,
  BehaviorsUI,
  ModifierOrderBar,
} from '@/components/InspectorPanel.tsx';

export { PropertiesUI, EffectsModifiersUI, BehaviorsUI, ModifierOrderBar };

export const InspectorPanel: React.FC = React.memo(() => {
  return <MainInspectorPanel />;
});

InspectorPanel.displayName = 'InspectorPanel';
export default InspectorPanel;
