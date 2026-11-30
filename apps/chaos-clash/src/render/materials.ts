// Shared stylised materials (three.js node materials, WebGPU + WebGL2):
//  - lit:     soft cel/toon shading + a warm rim light so units pop off the ground
//  - glow:    unlit, extra bright, tagged for bloom on the high tier
//  - outline: inverted hull, pushed out along smoothed normals (dark outline)
import * as THREE from 'three/webgpu';
import { float, mrt, normalLocal, normalView, positionLocal, positionViewDirection, uniform, vec3 } from 'three/tsl';

let gradient: THREE.DataTexture | null = null;

/** 5-step toon ramp with linear filtering = soft cel bands. */
function toonRamp(): THREE.DataTexture {
  if (gradient) return gradient;
  const steps = [96, 150, 196, 232, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.LinearFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

/** set by the view: whether the bloom pass (with its extra render target) is running */
export const bloomState = { active: false };

/** tags a material's pixels for the bloom pass; null when bloom is off
 *  (an MRT output with no matching render target is a WebGL error) */
export const bloomOn = () => (bloomState.active ? mrt({ bloomIntensity: float(1) }) : null);

export const OUTLINE_COLOR = '#1d1a33';

export interface StyleMaterials {
  lit: THREE.MeshToonNodeMaterial;
  glow: THREE.MeshBasicNodeMaterial;
  outline: THREE.MeshBasicNodeMaterial;
  thickness: ReturnType<typeof uniform>;
}

export function makeMaterials(outlineWidth = 0.045, rim = 0.42): StyleMaterials {
  const lit = new THREE.MeshToonNodeMaterial({ vertexColors: true, gradientMap: toonRamp() });
  // rim light: brightest where the surface turns away from the camera
  const facing = normalView.dot(positionViewDirection).clamp(0, 1);
  lit.emissiveNode = vec3(1.0, 0.95, 0.82).mul(float(1).sub(facing).pow(3).mul(rim));
  const glow = new THREE.MeshBasicNodeMaterial({ vertexColors: true, toneMapped: false });
  glow.color.setScalar(1.35);
  glow.mrtNode = bloomOn();
  const thickness = uniform(outlineWidth);
  const outline = new THREE.MeshBasicNodeMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  // for instanced meshes positionLocal/normalLocal are already per-instance here,
  // so the width is in world units whatever the model's size
  outline.positionNode = positionLocal.add(normalLocal.normalize().mul(thickness));
  return { lit, glow, outline, thickness };
}
