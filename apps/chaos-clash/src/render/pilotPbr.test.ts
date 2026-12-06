import { describe, expect, it } from 'vitest';
import { EquirectangularReflectionMapping, HalfFloatType, LinearSRGBColorSpace } from 'three/webgpu';
import { pilotEnvironment } from './pilotPbr';

describe('photoreal pilot maps', () => {
  it('shares one small linear HDR probe across model materials', () => {
    const probe = pilotEnvironment();
    const t = probe.value;
    expect(pilotEnvironment()).toBe(probe);
    const size = t.image as { width: number; height: number };
    expect(size.width * size.height).toBe(8192);
    expect(t.type).toBe(HalfFloatType);
    expect(t.mapping).toBe(EquirectangularReflectionMapping);
    expect(t.colorSpace).toBe(LinearSRGBColorSpace);
  });
});
