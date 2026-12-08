// Tripo props (scripts/build-props.mjs -> public/props): the bridges and the scenery
// around the field, plus the coin / gem / trophy / crown / chest models that the UI icons
// and the chest slots are rendered from.
//
// Loaded once in the background after the menu shows; an arena built before they arrive
// uses its code-built bridge and scenery and is rebuilt with the props for the next battle.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { color, float, mix, mrt, smoothstep, texture, uv, vec3 } from 'three/tsl';
import { ARENA } from '@games/chaos-core';
import { bloomState } from './materials';
import type { ArenaTheme } from './arenaThemes';

export type PropName = 'bridge' | 'tree' | 'rock-cluster' | 'lamp-post' | 'team-banner' | 'coin' | 'gem' | 'trophy' | 'crown'
  | 'chest-wooden' | 'chest-silver' | 'chest-gold' | 'chest-legendary' | 'chest-chaos';
export const ARENA_PROPS: PropName[] = ['bridge', 'tree', 'rock-cluster', 'lamp-post', 'team-banner'];
export const UI_PROPS: PropName[] = ['coin', 'gem', 'trophy', 'crown', 'chest-wooden', 'chest-silver', 'chest-gold', 'chest-legendary', 'chest-chaos'];

export interface Prop {
  name: PropName;
  /** one geometry + material per material in the file (usually one) */
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }>;
  /** size at height 1 (width along x, depth along z) */
  width: number; depth: number;
}

const base = () => (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
const cache = new Map<PropName, Promise<Prop | null>>();

export function loadProp(name: PropName): Promise<Prop | null> {
  let p = cache.get(name);
  if (!p) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(`${base()}props/${name}.glb`).then((g) => {
      const parts: Prop['parts'] = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const geometry = m.geometry.clone().applyMatrix4(m.matrixWorld);
        const material = m.material as THREE.MeshStandardMaterial;
        if (material.map) { material.map.colorSpace = THREE.SRGBColorSpace; material.map.anisotropy = 4; }
        parts.push({ geometry, material });
      });
      const box = new THREE.Box3();
      for (const pt of parts) { pt.geometry.computeBoundingBox(); box.union(pt.geometry.boundingBox!); }
      return parts.length ? { name, parts, width: box.max.x - box.min.x, depth: box.max.z - box.min.z } : null;
    }).catch((err) => { console.warn(`prop ${name} failed to load`, err); return null; });
    cache.set(name, p);
  }
  return p;
}

export async function loadProps(names: PropName[]): Promise<Map<PropName, Prop>> {
  const out = new Map<PropName, Prop>();
  await Promise.all(names.map(async (n) => { const p = await loadProp(n); if (p) out.set(n, p); }));
  return out;
}

/** the loaded arena props (null until they arrive) */
export const propStore: { arena: Map<PropName, Prop> | null } = { arena: null };

// ------------------------------------------------------------ materials

/** The prop's own painted texture, lit like everything else; `glow`: its bright cyan
 *  bits (lamp heads, bridge lanterns) light up (more at night, with bloom on High). */
export function propMaterial(src: THREE.MeshStandardMaterial, opts: { glow?: number; team?: string } = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0.05 });
  if (!src.map) { m.color.copy(src.color); return m; }
  const tex = texture(src.map, uv());
  let base = tex.rgb;
  if (opts.team) {
    // the banner's white cloth takes the team colour; the pole keeps its wood and metal
    const lum = base.r.add(base.g).add(base.b).div(3);
    const sat = base.r.max(base.g).max(base.b).sub(base.r.min(base.g).min(base.b));
    const cloth = smoothstep(0.45, 0.65, lum).mul(float(1).sub(smoothstep(0.08, 0.2, sat)));
    base = mix(base, color(opts.team).mul(lum.mul(1.25)), cloth);
  }
  m.colorNode = base;
  if (src.normalMap) m.normalMap = src.normalMap;
  if (opts.glow) {
    const c = tex.rgb;
    const cyan = smoothstep(0.12, 0.3, c.b.sub(c.r)).mul(smoothstep(0.45, 0.7, c.g.add(c.b).mul(0.5)));
    m.emissiveNode = vec3(0.35, 0.95, 1.0).mul(cyan).mul(opts.glow);
    if (bloomState.active) m.mrtNode = mrt({ bloomIntensity: cyan.mul(1.2) });
  }
  return m;
}

// ------------------------------------------------------------ arena dressing

/** what each arena puts around its field (counts on High; Low uses about half) */
export interface Dressing { trees: number; rocks: number; lamps: number; banners: number; rockTint?: string; night?: boolean }

/** Tripo bridges over the river, in place of the code-built decks. */
export function tripoBridges(group: THREE.Group, bridge: Prop, theme: ArenaTheme, shadows: boolean, wx: (x: number) => number) {
  const span = ARENA.riverMax - ARENA.riverMin + 1.8;          // bank to bank, a little onto each side
  const width = ARENA.bridgeHalfWidth * 2 + 0.55;
  const sz = span / bridge.depth, sx = width / bridge.width;
  const night = theme.id !== 'sunny' && theme.id !== 'junkyard';
  for (const part of bridge.parts) {
    const mat = propMaterial(part.material, { glow: night ? 2.2 : 0.9 });
    const mesh = new THREE.InstancedMesh(part.geometry, mat, ARENA.bridges.length);
    const m = new THREE.Matrix4();
    ARENA.bridges.forEach((bx, i) => {
      // low and flat enough that troops walking over it stay readable (the deck is the model's top)
      m.compose(new THREE.Vector3(wx(bx), -0.18, 0), new THREE.Quaternion(), new THREE.Vector3(sx, Math.min(sz, sx) * 0.55, sz));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = shadows; mesh.receiveShadow = shadows;
    mesh.name = 'tripo-bridge';
    group.add(mesh);
  }
}

/** Trees, rocks, lamp posts and team banners around the field (outside the play area). */
export function dressArena(group: THREE.Group, props: Map<PropName, Prop>, d: Dressing, quality: 'low' | 'high', shadows: boolean, rnd: () => number): (time: number) => void {
  const W = ARENA.width, H = ARENA.height;
  const k = quality === 'high' ? 1 : 0.55;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  /** props that sway in the wind (trees, banners): their meshes, spots and how far they lean */
  const sway: Array<{ meshes: THREE.InstancedMesh[]; spots: Array<[number, number, number, number]>; amp: number; speed: number }> = [];
  const place = (prop: Prop | undefined, spots: Array<[number, number, number, number]>, opts: { glow?: number; team?: string; tint?: string; sway?: [number, number] } = {}) => {
    if (!prop || !spots.length) return;
    const swaying = opts.sway ? { meshes: [] as THREE.InstancedMesh[], spots, amp: opts.sway[0], speed: opts.sway[1] } : null;
    if (swaying) sway.push(swaying);
    for (const part of prop.parts) {
      const mat = propMaterial(part.material, opts);
      if (opts.tint) mat.colorNode = (mat.colorNode as ReturnType<typeof vec3>).mul(color(opts.tint));
      const mesh = new THREE.InstancedMesh(part.geometry, mat, spots.length);
      spots.forEach(([x, z, h, yaw], i) => { q.setFromAxisAngle(up, yaw); m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(h, h, h)); mesh.setMatrixAt(i, m); });
      mesh.castShadow = shadows; mesh.receiveShadow = shadows;
      mesh.name = `tripo-${prop.name}`;
      group.add(mesh);
      swaying?.meshes.push(mesh);
    }
  };
  const clearOfField = (x: number, z: number, pad: number) => Math.abs(x) > W / 2 + pad || Math.abs(z) > H / 2 + pad;
  const keepView = (x: number, z: number) => z > H / 2 + 1 && Math.abs(x) < 8; // in front of blue's towers
  const scatter = (n: number, pad: number, spread: number, hMin: number, hMax: number) => {
    const out: Array<[number, number, number, number]> = [];
    for (let tries = 0; out.length < n && tries < n * 40; tries++) {
      const x = (rnd() - 0.5) * (W + spread * 2), z = (rnd() - 0.5) * (H + spread * 2);
      if (!clearOfField(x, z, pad) || keepView(x, z) || Math.abs(z) < 2.2) continue;
      if (out.some(([ox, oz]) => (ox - x) ** 2 + (oz - z) ** 2 < 4)) continue;
      out.push([x, z, hMin + rnd() * (hMax - hMin), rnd() * Math.PI * 2]);
    }
    return out;
  };
  place(props.get('tree'), scatter(Math.round(d.trees * k), 2.2, 16, 2.4, 3.6), { sway: [0.035, 1.3] });
  place(props.get('rock-cluster'), scatter(Math.round(d.rocks * k), 1.8, 10, 0.7, 1.4), { tint: d.rockTint });
  // lamp posts in rows along both long sides, facing the field
  const lamps: Array<[number, number, number, number]> = [];
  const nl = Math.round(d.lamps * k);
  for (let i = 0; i < nl; i++) {
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), rows = Math.ceil(nl / 2);
    const z = -H / 2 + 3 + ((row + 0.5) / rows) * (H - 6);
    if (Math.abs(z) < 2.5) continue;
    lamps.push([side * (W / 2 + 2.3), z, 2.6, side > 0 ? -Math.PI / 2 : Math.PI / 2]);
  }
  place(props.get('lamp-post'), lamps, { glow: d.night ? 2.6 : 0.8 });
  // team banners: blue along blue's half (near the camera), red along red's
  for (const team of [0, 1] as const) {
    const spots: Array<[number, number, number, number]> = [];
    const nb = Math.round((d.banners / 2) * k);
    for (let i = 0; i < nb; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), rows = Math.ceil(nb / 2);
      const t = (row + 0.5) / rows; // from the back line to the river
      const z = (team === 0 ? 1 : -1) * (H / 2 - 1.5 - t * (H / 2 - 5));
      spots.push([side * (W / 2 + 1.55), z, 2.2, (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (rnd() - 0.5) * 0.4]);
    }
    place(props.get('team-banner'), spots, { team: team === 0 ? '#3a8dff' : '#ff4a5a', sway: [0.05, 2.1] });
  }
  // wind: each prop leans a little around its base, out of step with its neighbours (render only)
  const e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  return (time: number) => {
    for (const sw of sway) {
      sw.spots.forEach(([x, z, h, yaw], i) => {
        const ph = x * 0.37 + z * 0.23;
        e.set(Math.sin(time * sw.speed + ph) * sw.amp, yaw, Math.sin(time * sw.speed * 0.8 + ph + 1.3) * sw.amp * 0.7, 'YXZ');
        m.compose(pv.set(x, 0, z), q.setFromEuler(e), sv.set(h, h, h));
        for (const mesh of sw.meshes) mesh.setMatrixAt(i, m);
      });
      for (const mesh of sw.meshes) mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
