import { afterEach, describe, expect, it, vi } from 'vitest';
import { Loop } from './loop';

// drive the loop with a fake screen: `hz` refreshes a second, with optional timer jitter
function run(hz: number, cap: number | undefined, seconds = 2, jitter = 0) {
  let cb: ((t: number) => void) | null = null;
  vi.stubGlobal('document', { addEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { cb = f; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  let frames = 0;
  const loop = new Loop(() => { frames++; }, cap === undefined ? undefined : () => cap);
  loop.start();
  const period = 1000 / hz;
  for (let i = 1; i <= hz * seconds; i++) cb!(i * period + (i % 2 ? jitter : -jitter));
  loop.stop();
  return frames / seconds;
}

describe('Loop frame cap', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('draws every refresh without a cap', () => { expect(run(120, undefined)).toBeCloseTo(120, 0); });
  it('a 120 Hz screen capped at 60 draws 60, capped at 30 draws 30', () => {
    expect(run(120, 60)).toBeCloseTo(60, 0);
    expect(run(120, 30)).toBeCloseTo(30, 0);
  });
  it('a 60 Hz screen capped at 60 never drops a frame, even with jitter', () => {
    expect(run(60, 60, 2, 1.5)).toBeCloseTo(60, 0);
  });
  it('a jittery 30 Hz source capped at 30 stays at 30 (not 15)', () => {
    expect(run(30, 30, 2, 1.5)).toBeCloseTo(30, 0);
  });
});
