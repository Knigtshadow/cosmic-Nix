// React entry point — mounts React root alongside vanilla app.ts
// Phase 9 adoption: React components are mounted into existing panel containers
// Vanilla app.ts continues to handle core initialization; React takes over UI rendering

import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';

const container = document.getElementById('react-root');
if (container) {
    const root = createRoot(container);
    root.render(<App />);
}
