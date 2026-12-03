// Card portraits and model turnarounds rendered with the MAIN renderer and the
// same painted materials as the battlefield, so cards match the game exactly.
// Each image is drawn into a corner of the main canvas (at startup, behind the
// loading screen, or on demand for tests) and copied out with drawImage - no
// extra WebGL context (iOS limits them).
import * as THREE from 'three/webgpu';
import { CARDS, CARD_IDS, type CardId } from '@games/chaos-core';
import { builtTower, builtUnit, CARD_MODEL, unitDef, type UnitModelKind } from '../models';
import type { BuiltPart } from '../models/kit';
import { TOWER_HEIGHT } from '../models/towers';
import { spellGroup } from './cardArt';
import { makeMaterials, makeScanLookMaterial } from './materials';
import { loadModel } from './modelUnits';
import { makeScanInstances, scanStore, scansWanted } from './scans';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/** card backdrops by rarity: [glow centre, edge] - a soft spotlight behind the hero */
const BG_RARITY: Record<string, [string, string, string]> = {
  common: ['#8fd2ff', '#2a62c8', '#0f2a66'],
  rare: ['#ffd27a', '#e0782a', '#6a2a12'],
  epic: ['#e7a8ff', '#8a3ad8', '#2c0f5e'],
  legendary: ['#b8fff6', '#2ab8b0', '#0b3a46'],
  mythic: ['#ffb8f0', '#c03ac8', '#2a0a46'],
  god: ['#fff2a8', '#e0a020', '#5a3200'],
};
/** A card backdrop: radial spotlight, vignette, a floor glow and drifting sparkles (canvas, drawn once per card). */
function backdrop(rarity: string, seed: number): HTMLCanvasElement {
  const [c0, c1, c2] = BG_RARITY[rarity] ?? BG_RARITY.common;
  const W = 256, H = 320;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const rad = g.createRadialGradient(W * 0.5, H * 0.42, 10, W * 0.5, H * 0.5, H * 0.75);
  rad.addColorStop(0, c0); rad.addColorStop(0.45, c1); rad.addColorStop(1, c2);
  g.fillStyle = rad; g.fillRect(0, 0, W, H);
  // light rays from behind the hero
  g.save(); g.translate(W / 2, H * 0.42); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    g.rotate((Math.PI * 2) / 12);
    const ray = g.createLinearGradient(0, 0, 0, -H);
    ray.addColorStop(0, 'rgba(255,255,255,0.10)'); ray.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ray; g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.lineTo(40, -H); g.lineTo(-40, -H); g.fill();
  }
  g.restore();
  // floor glow where the hero stands
  const fl = g.createRadialGradient(W / 2, H * 0.86, 4, W / 2, H * 0.86, W * 0.5);
  fl.addColorStop(0, 'rgba(255,255,255,0.35)'); fl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fl; g.fillRect(0, H * 0.6, W, H * 0.4);
  // sparkles
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = rnd() * H * 0.8, s = 0.6 + rnd() * 2.2;
    g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.5})`;
    g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
  }
  // vignette
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  return c;
}

/** a code-built model; scanLook: shaded like the scanned models (no outline), see units.ts */
function nodeModel(parts: BuiltPart[], team: 0 | 1, mats: ReturnType<typeof makeMaterials>, scanLook: THREE.Material | null = null): THREE.Group {
  const g = new THREE.Group();
  for (const p of parts) {
    if (p.lit[team]) g.add(new THREE.Mesh(p.lit[team]!, scanLook ?? mats.lit));
    if (p.glow[team]) g.add(new THREE.Mesh(p.glow[team]!, mats.glow));
    if (p.outline && !scanLook) g.add(new THREE.Mesh(p.outline, mats.outline));
  }
  return g;
}

export function lights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b6f8a', 2.1));
  const key = new THREE.DirectionalLight('#fff1d6', 2.6);
  key.position.set(-2.5, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9fd0ff', 1.2);
  rim.position.set(3, 2, -4);
  scene.add(rim);
}

/** Render views full-canvas with the camera offset so the portrait sits in the
 *  centre of the canvas, and copy that centre rectangle out. */
export function withCentre(renderer: THREE.WebGPURenderer, w: number, h: number, cam: THREE.PerspectiveCamera, draw: (render: (scene: THREE.Scene) => HTMLCanvasElement) => void) {
  const canvas = renderer.domElement;
  const cw = canvas.width, ch = canvas.height;
  const k = Math.min(1, cw / w, ch / h);
  const pw = Math.max(32, Math.floor(w * k)), ph = Math.max(32, Math.floor(h * k));
  const sx = Math.floor((cw - pw) / 2), sy = Math.floor((ch - ph) / 2);
  const out = document.createElement('canvas');
  out.width = pw; out.height = ph;
  const ctx = out.getContext('2d')!;
  cam.aspect = pw / ph;
  cam.setViewOffset(pw, ph, -sx, -sy, cw, ch);
  try {
    draw((scene) => {
      renderer.render(scene, cam);
      ctx.clearRect(0, 0, pw, ph);
      ctx.drawImage(canvas, sx, sy, pw, ph, 0, 0, pw, ph);
      return out;
    });
  } finally {
    cam.clearViewOffset();
  }
}

/** true if a copied image is (almost) entirely black - the GPU hadn't drawn yet */
function blank(c: HTMLCanvasElement): boolean {
  const ctx = c.getContext('2d')!;
  const d = ctx.getImageData(Math.floor(c.width / 4), Math.floor(c.height / 4), Math.floor(c.width / 2), Math.floor(c.height / 2)).data;
  let mx = 0;
  for (let i = 0; i < d.length; i += 16) mx = Math.max(mx, d[i], d[i + 1], d[i + 2]);
  return mx < 10;
}

/** The 3D model shown for a card: its scan (when scans are on), a model file (GOD cards),
 *  its code-built model, or a spell icon. */
function cardModel(id: CardId, mats: ReturnType<typeof makeMaterials>, scanLook: THREE.Material | null, files: Map<CardId, THREE.Object3D>): THREE.Object3D {
  const kind = CARD_MODEL[id];
  const scan = kind && scansWanted() ? scanStore.scans?.get(kind) : undefined;
  let model: THREE.Object3D;
  if (scan && kind) {
    // the scanned model (blue team), at the code model's size so framing stays the same
    const si = makeScanInstances(scan, 1, { shadows: false, rim: 0.25, bloom: false });
    si.mesh.count = 1;
    si.mesh.setMatrixAt(0, new THREE.Matrix4());
    const h = unitDef(kind).height;
    const holder = new THREE.Group();
    si.mesh.scale.setScalar(h);
    holder.add(si.mesh);
    // InstancedMesh bounds: give it the geometry's own box
    scan.geometry.computeBoundingBox();
    si.mesh.computeBoundingBox?.();
    model = holder;
  } else model = files.get(id) ?? (kind ? nodeModel(builtUnit(kind, 'high'), 0, mats, scanLook) : (spellGroup(id) as unknown as THREE.Group));
  model.rotation.y = kind === 'laserDrone' ? 0.5 : 0.6; // a 3/4 hero angle
  if (kind === 'alienSwarm') model.scale.setScalar(1.5);
  return model;
}

export async function renderPortraits(renderer: THREE.WebGPURenderer, size = { w: 480, h: 600 }): Promise<Partial<Record<CardId, string>>> {
  // model-file cards (GOD scans): load their files first
  const files = new Map<CardId, THREE.Object3D>();
  for (const id of CARD_IDS) {
    const m = CARDS[id].model;
    if (m && !CARDS[id].art) { try { const g = await loadModel(m.file); const o = cloneSkinned(g.scene); o.scale.setScalar(m.scale ?? 1); files.set(id, o); } catch { /* falls back to a glyph */ } }
  }
  const out: Partial<Record<CardId, string>> = {};
  const mats = makeMaterials(0.03, 0.3, false);
  // with the scanned models in use, code-built cards get the same look in their pictures too
  const scanLook = scansWanted() && scanStore.scans?.size ? makeScanLookMaterial() : null;
  const scene = new THREE.Scene();
  lights(scene);
  const camera = new THREE.PerspectiveCamera(30, size.w / size.h, 0.1, 50);
  const jobs = CARD_IDS.filter((id) => !CARDS[id].art && (CARDS[id].model ? files.has(id) : true)).map((id) => {
    const def = CARDS[id];
    const bg = backdrop(def.rarity, CARD_IDS.indexOf(id) + 1);
    const bgTex = new THREE.CanvasTexture(bg);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    const model = cardModel(id, mats, scanLook, files);
    return { id, model, bgTex };
  });
  // compile every shader up front: browsers compile in the background and
  // three.js skips drawing until they're ready (that gave black portraits)
  for (const j of jobs) scene.add(j.model);
  scene.background = jobs[0].bgTex;
  try { await renderer.compileAsync(scene, camera); } catch { /* older backends: render anyway */ }
  for (const j of jobs) j.model.visible = false;
  withCentre(renderer, size.w, size.h, camera, (render) => {
    for (const { id, model, bgTex } of jobs) {
      scene.background = bgTex;
      model.visible = true;
      const box = new THREE.Box3().setFromObject(model);
      const centre = box.getCenter(new THREE.Vector3());
      // a close hero shot: the model fills the card, seen from a little below eye level
      const span = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 1.05) * 0.94;
      const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      camera.position.set(centre.x, centre.y + span * 0.12, centre.z + dist * 1.02);
      camera.lookAt(centre.x, centre.y + span * 0.02, centre.z);
      camera.updateMatrixWorld();
      const c = render(scene);
      if (!blank(c)) out[id] = c.toDataURL('image/jpeg', 0.9);
      model.visible = false;
    }
  });
  for (const j of jobs) { scene.remove(j.model); j.bgTex.dispose(); }
  // cards with a picture file use it directly
  for (const id of CARD_IDS) { const a = CARDS[id].art; if (a) out[id] = /^(blob:|data:|https?:)/.test(a) ? a : import.meta.env.BASE_URL + a.replace(/^\//, ''); }
  return out;
}

/** Front / side / back views on white (concept comparison sheet). */
export function renderTurnaroundMain(renderer: THREE.WebGPURenderer, what: UnitModelKind | 'mainTower' | 'sideTower', size = 320): string[] {
  const mats = makeMaterials(0.03, 0.3, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  lights(scene);
  const parts = (what === 'mainTower' ? builtTower('main', 'high') : what === 'sideTower' ? builtTower('side', 'high') : builtUnit(what, 'high')).filter((p) => !p.name.startsWith('crack'));
  const model = nodeModel(parts, 0, mats);
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const h = what === 'mainTower' ? TOWER_HEIGHT.main : what === 'sideTower' ? TOWER_HEIGHT.side : unitDef(what).height;
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  const span = Math.max(h, box.max.x - box.min.x, box.max.z - box.min.z) * 1.15;
  const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(14)));
  const views: string[] = [];
  withCentre(renderer, size, size, camera, (render) => {
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      camera.position.set(centre.x + Math.sin(yaw) * dist, centre.y + span * 0.12, centre.z + Math.cos(yaw) * dist);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      views.push(render(scene).toDataURL('image/png'));
    }
  });
  return views;
}

/** Frames of a card's model turning a full circle (the card info page plays them as a
 *  flipbook, and dragging turns it): rendered with the main renderer like the portraits.
 *  Transparent background, lit like the cards. */
export async function renderSpin(renderer: THREE.WebGPURenderer, id: CardId, frames = 36, size = 300): Promise<string[]> {
  const files = new Map<CardId, THREE.Object3D>();
  const m = CARDS[id].model;
  if (m) { try { const g = await loadModel(m.file); const o = cloneSkinned(g.scene); o.scale.setScalar(m.scale ?? 1); files.set(id, o); } catch { /* glyph */ } }
  const mats = makeMaterials(0.03, 0.3, false);
  const scanLook = scansWanted() && scanStore.scans?.size ? makeScanLookMaterial() : null;
  const scene = new THREE.Scene();
  lights(scene);
  const model = cardModel(id, mats, scanLook, files);
  const turn = new THREE.Group();
  turn.add(model);
  scene.add(turn);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  try { await renderer.compileAsync(scene, camera); } catch { /* render anyway */ }
  // frame the model from its widest turn so it never leaves the picture
  const box = new THREE.Box3();
  let r = 0;
  for (let i = 0; i < 8; i++) { turn.rotation.y = (i / 8) * Math.PI * 2; turn.updateMatrixWorld(true); box.setFromObject(turn); r = Math.max(r, box.max.y - box.min.y, (box.max.x - box.min.x) * 1.05); }
  box.setFromObject(turn);
  const centre = box.getCenter(new THREE.Vector3());
  const dist = (r * 1.12) / (2 * Math.tan(THREE.MathUtils.degToRad(13)));
  camera.position.set(centre.x, centre.y + r * 0.28, centre.z + dist);
  camera.lookAt(centre.x, centre.y, centre.z);
  camera.updateMatrixWorld();
  const out: string[] = [];
  const clear = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  try {
    withCentre(renderer, size, size, camera, (render) => {
      for (let f = 0; f < frames; f++) {
        turn.rotation.y = (f / frames) * Math.PI * 2;
        const c = render(scene);
        out.push(c.toDataURL('image/webp', 0.85));
      }
    });
  } finally { renderer.setClearAlpha(clear); }
  return out;
}
