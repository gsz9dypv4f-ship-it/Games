// Card art: each card's 3D model rendered to a portrait image at startup
// (a small separate WebGL renderer, then thrown away). Also renders the
// front/side/back views used for the concept comparison sheet.
import * as THREE from 'three';
import { CARDS, CARD_IDS, type CardId } from '@games/chaos-core';
import { builtTower, builtUnit, CARD_MODEL, unitDef, type UnitModelKind } from '../models';
import type { BuiltPart } from '../models/kit';
import { TOWER_HEIGHT } from '../models/towers';
import { sharedRenderer, sizeShared, trimShared } from './offscreen';

const BG: Record<string, [string, string]> = {
  unit: ['#4ea8ff', '#1b4fb0'],
  building: ['#ffb347', '#c0601b'],
  spell: ['#b36bff', '#5a1fb0'],
};

let ramp: THREE.DataTexture | null = null;
function toonRamp() {
  if (ramp) return ramp;
  const steps = [96, 150, 196, 232, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  ramp = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}

/** Same look as in game: soft toon shading, glowing parts and a dark outline. */
export function modelGroup(parts: BuiltPart[], team: 0 | 1, outlineWidth = 0.035): THREE.Group {
  const g = new THREE.Group();
  const lit = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const line = new THREE.MeshBasicMaterial({ color: '#1d1a33', side: THREE.BackSide });
  for (const p of parts) {
    if (p.lit[team]) g.add(new THREE.Mesh(p.lit[team]!, lit));
    if (p.glow[team]) g.add(new THREE.Mesh(p.glow[team]!, glow));
    if (p.outline && outlineWidth > 0) {
      const hull = p.outline.clone();
      const pos = hull.attributes.position, nor = hull.attributes.normal;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * outlineWidth, pos.getY(i) + nor.getY(i) * outlineWidth, pos.getZ(i) + nor.getZ(i) * outlineWidth);
      g.add(new THREE.Mesh(hull, line));
    }
  }
  return g;
}

export function spellGroup(card: CardId): THREE.Group {
  const g = new THREE.Group();
  const glow = (c: string) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  if (card === 'plasmaBomb') {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 2), new THREE.MeshStandardMaterial({ color: '#3a3d48', flatShading: true, metalness: 0.4 })));
    const core = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 8, 32), glow('#ffb13d'));
    core.rotation.x = Math.PI / 2.4;
    g.add(core);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.35, 8), new THREE.MeshStandardMaterial({ color: '#8f939c' }));
    fuse.position.y = 0.8;
    g.add(fuse);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glow('#ffe14d'));
    spark.position.y = 1.05;
    g.add(spark);
    g.position.y = 0.7;
  } else if (card === 'freezePulse') {
    const ice = new THREE.MeshStandardMaterial({ color: '#c9f4ff', emissive: '#3fb8ff', emissiveIntensity: 0.5, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9 + (i % 3) * 0.35, 5), ice);
      const a = (i / 7) * Math.PI * 2;
      c.position.set(Math.cos(a) * 0.35, 0.4, Math.sin(a) * 0.35);
      c.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      g.add(c);
    }
    const big = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ice);
    big.scale.y = 1.8; big.position.y = 0.9;
    g.add(big);
  } else if (card === 'meteorStrike') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), new THREE.MeshStandardMaterial({ color: '#5a4038', flatShading: true }));
    rock.position.set(0.15, 1.0, 0);
    g.add(rock);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.42 - i * 0.07, 1.1 - i * 0.15, 10), glow(i % 2 ? '#ffb13d' : '#ff5a1f'));
      f.position.set(-0.35 - i * 0.12, 1.5 + i * 0.12, -0.1 * i);
      f.rotation.z = 0.9;
      g.add(f);
    }
    const lava = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), glow('#ff9a3d'));
    lava.position.set(0.15, 1.0, 0.35); lava.scale.set(0.8, 0.8, 0.3);
    g.add(lava);
  } else if (card === 'gravityWell') {
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.3 + i * 0.22, 0.06, 8, 48, Math.PI * 1.7), glow(i % 2 ? '#2ff3ff' : '#9b5cff'));
      r.rotation.set(1.2, 0, i * 1.1);
      r.position.y = 1;
      g.add(r);
    }
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), new THREE.MeshBasicMaterial({ color: '#0a0418' }));
    hole.position.y = 1;
    g.add(hole);
  } else {
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.4 + i * 0.25, 0.07, 8, 40, Math.PI * 1.6), glow(i % 2 ? '#2ff3ff' : '#ff3df2'));
      r.rotation.set(0.3, 0, i * 1.3);
      r.position.y = 1;
      g.add(r);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), glow('#ffffff'));
    core.position.y = 1;
    g.add(core);
  }
  return g;
}

export interface CardArtSet {
  cards: Partial<Record<CardId, string>>;
}

/** Render every card portrait. Returns data URLs (PNG). */
export function renderCardArt(size = { w: 320, h: 400 }): Partial<Record<CardId, string>> {
  const renderer = sharedRenderer();
  if (!renderer) return {};
  const canvas = renderer.domElement;
  sizeShared(renderer, size.w, size.h);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b6f8a', 2.2));
  const key = new THREE.DirectionalLight('#fff4e0', 2.6);
  key.position.set(2, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9fd0ff', 1.4);
  rim.position.set(-3, 2, -4);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, size.w / size.h, 0.1, 50);
  const out: Partial<Record<CardId, string>> = {};
  for (const id of CARD_IDS) {
    const def = CARDS[id];
    const [c1, c2] = BG[def.kind];
    // gradient backdrop drawn into a texture
    const bg = document.createElement('canvas');
    bg.width = 4; bg.height = 64;
    const g2 = bg.getContext('2d')!;
    const grad = g2.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    g2.fillStyle = grad; g2.fillRect(0, 0, 4, 64);
    const bgTex = new THREE.CanvasTexture(bg);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;
    const kind = CARD_MODEL[id];
    const model = kind ? modelGroup(builtUnit(kind, 'high'), 0) : spellGroup(id);
    const height = kind ? unitDef(kind).height : 2;
    // three-quarter view, slightly from above
    model.rotation.y = kind === 'laserDrone' ? 0.5 : 0.45;
    if (kind === 'alienSwarm') model.scale.setScalar(1.5);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    const span = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 1.15) * 1.08;
    void height;
    const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.position.set(centre.x, centre.y + span * 0.22, centre.z + dist * 1.05);
    camera.lookAt(centre.x, centre.y - span * 0.02, centre.z);
    renderer.render(scene, camera);
    if (renderer.getContext().isContextLost()) break; // iOS took the context: cards fall back to name + icon
    out[id] = canvas.toDataURL('image/png');
    scene.remove(model);
    bgTex.dispose();
  }
  trimShared();
  return out;
}

/** Front / side / back views of a model on white (for the concept comparison sheet). */
export function renderTurnaround(what: UnitModelKind | 'mainTower' | 'sideTower', size = 320): string[] {
  const renderer = sharedRenderer();
  if (!renderer) return [];
  const canvas = renderer.domElement;
  sizeShared(renderer, size, size);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8fa8', 2.4));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(3, 5, 6);
  scene.add(key);
  const parts = what === 'mainTower' ? builtTower('main', 'high') : what === 'sideTower' ? builtTower('side', 'high') : builtUnit(what, 'high');
  const model = modelGroup(parts, 0);
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const h = what === 'mainTower' ? TOWER_HEIGHT.main : what === 'sideTower' ? TOWER_HEIGHT.side : unitDef(what).height;
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  const span = Math.max(h, box.max.x - box.min.x, box.max.z - box.min.z) * 1.15;
  const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(14)));
  const views: string[] = [];
  for (const yaw of [0, Math.PI / 2, Math.PI]) {
    // front, the model's left side, back (camera orbits)
    camera.position.set(centre.x + Math.sin(yaw) * dist, centre.y + span * 0.12, centre.z + Math.cos(yaw) * dist);
    camera.lookAt(centre);
    renderer.render(scene, camera);
    views.push(canvas.toDataURL('image/png'));
  }
  trimShared();
  return views;
}
