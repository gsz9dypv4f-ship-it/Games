import { describe, expect, it } from 'vitest';
import { decide, type BenchResult } from './backendChoice';

const r = (fps: number, cpuMs: number, ok = true): BenchResult => ({ fps, cpuMs, frames: 60, ok });

describe('graphics backend choice', () => {
  it('keeps WebGPU when it is faster', () => expect(decide(r(58, 3), r(41, 4)).choice).toBe('webgpu'));
  it('switches to WebGL when WebGPU is clearly slower', () => expect(decide(r(30, 3), r(52, 4)).choice).toBe('webgl'));
  it('prefers WebGPU on a tie unless it costs clearly more CPU', () => {
    expect(decide(r(60, 2.0), r(60, 2.1)).choice).toBe('webgpu');
    expect(decide(r(60, 4.0), r(60, 2.0)).choice).toBe('webgl');
  });
  it('falls back to WebGL when WebGPU failed', () => expect(decide(r(0, 0, false), r(40, 4)).choice).toBe('webgl'));
});
