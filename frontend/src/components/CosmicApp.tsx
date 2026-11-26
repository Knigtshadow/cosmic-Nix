import React from 'react';
import { useTransportControls } from '@/hooks/useTransportControls';
import { Layout } from './Layout';

export const CosmicApp: React.FC = () => {
  useTransportControls();
  return <Layout />;
};

export default CosmicApp;
