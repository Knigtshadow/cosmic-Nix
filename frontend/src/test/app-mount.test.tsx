import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import App from '../app.tsx';

/* Blank-page smoke test.
   Renders the real app the way main.tsx does. If the app crashes on mount,
   this test fails with the actual error instead of a silent blank screen. */

// jsdom has no canvas/WebGL; stub just enough that rendering code can degrade.
if (!(HTMLCanvasElement.prototype as any).getContext) {
  (HTMLCanvasElement.prototype as any).getContext = () => null;
}
(HTMLCanvasElement.prototype as any).getContext = (type: string) =>
  type === '2d'
    ? {
        clearRect: () => {},
        fillRect: () => {},
        drawImage: () => {},
        getImageData: () => ({ data: [] }),
        putImageData: () => {},
        createImageData: () => ({}),
        setTransform: () => {},
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        measureText: () => ({ width: 0 }),
        fillText: () => {},
        scale: () => {},
        translate: () => {},
        rotate: () => {},
        closePath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        rect: () => {},
        clip: () => {},
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        canvas: { width: 800, height: 600 },
      }
    : null;

// fetch is used by project engine / recovery check on mount
vi.stubGlobal('fetch', vi.fn(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ candidates: [], compositions: [], layers: [], assets: [] }),
  text: async () => '',
})));

describe('App mount (blank page guard)', () => {
  it('mounts without throwing and renders content', () => {
    const { container } = render(React.createElement(App));
    expect(container).toBeTruthy();
    // The shell header must be present — a blank page would have almost no text.
    expect(container.textContent || '').toContain('CREATIVE STUDIO');
  });
});
