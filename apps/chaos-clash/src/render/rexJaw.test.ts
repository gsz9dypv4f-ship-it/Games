import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { sampleRexJaw } from './rexJaw';

describe('the rendered Reactor Rex mouth socket', () => {
  const bones = 2;
  const data = new Float32Array(bones * 4 * 12);
  const write = (row: number, bone: number, x: number, y: number, z: number) =>
    data.set([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], (row * bones + bone) * 12);
  write(0, 0, 100, 100, 100); write(0, 1, 0, 0, 0);
  write(1, 0, 100, 100, 100); write(1, 1, 4, 8, 12);
  write(2, 0, 100, 100, 100); write(2, 1, 12, 24, 36);
  write(3, 0, 100, 100, 100); write(3, 1, 12, 24, 36);
  const at = (row: number, previous: number, weight: number) =>
    sampleRexJaw(new Vector3(), data, bones, 1, [1, 2, 3], row, previous, weight).toArray();
  it('uses the jaw bone rather than a model-centre offset', () => {
    expect(at(0, 2, 0)).toEqual([1, 2, 3]);
  });
  it('matches the shader’s fractional current row and rounded previous row blend', () => {
    expect(at(0.5, 1.75, 0.25)).toEqual([5.5, 11, 16.5]);
  });
  it('uses the padded terminal frame safely', () => {
    expect(at(2.5, 0, 0)).toEqual([13, 26, 39]);
  });
});
