import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';

let env: ReturnType<typeof texture> | undefined;
/** Small shared linear HDR reflection probe: a broad sky and key plus warm bounce. Three
 * creates/caches its roughness mip chain once per renderer. Only opted-in models sample it. */
export function pilotEnvironment() {
  if (env) return env;
  const w = 128, h = 64, data = new Uint16Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const theta = Math.PI * (y + 0.5) / h;
    const sy = Math.cos(theta), ring = Math.sin(theta);
    for (let x = 0; x < w; x++) {
      const phi = Math.PI * 2 * (x + 0.5) / w;
      const dx = Math.cos(phi) * ring, dz = Math.sin(phi) * ring;
      const sky = Math.max(0, sy);
      const key = 1.8 * Math.pow(Math.max(0, dx * -0.47 + sy * 0.78 + dz * 0.413), 15);
      const rim = 0.7 * Math.pow(Math.max(0, dx * 0.61 + sy * 0.54 - dz * 0.58), 11);
      const bounce = 0.16 * Math.max(0, -sy);
      const o = (y * w + x) * 4;
      data[o] = THREE.DataUtils.toHalfFloat(0.10 + 0.16 * sky + key + rim * 0.64 + bounce);
      data[o + 1] = THREE.DataUtils.toHalfFloat(0.11 + 0.20 * sky + key * 0.93 + rim * 0.84 + bounce * 0.7);
      data[o + 2] = THREE.DataUtils.toHalfFloat(0.13 + 0.27 * sky + key * 0.82 + rim + bounce * 0.5);
      data[o + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return env = texture(t);
}
