import type { Vector3 } from 'three/webgpu';

/** Mirror the skin shader's row interpolation and pose blend for one bind-space socket.
 * The renderer applies the exact unit matrix used by its skinned instance afterwards. */
export function sampleRexJaw(out: Vector3, data: Float32Array, bones: number, jaw: number,
  [x, y, z]: readonly [number, number, number], row: number, previous: number, weight: number): Vector3 {
  const frame = Math.floor(row), frac = row - frame, stride = bones * 12;
  const a = frame * stride + jaw * 12;
  const b = a + stride;
  const p = Math.floor(previous + 0.5) * stride + jaw * 12;
  const dot = (offset: number) => data[offset] * x + data[offset + 1] * y + data[offset + 2] * z + data[offset + 3];
  const axis = (k: number) => (dot(a + k) * (1 - frac) + dot(b + k) * frac) * (1 - weight) + dot(p + k) * weight;
  return out.set(axis(0), axis(4), axis(8));
}
