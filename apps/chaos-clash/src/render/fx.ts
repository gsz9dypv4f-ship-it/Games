import { prefersLessMotion } from '../accessibility';
// Visual effects driven by simulation events (Phase 2). Everything is pooled:
// particles are one InstancedMesh per blend mode, bursts/meshes are reused.
import * as THREE from 'three/webgpu';
import { float, instancedBufferAttribute, texture, uv, vec2 } from 'three/tsl';
import { CARDS, EVOLUTIONS, TICK_RATE, type Entity, type SimEvent, type Simulation } from '@games/chaos-core';
import { UnitRenderer } from './units';
import { BattleFlipbooks } from './battleFlipbooks';
import { MythicSignatures } from './mythicSignatures';
import { MYTHIC_SIGNATURES } from './mythicSignatureData';
import { UnstoppableAura } from './unstoppableAura';
import { WorldsplitterOverlay } from './worldsplitter';
import { EvolutionFlare } from './evolutionFlare';
import { FrostBloom } from './frostBloom';
import { spellFlipbookSize } from './battleFlipbookData';
import { DRAW_SCALE, unitHeight } from './unitSize';
import { modelKind } from '../models';
import { troopDraw } from './materials';
import { colorOf, TEAM_COLORS, toWorld, toWorldInto } from './coords';

// ---------------------------------------------------------------- particles
// Stylised flipbook sprites from ONE painted 4x4 atlas (512 px):
//   row 0: chunky cartoon smoke puff, 4 stages (full -> breaking -> wisps)
//   row 1: fireball, 4 stages (white-hot -> orange -> red -> embers)
//   row 2: star sparks x3 + a sword-swing slash crescent
//   row 3: impact starburst, ice crystal, portal swirl, ember dot
export const FRAME = { smoke: 0, fire: 4, spark: 8, slash: 11, impact: 12, ice: 13, swirl: 14, ember: 15 } as const;

interface Particle {
  p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size0: number; size1: number;
  color: THREE.Color; gravity: number; drag: number; spin: number; rot: number; f0: number; fn: number;
}

let atlasTex: THREE.CanvasTexture | null = null;
function fxAtlas(): THREE.CanvasTexture {
  if (atlasTex) return atlasTex;
  const F = 128, c = document.createElement('canvas');
  c.width = c.height = F * 4;
  const g = c.getContext('2d')!;
  const cell = (i: number) => [(i % 4) * F, Math.floor(i / 4) * F] as const;
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // smoke puffs: shaded circles with a soft dark outline, breaking apart over 4 frames
  for (let k = 0; k < 4; k++) {
    const [ox, oy] = cell(k);
    const n = 6 + k, spread = 18 + k * 9, a = [1, 0.92, 0.7, 0.42][k];
    const blobs = Array.from({ length: n }, () => [ox + 64 + (r() - 0.5) * spread * 2, oy + 66 + (r() - 0.5) * spread * 1.6, (30 - k * 5) * (0.6 + r() * 0.5)]);
    g.globalAlpha = a;
    for (const [x, y, rad] of blobs) { g.fillStyle = 'rgba(40,36,60,0.55)'; g.beginPath(); g.arc(x, y, rad + 3, 0, 7); g.fill(); }
    for (const [x, y, rad] of blobs) {
      const gr = g.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.1, x, y, rad);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#e9e5ee'); gr.addColorStop(1, '#b9b2c6');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  // fireball stages
  const fireCols = [['#ffffff', '#fff4a8', '#ffb22e'], ['#fff1a0', '#ffa526', '#ff5a1a'], ['#ffb347', '#ff5a1a', '#a8201a'], ['#ff7a2a', '#b3261a', '#40100c']];
  for (let k = 0; k < 4; k++) {
    const [ox, oy] = cell(4 + k);
    const n = 5 + k * 2;
    for (let i = 0; i < n; i++) {
      const x = ox + 64 + (r() - 0.5) * (24 + k * 22), y = oy + 64 + (r() - 0.5) * (24 + k * 22), rad = (34 - k * 6) * (0.55 + r() * 0.5);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, fireCols[k][0]); gr.addColorStop(0.5, fireCols[k][1]); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
  }
  // star sparks
  const star = (cx: number, cy: number, R: number, rr: number, pts: number, rot: number) => {
    g.beginPath();
    for (let i = 0; i < pts * 2; i++) { const a = rot + (i / (pts * 2)) * Math.PI * 2, d = i % 2 ? rr : R; g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); }
    g.closePath(); g.fill();
  };
  for (let k = 0; k < 3; k++) {
    const [ox, oy] = cell(8 + k);
    const gr = g.createRadialGradient(ox + 64, oy + 64, 0, ox + 64, oy + 64, 60);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, 'rgba(255,240,190,0.9)'); gr.addColorStop(1, 'rgba(255,200,80,0)');
    g.fillStyle = gr; star(ox + 64, oy + 64, 58 - k * 8, 9, 4, k * 0.4);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ox + 64, oy + 64, 10, 0, 7); g.fill();
  }
  { // slash: a fat crescent swoosh, white-hot inner edge fading out to the tips
    const [ox, oy] = cell(11);
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      const R = 54 - k * 3, rr = 34 + k * 5;
      g.arc(ox + 64, oy + 74, R, Math.PI * 1.08, Math.PI * 1.92);
      g.arc(ox + 64, oy + 88, rr, Math.PI * 1.85, Math.PI * 1.15, true);
      g.closePath();
      g.fillStyle = ['rgba(255,236,170,0.35)', 'rgba(255,248,220,0.8)', '#ffffff'][k];
      g.fill();
    }
  }
  { // impact starburst
    const [ox, oy] = cell(12);
    const gr = g.createRadialGradient(ox + 64, oy + 64, 0, ox + 64, oy + 64, 64);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, 'rgba(255,250,220,0.95)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = gr; star(ox + 64, oy + 64, 62, 22, 8, 0.2);
  }
  { // ice crystal: hexagonal shard, light faces, white rim
    const [ox, oy] = cell(13);
    const pts = [[64, 6], [92, 40], [86, 100], [64, 122], [42, 100], [36, 40]];
    g.fillStyle = 'rgba(190,240,255,0.95)'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(ox + x, oy + y) : g.moveTo(ox + x, oy + y))); g.closePath(); g.fill();
    g.fillStyle = 'rgba(120,200,255,0.9)'; g.beginPath(); g.moveTo(ox + 64, oy + 6); g.lineTo(ox + 92, oy + 40); g.lineTo(ox + 86, oy + 100); g.lineTo(ox + 64, oy + 122); g.closePath(); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(ox + x, oy + y) : g.moveTo(ox + x, oy + y))); g.closePath(); g.stroke();
  }
  { // portal swirl
    const [ox, oy] = cell(14);
    g.lineCap = 'round';
    for (let arm = 0; arm < 3; arm++) {
      g.strokeStyle = arm ? 'rgba(255,120,250,0.85)' : 'rgba(120,240,255,0.95)'; g.lineWidth = 9 - arm * 2;
      g.beginPath();
      for (let t = 0; t < 1; t += 0.02) { const a = t * 5 + arm * 2.1, d = 6 + t * 52; g.lineTo(ox + 64 + Math.cos(a) * d, oy + 64 + Math.sin(a) * d); }
      g.stroke();
    }
  }
  { // ember
    const [ox, oy] = cell(15);
    const gr = g.createRadialGradient(ox + 64, oy + 64, 0, ox + 64, oy + 64, 40);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, 'rgba(255,230,160,1)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(ox + 64, oy + 64, 40, 0, 7); g.fill();
  }
  atlasTex = new THREE.CanvasTexture(c);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  return atlasTex;
}

class ParticleSystem {
  readonly mesh: THREE.InstancedMesh;
  private list: Particle[] = [];
  private free: Particle[] = [];
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private q = new THREE.Quaternion();
  private z = new THREE.Quaternion();
  private fxAttr: THREE.InstancedBufferAttribute;

  constructor(scene: THREE.Scene, private max: number, additive: boolean, private fade: boolean) {
    // per-instance (frame, alpha) picks the atlas cell and fades the sprite
    this.fxAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    this.fxAttr.setUsage(THREE.DynamicDrawUsage);
    const fx = vec2(instancedBufferAttribute(this.fxAttr, 'vec2') as unknown as ReturnType<typeof vec2>);
    const frame = fx.x, alpha = fx.y;
    const col = frame.mod(4), row = frame.div(4).floor();
    const cellUv = vec2(uv().x.add(col).div(4), uv().y.add(float(3).sub(row)).div(4));
    const t = texture(fxAtlas(), cellUv);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false });
    mat.colorNode = t.rgb;
    mat.opacityNode = t.a.mul(alpha);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 15 : 14;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
  }

  /** f0/fn: first atlas frame and how many frames to play over the particle's life (fn=1: fixed frame) */
  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size0: number, size1: number, color: THREE.ColorRepresentation, gravity = 0, drag = 0, f0: number = this.fade ? FRAME.ember : FRAME.smoke, fn = this.fade ? 1 : 4, spin = 0) {
    if (this.list.length >= this.max) return;
    const q = this.free.pop() ?? { p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 1, size0: 1, size1: 1, color: new THREE.Color(), gravity: 0, drag: 0, spin: 0, rot: 0, f0: 0, fn: 1 };
    q.p.copy(p); q.v.copy(v); q.age = 0; q.life = life; q.size0 = size0; q.size1 = size1; q.color.set(color); q.gravity = gravity; q.drag = drag;
    q.f0 = f0; q.fn = fn; q.spin = spin || (Math.random() - 0.5) * 2; q.rot = Math.random() * Math.PI * 2;
    this.list.push(q);
  }

  update(dt: number, camQ: THREE.Quaternion) {
    let n = 0;
    const fa = this.fxAttr.array as Float32Array;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i];
      q.age += dt;
      if (q.age >= q.life) { this.free.push(q); this.list[i] = this.list[this.list.length - 1]; this.list.pop(); continue; }
      q.v.y -= q.gravity * dt;
      if (q.drag) q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
      q.p.addScaledVector(q.v, dt);
      q.rot += q.spin * dt;
      const t = q.age / q.life;
      const size = q.size0 + (q.size1 - q.size0) * (1 - (1 - t) * (1 - t));
      this.z.setFromAxisAngle(Z_AXIS, q.rot);
      this.m.compose(q.p, this.q.copy(camQ).multiply(this.z), this.s.set(size, size, size));
      this.mesh.setMatrixAt(n, this.m);
      this.c.copy(q.color).multiplyScalar(this.fade ? 1 - t * 0.7 : 1);
      this.mesh.setColorAt(n, this.c);
      fa[n * 2] = q.f0 + Math.min(q.fn - 1, Math.floor(t * q.fn));
      fa[n * 2 + 1] = this.fade ? 1 - t * t : Math.min(1, (1 - t) * 1.6);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fxAttr.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { this.free.push(...this.list); this.list.length = 0; }
}
const Z_AXIS = new THREE.Vector3(0, 0, 1);
// ---- per-frame scratch objects: the update loop allocates nothing ----
const ring = Array.from({ length: 8 }, () => new THREE.Vector3());
let ringI = 0;
/** a scratch vector, valid until 8 more are taken (emit() copies its inputs straight away) */
const vv = (x = 0, y = 0, z = 0) => ring[(ringI = (ringI + 1) & 7)].set(x, y, z);
/** a charred, ragged burn mark (dark centre fading out), drawn once */
let scorchTex: THREE.Texture | null = null;
function scorchTexture(): THREE.Texture {
  if (scorchTex) return scorchTex;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // dusty rim
  for (let i = 0; i < 10; i++) {
    const a = r() * Math.PI * 2, d = 34 + r() * 14, rad = 12 + r() * 12;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, 'rgba(150,120,80,0.35)'); grad.addColorStop(1, 'rgba(150,120,80,0)');
    g.fillStyle = grad; g.fillRect(0, 0, S, S);
  }
  // burnt centre: a ragged blob, darkest in the middle
  g.beginPath();
  for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2, d = 30 + r() * 12; g.lineTo(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d); }
  g.closePath();
  const core = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, 44);
  core.addColorStop(0, 'rgba(30,18,10,0.72)'); core.addColorStop(0.7, 'rgba(52,32,16,0.5)'); core.addColorStop(1, 'rgba(70,44,22,0.12)');
  g.fillStyle = core; g.fill();
  // radial cracks
  g.strokeStyle = 'rgba(24,14,8,0.6)'; g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    let a = r() * Math.PI * 2, d = 14, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    g.lineWidth = 3; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 0.7; d += 7 + r() * 6; x = S / 2 + Math.cos(a) * d; y = S / 2 + Math.sin(a) * d; g.lineTo(x, y); g.lineWidth = 3 - k * 0.6; }
    g.stroke();
  }
  // a few hot cinders
  for (let i = 0; i < 9; i++) { const a = r() * Math.PI * 2, d = r() * 26; g.fillStyle = `rgba(255,${120 + Math.floor(r() * 80)},40,0.8)`; g.beginPath(); g.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 1.2 + r() * 1.5, 0, Math.PI * 2); g.fill(); }
  scorchTex = new THREE.CanvasTexture(c);
  scorchTex.colorSpace = THREE.SRGBColorSpace;
  return scorchTex;
}

const SLASH = [new THREE.Color('#bfe4ff'), new THREE.Color('#ffc8cf')];
const TEAM_GLOW = ['#6ec0ff', '#ff6a86'];
const COL = { white: new THREE.Color('#ffffff'), laser: new THREE.Color('#ff4a5a'), turret: new THREE.Color('#ffe14d'), hack: new THREE.Color('#4dff6a'),
  burn: new THREE.Color('#ff5a1f'), storm: new THREE.Color('#1e5d8a'), bolt: new THREE.Color('#bff6ff'), pull: new THREE.Color('#5a2cc0'), slime: new THREE.Color('#7be02a'), bomb: new THREE.Color('#ffb13d'), hole: new THREE.Color('#2a0a4a'), warp: new THREE.Color('#7a5cff'), heal: new THREE.Color('#5dff9a'), tar: new THREE.Color('#2a1a0e'), banana: new THREE.Color('#ffe14d'), fire: new THREE.Color('#ff8a1f'), paint: [new THREE.Color('#3df0e0'), new THREE.Color('#ff4fd8')], team: [new THREE.Color('#2f9bff').multiplyScalar(1.6), new THREE.Color('#ff2f5f').multiplyScalar(1.6)] };
/** O(1) unordered remove without allocating (splice returns a new array) */
function swapRemove<T>(a: T[], i: number) { a[i] = a[a.length - 1]; a.pop(); }
const tmpEuler = new THREE.Euler(), tmpCol = new THREE.Color(), posV = new THREE.Vector3(), dirV = new THREE.Vector3(), srcV = new THREE.Vector3();

// ---------------------------------------------------------------- bursts (rings, domes, flashes)
type BurstKind = 'ring' | 'dome' | 'flash' | 'disc' | 'swirl';
interface Burst { mesh: THREE.Mesh; age: number; life: number; from: number; to: number; kind: BurstKind; spin: number; opacity: number }
interface Debris { mesh: THREE.InstancedMesh; items: Array<{ p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; age: number; life: number; s: number; color: THREE.Color }> }
interface Num { el: HTMLDivElement; pos: THREE.Vector3; age: number; active: boolean }

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const SIGNATURE_CARDS = new Set(['octoOverlord', 'junkGolem', 'stormWyrm', 'voidColossus', 'phoenix']);

/** where Atomic Breath leaves the model: near the top of the unit as drawn (the model is far
 *  taller than its footprint, so a fixed height would start the beam inside its chest) */
/** tiles from Rex where the drawn beam meets the ground (looks only) */
const BREATH_VISUAL_REACH = 13;
const breathMouthHeight = (u: Entity) => {
  const kind = modelKind(u);
  return kind ? unitHeight(kind, u.baseRadius ?? u.radius) * (u.scale ?? 1) * 0.82 : 2.6 + u.radius * 1.3;
};

export class FxRenderer {
  /** Dedicated renderers own these footprints, so the legacy generic
   * bomb decal does not double up on the same accepted event. */
  authoredMoonfall = false;
  authoredMagmaMail = false;
  /** units trapped in a Bubble Cannon bubble: id -> seconds left */
  private bubbles = new Map<number, number>();
  private add: ParticleSystem;
  private smoke: ParticleSystem;
  private bigFx: BattleFlipbooks;
  private evoFlare?:EvolutionFlare;
  private frostBloom?:FrostBloom;
  private signatures: MythicSignatures;
  private upgradeAura: UnstoppableAura;
  private effectTime = 0;
  private signatureDeckChecked = false;
  private announcedHoles = new Set<number>();
  private riftFx: WorldsplitterOverlay | null = null;
  private lastRiftTrace = -1;
  private announcedStorms = new Set<number>();
  private bursts: Burst[] = [];
  private hackPairs = Array.from({ length: 16 }, () => [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3]);
  private free: Record<BurstKind, THREE.Mesh[]> = { ring: [], dome: [], flash: [], disc: [], swirl: [] };
  private debris: Debris;
  private shots: THREE.InstancedMesh;
  private rockets: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh;
  /** Atomic Breath's beam, drawn over everything: the model is so tall that, from the battle
   *  camera, its own head and shoulders cover the ground it breathes on */
  private breathBeams: THREE.InstancedMesh;
  private beamList: Array<{ a: THREE.Vector3; b: THREE.Vector3; age: number; life: number; color: THREE.Color; width: number; muzzleId?: number }> = [];
  private zones: THREE.InstancedMesh;
  private spikes: THREE.InstancedMesh;
  private spikeList: Array<{ p: THREE.Vector3; age: number; life: number; h: number; tilt: number; yaw: number }> = [];
  /** Update D: ice shells around frozen troops / buildings / towers (shrink as they thaw) */
  private ice: THREE.InstancedMesh;
  /** Update D: scorch marks / craters that stay on the ground for a while */
  private scorch: THREE.InstancedMesh;
  private scorchList: Array<{ x: number; y: number; r: number; age: number; life: number; rot: number }> = [];
  private nums: Num[] = [];
  private numLayer: HTMLDivElement;
  private towerSmokeTimer = 0;
  shake = 0;
  /** Update D: troops landing from their drop-in (the dust puff comes when they touch down) */
  private landings: Array<{ x: number; y: number; r: number; left: number }> = [];
  /** Ultra: melee slashes wait for the swing animation to land (~0.1 s after the attack starts) */
  private slashes: Array<{ p: THREE.Vector3; k: number; color: THREE.Color; left: number }> = [];
  private frameNo = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private v = new THREE.Vector3();

  constructor(private scene: THREE.Scene, uiRoot: HTMLElement, private quality: 'low' | 'high',
    flipbooks?: { quality: 'low' | 'high'; warm: (mesh: THREE.Object3D) => Promise<void>; worldsplitter?: boolean; evolutions?: boolean; frostBloom?:boolean },
  ) {
    this.add = new ParticleSystem(scene, quality === 'high' ? 900 : 380, true, true);
    this.smoke = new ParticleSystem(scene, quality === 'high' ? 260 : 110, false, false);
    this.bigFx = new BattleFlipbooks(scene, flipbooks?.quality ?? quality, flipbooks?.warm);
    this.signatures = new MythicSignatures(scene, (flipbooks?.quality ?? quality) === 'low' ? 8 : 12, flipbooks?.warm);
    this.upgradeAura = new UnstoppableAura(scene);
    if (flipbooks?.evolutions)this.evoFlare=new EvolutionFlare(uiRoot);
    if (flipbooks?.frostBloom)this.frostBloom=new FrostBloom(scene);
    if (flipbooks?.worldsplitter) this.riftFx = new WorldsplitterOverlay(uiRoot, flipbooks.quality);
    const debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7 }), 220);
    debrisMesh.count = 0; debrisMesh.frustumCulled = false; debrisMesh.castShadow = quality === 'high'; debrisMesh.setColorAt(0, new THREE.Color());
    scene.add(debrisMesh);
    this.debris = { mesh: debrisMesh, items: [] };
    // energy bolts: stretched glowing capsules
    this.shots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8).scale(1, 1, 2.4), new THREE.MeshBasicMaterial({ toneMapped: false }), 160);
    this.rockets = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 0.6, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d9dde6', flatShading: true }), 40);
    this.beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 60);
    this.zones = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }), 60);
    this.spikes = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#bff3ff', emissive: '#4fc8ff', emissiveIntensity: 0.6, flatShading: true, transparent: true, opacity: 0.9 }), 120);
    this.breathBeams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }), 12);
    this.breathBeams.renderOrder = 20;
    for (const im of [this.shots, this.rockets, this.beams, this.breathBeams, this.zones, this.spikes]) { im.count = 0; im.frustumCulled = false; im.setColorAt(0, new THREE.Color()); scene.add(im); }
    this.zones.renderOrder = 2;
    this.ice = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1).translate(0, 0.8, 0), new THREE.MeshStandardMaterial({ color: '#c8f4ff', emissive: '#5ad2ff', emissiveIntensity: 0.45, flatShading: true, transparent: true, opacity: 0.55, roughness: 0.15, depthWrite: false }), 80);
    this.scorch = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, toneMapped: false }), 24);
    for (const im of [this.ice, this.scorch]) { im.count = 0; im.frustumCulled = false; scene.add(im); }
    this.ice.renderOrder = 3; this.scorch.renderOrder = 1;
    this.numLayer = document.createElement('div');
    this.numLayer.className = 'cc-nums';
    uiRoot.appendChild(this.numLayer);
    for (let i = 0; i < 40; i++) {
      const el = document.createElement('div');
      el.className = 'cc-num';
      el.style.display = 'none';
      this.numLayer.appendChild(el);
      this.nums.push({ el, pos: new THREE.Vector3(), age: 0, active: false });
    }
  }

  /** A blocked optional sprite download must never hold a battle forever. */
  async battleAssetsReady() {
    let timeout = 0;
    try {
      await Promise.race([Promise.all([this.bigFx.ready,this.evoFlare?.ready,this.frostBloom?.ready]), new Promise<void>((resolve) => { timeout = window.setTimeout(resolve, 4000); })]);
    } finally { window.clearTimeout(timeout); }
  }

  /** one mesh per burst kind, scaled to nothing, so the shader warm-up compiles them;
   *  call the returned function once warm-up is done to put them back in the pool */
  prewarm(): () => void {
    const made = (['ring', 'dome', 'flash', 'disc', 'swirl'] as BurstKind[]).map((k) => { const m = this.take(k); m.visible = true; m.scale.setScalar(0); return [k, m] as const; });
    return () => { for (const [k, m] of made) { m.visible = false; m.scale.setScalar(1); this.free[k].push(m); } };
  }

  // ---------------------------------------------------------------- helpers
  private take(kind: BurstKind): THREE.Mesh {
    const pool = this.free[kind];
    if (pool.length) return pool.pop()!;
    let geo: THREE.BufferGeometry;
    if (kind === 'ring') geo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
    else if (kind === 'dome') geo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    else if (kind === 'disc') geo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    else if (kind === 'swirl') geo = new THREE.RingGeometry(0.4, 1, 40, 1, 0, Math.PI * 1.4).rotateX(-Math.PI / 2);
    else geo = new THREE.SphereGeometry(1, 16, 12);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    mesh.renderOrder = 16;
    this.scene.add(mesh);
    return mesh;
  }

  private burst(kind: BurstKind, pos: THREE.Vector3, color: THREE.ColorRepresentation, from: number, to: number, life: number, opacity = 0.9, spin = 0) {
    if (kind === 'flash' && prefersLessMotion()) opacity *= 0.28;
    const mesh = this.take(kind);
    mesh.visible = true;
    mesh.position.copy(pos);
    mesh.rotation.set(0, Math.random() * 6, 0);
    (mesh.material as THREE.MeshBasicMaterial).color.set(color);
    this.bursts.push({ mesh, age: 0, life, from, to, kind, spin, opacity });
  }

  private sparks(p: THREE.Vector3, n: number, color: THREE.ColorRepresentation, speed = 5, size = 0.25, life = 0.5, gravity = 8) {
    for (let i = 0; i < n; i++) this.add.emit(p, this.v.set(rnd(speed), Math.random() * speed, rnd(speed)), life * (0.6 + Math.random() * 0.6), size * 1.6, size * 0.3, color, gravity, 1.5, FRAME.spark + (i % 3), 1, rnd(6));
  }

  private puff(p: THREE.Vector3, n: number, color: THREE.ColorRepresentation, size = 1, rise = 1.2, life = 1.2) {
    for (let i = 0; i < n; i++) this.smoke.emit(this.v.copy(p).add(new THREE.Vector3(rnd(0.5), Math.random() * 0.3, rnd(0.5))), new THREE.Vector3(rnd(0.6), rise * (0.5 + Math.random()), rnd(0.6)), life * (0.7 + Math.random() * 0.6), size * 0.7, size * 1.6, color, -0.2, 0.8, FRAME.smoke, 4, rnd(0.8));
  }

  private chunks(p: THREE.Vector3, colors: string[], n: number, speed = 6, size = 0.25) {
    for (let i = 0; i < n; i++) {
      if (this.debris.items.length >= 220) this.debris.items.shift();
      this.debris.items.push({
        p: p.clone().add(new THREE.Vector3(rnd(0.3), Math.random() * 0.5, rnd(0.3))),
        v: new THREE.Vector3(rnd(speed), 3 + Math.random() * speed, rnd(speed)),
        r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0), w: new THREE.Vector3(rnd(10), rnd(10), rnd(10)),
        age: 0, life: 1.4 + Math.random() * 0.8, s: size * (0.6 + Math.random() * 0.8), color: new THREE.Color(colors[i % colors.length]),
      });
    }
  }



  /** Layered explosion: flash -> impact star -> fireball flipbook -> shockwave
   *  ring -> chunky smoke -> falling embers. `scale` ~ radius in tiles. */
  private explosion(x: number, y: number, scale: number, ringColor: THREE.ColorRepresentation, meteor = false) {
    const hi = this.quality === 'high';
    const p = toWorld(x, y, 0.6);
    const authored = this.bigFx.emit('explosion', p, spellFlipbookSize(meteor ? 'meteor' : 'blast', scale));
    if (!authored) {
      this.burst('flash', p, '#fff6d0', 0.3, scale * 1.1, 0.2, 1);
      this.burst('flash', p, '#ff9a2a', 0.5, scale * 1.6, 0.4, 0.75);
      this.burst('disc', toWorld(x, y, 0.05), '#ff7a1a', scale * 0.5, scale * 1.5, 0.6, 0.7);
      this.add.emit(p, this.v.set(0, 0, 0), 0.24, scale * 2.6, scale * 3.6, '#ffffff', 0, 0, FRAME.impact, 1, 0.5);
    }
    this.chunks(toWorld(x, y, 0.3), ['#6b4a2a', '#8a6a48', '#4f7a2a', '#3a2a1a'], hi ? 12 : 6, 4 + scale * 1.5, 0.18 + scale * 0.04);
    if (!authored) {
      const fire = hi ? 18 : 8;
      for (let i = 0; i < fire; i++) {
        const a = (i / fire) * Math.PI * 2 + Math.random(), r = Math.random() * scale * 0.5;
        this.add.emit(toWorld(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, 0.5 + Math.random() * 0.6),
          new THREE.Vector3(Math.cos(a) * (1.5 + r * 2), 1.5 + Math.random() * 2.5, Math.sin(a) * (1.5 + r * 2)),
          0.55 + Math.random() * 0.3, scale * 0.9, scale * 1.5, '#ffffff', -1, 2.5, FRAME.fire, 4, rnd(2));
      }
    }
    // Keep the existing ground cue and impact debris; the atlas replaces the
    // duplicate bright flashes and fire particles, not the range indication.
    this.burst('ring', toWorld(x, y, 0.06), ringColor, 0.4, scale * 1.4, 0.45, 0.9);
    if (!authored) this.burst('ring', toWorld(x, y, 0.08), '#ffffff', 0.3, scale * 1.0, 0.3, 0.7);
    const sm = authored ? (hi ? 4 : 2) : (hi ? 9 : 5);
    for (let i = 0; i < sm; i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.emit(toWorld(x + Math.cos(a) * scale * 0.3, y + Math.sin(a) * scale * 0.3, 0.5), new THREE.Vector3(Math.cos(a) * 1.2, 1.4 + Math.random() * 1.6, Math.sin(a) * 1.2),
        1.2 + Math.random() * 0.8, scale * 0.8, scale * 1.9, '#8c827a', -0.3, 1.2, FRAME.smoke, 4, rnd(0.6));
    }
    const em = authored ? (hi ? 6 : 3) : (hi ? 18 : 8);
    for (let i = 0; i < em; i++) this.add.emit(p, new THREE.Vector3(rnd(5), 4 + Math.random() * 6, rnd(5)), 0.9 + Math.random() * 0.6, 0.3, 0.1, '#ffd27a', 9, 0.8, FRAME.ember, 1);
    return authored;
  }

  /** Mythic ability: a gold flash on the unit, plus the effect's own look */
  ability(ev: { card: string; ids: number[] }, sim: Simulation) {
    const ab = CARDS[ev.card as keyof typeof CARDS]?.ability;
    if (ab?.effect.kind === 'worldsplitter') return; // authoritative wind-up and impact cues below
    for (const id of ev.ids) {
      const e = sim.entity(id);
      if (!e) continue;
      const p = toWorld(e.x, e.y, 0.06);
      this.burst('ring', p, '#ffe14d', 0.3, 2.2, 0.5, 1);
      if (ab?.effect.kind === 'shockwave') {
        const r = ab.effect.radius;
        const custom = ev.card === 'octoOverlord' && this.signatures.emit('ink', toWorld(e.x, e.y, 0.9), r);
        if (!custom) this.explosion(e.x, e.y, r * 0.6, '#b05cff');
        else this.sparks(toWorld(e.x, e.y, 0.7), this.quality === 'high' ? 9 : 4, '#45e8de', 4, 0.25, 0.35);
        this.burst('ring', p, '#b05cff', 0.5, r * 1.3, 0.5, 1);
        this.shake = Math.max(this.shake, 0.6);
      } else if (ab?.effect.kind === 'shield') {
        const custom = ev.card === 'junkGolem' && this.signatures.emit('armor', toWorld(e.x, e.y, 2.0), e.radius, e.id);
        if (!custom) this.burst('dome', toWorld(e.x, e.y, 0), '#3df0ff', 0.6, 1.8, 0.6, 0.6);
        else this.burst('ring', p, '#ffd77b', 0.5, 2.5, 0.6, 0.78);
      } else if (ab?.effect.kind === 'dive') { // Tempest Dive take-off: a gust ring, dust and a flash of lightning
        this.burst('ring', p, '#bff6ff', 0.5, 3.4, 0.5, 0.8);
        this.puff(toWorld(e.x, e.y, 0.3), 6, '#c8d6e6', 1.2, 0.9, 0.6);
        this.bolt(toWorld(e.x, e.y, 9), toWorld(e.x, e.y, 2.5), 0.25, 0.3, 6);
      }
      else if (ab?.effect.kind === 'blackhole') this.burst('ring', p, '#c888ff', 0.40, 2.25, 0.50, 0.75);
      else if (ab?.effect.kind !== 'nova') this.burst('dome', toWorld(e.x, e.y, 0), '#8ff07c', 0.6, 1.6, 0.6, 0.6);
    }
  }

  /** Ultra: every swing gets a slash arc where it lands, every shot a muzzle flash */
  private attackFx(a: Entity, t: Entity) {
    const team = colorOf(a.team);
    if (a.kind === 'unit' && a.range <= 1.2) {
      if (this.slashes.length >= 24) return;
      const f = 0.55 + Math.min(0.25, a.radius * 0.2);
      const p = toWorld(a.x + (t.x - a.x) * f, a.y + (t.y - a.y) * f, t.kind === 'tower' ? 1.4 : t.flying ? 1.8 : 0.7 + a.radius * 0.6);
      this.slashes.push({ p, k: 0.9 + a.radius * 0.9, color: SLASH[team], left: 0.1 });
      return;
    }
    if (a.kind === 'tower' && this.quality !== 'high') return;
    const h = a.kind === 'tower' ? (a.towerType === 'main' ? 3.4 : 2.9) : a.flying ? 1.7 : 1.2;
    const d = Math.hypot(t.x - a.x, t.y - a.y) || 1, o = Math.min(0.7, a.radius + 0.15) / d;
    const socket = a.kind === 'building' ? this.projectileMuzzle?.(a.id) : undefined;
    const p = socket ?? toWorld(a.x + (t.x - a.x) * o, a.y + (t.y - a.y) * o, h);
    this.add.emit(p, this.v.set(0, 0, 0), 0.1, 0.9, 0.3, '#fff6d8', 0, 0, FRAME.impact, 1, 2);
    this.add.emit(p, this.v.set(0, 0, 0), 0.14, 0.7, 1.1, TEAM_GLOW[team], 0, 0, FRAME.ember, 1);
  }

  private deploys: Array<{ x: number; y: number; t: number }> = [];
  /** true if a deploy pillar already went up here this frame (a swarm spawns many at once) */
  private recentDeploy(x: number, y: number): boolean {
    const hit = this.deploys.some((d) => d.t === this.frameNo && Math.abs(d.x - x) < 2.5 && Math.abs(d.y - y) < 2.5);
    if (!hit) { if (this.deploys.length > 8) this.deploys.shift(); this.deploys.push({ x, y, t: this.frameNo }); }
    return hit;
  }

  /** Reactor Rex: how lit its dorsal plates are (0..1, filling tail to neck) per unit id; the unit renderer reads it */
  readonly plateGlow = new Map<number, number>();
  rexBreathMouth?: (id: number) => THREE.Vector3 | undefined;
  zeppelinMuzzle?: (id: number) => THREE.Vector3 | undefined;
  projectileMuzzle?: (id: number) => THREE.Vector3 | undefined;
  private readonly zeppelinCues: Extract<SimEvent, {type:'zeppelin-charge'}>[] = [];

  private breathScorchAt = new Map<number, number>();

  /** Atomic Breath: plates light up bottom to top while it charges, then a blue plasma beam
   *  from the jaws to where it's aimed (the sim turns it slowly after troops), scorching the ground */
  private breathFx(z: Simulation['zones'][number], sim: Simulation) {
    const u = z.owner !== undefined ? sim.entity(z.owner) : undefined;
    if (!u) return;
    const hi = this.quality === 'high', lo = this.quality === 'low';
    const ab = CARDS[z.card!]?.ability?.effect;
    const total = ab && ab.kind === 'breath' ? ab.charge * TICK_RATE : 24;
    const height = breathMouthHeight(u);
    const charging = (z.charge ?? 0) > 0;
    const fill = charging ? 1 - (z.charge ?? 0) / total : 1;
    this.plateGlow.set(u.id, fill);
    if (charging) {
      // blue sparks climb the back as the plates light up
      if (Math.random() < (lo ? 0.4 : 1)) {
        const h = 0.6 + fill * (height - 0.6);
        this.add.emit(toWorld(u.x + rnd(0.5), u.y + rnd(0.5), h), vv(rnd(0.4), 1.5 + Math.random(), rnd(0.4)), 0.35, 0.22, 0.04, Math.random() < 0.6 ? '#4fc3ff' : '#d8f4ff', 0, 0);
      }
      if (fill > 0.85) this.burst('flash', this.rexBreathMouth?.(u.id) ?? toWorld(u.x, u.y, height), '#8fdcff', 0.2, 1.1, 0.12, 0.5);
      return;
    }
    const ax = z.aimX ?? u.x, ay = z.aimY ?? u.y;
    const end = toWorld(ax, ay, 0.25);
    // impact: sparks, glow and a trail of scorch marks
    // a hot glow where it hits
    if (Math.random() < (lo ? 0.3 : 0.7)) this.burst('flash', toWorld(ax, ay, 0.6), '#9fe6ff', 0.4, 1.6, 0.12, 0.8);
    if (Math.random() < (lo ? 0.3 : 0.8)) this.sparks(end, hi ? 4 : 2, Math.random() < 0.5 ? '#7fdcff' : '#ffffff', 5, 0.18, 0.35);
    if (Math.random() < (hi ? 0.5 : 0.2)) this.puff(toWorld(ax, ay, 0.3), 1, '#2a3344', 0.6, 0.9, 0.7);
    const last = this.breathScorchAt.get(z.id) ?? -1;
    if (this.frameNo - last > (lo ? 10 : 5)) { this.breathScorchAt.set(z.id, this.frameNo); this.addScorch(ax, ay, 0.7 + Math.random() * 0.3); }
    this.shake = Math.max(this.shake, 0.22);
  }

  /** a burn mark / crater that stays on the ground for ~10 s */
  private addScorch(x: number, y: number, r: number) {
    if (this.scorchList.length >= 24) this.scorchList.shift();
    this.scorchList.push({ x, y, r, age: 0, life: 10, rot: Math.random() * Math.PI * 2 });
  }

  /** GOD card landing: a big slam with a gold shockwave, dust and a strong shake */
  godSlam(x: number, y: number) {
    this.explosion(x, y, 3.2, '#ffd84a');
    this.burst('ring', toWorld(x, y, 0.1), '#fff3b0', 0.5, 7, 0.7, 1);
    this.burst('dome', toWorld(x, y, 0), '#ffe680', 0.3, 3, 0.5, 0.5);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this.smoke.emit(toWorld(x + Math.cos(a) * 1.2, y + Math.sin(a) * 1.2, 0.3), vv(Math.cos(a) * 4, 0.6, Math.sin(a) * 4), 1.2, 0.8, 2.2, '#cdb894', 0, 1.5);
    }
    this.shake = Math.max(this.shake, 1.4);
  }

  /** a titan footstep (small: dust only, no screen shake) */
  stomp(x: number, y: number) {
    const p = toWorld(x, y, 0.1);
    for (let i = 0; i < 4; i++) this.smoke.emit(p, new THREE.Vector3(rnd(1.2), 0.3, rnd(1.2)), 0.6, 0.4, 1.0, '#cdb894', 0, 2);
  }

  // ---------------------------------------------------------------- events
  /** a jagged lightning bolt between two points (a few beam segments + a white core) */
  private bolt(a: THREE.Vector3, b: THREE.Vector3, life = 0.22, width = 0.22, segs = 6) {
    let prev = a.clone();
    const jag = a.distanceTo(b) * 0.06;
    for (let k = 1; k <= segs; k++) {
      const next = k === segs ? b.clone() : a.clone().lerp(b, k / segs).add(new THREE.Vector3(rnd(jag), rnd(jag), rnd(jag)));
      this.beamList.push({ a: prev, b: next, age: 0, life, color: COL.bolt.clone().multiplyScalar(1.4), width });
      this.beamList.push({ a: prev, b: next, age: 0, life: life * 0.8, color: new THREE.Color('#ffffff'), width: width * 0.3 });
      prev = next;
    }
  }

  private expansion(ev: Extract<SimEvent, { type: 'expansionFx' }>) {
    const { card, cue, x, y, tx, ty } = ev;
    const at = toWorld(x, y, 0.09);
    const target = tx !== undefined && ty !== undefined ? toWorld(tx, ty, 0.095) : null;
    const hd = this.quality === 'high';
    const colors = {
      riftjawLeviathan: ['#71fbff', '#a567ff'], pinballPunk: ['#46ffe6', '#ff69b6'],
      grudgeGorilla: ['#fff195', '#ff9e5d'], wreckingDuchess: ['#ff9deb', '#aa60ff'],
      mimicMuncher: ['#cbff79', '#794fff'], boomerangBakery: ['#ffe184', '#ff7d4a'],
      floorIsLava: ['#ffe36a', '#ff5d3e'], uTurnSiren: ['#80fff2', '#6397ff'],
    }[card];
    const [primary, secondary] = colors;
    // Battle-scale indicators live at the authoritative event coordinates. Cosmetic detail is capped.
    if (card === 'riftjawLeviathan') {
      if (cue === 'windup') {
        this.burst('ring', at, primary, 0.36, 2.6, 0.48, 0.87);
        if (target) {
          this.burst('ring', target, primary, 2.05, 2.05, 1.03, 0.76);
          this.burst('ring', target, secondary, 1.7, 2.10, 1.02, 0.66);
          if (this.beamList.length < 15) this.beamList.push({ a: at, b: target, age: 0, life: 0.52, color: new THREE.Color(primary), width: 0.07 });
        }
        this.sparks(toWorld(x, y, 0.7), hd ? 9 : 5, primary, 4, 0.29, 0.44, 6);
      } else if (cue === 'impact') {
        const p = toWorld(x, y, 0.75);
        if (ev.step) { this.burst('ring', at, secondary, 1.2, 3.2, .44, .79); this.sparks(p, 4, primary, 4, .24, .33); return; }
        const hero = this.riftFx?.emit('worldsplitter', toWorld(x, y, 1.20));
        this.burst('ring', at, primary, 0.6, 3.7, 0.60, 0.96);
        this.burst('ring', at, secondary, 1.5, 4.65, 0.85, 0.78);
        if (!hero) {
          this.add.emit(p, this.v.set(0, 0, 0), 0.32, 2.9, 4.15, primary, 0, 0, FRAME.impact, 1);
          this.burst('flash', p, secondary, 0.75, 2.7, 0.37, 0.64);
        }
        this.chunks(toWorld(x, y, 0.34), ['#54eeff', '#9274ec', '#504072'], hd ? 14 : 7, 6.5, 0.31);
        this.sparks(p, hd ? 14 : 7, primary, 7, 0.31, 0.57);
        this.shake = Math.max(this.shake, 0.43);
      }
      return;
    }
    if (card === 'floorIsLava') {
      this.burst('ring', at, primary, 1.44, 1.7, cue === 'windup' ? 0.69 : 0.55, 0.9);
      if (cue === 'windup') return;
      const hot = toWorld(x, y, 0.64);
      if (!this.bigFx.emit('fire', hot, 104)) this.add.emit(hot, this.v.set(0, 0, 0), 0.55, 1.05, 2.35, primary, 0, 0, FRAME.fire, 4);
      this.sparks(hot, hd ? 9 : 5, secondary, 4.2, 0.27, 0.48, 6);
      return;
    }
    if (card === 'uTurnSiren') {
      this.burst('ring', at, primary, cue === 'windup' ? 1.5 : 0.5, 2.8, 0.50, 0.84);
      if (cue !== 'windup') {
        const mid = toWorld(x, y, 0.57);
        this.add.emit(mid, this.v.set(0, 0.3, 0), 0.42, 1.25, 2.15, primary, 0, 0, FRAME.swirl, 1, -11);
        if (target && this.beamList.length < 15) this.beamList.push({ a: mid, b: target, age: 0, life: 0.25, color: new THREE.Color(secondary), width: 0.12 });
      }
      return;
    }
    // The Bakery launch has a source entity. Return/impact cues describe the
    // projectile itself, so they must stay at the authoritative event position.
    const socket = card === 'boomerangBakery' && cue === 'windup' && ev.id !== undefined
      ? this.projectileMuzzle?.(ev.id) : undefined;
    const p = socket?.clone() ?? toWorld(x, y, 0.86);
    if (target && this.beamList.length < 15) this.beamList.push({ a: p, b: target, age: 0, life: cue === 'return' ? 0.23 : 0.15, color: new THREE.Color(primary), width: 0.10 });
    if (cue === 'windup') {
      this.burst('ring', at, secondary, 0.50, 1.40, 0.36, 0.71);
      return;
    }
    const frame = cue === 'bounce' ? FRAME.spark : cue === 'borrow' || cue === 'catch' ? FRAME.swirl : cue === 'return' ? FRAME.slash : FRAME.impact;
    this.add.emit(p, this.v.set(0, 0.4, 0), 0.27, 0.93, 1.72, primary, 0, 0, frame, 1, cue === 'return' ? 8 : -2);
    this.burst('ring', at, secondary, 0.3, cue === 'impact' ? 2.25 : 1.48, 0.36, 0.80);
    this.sparks(p, hd ? 6 : 3, primary, 3.8, 0.26, 0.36, 5);
  }

  private frontierCue(ev: Extract<SimEvent,{type:'bumperworks-rebound'|'whistleworks-shot'|'sneakquake'|'lid-pop'|'momentum'|'zeppelin-charge'|'zeppelin-ward'}>) {
    const reduce=prefersLessMotion(), hi=this.quality==='high'&&!reduce;
    const floor=toWorld(ev.x,ev.y,.09);
    const socket=ev.type==='whistleworks-shot'||ev.type==='bumperworks-rebound'
      ? this.projectileMuzzle?.(ev.id) : undefined;
    const p=socket?.clone() ?? toWorld(ev.x,ev.y,.85);
    if(ev.type==='lid-pop'){
      this.burst('ring',floor,'#b0ffe0',.42,1.72,.32,.83);
      if(!reduce) this.chunks(p,['#b7fff1','#476874','#f7ebad'],hi?6:3,3.5,.17);
      return;
    }
    const side=TEAM_COLORS[colorOf(ev.team)];
    const beam=(from:THREE.Vector3,to:THREE.Vector3,width:number,color:THREE.Color,life:number)=>{
      if(this.beamList.length<14)this.beamList.push({a:from,b:to,age:0,life,color,width});
    };
    switch(ev.type){
      case 'bumperworks-rebound': {
        this.burst('ring',floor,'#ffe28a',.57,2.65,.36,.93);
        this.burst('swirl',p,side,.8,1.8,.25,.95,reduce?0:7);
        const out=toWorld(ev.tx,ev.ty,.45);
        if(!reduce){
          beam(p,out,.09,new THREE.Color('#ffd787'),.18);
          this.sparks(out,hi?8:4,'#fff1ae',3,.19,.34,6);
        }
        break;
      }
      case 'whistleworks-shot': {
        const finish=ev.phase==='finish', out=toWorld(ev.tx,ev.ty,1.2);
        this.burst('ring',floor,finish?'#edfff9':side,.32,finish?2.42:1.38,.36,.85);
        if(!reduce)for(let i=1;i<=(finish?4:2);i++){
          const at=p.clone().lerp(out,i/(finish?4:2));
          this.burst('swirl',at,finish?'#aaf8f6':'#ceeaff',.42,finish?1.49:1.0,.31,.68,5);
        }
        if(finish) this.burst('flash',out,'#dfedff',.46,1.35,.18,.71);
        break;
      }
      case 'sneakquake': {
        const out=toWorld(ev.tx,ev.ty,.09);
        if(ev.phase==='windup'){
          this.burst('ring',out,'#ffdb8e',1.36,1.62,reduce?.62:.51,.72);
          if(!reduce)beam(floor,out,.08,new THREE.Color('#af956b'),.39);
        }else{
          this.burst('ring',out,'#ffcd79',.61,2.45,.39,.93);
          if(!reduce)this.chunks(toWorld(ev.tx,ev.ty,.55),['#634f47','#c39260','#ffdd95'],hi?9:4,3.9,.26);
        }
        break;
      }
      case 'momentum': {
        const gong=ev.card==='bellhopBehemoth', accent=gong?'#ffe0a0':'#a0fffd';
        this.burst('ring',floor,accent,.38,ev.phase==='armed'?1.72:(ev.radius??1.65)*1.3,.38,.84);
        if(ev.phase==='impact'&&!reduce){
          this.burst('flash',p,accent,.50,gong?2.15:1.43,.21,.90);
          this.sparks(p,hi?9:4,accent,3.5,.23,.35);
        }
        break;
      }
      case 'zeppelin-charge': {
        const high=this.zeppelinMuzzle?.(ev.id)?.clone() ?? toWorld(ev.x,ev.y,1.92), target=toWorld(ev.tx,ev.ty,1.22);
        beam(high,target,.26,side.clone().lerp(new THREE.Color('#ffffff'),.56),.20);
        if(!reduce)beam(high,target,.08,new THREE.Color('#ffffff'),.16);
        this.burst('flash',target,'#eaffff',.38,1.44,.21,.89);
        if(ev.chain){
          const hit=toWorld(ev.chain.x,ev.chain.y,1.22);
          beam(target,hit,.15,new THREE.Color('#ecddff'),.17);
          if(!reduce)this.sparks(hit,hi?6:3,'#f0e9ff',3,.19,.30);
        }
        break;
      }
      case 'zeppelin-ward':
        this.burst('dome',p,side,.39,1.82,.36,.65);
        this.burst('ring',floor,'#c6eeff',.52,1.74,.33,.71);
        break;
    }
  }

  onEvents(events: SimEvent[], sim: Simulation, _myTeam: number) {
    let renderedFrost:SimEvent|undefined;
    for (let idx=0;idx<events.length;idx++) {
      const ev=events[idx]!;
      switch (ev.type) {
        case 'expansionFx': this.expansion(ev); break;
        case 'bumperworks-rebound': case 'whistleworks-shot': case 'sneakquake':
        case 'lid-pop': case 'momentum': case 'zeppelin-ward':
          this.frontierCue(ev); break;
        case 'zeppelin-charge':
          // Resolve after UnitRenderer.update so the point matches this frame's skin pose.
          if (this.zeppelinMuzzle && this.zeppelinCues.length < 16) this.zeppelinCues.push(ev);
          else this.frontierCue(ev);
          break;
        case 'hit': {
          const e = sim.entity(ev.id) ?? sim.entities.find((x) => x.id === ev.id);
          const h = e?.kind === 'tower' ? (e.towerType === 'main' ? 3.2 : 2.6) : e?.flying ? 2.0 : 1.1;
          const p = toWorld(ev.x, ev.y, h);
          // no floating damage numbers: health bars show the damage (drain + chip)
          const k = Math.min(1.9, 0.85 + ev.amount / 260) * (e?.kind === 'tower' ? 1.25 : 1);
          this.add.emit(p, this.v.set(0, 0, 0), 0.14, 0.9 * k, 1.7 * k, '#fff1c4', 0, 0, FRAME.impact, 1, 3);
          this.add.emit(p, this.v.set(0, 0, 0), 0.09, 0.5 * k, 0.9 * k, '#ffffff', 0, 0, FRAME.ember, 1);
          this.sparks(p, this.quality === 'high' ? 7 : 3, ev.team === 0 ? '#ffb0a0' : '#ffe9a8', 4.5, 0.26, 0.32);
          if (e?.kind === 'tower' && this.quality === 'high') this.chunks(p, ['#c9c2b2', '#8f8878'], 2, 3, 0.14);
          break;
        }
        case 'beam':
          if(ev.signature==='zeppelin-charge')break;
          this.beamList.push({ a: toWorld(ev.x1, ev.y1, 1.6), b: toWorld(ev.x2, ev.y2, 0.9), age: 0, life: 0.24, color: new THREE.Color('#3fd8ff'), width: 0.28 });
          this.beamList.push({ a: toWorld(ev.x1, ev.y1, 1.6), b: toWorld(ev.x2, ev.y2, 0.9), age: 0, life: 0.2, color: new THREE.Color('#ffffff'), width: 0.07 });
          this.sparks(toWorld(ev.x2, ev.y2, 0.9), 4, '#9ff4ff', 3, 0.22, 0.3, 4);
          break;
        case 'spawn': {
          if (ev.card === 'stormWyrm' && sim.entity(ev.id)?.variant === 'normal') {
            // entrance: storm clouds gather, a lightning strike, a flash and a jolt
            const top = toWorld(ev.x, ev.y, 11);
            this.puff(top, this.quality === 'high' ? 10 : 5, '#3a4a66', 2.4, 1.6, 1.4);
            this.bolt(top, toWorld(ev.x, ev.y, 1.8), 0.35, 0.4, 8);
            this.burst('flash', toWorld(ev.x, ev.y, 1.8), '#c8f6ff', 0.3, 3.2, 0.35, 0.9);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#7fe6ff', 0.5, 3.6, 0.6, 0.8);
            this.sparks(toWorld(ev.x, ev.y, 1.8), this.quality === 'high' ? 18 : 9, '#bff6ff', 6, 0.3, 0.5, 4);
            this.shake = Math.max(this.shake, 0.4);
          }
          const sp = sim.entity(ev.id);
          if (ev.card === 'voidColossus' && sp?.variant === 'normal') {
            // entrance: a violet rift opens and the ground shakes
            this.burst('swirl', toWorld(ev.x, ev.y, 0.08), '#b56cff', 0.5, 3.4, 0.9, 0.9, 4);
            this.burst('flash', toWorld(ev.x, ev.y, 2.0), '#d8a8ff', 0.4, 3.0, 0.4, 0.8);
            this.chunks(toWorld(ev.x, ev.y, 0.4), ['#4a4458', '#2f2a3c', '#b56cff'], this.quality === 'high' ? 16 : 8, 5, 0.3);
            this.shake = Math.max(this.shake, 0.5);
          } else if (ev.card === 'ravenQueen' && sp?.variant === 'normal') {
            this.puff(toWorld(ev.x, ev.y, 1.8), this.quality === 'high' ? 10 : 5, '#26232e', 1.2, 0.8, 1.0); // a burst of black feathers
            this.sparks(toWorld(ev.x, ev.y, 1.8), 10, '#b56cff', 4, 0.22, 0.5, 2);
          } else if (ev.card === 'mechaShark' && sp?.tunnelling) {
            this.puff(toWorld(ev.x, ev.y, 0.1), 5, '#8a6a48', 0.9, 0.5, 0.8); // the dig-in spot
          }
          const p = toWorld(ev.x, ev.y, 0.05);
          const tc = colorOf(ev.team);
          this.burst('ring', p, TEAM_COLORS[tc], 0.2, 1.3, 0.45);
          if (ev.card && !this.recentDeploy(ev.x, ev.y)) { // once per card played, not per swarm member
            const r = (sp?.radius ?? 0.5) + 0.35;
            this.beamList.push({ a: toWorld(ev.x, ev.y, 0), b: toWorld(ev.x, ev.y, 7), age: 0, life: 0.32, color: COL.team[tc].clone().multiplyScalar(0.55), width: r * 1.15 });
            this.beamList.push({ a: toWorld(ev.x, ev.y, 0), b: toWorld(ev.x, ev.y, 7), age: 0, life: 0.24, color: new THREE.Color('#dff2ff'), width: r * 0.32 });
            this.burst('disc', toWorld(ev.x, ev.y, 0.04), TEAM_GLOW[tc], 0.3, r * 2.2, 0.5, 0.8);
            for (let i = 0; i < (this.quality === 'high' ? 10 : 5); i++) { const a = (i / 10) * Math.PI * 2; this.add.emit(toWorld(ev.x + Math.cos(a) * r, ev.y + Math.sin(a) * r, 0.2), vv(Math.cos(a) * 0.6, 2.5 + Math.random() * 2, -Math.sin(a) * 0.6), 0.7, 0.35, 0.1, TEAM_GLOW[tc], 0, 0.8, FRAME.spark + (i % 3), 1); }
          }
          // the drop-in lands ~0.22 s later (models/kit.ts ease.drop): dust when it touches down
          if (this.landings.length < 40 && !sp?.flying && !sp?.tunnelling) this.landings.push({ x: ev.x, y: ev.y, r: sp?.radius ?? 0.5, left: 0.22 });
          break;
        }
        case 'death': {
          if (ev.kind === 'tower') break;
          const info = UnitRenderer.deathInfo(ev);
          const p = toWorld(ev.x, ev.y, 0.6);
          const n = this.quality === 'high' ? 1 : 0.5;
          if (ev.card === 'stormWyrm') {
            // falls with sparks and a lightning burst
            const c = toWorld(ev.x, ev.y, ev.variant === 'normal' ? 1.6 : 1.2);
            for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; this.bolt(c, toWorld(ev.x + Math.cos(a) * 2.2, ev.y + Math.sin(a) * 2.2, 0.1), 0.3, 0.18, 4); }
            this.burst('flash', c, '#bff6ff', 0.3, 3.4, 0.35, 0.9);
            this.sparks(c, this.quality === 'high' ? 24 : 12, '#bff6ff', 7, 0.3, 0.6, 4);
            this.shake = Math.max(this.shake, 0.35);
          }
          if (!info || info.style === 'poof') {
            this.puff(p, Math.ceil(8 * n), '#f2eee6', 1.0, 1.6, 0.9);
            this.burst('flash', p, '#ffffff', 0.2, 1.3, 0.16, 0.9);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), TEAM_GLOW[colorOf(ev.team)], 0.3, 1.9, 0.4, 0.8);
            this.sparks(p, Math.ceil(12 * n), TEAM_COLORS[colorOf(ev.team)], 5, 0.32, 0.55);
          } else if (info.style === 'shatter') {
            this.chunks(p, info.colors, Math.ceil(9 * n), 5, 0.22);
            this.sparks(p, Math.ceil(12 * n), '#ffd36b', 5, 0.25, 0.4);
            this.puff(p, Math.ceil(3 * n), '#6c6c74', 0.7, 1, 0.9);
          } else if (info.style === 'splat') {
            this.burst('disc', toWorld(ev.x, ev.y, 0.05), '#7fd62a', 0.3, 1.6, 1.4, 0.7);
            for (let i = 0; i < 14 * n; i++) this.add.emit(p, new THREE.Vector3(rnd(4), 2 + Math.random() * 4, rnd(4)), 0.7, 0.35, 0.15, '#9dff3d', 12, 0.5);
          } else if (info.style === 'pop') {
            this.burst('flash', p, '#c06bff', 0.1, 0.7, 0.2, 0.8);
            this.sparks(p, Math.ceil(10 * n), '#b14dff', 4, 0.22, 0.35, 4);
            this.sparks(p, Math.ceil(5 * n), '#9dff3d', 3, 0.2, 0.35, 4);
          }
          break;
        }
        case 'spell':
          if (ev.card === 'plasmaBomb' && ev.phase === 'impact') {
            const authored = this.explosion(ev.x, ev.y, ev.radius * 0.9, '#ffb13d');
            this.burst('disc', toWorld(ev.x, ev.y, 0.04), '#3a1a08', ev.radius * 0.6, ev.radius * 0.9, 2.2, 0.5); // scorch mark
            this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#fff0b0', ev.radius * 0.4, ev.radius * 1.5, 0.45, 0.9); // shockwave
            if (!authored) this.burst('flash', toWorld(ev.x, ev.y, 1.2), '#ffe08a', 0.4, ev.radius * 1.1, 0.25, 0.9);
            this.addScorch(ev.x, ev.y, ev.radius * 0.95);
            this.shake = Math.max(this.shake, 0.6);
          } else if (ev.card === 'plasmaBomb') {
            // falling orb
            const p = toWorld(ev.x, ev.y, 12);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffb13d', ev.radius, ev.radius, 0.7, 0.6);
            for (let i = 0; i < 12; i++) this.add.emit(p.clone().setY(12 - i * 0.9), new THREE.Vector3(0, -16, 0), 0.7 - i * 0.04, 0.9, 0.5, '#ffcf6a', 0, 0);
          } else if (ev.card === 'meteorStrike' && ev.phase === 'impact') {
            this.explosion(ev.x, ev.y, ev.radius, '#ff6a2a', true);
            this.burst('disc', toWorld(ev.x, ev.y, 0.04), '#2a1408', ev.radius * 0.7, ev.radius * 1.0, 2.6, 0.55); // crater
            this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#ffb070', ev.radius * 0.5, ev.radius * 1.7, 0.55, 0.9); // shockwave
            this.addScorch(ev.x, ev.y, ev.radius * 1.1);
            this.puff(toWorld(ev.x, ev.y, 0.3), this.quality === 'high' ? 10 : 5, '#8a6a50', ev.radius * 0.6, 1.2, 1.0);
            for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; this.add.emit(toWorld(ev.x, ev.y, 1.4), vv(Math.cos(a) * 3, 2, Math.sin(a) * 3), 0.7, 0.35, 0.2, '#ffe680', 4, 0.8, FRAME.spark + (i % 3), 1); } // stun stars
            this.shake = Math.max(this.shake, 1.0);
          } else if (ev.card === 'meteorStrike') {
            // a burning rock streaks down from the sky at an angle
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ff6a2a', ev.radius, ev.radius, 1.4, 0.7);
            for (let i = 0; i < 16; i++) this.add.emit(toWorld(ev.x - 6 + i * 0.4, ev.y + 4 - i * 0.27, 16 - i * 1.0), vv(5, -11, -3), 1.2 - i * 0.05, 1.3, 0.6, i % 2 ? '#ffb13d' : '#ff6a2a', 0, 0, FRAME.fire + (i % 4), 1);
          } else if (ev.card === 'gravityWell') {
            this.burst('swirl', toWorld(ev.x, ev.y, 0.08), '#7a3cff', ev.radius, ev.radius * 0.3, 3, 0.9, -6);
            this.burst('swirl', toWorld(ev.x, ev.y, 0.1), '#2ff3ff', ev.radius * 0.8, ev.radius * 0.2, 3, 0.7, 8);
            this.burst('dome', toWorld(ev.x, ev.y, 0), '#1a0a40', 0.3, 0.9, 3, 0.8);
            // The persistent well, pull and rings are unchanged; this is only a cast accent.
            const p = toWorld(ev.x, ev.y, 0.8);
            if (ev.phase === 'impact' || !this.bigFx.emit('magic', p, spellFlipbookSize('gravity', ev.radius))) {
              this.burst('flash', p, '#b56cff', 0.2, ev.radius * 0.8, 0.3, 0.8);
            }
            this.shake = Math.max(this.shake, 0.25);
          } else if (ev.card === 'timeWarp') {
            this.burst('dome', toWorld(ev.x, ev.y, 0), '#7a5cff', ev.radius * 0.3, ev.radius, 0.6, 0.45);
            this.burst('swirl', toWorld(ev.x, ev.y, 0.08), '#c8a0ff', ev.radius, ev.radius * 0.5, 1.2, 0.8, 4);
            this.burst('swirl', toWorld(ev.x, ev.y, 0.1), '#7a5cff', ev.radius * 0.6, ev.radius, 1.2, 0.7, -5);
            this.burst('ring', toWorld(ev.x, ev.y, 0.12), '#e0d0ff', 0.3, ev.radius, 0.5, 0.9);
          } else if (ev.card === 'tarPit' && ev.phase === 'impact') {
            // Update F: a heavy splat of sticky tar
            this.burst('disc', toWorld(ev.x, ev.y, 0.05), '#1d140c', ev.radius * 0.5, ev.radius * 1.0, 1.2, 0.85);
            this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#6b4a2a', ev.radius * 0.4, ev.radius * 1.2, 0.4, 0.8);
            for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.add.emit(toWorld(ev.x, ev.y, 0.4), vv(Math.cos(a) * 3.2, 4, Math.sin(a) * 3.2), 0.6, 0.45, 0.3, i % 2 ? '#2a1a0e' : '#4a3018', 9, 0.4); }
            this.shake = Math.max(this.shake, 0.3);
          } else if (ev.card === 'tarPit') {
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#4a3018', ev.radius, ev.radius, 0.4, 0.6);
            for (let i = 0; i < 6; i++) this.add.emit(toWorld(ev.x, ev.y, 8 - i * 1.2), vv(0, -18, 0), 0.4, 0.9 - i * 0.05, 0.5, '#2a1a0e', 0, 0);
          } else if (ev.card === 'healingRain') {
            // Update F: a soft green dome, a cloud above and rain falling for the spell's life
            this.burst('dome', toWorld(ev.x, ev.y, 0), '#7dffb0', ev.radius * 0.4, ev.radius, 0.7, 0.35);
            this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#c8ffd8', 0.3, ev.radius, 0.6, 0.9);
            this.puff(toWorld(ev.x, ev.y, 3.4), this.quality === 'high' ? 10 : 5, '#e8f6ff', ev.radius * 0.7, 2.2, 0.9);
            for (let i = 0; i < 8; i++) this.add.emit(toWorld(ev.x + Math.cos(i) * ev.radius * 0.5, ev.y + Math.sin(i) * ev.radius * 0.5, 0.4), vv(0, 1.6, 0), 1.0, 0.35, 0.2, '#7dffb0', 0, 0, FRAME.spark, 1);
          } else if (ev.card === 'portal') {
            this.burst('swirl', toWorld(ev.x, ev.y, 0.08), '#ff3df2', 0.3, 1.6, 0.6, 0.9, 8);
            const p = toWorld(ev.x, ev.y, 0.9);
            if (!this.bigFx.emit('magic', p, 104)) this.add.emit(p, this.v.set(0, 0, 0), 0.7, 0.6, 2.4, '#ffffff', 0, 0, FRAME.swirl, 1, 9);
          }
          break;
        case 'evolution': {
          // Core announces the empowered cast before its freeze/trigger pair. Render a
          // single cue (or the normal trigger fallback), not both central flares.
          if(ev===renderedFrost||(this.frostBloom&&ev.card==='freezePulse'&&ev.phase==='deploy'))break;
          const look=EVOLUTIONS[ev.card], r=ev.radius||1.38, reduced=prefersLessMotion();
          const point=toWorld(ev.x,ev.y,0.09);
          this.evoFlare?.emit(ev.card,toWorld(ev.x,ev.y,1));
          this.burst('ring',point,look.colour,r*.52,r*1.28,.52,reduced?.58:.94);
          if(!reduced) {
            this.burst('swirl',toWorld(ev.x,ev.y,.16),'#eae1ff',r*.32,r,0.42,.70,4);
            this.sparks(toWorld(ev.x,ev.y,.74),this.quality==='high'?8:4,look.colour,1.8,.23,.52);
          }
          break;
        }
        case 'freeze': {
          // Core emits the regular freeze immediately before the equipped evolution cue.
          // Don't compound the stock white dome with a second bright center.
          const next=events[idx+1];
          if(this.frostBloom&&next?.type==='evolution'&&next.card==='freezePulse'&&
            next.phase==='trigger'&&next.team===ev.team&&next.x===ev.x&&next.y===ev.y&&next.radius===ev.radius){
            if(this.frostBloom.emit(ev.x,ev.y,ev.radius)){
              renderedFrost=next;
              break;
            }
            if(prefersLessMotion()){
              this.burst('ring',toWorld(ev.x,ev.y,.09),'#87e6f5',ev.radius,ev.radius,.75,.57);
              renderedFrost=next;
              break;
            }
          }
          const p = toWorld(ev.x, ev.y, 0.05);
          this.burst('disc', p, '#bdf2ff', ev.radius * 0.3, ev.radius, 1.0, 0.55);
          this.burst('dome', toWorld(ev.x, ev.y, 0), '#5ac8ff', ev.radius * 0.3, ev.radius, 0.45, 0.22);
          const authored = this.bigFx.emit('ice', toWorld(ev.x, ev.y, 0.8), spellFlipbookSize('freeze', ev.radius));
          const n = this.quality === 'high' ? 20 : 10;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            const r = ev.radius * (0.55 + Math.random() * 0.4);
            this.spikeList.push({ p: toWorld(ev.x + Math.cos(a) * r, ev.y + Math.sin(a) * r, 0), age: 0, life: 1.1, h: 0.6 + Math.random() * 0.7, tilt: (Math.random() - 0.5) * 0.6, yaw: a });
          }
          for (let i = 0; i < (authored ? n : n * 2); i++) this.add.emit(toWorld(ev.x + rnd(ev.radius), ev.y + rnd(ev.radius), 2.5), new THREE.Vector3(rnd(0.3), -1.2, rnd(0.3)), 1.4, 0.3, 0.12, '#ffffff', 0, 0, FRAME.spark + (i % 3), 1, rnd(3));
          for (let i = 0; i < n; i++) this.add.emit(toWorld(ev.x + rnd(ev.radius * 0.7), ev.y + rnd(ev.radius * 0.7), 0.4), new THREE.Vector3(rnd(1.5), 2 + Math.random() * 2, rnd(1.5)), 0.9, 0.55, 0.2, '#e8fbff', 3, 0.6, FRAME.ice, 1, rnd(5));
          if (!authored) this.add.emit(toWorld(ev.x, ev.y, 0.3), this.v.set(0, 0, 0), 0.2, ev.radius * 0.8, ev.radius * 1.6, '#7fd8ff', 0, 0, FRAME.impact, 1, 0.3);
          this.burst('ring', toWorld(ev.x, ev.y, 0.12), '#4fc8ff', ev.radius * 0.5, ev.radius * 1.8, 0.55, 1);
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.add.emit(toWorld(ev.x, ev.y, 0.5), vv(Math.cos(a) * ev.radius * 2.6, 1.2, Math.sin(a) * ev.radius * 2.6), 0.45, 0.5, 0.2, '#dff8ff', 2, 2.5, FRAME.ice, 1, rnd(6)); }
          this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#e8fbff', ev.radius * 0.3, ev.radius * 1.4, 0.4, 0.9); // cold shockwave
          if (!authored) this.burst('flash', toWorld(ev.x, ev.y, 1.0), '#dff8ff', 0.3, ev.radius, 0.22, 0.8);
          this.shake = Math.max(this.shake, 0.3);
          break;
        }
        case 'teleport': {
          for (const [x, y, c] of [[ev.fromX, ev.fromY, '#ff3df2'], [ev.x, ev.y, '#2ff3ff']] as const) {
            this.burst('swirl', toWorld(x, y, 0.08), c, 1.4, 0.2, 0.6, 0.9, 10);
            this.add.emit(toWorld(x, y, 1.0), this.v.set(0, 0, 0), 0.6, 2.4, 0.4, c, 0, 0, FRAME.swirl, 1, -10);
            for (let i = 0; i < 12; i++) {
              const a = i * 0.52;
              this.add.emit(toWorld(x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, 0.2), new THREE.Vector3(-Math.cos(a) * 1.5, 2.5, Math.sin(a) * 1.5), 0.6, 0.3, 0.05, c, 0, 1);
            }
          }
          this.burst('flash', toWorld(ev.x, ev.y, 1), '#ff9cf8', 0.2, 1.1, 0.3, 0.8);
          break;
        }
        case 'attack': {
          // the Storm Wyrm's breath: a jagged bolt from its jaws to the target
          const a = sim.entity(ev.id);
          const t = sim.entity(ev.target);
          if (!a || !t) break;
          if (a.card !== 'stormWyrm') { this.attackFx(a, t); break; }
          const up = a.variant === 'normal' ? 3.0 : 2.3;
          const hit = toWorld(t.x, t.y, t.flying ? 2.0 : t.kind === 'tower' ? 2.2 : 0.8);
          // Keep the actual directional connection visible. The painted atlas is
          // a local strike at its existing target, not a replacement targeting cue.
          this.bolt(toWorld(a.x + (t.x - a.x) * 0.12, a.y + (t.y - a.y) * 0.12, up), hit, 0.25, a.variant === 'normal' ? 0.3 : 0.2, 6);
          if (!this.bigFx.emit('electricity', hit, a.variant === 'normal' ? 80 : 62)) {
            this.sparks(toWorld(t.x, t.y, t.flying ? 2.0 : 0.8), this.quality === 'high' ? 6 : 3, '#bff6ff', 4, 0.22, 0.35, 4);
          }
          break;
        }
        case 'breath': {
          // Atomic Breath: a hum and rising light while it charges, then a blinding flash and a big shake as it fires
          const u = sim.entity(ev.id);
          const h = 2.6 + (u?.radius ?? 1.3) * 1.3;
          if (ev.phase === 'charge') this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#4fc3ff', 0.4, 3.2, 0.9, 0.8);
          else {
            this.burst('flash', toWorld(ev.x, ev.y, h), '#bfeaff', 0.4, 3.4, 0.3, 1);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#6fd8ff', 0.6, 4.5, 0.6, 0.9);
            this.shake = Math.max(this.shake, 0.7);
          }
          break;
        }
        case 'stomp':
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffe7a0', 0.5, 3.2, 0.45, 0.8);
          this.puff(toWorld(ev.x, ev.y, 0.1), 6, '#cdb894', 1.0, 0.6, 0.7);
          this.shake = Math.max(this.shake, 0.35);
          break;
        // Update E: chaos upgrade moments
        case 'chaos': {
          const p = toWorld(ev.x, ev.y, 0.6);
          const g = toWorld(ev.x, ev.y, 0.06);
          const hi = this.quality === 'high';
          switch (ev.fx) {
            case 'split': this.puff(p, hi ? 6 : 3, '#e8f4ff', 0.7, 0.6, 0.5); this.burst('ring', g, '#ffffff', 0.3, 1.6, 0.35, 0.8); this.sparks(p, 10, '#bfe6ff', 4, 0.2, 0.4); break;
            case 'clone': this.burst('swirl', g, '#7fe0ff', 1.3, 0.2, 0.5, 0.8, 6); this.sparks(p, 8, '#bff6ff', 3, 0.18, 0.5, 0); break;
            case 'blast': this.explosion(ev.x, ev.y, Math.max(0.6, (ev.r ?? 1.5) * 0.7), '#ff8a3d'); this.shake = Math.max(this.shake, 0.3); break;
            case 'nuke': this.explosion(ev.x, ev.y, (ev.r ?? 2) * 0.95, '#ffe066');
              for (let k = 0; k < (hi ? 8 : 4); k++) this.smoke.emit(toWorld(ev.x + rnd(0.3), ev.y + rnd(0.3), 0.8 + k * 0.5), vv(rnd(0.3), 2.2 + k * 0.25, rnd(0.3)), 1.6, 0.9, 2.2 + k * 0.15, k > 4 ? '#6a5e56' : '#8c827a', -0.2, 0.9, FRAME.smoke, 4); // mushroom column this.burst('flash', toWorld(ev.x, ev.y, 1.5), '#fff6c2', 0.4, (ev.r ?? 2) * 1.3, 0.3, 1); this.puff(toWorld(ev.x, ev.y, 2.2), hi ? 10 : 5, '#5a4a40', 1.6, 2.2, 1.5); this.shake = Math.max(this.shake, 0.7); break;
            case 'charm': this.burst('ring', g, '#ff6ad5', 0.3, 2.2, 0.55, 1); this.burst('flash', toWorld(ev.x, ev.y, 1.2), '#ff9ae6', 0.2, 1.4, 0.25, 0.8); this.sparks(toWorld(ev.x, ev.y, 1.4), 22, '#ff8ce0', 3.5, 0.34, 0.9, -1); this.beamList.push({ a: toWorld(ev.x, ev.y, 0), b: toWorld(ev.x, ev.y, 5), age: 0, life: 0.35, color: new THREE.Color('#ff5ad0'), width: 0.9 }); break;
            case 'uncharm': this.puff(p, 3, '#c8c0d8', 0.5, 0.6, 0.5); break;
            case 'devour': this.burst('swirl', g, '#5a1a8a', 1.6, 0.1, 0.6, 0.9, -9); this.chunks(p, ['#3a1a5a', '#7a3cc0', '#ffffff'], hi ? 10 : 5, 4, 0.2); break;
            case 'blink': this.burst('flash', p, '#e0f4ff', 0.2, 1.4, 0.25, 0.9); this.burst('ring', g, '#9fe8ff', 0.2, 1.4, 0.35, 0.8); break;
            case 'grow': this.burst('ring', g, '#ffd34a', 0.4, 2.2, 0.6, 0.9); this.sparks(toWorld(ev.x, ev.y, 1.2), 12, '#ffe066', 3, 0.22, 0.6, -2); break;
            case 'reflect': this.sparks(p, 6, '#ffffff', 4, 0.16, 0.25); break;
            case 'freeze': this.sparks(p, 5, '#dff8ff', 2, 0.16, 0.4); break;
            case 'spawn': case 'killspawn': this.puff(g, hi ? 5 : 3, ev.fx === 'killspawn' ? '#8fe66a' : '#d8c8a8', 0.7, 0.6, 0.6); this.burst('ring', g, ev.fx === 'killspawn' ? '#8fe66a' : '#ffffff', 0.2, 1.2, 0.35, 0.7); break;
            case 'echo': this.burst('ring', g, '#ffffff', (ev.r ?? 2) * 0.3, ev.r ?? 2, 0.45, 0.8); break;
            case 'zone': this.burst('ring', g, '#ffffff', 0.2, ev.r ?? 1.5, 0.4, 0.45); break;
            case 'shatter': this.chunks(p, ['#dff8ff', '#9fe8ff', '#ffffff'], hi ? 12 : 6, 5, 0.22); this.burst('flash', p, '#e8fbff', 0.2, 1.2, 0.2, 0.9); break;
            case 'portal': this.burst('swirl', g, '#ff3df2', (ev.r ?? 3), 0.3, 0.8, 0.9, 10); this.burst('swirl', toWorld(ev.x, ev.y, 0.1), '#2ff3ff', (ev.r ?? 3) * 0.8, 0.2, 0.9, 0.9, -12); this.add.emit(toWorld(ev.x, ev.y, 1.2), vv(), 0.8, 1, (ev.r ?? 3) * 1.6, '#ffffff', 0, 0, FRAME.swirl, 1, 8); this.burst('flash', toWorld(ev.x, ev.y, 1), '#ffb0fa', 0.3, 2.5, 0.3, 0.8); this.shake = Math.max(this.shake, 0.3); break;
            default: break;
          }
          break;
        }
        case 'hack': {
          const e = sim.entity(ev.id);
          if (e) {
            const p = toWorld(e.x, e.y, 1);
            this.burst('ring', toWorld(e.x, e.y, 0.08), '#5dff7a', 1.6, 0.3, 0.6);
            this.sparks(p, 14, '#5dff7a', 3, 0.22, 0.6, 0);
          }
          break;
        }
        case 'knock': {
          const e = sim.entity(ev.id);
          if (e) this.puff(toWorld(e.x, e.y, 0.2), 3, '#cdb894', 0.6, 0.6, 0.5);
          break;
        }
        case 'leap': {
          const e = sim.entity(ev.id);
          if (e) this.sparks(toWorld(e.x, e.y, 0.3), 8, '#ffffff', 3, 0.2, 0.4);
          break;
        }
        // ---- Update A cards ----
        case 'hop': {
          this.puff(toWorld(ev.fromX, ev.fromY, 0.1), 4, '#e8dcc0', 0.7, 0.6, 0.6);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffd23d', 0.3, 1.6, 0.4, 0.7);
          this.puff(toWorld(ev.x, ev.y, 0.1), 4, '#e8dcc0', 0.7, 0.6, 0.6);
          break;
        }
        case 'emerge': {
          // the shark bursts out of the ground: dirt, a ring and a jolt
          this.chunks(toWorld(ev.x, ev.y, 0.3), ['#7a5a3a', '#5a4028', '#9a7a52', '#5d7a99'], this.quality === 'high' ? 18 : 9, 6, 0.22);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#c8a070', 0.4, 2.4, 0.5, 0.85);
          this.puff(toWorld(ev.x, ev.y, 0.2), 8, '#8a6a48', 1.2, 1.0, 0.9);
          this.shake = Math.max(this.shake, 0.3);
          break;
        }
        case 'bubble': {
          const e = sim.entity(ev.id);
          if (e) {
            this.bubbles.set(e.id, ev.seconds);
            this.burst('dome', toWorld(e.x, e.y, 0.1), '#bff0ff', 0.4, 1.1, 0.35, 0.55);
            this.sparks(toWorld(e.x, e.y, 0.8), 6, '#ffffff', 2, 0.18, 0.4, 0);
          }
          break;
        }
        case 'steal': {
          const p = toWorld(ev.x, ev.y, 3.0);
          this.sparks(p, this.quality === 'high' ? 14 : 7, '#e05cff', 4, 0.25, 0.7, 0);
          this.burst('flash', p, '#e05cff', 0.5, 1.6, 0.3, 0.8);
          break;
        }
        case 'paint': {
          const c = COL.paint[colorOf(ev.team)];
          this.burst('disc', toWorld(ev.x, ev.y, 0.05), c, 0.3, ev.radius, 0.3, 0.9);
          this.puff(toWorld(ev.x, ev.y, 0.4), 6, `#${c.getHexString()}`, 0.8, 0.8, 0.6);
          break;
        }
        case 'collapse': {
          // the black hole implodes, then blasts outwards
          this.burst('dome', toWorld(ev.x, ev.y, 0.1), '#b56cff', ev.radius * 1.2, 0.2, 0.25, 0.9);
          this.explosion(ev.x, ev.y, ev.radius * 0.9, '#b56cff');
          this.shake = Math.max(this.shake, 0.7);
          break;
        }
        // ---- Update C cards ----
        case 'pounce': {
          // a dust kick where it leapt from, claw slashes where it lands
          this.puff(toWorld(ev.fromX, ev.fromY, 0.1), 4, '#d8c49a', 0.7, 0.6, 0.6);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffd08a', 0.3, 1.8, 0.35, 0.8);
          this.sparks(toWorld(ev.x, ev.y, 0.7), this.quality === 'high' ? 10 : 5, '#ffffff', 4, 0.22, 0.35, 2);
          break;
        }
        case 'tongue': {
          const a = sim.entity(ev.id), t = sim.entity(ev.target);
          if (a && t) this.beamList.push({ a: toWorld(a.x, a.y, 0.75), b: toWorld(t.x, t.y, 0.7), color: new THREE.Color('#ff6f9a'), width: 0.14, age: 0, life: 0.22, ...(a.card === 'ninjaFrog' ? { muzzleId: a.id } : {}) });
          break;
        }
        case 'reveal': {
          const e = sim.entity(ev.id);
          if (e) {
            const p = toWorld(e.x, e.y, 0.4);
            if (!this.bigFx.emit('smoke', p, 42)) this.puff(p, 6, '#4a4a5a', 0.9, 0.7, 0.6);
          }
          break;
        }
        case 'wave': {
          // two expanding rings of sound
          const c = TEAM_COLORS[colorOf(ev.team)];
          this.burst('ring', toWorld(ev.x, ev.y, 0.1), c, 0.6, ev.radius, 0.45, 0.85);
          this.burst('ring', toWorld(ev.x, ev.y, 0.5), '#ffffff', 0.4, ev.radius * 0.8, 0.35, 0.5);
          this.shake = Math.max(this.shake, 0.12);
          break;
        }
        case 'banana': {
          this.burst('flash', toWorld(ev.x, ev.y, 0.4), '#fff2a8', 0.2, ev.radius * 0.9, 0.22, 0.9);
          this.burst('disc', toWorld(ev.x, ev.y, 0.05), '#ffe14d', 0.3, ev.radius, 0.4, 0.6);
          this.chunks(toWorld(ev.x, ev.y, 0.3), ['#ffe14d', '#f2c14d', '#6b4a2b'], this.quality === 'high' ? 8 : 4, 4, 0.14);
          break;
        }
        case 'trample': {
          const t = sim.entity(ev.target);
          if (t) { this.puff(toWorld(t.x, t.y, 0.1), 3, '#a88a60', 0.7, 0.5, 0.5); this.shake = Math.max(this.shake, 0.08); }
          break;
        }
        case 'charge': {
          if (ev.phase === 'start') { this.puff(toWorld(ev.x, ev.y, 0.1), 5, '#c8b8a0', 0.8, 0.7, 0.6); this.sparks(toWorld(ev.x, ev.y, 1.0), 6, '#8ae4ff', 3, 0.2, 0.4, 2); }
          else {
            this.bolt(toWorld(ev.x, ev.y, 5), toWorld(ev.x, ev.y, 0.1), 0.2, 0.22, 5);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#8ae4ff', 0.4, 2.2, 0.4, 0.85);
            this.sparks(toWorld(ev.x, ev.y, 0.8), this.quality === 'high' ? 12 : 6, '#bff6ff', 4, 0.22, 0.4, 4);
            this.shake = Math.max(this.shake, 0.35);
          }
          break;
        }
        case 'egg': {
          this.burst('flash', toWorld(ev.x, ev.y, 0.8), '#ffb02e', 0.3, 1.6, 0.35, 0.9);
          this.sparks(toWorld(ev.x, ev.y, 0.6), this.quality === 'high' ? 14 : 7, '#ffd23d', 3, 0.25, 0.6, 3);
          break;
        }
        case 'hatch': {
          this.burst('flash', toWorld(ev.x, ev.y, 0.8), '#fff2a8', 0.3, 2.2, 0.4, 1);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ff7a1a', 0.3, 2.4, 0.45, 0.85);
          this.chunks(toWorld(ev.x, ev.y, 0.5), ['#f2e2c4', '#ff7a1a'], this.quality === 'high' ? 10 : 5, 4, 0.16);
          break;
        }
        case 'nova': {
          this.burst('ring', toWorld(ev.x, ev.y, 0.1), '#ff7a1a', 0.5, ev.radius, 0.45, 0.95);
          // Nova is emitted by the Phoenix's activated Rebirth Flare and its
          // hatch burst. The packed stock fire remains the loading fallback.
          const authored = this.signatures.emit('rebirth', toWorld(ev.x, ev.y, 1.0), ev.radius)
            || this.bigFx.emit('fire', toWorld(ev.x, ev.y, 0.6), spellFlipbookSize('nova', ev.radius));
          if (!authored) this.burst('dome', toWorld(ev.x, ev.y, 0), '#ffb02e', 0.4, ev.radius * 0.85, 0.4, 0.55);
          for (let i = 0; i < (authored ? 0 : this.quality === 'high' ? 18 : 9); i++) {
            const a = (i / 9) * Math.PI;
            this.add.emit(toWorld(ev.x, ev.y, 0.6), vv(Math.cos(a) * 6, 1.5, Math.sin(a) * 6), 0.5, 0.6, 0.2, i % 2 ? '#ffd23d' : '#ff6a1f', 0, 0, FRAME.fire + (i % 4), 1);
          }
          this.shake = Math.max(this.shake, 0.25);
          break;
        }
        case 'towerDestroyed': {
          const p = toWorld(ev.x, ev.y, 1.5);
          const main = ev.towerType === 'main';
          this.explosion(ev.x, ev.y, main ? 3.2 : 2.5, TEAM_COLORS[colorOf(ev.team)]);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), TEAM_COLORS[colorOf(ev.team)], 1, main ? 8 : 6, 0.8);
          this.chunks(p, ['#4a4d57', '#dfe2e8', '#ff8a1f', `#${TEAM_COLORS[colorOf(ev.team)].getHexString()}`], this.quality === 'high' ? 30 : 16, 8, 0.4);
          // Ultra: the collapse throws up a dust cloud and a second spray of stone
          this.burst('dome', toWorld(ev.x, ev.y, 0.2), new THREE.Color('#b9ad98'), 0.55, main ? 4.6 : 3.6, 1.4, 0.75);
          this.burst('disc', toWorld(ev.x, ev.y, 0.05), new THREE.Color('#8f8676'), 0.9, main ? 5.5 : 4.2, 1.6, 0.6);
          this.chunks(toWorld(ev.x, ev.y, 2.4), ['#c9c2b2', '#8f8878', '#33353d'], this.quality === 'high' ? 24 : 12, 6, 0.5);
          this.shake = Math.max(this.shake, main ? 1.0 : 0.6);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, sim: Simulation, alpha: number, camera: THREE.Camera, width: number, height: number) {
    for (const cue of this.zeppelinCues) this.frontierCue(cue);
    this.zeppelinCues.length = 0;
    const camQ = camera.quaternion;
    this.frameNo++;
    this.bigFx.update(dt, camera, width, height);
    this.evoFlare?.update(dt,camera,width,height);
    this.frostBloom?.update(dt);
    this.effectTime += Math.max(0, dt);
    if (!this.signatureDeckChecked) {
      this.signatureDeckChecked = true;
      if (sim.players.some(p => p.deck.some(card => SIGNATURE_CARDS.has(card)))) void this.signatures.prepare();
    }
    this.signatures.update(dt, sim, alpha, camera, width, height);
    this.upgradeAura.update(sim, alpha, this.effectTime);
    this.riftFx?.update(dt, camera, width, height);
    if (this.riftFx && this.lastRiftTrace !== sim.tick) {
      this.lastRiftTrace = sim.tick;
      let traces = 0;
      for (const e of sim.entities) {
        const m = e.riftMotion;
        if (!e.alive || !m || sim.tick <= m.burrow || sim.tick >= m.end || ++traces > 4) continue;
        const p = toWorld(e.x, e.y, .25);
        this.add.emit(p, this.v.set(0, .7, 0), .35, .68, 1.70, '#7efcff', 0, 0, FRAME.swirl, 1, .7);
        if (sim.tick % 2 === 0) this.sparks(p, 2, '#ad7aff', 2.6, .19, .29, 7);
      }
    }
    // melee slashes land with the swing
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.left -= dt;
      if (sl.left > 0) continue;
      swapRemove(this.slashes, i);
      this.add.emit(sl.p, this.v.set(0, 0, 0), 0.17, 1.3 * sl.k, 2.1 * sl.k, sl.color, 0, 0, FRAME.slash, 1, (Math.random() < 0.5 ? -1 : 1) * 2.5);
      this.add.emit(sl.p, this.v.set(0, 0, 0), 0.1, 0.7 * sl.k, 1.2 * sl.k, '#fffbe8', 0, 0, FRAME.impact, 1, 2);
    }
    // bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      const s = b.from + (b.to - b.from) * (1 - (1 - t) * (1 - t));
      b.mesh.scale.set(s, b.kind === 'ring' || b.kind === 'disc' || b.kind === 'swirl' ? 1 : s, s);
      if (b.spin) b.mesh.rotation.y += b.spin * dt;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * b.opacity;
      if (t >= 1) { b.mesh.visible = false; this.free[b.kind].push(b.mesh); swapRemove(this.bursts, i); }
    }
    // projectiles from the simulation
    let n = 0, nr = 0;
    let nh = 0;
    const hackers = this.hackPairs;
    for (const p of sim.projectiles) {
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      const src = sim.entity(p.sourceId);
      const tgt = sim.entity(p.targetId);
      const h = p.kind === 'tower' ? 2.8 : src?.flying ? 1.7 : 1.2;
      const pos = toWorldInto(posV, x, y, h);
      if (src && !p.reflected && (src.kind === 'building' || p.sourceCard === 'graffitiKid' || p.sourceCard === 'rocketKid' || p.sourceCard === 'fireflyDrones')) {
        // Presentation only. The launch eases off the animated muzzle; sim path and hit point stay untouched.
        const muzzle = this.projectileMuzzle?.(p.sourceId);
        if (muzzle) {
          const travel = Math.min(1, Math.hypot(x - src.x, y - src.y) / 1.05);
          pos.lerp(muzzle, (1 - travel) ** 2);
        }
      }
      const dir = tgt ? toWorldInto(dirV, tgt.x, tgt.y, tgt.flying ? 1.7 : 0.8).sub(pos).normalize() : dirV.copy(Z_AXIS);
      this.q.setFromUnitVectors(Z_AXIS, dir);
      if (p.kind === 'rocket') {
        if (nr < 40) { this.rockets.setMatrixAt(nr, this.m.compose(pos, this.q, this.s.set(1.3, 1.3, 1.3))); this.rockets.setColorAt(nr++, COL.white); }
        this.smoke.emit(vv().copy(pos).addScaledVector(dir, -0.45), vv(rnd(0.2), 0.3, rnd(0.2)), 0.7, 0.35, 0.95, '#a8a29c', 0, 1);
        this.add.emit(vv().copy(pos).addScaledVector(dir, -0.4), vv(), 0.14, 0.7, 0.15, '#ffb13d', 0, 0, FRAME.fire, 2);
        this.add.emit(vv().copy(pos).addScaledVector(dir, -0.3), vv(), 0.06, 0.4, 0.2, '#ffffff', 0, 0);
        continue;
      }
      if (p.sourceCard === 'hacker' && src) { if (nh < 16) { const hp = hackers[nh++]; toWorldInto(hp[0], src.x, src.y, 1.4); hp[1].copy(pos); } continue; }
      if (n >= 160) continue;
      const color = p.kind === 'laser' ? COL.laser : p.kind === 'banana' ? COL.banana : p.kind === 'fire' ? COL.fire : p.sourceCard === 'turret' ? COL.turret : COL.team[colorOf(p.team)];
      const len = p.kind === 'laser' ? 2.2 : p.kind === 'tower' ? 1.6 : 1.2;
      const w = p.kind === 'tower' ? 1.7 : 1.3;
      this.shots.setMatrixAt(n, this.m.compose(pos, this.q, this.s.set(w, w, len * 1.15)));
      this.shots.setColorAt(n++, color);
      // Ultra: a glowing trail behind every shot (every other frame on Low)
      if (this.quality === 'high' || (this.frameNo & 1) === 0) {
        const big = p.kind === 'tower' ? 1.35 : 1;
        this.add.emit(pos, vv(rnd(0.15), rnd(0.15), rnd(0.15)), 0.2, 0.62 * big, 0.12, color, 0, 0);
        if (this.quality === 'high') this.add.emit(vv().copy(pos).addScaledVector(dir, -0.25), vv(), 0.1, 0.36 * big, 0.2, '#ffffff', 0, 0);
      }
    }
    this.shots.count = n; this.rockets.count = nr;
    for (const im of [this.shots, this.rockets]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    // beams: chain lasers + live hack beams (zigzag)
    let nb = 0;
    let nbb = 0;
    const beam = (a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color, width: number, onTop = false) => {
      const im = onTop ? this.breathBeams : this.beams, i = onTop ? nbb : nb;
      if (i >= (onTop ? 12 : 60)) return;
      const len = a.distanceTo(b);
      this.q.setFromUnitVectors(Z_AXIS, this.v.subVectors(b, a).normalize());
      im.setMatrixAt(i, this.m.compose(this.v.copy(a).add(b).multiplyScalar(0.5), this.q, this.s.set(width, width, len)));
      im.setColorAt(i, color);
      if (onTop) nbb++; else nb++;
    };
    for (let i = this.beamList.length - 1; i >= 0; i--) {
      const b = this.beamList[i];
      // Authored tongue follows the current frame's jaw; the target has the
      // exact same hit position and timing as the original effect.
      if (b.muzzleId !== undefined) {
        const mouth = this.projectileMuzzle?.(b.muzzleId);
        if (mouth) b.a.copy(mouth);
      }
      b.age += dt;
      if (b.age > b.life) { swapRemove(this.beamList, i); continue; }
      beam(b.a, b.b, tmpCol.copy(b.color).multiplyScalar(1 - b.age / b.life), b.width);
    }
    // Atomic Breath: drawn straight from the sim every frame at full strength (glow, hot core, white centre)
    for (const z of sim.zones) {
      if (z.kind !== 'breath' || (z.charge ?? 0) > 0 || z.owner === undefined) continue;
      const u = sim.entity(z.owner);
      if (!u) continue;
      // from the jaws at the top of the (tall) model, a little ahead of the body, so the beam
      // arcs down over Rex onto its targets instead of hiding behind its own head and shoulders
      const ax = z.aimX ?? u.x, ay = z.aimY ?? u.y, h = breathMouthHeight(u) * 0.7;
      const d = Math.hypot(ax - u.x, ay - u.y) || 1, ahead = Math.min(d * 0.45, u.radius * 1.6) / d;
      const jaw = this.rexBreathMouth?.(u.id);
      const mouth = jaw ?? toWorldInto(vv(), u.x + (ax - u.x) * ahead, u.y + (ay - u.y) * ahead, h);
      // the beam carries on past its target and ploughs into the ground further out: from the
      // battle camera a beam that stops a few tiles in front of a model this tall would point
      // almost straight away from the viewer and look like a short stub (damage is unchanged)
      // The exact uploaded model already aims visually and provides its animated muzzle.
      // Its visible beam ends precisely at the unchanged simulation aim; legacy #140 keeps its extension.
      const reach = jaw ? 1 : Math.max(d, BREATH_VISUAL_REACH) / d;
      const end = toWorldInto(vv(), u.x + (ax - u.x) * reach, u.y + (ay - u.y) * reach, 0.25);
      const w = (z.width ?? 1) * (0.55 + Math.random() * 0.12);
      beam(mouth, end, tmpCol.set('#1f7bff').multiplyScalar(1.4), w * 2.8, true);
      beam(mouth, end, tmpCol.set('#57d0ff').multiplyScalar(2.2), w * 1.4, true);
      if (this.quality !== 'low') beam(mouth, end, tmpCol.set('#ffffff').multiplyScalar(1.6), w * 0.55, true);
    }
    const hackColor = COL.hack;
    for (let h = 0; h < nh; h++) {
      const [a, b] = hackers[h];
      // 4-segment zigzag that jitters every frame
      let prev = a;
      for (let k = 1; k <= 4; k++) {
        const t = k / 4;
        const next = k === 4 ? b : vv().copy(a).lerp(b, t).add(srcV.set(rnd(0.25), rnd(0.25), rnd(0.25)));
        beam(prev, next, hackColor, 0.07);
        prev = next;
      }
    }
    for (const [im, c] of [[this.beams, nb], [this.breathBeams, nbb]] as const) { im.count = c; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    // zones: bombs-in-flight, burning ground, slime
    let nz = 0;
    // Reactor Rex's plates fade back down after a breath (breathFx below keeps them lit while it lasts)
    for (const [id, v] of this.plateGlow) { if (v - dt * 0.7 <= 0) this.plateGlow.delete(id); else this.plateGlow.set(id, v - dt * 0.7); }
    for (const z of sim.zones) {
      if ((this.authoredMoonfall&&z.kind==='moonfall')||(this.authoredMagmaMail&&(z.kind==='magmaMail'||z.kind==='magmaSeal')))continue;
      if (z.kind === 'storm' && z.card === 'stormWyrm' && !this.announcedStorms.has(z.id)) {
        // One landing accent per storm, not one for every periodic lightning tick.
        this.announcedStorms.add(z.id);
        if (!this.signatures.emit('tempest', toWorld(z.x, z.y, 2.0), z.radius)) {
          this.bigFx.emit('electricity', toWorld(z.x, z.y, 1.3), spellFlipbookSize('tempest', z.radius));
        } else {
          this.burst('ring', toWorld(z.x, z.y, 0.06), '#91eeff', z.radius * 0.45, z.radius * 1.28, 0.52, 0.86);
        }
      }
      if (z.kind === 'blackhole' && z.card === 'voidColossus' && !this.announcedHoles.has(z.id)) {
        // Use authoritative remaining time, including join/replay snapshots.
        const phase = Math.max(0, MYTHIC_SIGNATURES.hole.seconds - (z.ticksLeft / TICK_RATE + 0.25));
        if (this.signatures.emit('hole', toWorldInto(this.v, z.x, z.y, 1.0), z.radius, -1, phase)) {
          this.announcedHoles.add(z.id);
        }
      }
      // Update F: Healing Rain keeps raining while its cloud lasts
      if (z.kind === 'heal' && z.card === 'healingRain' && Math.random() < (this.quality === 'low' ? 0.25 : 0.7)) {
        const a = Math.random() * 6.283, r = z.radius * Math.sqrt(Math.random());
        this.add.emit(toWorld(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 3.2), vv(0, -8, 0), 0.4, 0.13, 0.22, '#8fe8ff', 0, 0, FRAME.spark, 1);
      }
      if (z.kind === 'breath') { this.breathFx(z, sim); continue; }
      if (nz >= 60) break;
      const flicker = z.kind === 'burn' ? 0.9 + Math.random() * 0.15 : 1;
      this.zones.setMatrixAt(nz, this.m.compose(toWorldInto(posV, z.x, z.y, 0.03 + nz * 0.002), this.q.identity(), this.s.set(z.radius * flicker, 1, z.radius * flicker)));
      this.zones.setColorAt(nz++, z.kind === 'burn' ? COL.burn : z.kind === 'storm' ? COL.storm : z.kind === 'slime' ? (z.card === 'tarPit' ? COL.tar : COL.slime) : z.kind === 'pull' ? COL.pull : z.kind === 'blackhole' ? COL.hole : z.kind === 'paint' ? COL.paint[colorOf(z.team)] : z.kind === 'warp' ? COL.warp : z.kind === 'heal' ? COL.heal : COL.bomb);
      // the black hole: violet sparks spiral into the centre
      if (z.kind === 'blackhole') for (let k = 0; k < (this.quality === 'high' ? 3 : 1); k++) {
        const a = Math.random() * Math.PI * 2, r = z.radius * (0.6 + Math.random() * 0.4);
        const from = toWorldInto(vv(), z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 0.3 + Math.random() * 0.8);
        const to = toWorldInto(vv(), z.x, z.y, 0.6);
        this.add.emit(from, to.sub(from).multiplyScalar(2.2).add(vv(-Math.sin(a) * 2, 0, Math.cos(a) * 2)), 0.45, 0.35, 0.05, Math.random() < 0.5 ? '#b56cff' : '#5a2cc0', 0, 0);
      }
      // Tempest Dive's lightning storm: bolts strike inside it
      if (z.kind === 'storm' && Math.random() < (this.quality === 'high' ? 0.35 : 0.18)) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * z.radius;
        const gx = z.x + Math.cos(a) * r, gy = z.y + Math.sin(a) * r;
        this.bolt(toWorld(gx, gy, 6), toWorld(gx, gy, 0.1), 0.16, 0.16, 5);
        this.sparks(toWorld(gx, gy, 0.15), 3, '#bff6ff', 3, 0.2, 0.3, 4);
      }
      if (z.kind === 'burn' && Math.random() < (this.quality === 'high' ? 0.9 : 0.4)) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * z.radius;
        this.add.emit(toWorldInto(vv(), z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 0.2), vv(rnd(0.3), 2 + Math.random() * 1.5, rnd(0.3)), 0.6, 0.7, 0.15, Math.random() < 0.5 ? '#ff6a1f' : '#ffc23d', -1, 0);
      }
    }
    this.zones.count = nz; this.zones.instanceMatrix.needsUpdate = true; if (this.zones.instanceColor) this.zones.instanceColor.needsUpdate = true;
    // Bubble Cannon: trapped units shimmer inside a bubble while they're stuck
    for (const [id, left] of this.bubbles) {
      const e = sim.entity(id);
      const rest = left - dt;
      if (!e || !e.alive || rest <= 0) { this.bubbles.delete(id); continue; }
      this.bubbles.set(id, rest);
      if (Math.random() < (this.quality === 'high' ? 0.6 : 0.3)) this.add.emit(toWorldInto(vv(), e.x + rnd(0.5), e.y + rnd(0.5), 0.6 + Math.random() * 0.8), vv(rnd(0.2), 0.6, rnd(0.2)), 0.5, 0.35, 0.5, '#d8f6ff', 0, 0);
    }
    // ice shells on everything frozen (towers too)
    let ni = 0;
    for (const e of sim.entities) {
      if (!e.alive || e.frozen <= 0 || ni >= 80) continue;
      const left = e.frozen / 20; // seconds (20 ticks/s)
      const thaw = Math.min(1, left / 0.4);
      const tower = e.kind === 'tower';
      // sized to the drawn model (troops are drawn DRAW_SCALE x their collision size)
      const w = (tower ? e.radius * 1.4 : e.radius * 1.5 * DRAW_SCALE * troopDraw.scale) * (0.85 + 0.15 * thaw);
      const h = (tower ? e.radius * 3.4 : (e.radius * 2.2 + 0.5) * DRAW_SCALE * troopDraw.scale) * thaw;
      this.q.setFromEuler(tmpEuler.set(0, e.id * 1.7, 0));
      this.ice.setMatrixAt(ni++, this.m.compose(toWorldInto(posV, e.x, e.y, e.flying ? 1.6 : 0), this.q, this.s.set(w, Math.max(0.01, h / 1.6), w)));
      if (thaw < 1 && Math.random() < 0.3) this.sparks(toWorldInto(vv(), e.x, e.y, h * 0.7), 2, '#dff8ff', 2, 0.15, 0.3);
    }
    this.ice.count = ni; this.ice.instanceMatrix.needsUpdate = true;
    // scorch marks fade out by shrinking into the ground
    let nsc = 0;
    for (let i = this.scorchList.length - 1; i >= 0; i--) {
      const sc = this.scorchList[i];
      sc.age += dt;
      if (sc.age > sc.life) { swapRemove(this.scorchList, i); continue; }
      const fade = sc.age > sc.life - 2 ? (sc.life - sc.age) / 2 : 1;
      this.q.setFromEuler(tmpEuler.set(0, sc.rot, 0));
      this.scorch.setMatrixAt(nsc++, this.m.compose(toWorldInto(posV, sc.x, sc.y, 0.02 + i * 0.001), this.q, this.s.set(sc.r * fade, 1, sc.r * fade)));
    }
    this.scorch.count = nsc; this.scorch.instanceMatrix.needsUpdate = true;
    // ice spikes
    let ns = 0;
    for (let i = this.spikeList.length - 1; i >= 0; i--) {
      const sp = this.spikeList[i];
      sp.age += dt;
      if (sp.age > sp.life) { swapRemove(this.spikeList, i); continue; }
      const t = sp.age / sp.life;
      const grow = t < 0.15 ? t / 0.15 : t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
      this.q.setFromEuler(tmpEuler.set(sp.tilt, sp.yaw, sp.tilt * 0.5));
      this.spikes.setMatrixAt(ns, this.m.compose(sp.p, this.q, this.s.set(grow, sp.h * grow, grow)));
      this.spikes.setColorAt(ns++, COL.white);
      if (t > 0.8 && Math.random() < 0.2) this.sparks(vv().copy(sp.p).setY(0.4), 2, '#dff8ff', 2, 0.15, 0.3);
    }
    this.spikes.count = ns; this.spikes.instanceMatrix.needsUpdate = true;
    // damaged towers smoke and spark
    this.towerSmokeTimer += dt;
    if (this.towerSmokeTimer > 0.18) {
      this.towerSmokeTimer = 0;
      for (const t of sim.entities) {
        if (t.kind !== 'tower' || !t.alive || t.hp > t.maxHp * 0.5) continue;
        const p = toWorldInto(posV, t.x + rnd(0.5), t.y + rnd(0.5), t.towerType === 'main' ? 3 : 2.4);
        this.smoke.emit(p, vv(rnd(0.3), 1.2, rnd(0.3)), 1.6, 0.5, 1.4, '#55504c', -0.1, 0.5);
        if (t.hp < t.maxHp * 0.3 && Math.random() < 0.5) this.sparks(p, 3, '#ffd36b', 3, 0.18, 0.35);
      }
    }
    // debris chunks
    let nd = 0;
    const items = this.debris.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const d = items[i];
      d.age += dt;
      if (d.age > d.life) { swapRemove(items, i); continue; }
      d.v.y -= 20 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < d.s * 0.5) { d.p.y = d.s * 0.5; d.v.multiplyScalar(0.45); d.v.y = Math.abs(d.v.y) * 0.4; d.w.multiplyScalar(0.6); }
      d.r.addScaledVector(d.w, dt);
      const sc = d.age > d.life - 0.3 ? (d.life - d.age) / 0.3 : 1;
      this.q.setFromEuler(tmpEuler.set(d.r.x, d.r.y, d.r.z));
      this.debris.mesh.setMatrixAt(nd, this.m.compose(d.p, this.q, this.s.setScalar(d.s * sc)));
      this.debris.mesh.setColorAt(nd++, d.color);
    }
    this.debris.mesh.count = nd; this.debris.mesh.instanceMatrix.needsUpdate = true; if (this.debris.mesh.instanceColor) this.debris.mesh.instanceColor.needsUpdate = true;
    this.add.update(dt, camQ);
    this.smoke.update(dt, camQ);
    // damage numbers (DOM), projected each frame
    for (const num of this.nums) {
      if (!num.active) continue;
      num.age += dt;
      if (num.age > 0.9) { num.active = false; num.el.style.display = 'none'; continue; }
      this.v.copy(num.pos).setY(num.pos.y + num.age * 1.2).project(camera);
      if (this.v.z > 1) { num.el.style.display = 'none'; continue; }
      num.el.style.display = '';
      const pop = num.age < 0.12 ? 0.6 + (num.age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (num.age - 0.12) * 0.5);
      num.el.style.transform = `translate(${((this.v.x + 1) / 2) * width}px, ${((1 - this.v.y) / 2) * height}px) translate(-50%, -50%) scale(${pop})`;
      num.el.style.opacity = String(1 - Math.max(0, num.age - 0.55) / 0.35);
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    for (let i = this.landings.length - 1; i >= 0; i--) {
      const l = this.landings[i];
      l.left -= dt;
      if (l.left > 0) continue;
      swapRemove(this.landings, i);
      const p = toWorld(l.x, l.y, 0.08);
      const big = l.r >= 0.75;
      this.puff(p, this.quality === 'high' ? (big ? 9 : 5) : (big ? 4 : 2), '#d8c8a8', 0.45 + l.r * 0.7, 0.5, 0.7);
      this.burst('ring', toWorld(l.x, l.y, 0.06), '#fff4dc', l.r * 0.6, l.r * 3 + 0.9, 0.4, 0.8);
      if (this.quality === 'high') for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; this.smoke.emit(toWorld(l.x + Math.cos(a) * l.r, l.y + Math.sin(a) * l.r, 0.15), vv(Math.cos(a) * 2.2, 0.4, -Math.sin(a) * 2.2), 0.55, 0.35 + l.r * 0.4, 0.8 + l.r * 0.6, '#e0d2b4', 0, 3); }
      if (big) this.shake = Math.max(this.shake, 0.12 + (l.r - 0.75) * 0.3);
    }
  }

  dispose() {
    this.bigFx.dispose();
    this.evoFlare?.dispose();
    this.frostBloom?.dispose();
    this.signatures.dispose();
    this.upgradeAura.dispose();
    this.announcedHoles.clear();
    this.riftFx?.dispose();
    for (const im of [this.shots, this.rockets, this.beams, this.breathBeams, this.zones, this.spikes, this.ice, this.scorch, this.debris.mesh, this.add.mesh, this.smoke.mesh]) this.scene.remove(im);
    for (const b of this.bursts) this.scene.remove(b.mesh);
    for (const pool of Object.values(this.free)) for (const m of pool) this.scene.remove(m);
    this.numLayer.remove();
  }
}
