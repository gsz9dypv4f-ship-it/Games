// ╔══════════════════════════════════════════════════════════════════════╗
// ║  SCANNED MODELS (Tripo GLBs, optimised by scripts/build-models.mjs)  ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Each model is ONE InstancedMesh, so a crowd of units still costs one draw
// call per unit type. The pipeline baked a small skeleton into every vertex
// (`_skin` = [bone, weight]); the vertex shader below bends the legs / arms /
// head / tail / rotors from per-instance pose values, fed each frame by the same
// procedural animations the code-built models use (walk cycles with planted
// feet, attacks, hit reactions). The fragment shader tints the light-grey armour
// and the glowing parts in team colours.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { PartPose } from '../models/kit';

// the shader graph below uses TSL loosely typed (its typings don't model swizzles on mixed nodes)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { abs, add, atan, attribute, cos, dot, float, max, min, mix, mrt, normalize, normalMap, normalView, positionLocal, normalLocal, positionViewDirection, pow, saturation, sin, smoothstep, step, texture, uniform, uv, vec3, vec4 } = TSL as any;
import { bloomState, MODEL_SATURATION, OUTLINE_COLOR, RIM, rimScale, TEAM_RIM, unitOutput } from './materials';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export type ScanRig = 'humanoid' | 'raptor' | 'drone' | 'alien' | 'goo' | 'turret' | 'tower' | 'wyrm';

/** what the pipeline wrote to public/models/manifest.json (per model + level) */
interface ManifestEntry {
  name: string; rig: ScanRig;
  high: { file: string; tris: number; bytes: number; rig: Record<string, [number, number, number]> };
  low: { file: string; tris: number; bytes: number; rig: Record<string, [number, number, number]> };
}
export type Manifest = Record<string, ManifestEntry>;

export interface Scan {
  kind: string;
  rig: ScanRig;
  geometry: THREE.BufferGeometry;
  /** a lighter version of the same model for the outline shell (High), if loaded */
  outlineGeometry?: THREE.BufferGeometry;
  map: THREE.Texture;
  /** surface detail kept from the source model (the Storm Wyrm's scales): tangent-space normals,
   *  and roughness (G) / metalness (B) */
  normalMap?: THREE.Texture;
  rmMap?: THREE.Texture;
  /** bone pivots in model space (height 1, feet at 0, facing +Z) */
  bones: Record<string, [number, number, number]>;
  tris: number;
  bytes: number;
}

/** The loaded scans (main.ts fills this in the background; battles use whatever is ready).
 *  `?models=classic` keeps the code-built models. */
export const scanStore: { scans: Map<string, Scan> | null; level: 'high' | 'low' | null; enabled: boolean; portraits: boolean } = { scans: null, level: null, enabled: true, portraits: false };
export const scansWanted = () => scanStore.enabled && new URLSearchParams(location.search).get('models') !== 'classic';

export const BONE = { legL: 1, legR: 2, armL: 3, armR: 4, head: 5, tail: 6, rotor0: 6, rotor1: 7, rotor2: 8, rotor3: 9 } as const;

const base = () => (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');

let manifestP: Promise<Manifest> | null = null;
export function loadManifest(): Promise<Manifest> {
  manifestP ??= fetch(`${base()}models/manifest.json`).then((r) => { if (!r.ok) throw new Error(`manifest ${r.status}`); return r.json() as Promise<Manifest>; });
  return manifestP;
}

/** Load every scanned model at one level of detail. Missing / broken ones are simply left out (the code-built model is used). */
export async function loadScans(level: 'high' | 'low'): Promise<Map<string, Scan>> {
  const manifest = await loadManifest();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const out = new Map<string, Scan>();
  await Promise.all(Object.entries(manifest).map(async ([kind, m]) => {
    const e = m[level];
    try {
      const g = await loader.loadAsync(`${base()}models/${e.file}`);
      let mesh: THREE.Mesh | null = null;
      g.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
      if (!mesh) return;
      const mm = mesh as THREE.Mesh;
      const map = (mm.material as THREE.MeshStandardMaterial).map;
      if (!map) return;
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const std = mm.material as THREE.MeshStandardMaterial;
      // the cartoon outline shell is drawn from the light version of the model (High only:
      // ~40% of the triangles; it only shows past the silhouette, so the detail isn't missed)
      let outlineGeometry: THREE.BufferGeometry | undefined;
      if (level === 'high') {
        try {
          const lo = await loader.loadAsync(`${base()}models/${m.low.file}`);
          lo.scene.traverse((o) => { if (!outlineGeometry && (o as THREE.Mesh).isMesh) outlineGeometry = (o as THREE.Mesh).geometry; });
          if (outlineGeometry && !outlineGeometry.getAttribute('_skin')) outlineGeometry = undefined;
        } catch { /* the full model is used for the outline */ }
      }
      out.set(kind, { kind, rig: m.rig, geometry: mm.geometry, outlineGeometry, map, normalMap: std.normalMap ?? undefined, rmMap: std.roughnessMap ?? std.metalnessMap ?? undefined, bones: e.rig, tris: e.tris, bytes: e.bytes });
    } catch (err) {
      console.warn(`scanned model ${kind} failed to load; using the built-in model`, err);
    }
  }));
  return out;
}

// ---------------------------------------------------------------- pose data

/** per-instance pose: 4 x vec4 (see the shader for the layout) */
export const POSE_FLOATS = 16;

/** Pack an animation pose (code-model part names) into an instance's 16 floats. */
export function packPose(out: Float32Array, i: number, poses: Record<string, PartPose>, team: number, rotor: number, wiggle: number, wiggleAmt: number) {
  const o = i * POSE_FLOATS;
  const p = (n: string) => poses[n];
  out[o] = p('legL')?.rx ?? p('legsA')?.rx ?? 0;
  out[o + 1] = p('legR')?.rx ?? p('legsB')?.rx ?? 0;
  out[o + 2] = p('armL')?.rx ?? 0;
  out[o + 3] = p('armR')?.rx ?? 0;
  out[o + 4] = p('armL')?.rz ?? 0;
  out[o + 5] = p('armR')?.rz ?? 0;
  out[o + 6] = p('head')?.rx ?? 0;
  out[o + 7] = p('head')?.ry ?? 0;
  out[o + 8] = p('armL')?.pz ?? 0;
  out[o + 9] = p('armR')?.pz ?? p('head')?.pz ?? 0;
  out[o + 10] = p('tail')?.rx ?? 0;
  out[o + 11] = p('tail')?.ry ?? 0;
  out[o + 12] = team;
  out[o + 13] = rotor;
  out[o + 14] = wiggle;
  out[o + 15] = wiggleAmt;
}

// ---------------------------------------------------------------- material

/** A standard material whose skeleton bend runs BEFORE the per-instance transform. */
class ScanMaterial extends THREE.MeshStandardNodeMaterial {
  deform: { position: N; normal: N } | null = null;
  setupPosition(builder: THREE.NodeBuilder) {
    // bend first, then three.js applies the per-instance transform
    if (this.deform) {
      positionLocal.assign(this.deform.position);
      normalLocal.assign(this.deform.normal);
    }
    return super.setupPosition(builder);
  }
}

/** how far the outline shell sits below the model, as a share of its width (keeps tops clean) */
export const OUTLINE_DROP = 0.9;
/** the outline shell gets no depth offset: on the steep faces at the silhouette a slope-scaled
 *  offset pushed it behind the ground and the outline vanished (Update D live check) */
export const OUTLINE_DEPTH_OFFSET = false;

/** The dark cartoon outline around a scanned model: the same bend, pushed out along the normals,
 *  back faces only (an "inverted hull"), flat colour. */
class ScanOutlineMaterial extends THREE.MeshBasicNodeMaterial {
  deform: { position: N; normal: N } | null = null;
  setupPosition(builder: THREE.NodeBuilder) {
    if (this.deform) positionLocal.assign(this.deform.position);
    return super.setupPosition(builder);
  }
}

/** Per-vertex normals averaged over every vertex at the same spot (the scans have hard edges /
 *  split vertices): pushing the outline along these keeps the shell closed, without dark
 *  speckles where split normals point different ways. Computed once per model. */
export function smoothNormals(geo: THREE.BufferGeometry): THREE.BufferAttribute {
  const cached = geo.getAttribute('outlineNormal') as THREE.BufferAttribute | undefined;
  if (cached) return cached;
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const n = pos.count;
  const key = new Array<string>(n);
  const sum = new Map<string, [number, number, number]>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    key[i] = k;
    const a = sum.get(k) ?? [0, 0, 0];
    if (nor) { a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); }
    sum.set(k, a);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = sum.get(key[i])!;
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  const attr = new THREE.BufferAttribute(out, 3);
  geo.setAttribute('outlineNormal', attr);
  return attr;
}

/** rotate v by (rz, then rx, then ry) - the same order as the code models' 'YXZ' Euler */
function rotate(v: N, rx: N, ry: N, rz: N) {
  const x0 = v.x, y0 = v.y, z0 = v.z;
  const cz = cos(rz), sz = sin(rz);
  const x1 = x0.mul(cz).sub(y0.mul(sz)), y1 = x0.mul(sz).add(y0.mul(cz));
  const cx = cos(rx), sx = sin(rx);
  const y2 = y1.mul(cx).sub(z0.mul(sx)), z2 = y1.mul(sx).add(z0.mul(cx));
  const cy = cos(ry), sy = sin(ry);
  const x3 = x1.mul(cy).add(z2.mul(sy)), z3 = x1.mul(sy).negate().add(z2.mul(cy));
  return vec3(x3, y2, z3);
}

export interface ScanInstances {
  mesh: THREE.InstancedMesh;
  /** per-instance pose data (write with packPose, then commitPose) */
  pose: Float32Array;
  buffer: THREE.InstancedInterleavedBuffer;
  max: number;
  /** the outline shell (a child of `mesh`, sharing its instances; keep its count in step) */
  outline: THREE.InstancedMesh | null;
  /** outline width in the model's own units (a scan is 1 tall: world width / drawn height) */
  outlineWidth: { value: number } | null;
}

/**
 * One InstancedMesh for a scanned model. Pose layout per instance (4 x vec4):
 *  p0 = legL.rx, legR.rx, armL.rx, armR.rx
 *  p1 = armL.rz, armR.rz, head.rx, head.ry
 *  p2 = armL.pz, armR.pz (or head.pz recoil), tail.rx, tail.ry
 *  p3 = team (0 blue / 1 red), rotor angle, wiggle phase, wiggle amount
 */
export function makeScanInstances(scan: Scan, capacity: number, opts: { shadows: boolean; rim?: number; /** rim light in team colour (blue / red) as on the cartoon troops; off = warm white (card pictures) */ teamRim?: boolean; /** glow feeds the battle bloom pass (off for card pictures: no bloom target there) */ bloom?: boolean; /** add the cartoon outline shell */ outline?: boolean }): ScanInstances {
  const poseArr = new Float32Array(capacity * POSE_FLOATS);
  // four vec4 views of ONE per-instance buffer (built directly: the TSL helper drops the instancing flag for vec4)
  const buffer = new THREE.InstancedInterleavedBuffer(poseArr, POSE_FLOATS, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const view = (offset: number) => new THREE.BufferAttributeNode(buffer, 'vec4', POSE_FLOATS, offset).setUsage(THREE.DynamicDrawUsage).setInstanced(true);
  const p0 = view(0), p1 = view(4), p2 = view(8), p3 = view(12);

  const mat = new ScanMaterial();
  mat.roughness = 0.62;
  mat.metalness = 0.0;

  // ---- skeleton bend (model space, before the instance transform) ----
  const skin = attribute('_skin', 'vec2');
  const bone = skin.x, w = skin.y;
  const is = (k: number) => step(abs(bone.sub(k)), float(0.5));
  const P = (name: string) => scan.bones[name] ?? [0, 0, 0];
  const pv = (k: number, name: string) => vec3(...P(name)).mul(is(k));
  const pos = positionLocal, nor = normalLocal;
  let position: N = pos, normal: N = nor;
  let bendNormal: ((v: N) => N) | null = null;
  const rig = scan.rig;
  const g = (v: N, c: 'x' | 'y' | 'z' | 'w') => v[c];
  if (rig === 'humanoid' || rig === 'raptor' || rig === 'turret' || rig === 'tower' || rig === 'drone' || rig === 'wyrm') {
    const pivot = add(pv(1, 'legL'), pv(2, 'legR'), pv(3, 'armL'), pv(4, 'armR'), pv(5, 'head'),
      rig === 'drone' ? add(pv(6, 'rotor0'), pv(7, 'rotor1'), pv(8, 'rotor2'), pv(9, 'rotor3')) : pv(6, 'tail'));
    const rx = add(is(1).mul(g(p0, 'x')), is(2).mul(g(p0, 'y')), is(3).mul(g(p0, 'z')), is(4).mul(g(p0, 'w')), is(5).mul(g(p1, 'z')),
      rig === 'raptor' || rig === 'wyrm' ? is(6).mul(g(p2, 'z')) : float(0)).mul(w);
    const rz = add(is(3).mul(g(p1, 'x')), is(4).mul(g(p1, 'y'))).mul(w);
    const spin = rig === 'drone' ? add(is(6), is(8)).sub(add(is(7), is(9))).mul(g(p3, 'y')) : float(0); // neighbours spin opposite ways
    const ry = add(is(5).mul(g(p1, 'w')), rig === 'raptor' || rig === 'wyrm' ? is(6).mul(g(p2, 'w')) : float(0), spin).mul(w);
    const pz = add(is(3).mul(g(p2, 'x')), is(4).mul(g(p2, 'y')), rig === 'turret' || rig === 'tower' ? is(5).mul(g(p2, 'y')) : float(0)).mul(w);
    position = rotate(pos.sub(pivot), rx, ry, rz).add(pivot).add(vec3(0, 0, pz));
    normal = rotate(nor, rx, ry, rz);
    bendNormal = (v: N) => rotate(v, rx, ry, rz);
  } else if (rig === 'alien') {
    // scuttling legs: the lower rim flickers up and down, a wave around the body
    const px = pos.x, py = pos.y, pzz = pos.z;
    const legs = smoothstep(0.42, 0.12, py).mul(smoothstep(0.12, 0.3, px.mul(px).add(pzz.mul(pzz)).sqrt()));
    const wave = sin(g(p3, 'z').add(atan(px, pzz).mul(3)));
    position = pos.add(vec3(0, wave.mul(legs).mul(g(p3, 'w')).mul(0.06), 0));
  } else if (rig === 'goo') {
    // jelly wobble: rippling sideways bulge, stronger towards the top
    const py = pos.y;
    const wob = sin(g(p3, 'z').mul(1).add(py.mul(7))).mul(g(p3, 'w')).mul(py).mul(0.09);
    position = vec3(pos.x.mul(wob.add(1)), py, pos.z.mul(wob.add(1)));
  }
  mat.deform = { position, normal };

  // ---- team colours: tint light-grey armour + glowing cyan parts ----
  const tex = texture(scan.map, uv());
  const c = tex.rgb;
  const r = c.r, gg = c.g, b = c.b;
  const mx = max(r, max(gg, b)), mn = min(r, min(gg, b));
  const sat = mx.sub(mn);
  const lum = dot(c, vec3(0.3, 0.59, 0.11));
  const grey = smoothstep(0.2, 0.07, sat).mul(smoothstep(0.4, 0.62, lum));
  const cyan = smoothstep(0.08, 0.22, b.sub(r)).mul(smoothstep(0.04, 0.16, gg.sub(r))).mul(smoothstep(0.42, 0.68, mx));
  const redGlow = smoothstep(0.85, 0.97, r).mul(smoothstep(0.42, 0.25, max(gg, b)));
  const team = g(p3, 'x');
  const wyrm = rig === 'wyrm';
  // the Storm Wyrm's veins glow storm-cyan on your side, red on the enemy's
  const teamCol = wyrm ? mix(vec3(0.3, 0.9, 1.0), vec3(1.0, 0.22, 0.25), team) : mix(vec3(0.2, 0.5, 1.0), vec3(1.0, 0.16, 0.16), team);
  // the Storm Wyrm's scales are blue all over: only its bright, saturated cyan veins glow
  const veins = smoothstep(0.82, 0.9, lum).mul(smoothstep(0.25, 0.4, b.sub(r)))
    // the light-teal wing membranes are nearly as bright: on the wing bones only a little glow
    .mul(float(1).sub(is(3).add(is(4)).mul(step(0.5, w)).mul(0.75)));
  const glowMask = wyrm ? veins : max(cyan, redGlow);
  let col = mix(c, teamCol.mul(lum.mul(1.1).add(0.08)), grey.mul(wyrm ? 0.25 : 0.62));
  col = mix(col, teamCol.mul(1.15), glowMask.mul(0.85));
  // Update D look: brighter, more saturated colours (the glowing parts are already pure)
  mat.colorNode = vec4(saturation(col, MODEL_SATURATION), 1);
  // Ultra look (as on the cartoon troops): a rim light in team colour (cool blue / warm red) with a
  // crisp cartoon edge, so each side's troops pop off the arena; glowing parts glow in team colour
  const facing = normalView.dot(positionViewDirection).clamp(0, 1);
  const edge = float(1).sub(facing);
  const rimAmt = opts.rim ?? RIM * 1.05;
  const rim = edge.pow(2.6).mul(rimAmt).add(smoothstep(0.62, 0.8, edge).mul(rimAmt * 0.4));
  const rimCol = opts.teamRim === false ? vec3(1, 0.96, 0.88) : mix(vec3(...TEAM_RIM[0]), vec3(...TEAM_RIM[1]), team);
  // and the same crisp, painted-on highlight (warm sun from the upper left)
  const L = normalize(vec3(-0.35, 0.85, 0.45));
  const H = normalize(L.add(positionViewDirection));
  const spec = smoothstep(0.6, 0.78, pow(max(dot(normalView, H), 0), 40)).mul(0.22);
  mat.emissiveNode = teamCol.mul(glowMask.mul(wyrm ? 1.6 : 0.85)).add(rimCol.mul(rim).mul(rimScale).mul(lum.mul(0.6).add(0.5))).add(vec3(1.0, 0.98, 0.9).mul(spec));
  mat.outputNode = unitOutput();
  // kept surface detail (the Storm Wyrm's scales): normal map, roughness / metalness map
  if (scan.normalMap) mat.normalNode = normalMap(texture(scan.normalMap, uv()));
  if (scan.rmMap) { const rm = texture(scan.rmMap, uv()); mat.roughnessNode = rm.g.mul(0.9).add(0.08); mat.metalnessNode = rm.b.mul(0.6); }
  // glowing veins bloom on High
  if (wyrm && bloomState.active && opts.bloom !== false) mat.mrtNode = mrt({ bloomIntensity: glowMask.mul(1.4) });

  const mesh = new THREE.InstancedMesh(scan.geometry, mat, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = opts.shadows;
  mesh.receiveShadow = false;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  let outline: THREE.InstancedMesh | null = null;
  let outlineWidth: { value: number } | null = null;
  if (opts.outline) {
    const width = uniform(0.02);
    outlineWidth = width;
    const om = new ScanOutlineMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
    om.polygonOffset = OUTLINE_DEPTH_OFFSET;
    // (no depth offset: on the steep faces at the silhouette it would push the shell behind the
    // ground and the outline would vanish; the smoothed normals keep the shell clean instead)
    const og = scan.outlineGeometry ?? scan.geometry;
    smoothNormals(og);
    // the smoothed normal goes through the same bend as the real one
    const sn = attribute('outlineNormal', 'vec3');
    const bent = bendNormal ? bendNormal(sn) : sn;
    // the shell also sits a touch lower: the camera looks down, so on tops (heads, shoulders) the
    // lighter shell stays under the detailed surface instead of poking through as dark specks,
    // while the edges round the silhouette keep their full width
    om.deform = { position: position.add(bent.normalize().mul(width)).sub(vec3(0, width.mul(OUTLINE_DROP), 0)), normal };
    outline = new THREE.InstancedMesh(og, om, capacity);
    outline.instanceMatrix = mesh.instanceMatrix; // the same instances (and transforms) as the model
    outline.count = 0;
    outline.frustumCulled = false;
    outline.castShadow = outline.receiveShadow = false;
    mesh.add(outline);
  }
  return { mesh, pose: poseArr, buffer, max: capacity, outline, outlineWidth };
}

/** flag the instance data for upload after writing `count` instances */
export function commitPose(si: ScanInstances) {
  si.buffer.needsUpdate = true;
}
