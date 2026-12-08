// Shared stylised materials (three.js node materials, WebGPU + WebGL2):
//  - lit: soft 3-tone cel shading + a procedural "hand-painted" surface that
//    depends on the surface type baked into each vertex ('mat'):
//      painted plastic: soft brush blotches     metal: scratches + glossy highlight
//      rust: darker patches + scratches         fabric: fine weave, no shine
//      skin: subtle, matte                      slime / chitin: wobbly tone + wet highlight
//    The pattern is computed from the model's own (pre-animation) position, so
//    it sticks to the model instead of swimming. Baked vertex colours already
//    carry crevice occlusion and worn edges (models/kit.ts).
//  - glow: unlit, extra bright, tagged for bloom on the high tier
//  - outline: inverted hull, pushed out along smoothed normals (dark outline)
import * as THREE from 'three/webgpu';
import { attribute, saturation, vertexColor, dot, float, max, mix, mrt, mx_noise_float, normalLocal, normalView, normalize, output, positionGeometry, positionLocal, positionViewDirection, pow, smoothstep, uniform, vec3, vec4 } from 'three/tsl';

let gradient: THREE.DataTexture | null = null;

/** 3-tone toon ramp (shadow / mid / light) with soft transitions. */
function toonRamp(): THREE.DataTexture {
  if (gradient) return gradient;
  const steps = [132, 132, 204, 204, 255, 255]; // Update D: brighter, chunkier bands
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

export const OUTLINE_COLOR = '#261d3d'; // soft dark plum, not black
/** Update D look: how much more saturated the models' colours are drawn (1 = as painted) */
export const MODEL_SATURATION = 1.25;
/** Update D look: default rim-light strength and outline width (world units) */
export const RIM = 0.55;
export const OUTLINE_WIDTH = 0.06;

export interface StyleMaterials {
  lit: THREE.MeshToonNodeMaterial;
  /** Ultra update: the same lit material with a team-tinted rim light (blue / red) */
  litTeam: [THREE.MeshToonNodeMaterial, THREE.MeshToonNodeMaterial];
  glow: THREE.MeshBasicNodeMaterial;
  outline: THREE.MeshBasicNodeMaterial;
  thickness: ReturnType<typeof uniform>;
}

/** Procedural painted surface: returns [brightness multiplier, gloss]. */
function paintedSurface() {
  const m = attribute('mat', 'float');
  const w = (k: number) => float(1).sub(m.sub(k).abs()).clamp(0, 1);
  const p = positionGeometry;
  const n1 = mx_noise_float(p.mul(2.4)); // big soft blotches
  const n2 = mx_noise_float(p.mul(9.5)); // brush grain
  const n3 = mx_noise_float(p.mul(vec3(2.2, 34.0, 2.2)).add(n1.mul(2.0))); // streaky scratches
  const scratch = smoothstep(0.38, 0.55, n3).mul(smoothstep(-0.1, 0.4, n2));
  const weave = mx_noise_float(p.mul(46.0));
  const metal = w(1), fabric = w(2), skin = w(3), slime = w(4), rust = w(5), paint = w(0);
  const f = float(1)
    .add(n1.mul(0.07)).add(n2.mul(0.04))
    .add(scratch.mul(metal.mul(0.38).add(rust.mul(0.25)).add(paint.mul(0.1))))
    .sub(smoothstep(-0.15, 0.45, n1).mul(rust.mul(0.24)))
    .add(weave.mul(fabric.mul(0.07)))
    .sub(n2.mul(skin.mul(0.02)))
    .add(n1.mul(slime.mul(0.07)));
  const gloss = paint.mul(0.12).add(metal.mul(0.5)).add(rust.mul(0.18)).add(skin.mul(0.06)).add(slime.mul(1.0))
    .mul(float(1).sub(scratch.mul(0.4)));
  return { f, gloss };
}

/** team rim colours (Ultra update): a cool blue / warm red edge light on each side's troops */
export const TEAM_RIM: [[number, number, number], [number, number, number]] = [[0.55, 0.8, 1.15], [1.15, 0.62, 0.55]];

function litMaterial(rim: number, rimColor: [number, number, number]): THREE.MeshToonNodeMaterial {
  // the baked vertex colours are read here (not through vertexColors) so they can be drawn more
  // saturated; the hit-flash / tint instance colour is still multiplied in by three.js
  const lit = new THREE.MeshToonNodeMaterial({ vertexColors: false, gradientMap: toonRamp() });
  const { f, gloss } = paintedSurface();
  lit.colorNode = saturation(vertexColor().rgb, MODEL_SATURATION).mul(f);
  // rim light: a crisp cartoon edge (where the surface turns away from the camera) on top of a
  // soft glow, so troops pop off the ground
  const facing = normalView.dot(positionViewDirection).clamp(0, 1);
  const edge = float(1).sub(facing);
  const rimLight = vec3(...rimColor).mul(edge.pow(3).mul(rim).add(smoothstep(0.62, 0.78, edge).mul(rim * 0.45)));
  // crisp, painted-on specular highlight (warm sun from the upper left)
  const L = normalize(vec3(-0.35, 0.85, 0.45));
  const H = normalize(L.add(positionViewDirection));
  const spec = smoothstep(0.6, 0.78, pow(max(dot(normalView, H), 0), 40)).mul(gloss).mul(0.3);
  lit.emissiveNode = rimLight.mul(rimScale).add(vec3(1.0, 0.98, 0.9).mul(spec));
  lit.outputNode = unitOutput();
  return lit;
}

export function makeMaterials(outlineWidth = OUTLINE_WIDTH, rim = RIM, bloom = true): StyleMaterials {
  const lit = litMaterial(rim, [1.0, 0.95, 0.82]);
  const litTeam: [THREE.MeshToonNodeMaterial, THREE.MeshToonNodeMaterial] = [litMaterial(rim * 1.15, TEAM_RIM[0]), litMaterial(rim * 1.15, TEAM_RIM[1])];
  const glow = new THREE.MeshBasicNodeMaterial({ vertexColors: true, toneMapped: false });
  glow.color.setScalar(1.35);
  glow.mrtNode = bloom ? bloomOn() : null;
  const thickness = uniform(outlineWidth);
  const outline = new THREE.MeshBasicNodeMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  // for instanced meshes positionLocal/normalLocal are already per-instance here,
  // so the width is in world units whatever the model's size
  outline.positionNode = positionLocal.add(normalLocal.normalize().mul(thickness));
  return { lit, litTeam, glow, outline, thickness };
}

/** the current render tier (View.setQuality keeps it up to date; the arena reads it for its shadow map) */
export const gfx: { tier: 'low' | 'medium' | 'high' } = { tier: 'high' };
/** how much of the Medium/High colour grade (view.ts) to apply: 0 for an arena whose colours
 *  are already final (the baked Sunny Park carries its Blender colour transform) */
export const gradeAmount = uniform(1);

/** Update D colour grade (a little more saturation and contrast, warm highlights): view.ts
 *  applies it to the whole frame; with an arena whose colours are final (gradeAmount 0) the
 *  troops and towers apply it themselves (unitGrade), so they keep their punch */
export const GRADE = { saturation: 1.12, contrast: 1.06, vignette: 0.22 };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function gradeRGB(c: any) {
  const sat = saturation(c, GRADE.saturation);
  return sat.sub(0.5).mul(GRADE.contrast).add(0.5).max(0).mul(vec3(1.02, 1.0, 0.97));
}
/** troops and towers: 1 = apply the colour grade in their own material (baked Sunny Park on
 *  Medium/High, where the frame grade is off; they are drawn into the linear scene pass there) */
export const unitGrade = uniform(0);
/** troops and towers: rim-light strength multiplier (the baked Sunny Park uses a stronger rim,
 *  like Astra's look target) */
export const rimScale = uniform(1);
/** troops: drawn this much bigger; collision circles (gameplay) are unchanged.
 *  arena: the baked Sunny Park's own look (1.12); screen: portrait phones (view.ts resize) */
export const troopDraw = { arena: 1, screen: 1, get scale() { return this.arena * this.screen; } };
/** portrait phone screens: troops drawn this much bigger so they read at arm's length */
export const PHONE_TROOP_SCALE = 1.2;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const unitOutput = (): any => vec4(mix(output.rgb, gradeRGB(output.rgb), unitGrade), output.a);
