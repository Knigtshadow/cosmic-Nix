import { describe, it, expect } from 'vitest';
import { toCompositorIntensity } from '../components/cosmic/LutNode.tsx';

describe('toCompositorIntensity', () => {
  it('maps the mid-point to 0.5', () => {
    expect(toCompositorIntensity(50)).toBe(0.5);
  });

  it('maps 0 to 0', () => {
    expect(toCompositorIntensity(0)).toBe(0);
  });

  it('maps 100 to 1', () => {
    expect(toCompositorIntensity(100)).toBe(1);
  });

  it('clamps values above 100 to 1', () => {
    expect(toCompositorIntensity(150)).toBe(1);
  });

  it('clamps negative values to 0', () => {
    expect(toCompositorIntensity(-10)).toBe(0);
  });
});
