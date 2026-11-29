import { describe, expect, it } from 'vitest';
import { DynamicResolution, resolveTier } from './quality';

const desktop = { lowPower: false, isMobile: false, devicePixelRatio: 2, deviceMemory: 16 };
const phone = { lowPower: true, isMobile: true, devicePixelRatio: 3, deviceMemory: undefined };

describe('quality tiers', () => {
  it('auto picks high on a laptop and low on a phone', () => {
    expect(resolveTier('auto', desktop).tier).toBe('high');
    expect(resolveTier('auto', phone).tier).toBe('low');
  });
  it('bloom is off on low', () => {
    expect(resolveTier('low', desktop).bloom).toBe(false);
    expect(resolveTier('high', desktop).bloom).toBe(true);
  });
  it('phones always get the mobile asset', () => {
    expect(resolveTier('high', phone).mobileAsset).toBe(true);
    expect(resolveTier('high', desktop).mobileAsset).toBe(false);
    expect(resolveTier('low', desktop).mobileAsset).toBe(true);
  });
});

describe('dynamic resolution', () => {
  const feed = (d: DynamicResolution, fps: number, seconds: number) => {
    for (let i = 0; i < fps * seconds; i++) d.sample(1 / fps);
  };
  it('drops resolution when fps is low', () => {
    const d = new DynamicResolution(60, 0.5);
    feed(d, 30, 1.01);
    expect(d.scale).toBeLessThan(1);
    expect(d.scale).toBeGreaterThanOrEqual(0.5);
  });
  it('never goes below the minimum', () => {
    const d = new DynamicResolution(60, 0.5);
    feed(d, 10, 20);
    expect(d.scale).toBe(0.5);
  });
  it('recovers slowly when there is headroom', () => {
    const d = new DynamicResolution(60, 0.5);
    feed(d, 20, 3);
    const low = d.scale;
    feed(d, 60, 3.2);
    expect(d.scale).toBeGreaterThan(low);
    feed(d, 60, 60);
    expect(d.scale).toBe(1);
  });
  it('ignores huge hitches', () => {
    const d = new DynamicResolution(60);
    expect(d.sample(5)).toBe(false);
    expect(d.scale).toBe(1);
  });
});
