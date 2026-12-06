// Units drawn from a 3D model FILE instead of the code-built kit (e.g. a
// photoreal scan for a GOD card). Set `model: { file }` on the card in
// balance.ts and drop the glTF/GLB into apps/chaos-clash/public/models/.
//  - render: 'realistic' keeps the file's own (PBR) materials: no toon ramp,
//    no outline. 'toon' swaps them for the game's painted toon look.
//  - animations named in the card data (idle / walk / attack) play if the file
//    has them; otherwise the unit gets a gentle procedural bob and lean.
// Only a few of these are ever alive (GOD cards are unique), so each gets its
// own clone; no instancing needed.
import * as THREE from 'three/webgpu';
import { attribute, dot, materialColor, materialEmissive, mix, texture, uniform, uv, vec3 } from 'three/tsl';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CARDS, type CardDef, type CardId, type Entity, type Simulation } from '@games/chaos-core';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { TEAM_COLORS, colorOf, toWorldInto } from './coords';
import { DRAW_SCALE } from './unitSize';

const BASE = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<GLTF>>();
/** load (once) a model file; `file` is relative to the site root (e.g. models/x.glb) or a full/blob URL */
export function loadModel(file: string): Promise<GLTF> {
  let p = cache.get(file);
  if (!p) {
    const url = /^(blob:|data:|https?:)/.test(file) ? file : BASE + file.replace(/^\//, '');
    p = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    cache.set(file, p);
  }
  return p;
}

type Clip = 'idle' | 'walk' | 'attack' | 'deploy' | 'hit' | 'death' | 'ability';
type PresentationModel = NonNullable<CardDef['model']> & { lowFile?: string; animations?: Partial<Record<Clip, string>> };
type PaintedMaterial = THREE.MeshStandardMaterial | THREE.MeshStandardNodeMaterial;
type InstanceMaterial = { material: PaintedMaterial; emissive: THREE.Color; intensity: number; dorsal: boolean; chargeValue?: { value: number } };
interface Live {
  root: THREE.Object3D; mixer: THREE.AnimationMixer | null; actions: Partial<Record<Clip, THREE.AnimationAction>>; current: Clip | '';
  born: number; lastX: number; lastY: number; yaw: number; killed?: number;
  mouth: THREE.Object3D | null; mouthFallback: THREE.Vector3; materials: InstanceMaterial[]; glow: number; flash: boolean;
  dorsal: THREE.Object3D[]; dorsalLight: THREE.InstancedMesh | null;
}

const clips: readonly Clip[] = ['idle', 'walk', 'attack', 'deploy', 'hit', 'death', 'ability'];
const dorsalName = /reactor|dorsal|spine.?glow|charge|emissive/i;
const mouthName = /^(?:socket.?mouth|mouth.?socket|atomic.?mouth|mouth.?emit|fx.?mouth|mouth)$/i;
const WHITE = new THREE.Color('#fff4dc');
const REACTOR = new THREE.Color('#48e4ff');
const DORSAL_STEM = /^dorsal[_-]?(\d+)$/i;
const TINT = /^team[_ -]tint\b/i;
const DORSAL_OFF = new THREE.Color('#083248');

function packedReactorMaterial(source: THREE.MeshStandardMaterial, faction: 0 | 1) {
  const material = new THREE.MeshStandardNodeMaterial();
  material.setDefaultValues(source);
  // Node materials already define these properties. Explicitly preserve the source
  // values rather than leaving the NodeMaterial's default null maps / white albedo.
  material.map = source.map;
  material.color.copy(source.color);
  material.normalMap = source.normalMap;
  material.roughnessMap = source.roughnessMap; material.roughness = source.roughness;
  material.metalnessMap = source.metalnessMap; material.metalness = source.metalness;
  material.emissiveMap = source.emissiveMap;
  material.emissive.copy(source.emissive); material.emissiveIntensity = source.emissiveIntensity;
  material.side = source.side;
  const mask = source.aoMap!;
  material.aoMap = null; // the artist's AO channel is reserved for the explicit team mask
  const base = materialColor.rgb;
  const lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  const paint = texture(mask, uv()).r;
  const graphite = base.mul(1.08).add(vec3(0.035, 0.046, 0.061));
  const factionColor = uniform(TEAM_COLORS[faction]);
  material.colorNode = mix(graphite, factionColor.mul(lum.mul(1.02).add(0.28)), paint);
  const chargeValue = uniform(0);
  const glow = attribute('_mat', 'vec2').x;
  material.emissiveNode = materialEmissive.add(base.mul(glow).mul(chargeValue.mul(1.4).add(0.55)))
    .add(factionColor.mul(paint).mul(0.08));
  return { material, chargeValue };
}

function reactorPacked(mat: THREE.MeshStandardMaterial) {
  return /^(?:reactorRex|reactor.rex) \(astra\)$/i.test(mat.name) && !!mat.aoMap && !!mat.map;
}


export class ModelUnitRenderer {
  private live = new Map<number, Live>();
  private templates = new Map<CardId, { scene: THREE.Object3D; clips: THREE.AnimationClip[]; height: number; scale: number; bottom: number; mouthY: number; mouthZ: number }>();
  private seen = new Set<number>();
  private readonly dorsalGeo = new THREE.IcosahedronGeometry(1, 0);
  private readonly dorsalMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true,
    opacity: 0.53, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly p = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  /** `warm`: compiles a hidden copy's shaders when its model has loaded, so a unit's first
   *  appearance in battle doesn't stall the frame to compile them */
  constructor(private scene: THREE.Scene, sim: Simulation, private warm: ((obj: THREE.Object3D) => Promise<void>) | null = null, private lod: 'low' | 'high' = 'high') {
    // preload every model card in any deck (2 in 1v1, 4 in 2v2)
    for (const p of sim.players) for (const c of p.deck) if (CARDS[c].model) void this.prepare(c);
  }

  /** model height in world units (for health bars / effects) */
  heightOf(card: CardId): number { return this.templates.get(card)?.height ?? 3; }

  private loading = new Set<CardId>();
  private disposed = false;
  private async prepare(card: CardId) {
    if (this.templates.has(card) || this.loading.has(card)) return;
    this.loading.add(card);
    const def = CARDS[card];
    const model = def.model! as PresentationModel;
    try {
      const gltf = await loadModel(this.lod === 'low' && model.lowFile ? model.lowFile : model.file);
      if (this.disposed) return;
      // Loading is cached; do not mutate the source scene/materials also used by card previews.
      const scene = cloneSkinned(gltf.scene);
      if (def.render !== 'realistic') {
        scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshToonMaterial({ color: (m.material as THREE.MeshStandardMaterial).color ?? '#ffffff', map: (m.material as THREE.MeshStandardMaterial).map ?? null }); });
      }
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const box = new THREE.Box3().setFromObject(scene);
      const raw = Math.max(1e-6, box.max.y - box.min.y);
      const scale = modelScale(def, raw);
      this.templates.set(card, {
        scene, clips: gltf.animations, height: raw * scale, scale, bottom: box.min.y,
        mouthY: box.min.y + raw * 0.72, mouthZ: Math.min(box.max.z, raw * 0.78),
      });
      if (this.warm) {
        // a tiny, out-of-sight copy (skinned like the real ones) is compiled now, in the background
        const ghost = cloneSkinned(scene);
        ghost.scale.setScalar(1e-4);
        const temp: PaintedMaterial[] = [];
        ghost.traverse((o) => {
          o.frustumCulled = false;
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && !Array.isArray(mesh.material)) {
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat.isMeshStandardMaterial && reactorPacked(mat)) {
              const packed = packedReactorMaterial(mat, 0).material;
              mesh.material = packed; temp.push(packed);
            }
          }
        });
        this.scene.add(ghost);
        try { await this.warm(ghost); }
        finally { ghost.removeFromParent(); for (const mat of temp) mat.dispose(); }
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
    inner.position.y = -t.bottom * t.scale + (def.model!.yOffset ?? 0);
    inner.rotation.y = def.model!.facing ?? 0;
    root.add(inner);
    this.scene.add(root);
    let mixer: THREE.AnimationMixer | null = null;
    const actions: Partial<Record<Clip, THREE.AnimationAction>> = {};
    let mouth: THREE.Object3D | null = null;
    const materials: InstanceMaterial[] = [];
    const dorsal: Array<{ node: THREE.Object3D; order: number }> = [];
    const seenMaterials = new Map<THREE.MeshStandardMaterial, InstanceMaterial>();
    inner.traverse((o) => {
      if (!mouth && mouthName.test(o.name)) mouth = o;
      const unnamed = DORSAL_STEM.exec(o.name);
      if (unnamed) dorsal.push({ node: o, order: Number(unnamed[1]) });
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const own = (source: THREE.Material) => {
        const mat = source as THREE.MeshStandardMaterial;
        if (!mat.isMeshStandardMaterial) return source;
        const dorsal = dorsalName.test(o.name) || dorsalName.test(mat.name) || !!mat.emissiveMap;
        let entry = seenMaterials.get(mat);
        if (!entry) {
          const packed = reactorPacked(mat) ? packedReactorMaterial(mat, colorOf(e.team)) : null;
          entry = { material: packed?.material ?? mat.clone(), emissive: mat.emissive.clone(), intensity: mat.emissiveIntensity,
            dorsal, chargeValue: packed?.chargeValue };
          if (!packed && (TINT.test(mat.name) || TINT.test(mesh.name))) entry.material.color.lerp(TEAM_COLORS[colorOf(e.team)], 0.86);
          seenMaterials.set(mat, entry);
          materials.push(entry);
        } else if (dorsal) entry.dorsal = true;
        return entry.material;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
    if (t.clips.length) {
      mixer = new THREE.AnimationMixer(inner);
      const names = (def.model! as PresentationModel).animations ?? {};
      for (const k of clips) {
        const clip = t.clips.find((c) => c.name.toLowerCase() === (names[k] ?? k).toLowerCase())
          ?? (k === 'idle' ? t.clips[0] : undefined);
        if (!clip) continue;
        const a = mixer.clipAction(clip);
        if (k !== 'idle' && k !== 'walk') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        actions[k] = a;
      }
    }
    // Fallback computed once in model coordinates, then follows the root transform.
    inner.updateMatrix();
    const mouthFallback = new THREE.Vector3(0, t.mouthY, t.mouthZ).applyMatrix4(inner.matrix);
    const plates = dorsal.sort((a, b) => a.order - b.order).filter((_, i) => this.lod === 'high' || i % 2 === 0).map((v) => v.node);
    const dorsalLight = plates.length ? new THREE.InstancedMesh(this.dorsalGeo, this.dorsalMat, plates.length) : null;
    if (dorsalLight) {
      dorsalLight.name = 'Reactor dorsal charge'; dorsalLight.visible = false; dorsalLight.frustumCulled = false;
      dorsalLight.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(dorsalLight);
    }
    return { root, mixer, actions, current: '', born: time, lastX: e.x, lastY: e.y,
      yaw: Math.atan2(e.dirX, -e.dirY), mouth, mouthFallback, materials, glow: 0, flash: false,
      dorsal: plates, dorsalLight };
  }

  private play(l: Live, name: Clip) {
    if (l.current === name || !l.actions[name]) return;
    const prev = l.current ? l.actions[l.current] : undefined;
    const next = l.actions[name].reset().play();
    if (prev) next.crossFadeFrom(prev, 0.2, false);
    l.current = name;
  }

  /** Mouth in world space after the pose pass. No neighbouring unit can change this actor's materials. */
  mouthOf(id: number, out: THREE.Vector3): boolean {
    const l = this.live.get(id);
    if (!l) return false;
    if (l.mouth) l.mouth.getWorldPosition(out);
    else l.root.localToWorld(out.copy(l.mouthFallback));
    return true;
  }

  /** Keep the original material maps and use only the actor's own clones. */
  private light(l: Live, glow: number, flash: boolean) {
    const level = Math.round(glow * 12) / 12;
    if (level === l.glow && flash === l.flash) return;
    l.glow = level; l.flash = flash;
    for (const v of l.materials) {
      if (v.chargeValue) v.chargeValue.value = level;
      v.material.emissive.copy(v.emissive);
      if (!v.chargeValue && v.dorsal && level > 0) v.material.emissive.lerp(REACTOR, level * 0.38);
      if (flash) v.material.emissive.lerp(WHITE, 0.28);
      v.material.emissiveIntensity = v.intensity + (v.dorsal ? level * 1.65 : 0) + (flash ? 0.26 : 0);
    }
  }

  private dorsal(l: Live, strength: number) {
    const light = l.dorsalLight;
    if (!light) return;
    light.visible = strength > 0.03;
    if (!light.visible) return;
    const calm = !!this.reduced?.matches;
    for (let i = 0; i < l.dorsal.length; i++) {
      const wait = i / Math.max(1, l.dorsal.length - 1);
      const level = calm ? strength * 0.42 : THREE.MathUtils.clamp((strength - wait * 0.82) * 5.5, 0, 1);
      const radius = (this.lod === 'low' ? 0.18 : 0.16) * level;
      l.dorsal[i].getWorldPosition(this.p);
      this.m.makeScale(radius, radius * 1.35, radius); this.m.setPosition(this.p);
      light.setMatrixAt(i, this.m);
      light.setColorAt(i, this.tint.copy(DORSAL_OFF).lerp(REACTOR, level));
    }
    light.instanceMatrix.needsUpdate = true;
    if (light.instanceColor) light.instanceColor.needsUpdate = true;
  }

  private release(l: Live) {
    l.root.removeFromParent();
    l.dorsalLight?.removeFromParent();
    l.dorsalLight?.dispose();
    l.mixer?.stopAllAction();
    for (const v of l.materials) v.material.dispose();
  }

  update(sim: Simulation, alpha: number, time: number, dt: number,
    charge?: (id: number) => { x: number; y: number; strength: number } | undefined) {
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
      const aim = charge?.(e.id);
      const want = aim ? Math.atan2(aim.x - x, -(aim.y - y)) : target && !moving ? Math.atan2(target.x - x, -(target.y - y)) : Math.atan2(e.dirX, -e.dirY);
      let d = want - l.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      l.yaw += d * Math.min(1, dt * 6);
      // drop in from the sky for the first 0.6 s (the GOD slam lands at the end)
      const age = time - l.born;
      const drop = def.rarity === 'god' && age < 0.45 ? 9 * (1 - age / 0.45) ** 2 : 0;
      toWorldInto(l.root.position, x, y, drop);
      l.root.rotation.y = l.yaw;
      if (l.mixer) {
        const pose = aim && l.actions.ability ? 'ability' : l.actions.deploy && age < l.actions.deploy.getClip().duration ? 'deploy'
          : e.lastHit < 3 && l.actions.hit ? 'hit'
          : (aim && aim.strength > 0.75 || (e.cooldown > e.hitTicks - 8 && target)) && l.actions.attack ? 'attack'
          : moving && l.actions.walk ? 'walk' : 'idle';
        this.play(l, pose);
        l.mixer.update(dt);
      } else {
        // no clips: a heavy, slow bob and lean
        l.root.position.y += Math.abs(Math.sin(time * (moving ? 5 : 1.6))) * (moving ? 0.12 : 0.04);
        l.root.rotation.x = moving ? 0.06 : 0;
      }
      this.light(l, (aim?.strength ?? 0) * (this.reduced?.matches ? 0.55 : 1), e.lastHit < 2);
      this.dorsal(l, aim?.strength ?? 0);
    }
    for (const [id, l] of this.live) {
      if (this.seen.has(id)) continue;
      const death = l.actions.death;
      if (death) {
        if (l.killed === undefined) { l.killed = time; this.play(l, 'death'); this.light(l, 0, false); this.dorsal(l, 0); }
        if (time - l.killed < Math.min(2.5, death.getClip().duration)) { l.mixer?.update(dt); continue; }
      }
      this.release(l); this.live.delete(id);
    }
  }

  dispose() {
    this.disposed = true;
    for (const l of this.live.values()) this.release(l);
    this.live.clear();
    this.dorsalGeo.dispose(); this.dorsalMat.dispose();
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
