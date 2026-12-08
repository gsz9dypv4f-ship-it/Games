// Units drawn from a 3D model FILE instead of the code-built kit (e.g. a
// photoreal scan for a GOD card). Set `model: { file }` on the card in
// balance.ts and drop the glTF/GLB into apps/chaos-clash/public/models/.
//  - render: 'realistic' keeps the file's own (PBR) materials: no toon ramp,
//    no outline. 'toon' swaps them for the game's painted toon look.
//  - animations named in the card data (idle / walk / attack) play if the file
//    has them; otherwise the unit gets a gentle procedural bob and lean.
// Only a few of these are ever alive (GOD cards are unique), so each gets its
// own clone; no instancing needed.
import { makeGLTFLoader } from './gltf';
import * as THREE from 'three/webgpu';
import { CARDS, type CardDef, type CardId, type Entity, type Simulation } from '@games/chaos-core';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { toWorld } from './coords';
import { DRAW_SCALE } from './unitSize';

const BASE = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<GLTF>>();
/** load (once) a model file; `file` is relative to the site root (e.g. models/x.glb) or a full/blob URL */
export function loadModel(file: string): Promise<GLTF> {
  let p = cache.get(file);
  if (!p) {
    const url = /^(blob:|data:|https?:)/.test(file) ? file : BASE + file.replace(/^\//, '');
    p = makeGLTFLoader().loadAsync(url);
    cache.set(file, p);
  }
  return p;
}

interface Live { root: THREE.Object3D; mixer: THREE.AnimationMixer | null; actions: Record<string, THREE.AnimationAction>; current: string; born: number; lastX: number; lastY: number; yaw: number }

export class ModelUnitRenderer {
  private live = new Map<number, Live>();
  private templates = new Map<CardId, { scene: THREE.Object3D; clips: THREE.AnimationClip[]; height: number; scale: number }>();
  private seen = new Set<number>();

  /** `warm`: compiles a hidden copy's shaders when its model has loaded, so a unit's first
   *  appearance in battle doesn't stall the frame to compile them */
  constructor(private scene: THREE.Scene, sim: Simulation, private warm: ((obj: THREE.Object3D) => Promise<void>) | null = null) {
    // preload every model card in any deck (2 in 1v1, 4 in 2v2)
    for (const p of sim.players) for (const c of p.deck) if (CARDS[c].model) void this.prepare(c);
  }

  /** model height in world units (for health bars / effects) */
  heightOf(card: CardId): number { return this.templates.get(card)?.height ?? 3; }

  private loading = new Set<CardId>();
  private async prepare(card: CardId) {
    if (this.templates.has(card) || this.loading.has(card)) return;
    this.loading.add(card);
    const def = CARDS[card];
    try {
      const gltf = await loadModel(def.model!.file);
      const scene = gltf.scene;
      if (def.render !== 'realistic') {
        scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshToonMaterial({ color: (m.material as THREE.MeshStandardMaterial).color ?? '#ffffff', map: (m.material as THREE.MeshStandardMaterial).map ?? null }); });
      }
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const box = new THREE.Box3().setFromObject(scene);
      const raw = Math.max(1e-6, box.max.y - box.min.y);
      const scale = modelScale(def, raw);
      this.templates.set(card, { scene, clips: gltf.animations, height: raw * scale, scale });
      if (this.warm) {
        // a tiny, out-of-sight copy (skinned like the real ones) is compiled now, in the background
        const ghost = cloneSkinned(scene);
        ghost.scale.setScalar(1e-4);
        ghost.traverse((o) => { o.frustumCulled = false; });
        this.scene.add(ghost);
        try { await this.warm(ghost); } finally { ghost.removeFromParent(); }
      }
    } catch (err) {
      console.warn(`model for ${card} failed to load`, err);
    }
  }

  private spawn(e: Entity, def: CardDef, time: number): Live | null {
    const t = this.templates.get(e.card!);
    if (!t) return null;
    const root = new THREE.Group();
    const inner = cloneSkinned(t.scene);
    inner.scale.setScalar(t.scale);
    inner.position.y = def.model!.yOffset ?? 0;
    inner.rotation.y = def.model!.facing ?? 0;
    root.add(inner);
    this.scene.add(root);
    let mixer: THREE.AnimationMixer | null = null;
    const actions: Record<string, THREE.AnimationAction> = {};
    if (t.clips.length) {
      mixer = new THREE.AnimationMixer(inner);
      const names = def.model!.animations ?? {};
      for (const k of ['idle', 'walk', 'attack'] as const) {
        const clip = t.clips.find((c) => c.name === names[k]) ?? (k === 'idle' ? t.clips[0] : undefined);
        if (clip) actions[k] = mixer.clipAction(clip);
      }
    }
    return { root, mixer, actions, current: '', born: time, lastX: e.x, lastY: e.y, yaw: Math.atan2(e.dirX, -e.dirY) };
  }

  private play(l: Live, name: string) {
    if (l.current === name || !l.actions[name]) return;
    const prev = l.actions[l.current];
    const next = l.actions[name].reset().play();
    if (prev) next.crossFadeFrom(prev, 0.2, false);
    l.current = name;
  }

  update(sim: Simulation, alpha: number, time: number, dt: number) {
    this.seen.clear();
    for (const e of sim.entities) {
      if (!e.alive || !e.card || e.kind === 'tower') continue;
      const def = CARDS[e.card];
      if (!def.model) continue;
      this.seen.add(e.id);
      let l = this.live.get(e.id);
      if (!l) {
        if (!this.templates.has(e.card)) { void this.prepare(e.card); continue; } // loads on first sight
        l = this.spawn(e, def, time) ?? undefined;
        if (!l) continue;
        this.live.set(e.id, l);
      }
      const x = e.px + (e.x - e.px) * alpha, y = e.py + (e.y - e.py) * alpha;
      const moved = Math.hypot(x - l.lastX, y - l.lastY);
      l.lastX = x; l.lastY = y;
      const moving = dt > 0 && moved / dt > 0.15;
      const target = e.targetId >= 0 ? sim.entity(e.targetId) : undefined;
      const want = target && !moving ? Math.atan2(target.x - x, -(target.y - y)) : Math.atan2(e.dirX, -e.dirY);
      let d = want - l.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      l.yaw += d * Math.min(1, dt * 6);
      // drop in from the sky for the first 0.6 s (the GOD slam lands at the end)
      const age = time - l.born;
      const drop = age < 0.45 ? 9 * (1 - age / 0.45) ** 2 : 0;
      l.root.position.copy(toWorld(x, y, drop));
      l.root.rotation.y = l.yaw;
      if (l.mixer) {
        this.play(l, e.cooldown > e.hitTicks - 8 && target ? 'attack' : moving ? 'walk' : 'idle');
        l.mixer.update(dt);
      } else {
        // no clips: a heavy, slow bob and lean
        l.root.position.y += Math.abs(Math.sin(time * (moving ? 5 : 1.6))) * (moving ? 0.12 : 0.04);
        l.root.rotation.x = moving ? 0.06 : 0;
      }
      const flash = e.lastHit < 2;
      if (flash !== !!l.root.userData.flash) {
        l.root.userData.flash = flash;
        l.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && 'emissive' in m) { m.emissive?.setScalar(flash ? 0.6 : 0); } });
      }
    }
    for (const [id, l] of this.live) if (!this.seen.has(id)) { this.scene.remove(l.root); this.live.delete(id); }
  }

  dispose() {
    for (const l of this.live.values()) this.scene.remove(l.root);
    this.live.clear();
  }
}

/** World height a GOD unit stands at when its card doesn't say (the Mech Titan is about 4.6, so 6.5 towers over it). */
export const GOD_HEIGHT = 6.5;

/** How much to scale a model file: `height` (world units, any file units) wins, then `scale`;
 *  GOD cards with neither are sized to GOD_HEIGHT so they always tower over the field. */
export function modelScale(def: CardDef, rawHeight: number): number {
  const m = def.model!;
  // (drawn DRAW_SCALE bigger, like every other unit)
  if (m.height) return (m.height / rawHeight) * DRAW_SCALE;
  if (m.scale) return m.scale * DRAW_SCALE;
  return (def.rarity === 'god' ? GOD_HEIGHT / rawHeight : 1) * DRAW_SCALE;
}
