// Crisp 3D-lit UI icons from the Tripo props: coin, gem, trophy, crowns (gold / blue / red)
// and the five chests (closed, plus their lids opening frame by frame for the chest-opening
// sequence). Rendered once with the main renderer at 2x and handed to the UI as pictures.
import * as THREE from 'three/webgpu';
import type { ChestKind } from '@games/chaos-core';
import { loadProps, type Prop, type PropName, UI_PROPS } from './props';
import { withCentre } from './portraits';

export interface UiIcons {
  coin?: string; gem?: string; trophy?: string;
  crown: Partial<Record<'gold' | 'blue' | 'red', string>>;
  /** closed chest, and its lid opening (last frame = fully open) */
  chest: Partial<Record<ChestKind, { closed: string; open: string[] }>>;
}

const CHEST_FILE: Record<ChestKind, PropName> = { wooden: 'chest-wooden', silver: 'chest-silver', gold: 'chest-gold', legendary: 'chest-legendary', chaos: 'chest-chaos' };

function studioLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8fb0', 2.8));
  const key = new THREE.DirectionalLight('#fff1d6', 4.6); key.position.set(-2.5, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight('#bfe0ff', 3.2); rim.position.set(3, 3, -4); scene.add(rim);
  const fill = new THREE.DirectionalLight('#ffe0f4', 1.4); fill.position.set(4, -1, 3); scene.add(fill);
}

function meshesOf(p: Prop, tint?: string): THREE.Mesh[] {
  return p.parts.map((pt) => {
    const mat = pt.material.clone();
    // no environment to reflect here: real metal would render almost black, so keep it mostly
    // diffuse with a crisp highlight
    mat.roughness = Math.min(Math.max(mat.roughness, 0.35), 0.55);
    mat.metalness = Math.min(mat.metalness, 0.25);
    if (tint) mat.color = new THREE.Color(tint);
    return new THREE.Mesh(pt.geometry, mat);
  });
}

/** Split a chest into body and lid (triangles above the seam), with the lid hinged at the back. */
function splitChest(p: Prop): { body: THREE.Group; lid: THREE.Group; hinge: THREE.Group } {
  const body = new THREE.Group(), lid = new THREE.Group();
  // the seam: the height where the fewest triangles cross (searched between 45% and 70%)
  let cut = 0.58, best = Infinity;
  for (const pt of p.parts) {
    const pos = pt.geometry.getAttribute('position'), idx = pt.geometry.getIndex();
    if (!idx) continue;
    for (let c = 0.45; c <= 0.7; c += 0.01) {
      let n = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const y0 = pos.getY(idx.getX(i)), y1 = pos.getY(idx.getX(i + 1)), y2 = pos.getY(idx.getX(i + 2));
        if (Math.min(y0, y1, y2) < c && Math.max(y0, y1, y2) > c) n++;
      }
      if (n < best) { best = n; cut = c; }
    }
  }
  let zBack = Infinity;
  for (const pt of p.parts) {
    const g = pt.geometry, pos = g.getAttribute('position'), idx = g.getIndex();
    if (!idx) { body.add(new THREE.Mesh(g, pt.material)); continue; }
    const lo: number[] = [], hi: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      (cy > cut ? hi : lo).push(a, b, c);
      if (cy > cut) zBack = Math.min(zBack, pos.getZ(a), pos.getZ(b), pos.getZ(c));
    }
    const gl = g.clone(); gl.setIndex(lo);
    const gh = g.clone(); gh.setIndex(hi);
    body.add(new THREE.Mesh(gl, pt.material));
    lid.add(new THREE.Mesh(gh, pt.material));
  }
  // hinge along the back edge of the seam: the lid swings up and back around it
  const hinge = new THREE.Group();
  hinge.position.set(0, cut, Number.isFinite(zBack) ? zBack : -0.4);
  lid.position.set(0, -cut, -hinge.position.z);
  hinge.add(lid);
  return { body, lid, hinge };
}

/** Render everything (a few dozen small pictures); returns what could be made. */
export async function renderUiIcons(renderer: THREE.WebGPURenderer): Promise<UiIcons> {
  const props = await loadProps(UI_PROPS);
  const out: UiIcons = { crown: {}, chest: {} };
  const scene = new THREE.Scene();
  studioLights(scene);
  const holder = new THREE.Group();
  scene.add(holder);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  const clearA = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  /** frame `obj` (height 1, base at 0) from a 3/4 view; returns a picture of it */
  const shoot = (render: (s: THREE.Scene) => HTMLCanvasElement, obj: THREE.Object3D, yaw: number, tilt: number, fmt = 'image/png'): string => {
    holder.clear();
    holder.add(obj);
    obj.rotation.y = yaw;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) * 0.62;
    const dist = r / Math.tan(THREE.MathUtils.degToRad(12));
    camera.position.set(c.x, c.y + dist * Math.sin(tilt), c.z + dist * Math.cos(tilt));
    camera.lookAt(c);
    camera.updateMatrixWorld();
    return render(scene).toDataURL(fmt);
  };
  try {
    // compile once with everything in the scene so nothing is skipped as "not ready"
    for (const p of props.values()) holder.add(...meshesOf(p));
    try { await renderer.compileAsync(scene, camera); } catch { /* render anyway */ }
    holder.clear();
    withCentre(renderer, 128, 128, camera, (render) => {
      const coin = props.get('coin'), gem = props.get('gem'), trophy = props.get('trophy'), crown = props.get('crown');
      const g = (p: Prop, tint?: string) => { const o = new THREE.Group(); o.add(...meshesOf(p, tint)); return o; };
      if (coin) out.coin = shoot(render, g(coin), -0.35, 0.12);
      if (gem) out.gem = shoot(render, g(gem), 0.5, 0.25);
      if (trophy) out.trophy = shoot(render, g(trophy), -0.4, 0.2);
      if (crown) {
        out.crown.gold = shoot(render, g(crown), 0.3, 0.45);
        out.crown.blue = shoot(render, g(crown, '#7ab8ff'), 0.3, 0.45);
        out.crown.red = shoot(render, g(crown, '#ff8a8a'), 0.3, 0.45);
      }
    });
    withCentre(renderer, 256, 240, camera, (render) => {
      for (const [kind, file] of Object.entries(CHEST_FILE) as Array<[ChestKind, PropName]>) {
        const p = props.get(file);
        if (!p) continue;
        const { body, hinge } = splitChest(p);
        const o = new THREE.Group(); o.add(body, hinge);
        camera.aspect = 256 / 240;
        const closed = shoot(render, o, -0.45, 0.32, 'image/webp');
        const open: string[] = [];
        for (let f = 1; f <= 8; f++) {
          const t = f / 8, e = 1 - (1 - t) ** 3;
          hinge.rotation.x = -1.95 * e; // swing up and back
          open.push(shoot(render, o, -0.45, 0.32, 'image/webp'));
        }
        out.chest[kind] = { closed, open };
      }
    });
  } finally { renderer.setClearAlpha(clearA); holder.clear(); }
  return out;
}
