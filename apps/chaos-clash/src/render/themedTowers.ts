// Arena tower artwork only. The simulation, collision footprint, team/seat mapping,
// damage thresholds, bars, effects, shots and ownership remain with UnitRenderer.
import * as THREE from 'three/webgpu';
import { isAlternatePalette } from '../accessibility';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { arenaKTX2Loader } from './arenaTextureLoader';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ArenaId } from './arenaThemes';
import { TOWER_HEIGHT } from '../models/towers';

type Role = 'king' | 'princess';
type Type = 'main' | 'side';
export type TowerArtTier = 'low' | 'high';
export type TowerArtStage = 'intact' | 'chipped' | 'major' | 'rubble';
const ROLES: Role[] = ['king', 'princess'];
const DAMAGE: TowerArtStage[] = ['chipped', 'major', 'rubble'];
const roleFor = (type: Type): Role => type === 'main' ? 'king' : 'princess';
const base = (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
const contexts = new WeakMap<THREE.Scene, { arena: ArenaId; renderer: THREE.WebGPURenderer }>();

/** Called for both procedural and baked arenas before any early return. */
export function markTowerArena(scene: THREE.Scene, arena: ArenaId, renderer?: THREE.WebGPURenderer) {
  if (renderer) contexts.set(scene, { arena, renderer });
  else contexts.delete(scene);
}
export function towerArtStage(hp: number, maxHp: number): Exclude<TowerArtStage, 'rubble'> {
  const ratio = hp / maxHp;
  return ratio < 0.34 ? 'major' : ratio < 0.67 ? 'chipped' : 'intact';
}
type Template = { scene: THREE.Group; atlases: [THREE.Texture, THREE.Texture] };
type Normalization = { min: number; height: number };
type TowerMaterial = THREE.MeshStandardMaterial;
const stockKey = (role: Role, stage: TowerArtStage) => `${role}/${stage}`;

/** One arena and one LOD per match. Prioritizes intact towers; other states decode
 * after that, and a missing asset never blocks the stock tower or a match. */
/** Several glTF primitives on one node become sibling meshes, one draw call each (two with a
 * shadow pass). Siblings whose materials are identical apart from their names are merged into
 * one mesh, so the look is unchanged. Nodes stay separate, so an aiming head still turns. */
export function mergeSameMaterial(root: THREE.Object3D) {
  const sig = (m: THREE.Material) => {
    const s = m as THREE.MeshPhysicalMaterial;
    return JSON.stringify([m.type, m.side, m.transparent, s.color?.getHex(), s.roughness, s.metalness, s.emissive?.getHex(), s.emissiveIntensity,
      s.specularIntensity, s.specularColor?.getHex(), m.userData.towerPaint, m.userData.towerGlow]);
  };
  const parents = new Set<THREE.Object3D>();
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.parent) parents.add(o.parent); });
  for (const parent of parents) {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const c of parent.children) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material) || c.children.length || AIM_PIVOT.test(m.name) || !m.matrix.equals(IDENTITY)) continue;
      const k = sig(m.material);
      buckets.set(k, [...(buckets.get(k) ?? []), m]);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const merged = mergeGeometries(list.map((m) => m.geometry));
      if (!merged) continue; // different vertex layouts: leave them as they are
      const keep = list[0];
      for (const m of list) m.geometry.dispose();
      keep.geometry = merged;
      for (const m of list.slice(1)) { m.removeFromParent(); if (m.material !== keep.material) (m.material as THREE.Material).dispose(); }
    }
  }
}
const IDENTITY = new THREE.Matrix4();
/** the side tower's aiming head (see ThemedTowerSlot.show) */
const AIM_PIVOT = /(^head(?:$|[_ |])|turretpivot$)/i;

export class ThemedTowerPack {
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly textures = new Map<string, Promise<THREE.Texture | null>>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly ready = new Map<string, Template>();
  private readonly sizes = new Map<Role, Normalization>();
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly rivalPaint = isAlternatePalette() ? 'amber' : 'red';
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedTextures = new Set<THREE.Texture>();
  private disposed = false;
  private readonly root: string;
  private constructor(readonly arena: ArenaId, readonly tier: TowerArtTier, private renderer: THREE.WebGPURenderer) {
    this.root = `${base}themed-towers/${arena}/${tier}/`;
    // Race role loads, not damage variants, so mobile bandwidth is used on the
    // first visible towers instead of rubble. Each role can fail independently.
    for (const role of ROLES) {
      void this.load(role, 'intact').then(async () => {
        if (!this.ready.has(stockKey(role, 'intact'))) return;
        for (const s of DAMAGE) {
          if (this.disposed) return;
          await this.load(role, s);
        }
      });
    }
  }
  static forScene(scene: THREE.Scene, tier?: TowerArtTier): ThemedTowerPack | null {
    if (!tier) return null;
    const context = contexts.get(scene);
    return context ? new ThemedTowerPack(context.arena, tier, context.renderer) : null;
  }
  private texture(role: Role, team: 'blue' | 'red'): Promise<THREE.Texture | null> {
    const atlasRole = this.arena === 'alien' || this.arena === 'junkyard' ? role : 'shared';
    const paint = team === 'red' ? this.rivalPaint : team;
    const name = `${atlasRole}-${paint}.ktx2`;
    let t = this.textures.get(name);
    if (!t) {
      t = (async () => {
        try {
          const loader = arenaKTX2Loader(this.renderer);
          let resolvedName = name;
          const atlas = await loader.loadAsync(this.root + name).catch((err: unknown) => {
            if (paint !== 'amber' || this.disposed) throw err;
            resolvedName = `${atlasRole}-red.ktx2`; // a stale offline cache must not remove towers
            return loader.loadAsync(this.root + resolvedName);
          });
          atlas.name = resolvedName;
          if (this.disposed) { atlas.dispose(); return null; }
          atlas.colorSpace = THREE.SRGBColorSpace;
          atlas.flipY = false; // follows GLTFLoader UV layout and approved PNG rows
          atlas.anisotropy = 2;
          this.ownedTextures.add(atlas);
          return atlas;
        } catch { return null; }
      })();
      this.textures.set(name, t);
    }
    return t;
  }
  private load(role: Role, stage: TowerArtStage): Promise<void> {
    const id = stockKey(role, stage);
    if (this.disposed || this.ready.has(id)) return Promise.resolve();
    let task = this.pending.get(id);
    if (!task) {
      task = (async () => {
        try {
          const [blue, red] = await Promise.all([this.texture(role, 'blue'), this.texture(role, 'red')]);
          if (this.disposed || !blue || !red) return;
          const { scene } = await this.loader.loadAsync(`${this.root}${role}-${stage}.glb`);
          mergeSameMaterial(scene);
          scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (this.disposed) {
              mesh.geometry.dispose();
              for (const material of materials) material.dispose();
            } else {
              this.ownedGeometries.add(mesh.geometry);
              for (const material of materials) this.ownedMaterials.add(material);
            }
          });
          if (this.disposed) return;
          if (stage === 'intact') {
            // The approved damage variants share the intact ground origin. Never
            // renormalize a broken or rubble variant to the intact height.
            const box = new THREE.Box3().setFromObject(scene, true);
            const height = box.max.y - box.min.y;
            if (!Number.isFinite(height) || height < 0.1 || Math.abs(box.min.y) > 0.1) return;
            this.sizes.set(role, { min: box.min.y, height });
          }
          this.ready.set(id, { scene, atlases: [blue, red] });
        } catch { /* Stock remains visible if any asset request or decode fails. */ }
      })();
      this.pending.set(id, task);
    }
    return task;
  }
  get(type: Type, stage: TowerArtStage): { template: Template; fit: Normalization } | null {
    const role = roleFor(type), fit = this.sizes.get(role);
    if (!fit || this.disposed) return null;
    const template = this.ready.get(stockKey(role, stage));
    return template ? { template, fit } : null;
  }
  dispose() {
    this.disposed = true;
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ready.clear();
    this.pending.clear();
    this.textures.clear();
    this.sizes.clear();
    this.ownedGeometries.clear();
    this.ownedMaterials.clear();
    this.ownedTextures.clear();
  }
}

type Built = { node: THREE.Group; pivot: THREE.Object3D | null; origin: THREE.Vector3; materials: Map<TowerMaterial, THREE.Color> };
/** A single tower's small scene node. Only the active state is attached/drawn. */
export class ThemedTowerSlot {
  readonly root = new THREE.Group();
  private readonly variants = new Map<TowerArtStage, Built>();
  private active: Built | null = null;
  private aim = 0;
  private status = '';
  constructor(private pack: ThemedTowerPack, private type: Type, private team: 0 | 1, private shadows: boolean) {
    this.root.name = `Arena tower: ${type}`;
    this.root.visible = false;
  }
  show(stage: TowerArtStage): boolean {
    let v = this.variants.get(stage);
    if (!v) {
      const data = this.pack.get(this.type, stage);
      if (data) {
        const { template, fit } = data;
        const node = template.scene.clone(true);
        const scale = TOWER_HEIGHT[this.type] / fit.height;
        node.scale.multiplyScalar(scale);
        node.position.y -= fit.min * scale;
        const atlas = template.atlases[this.team];
        let pivot: THREE.Object3D | null = null;
        const cloned = new Map<THREE.Material, TowerMaterial>();
        const colors = new Map<TowerMaterial, THREE.Color>();
        const material = (src: THREE.Material) => {
          let m = cloned.get(src);
          if (!m) {
            m = src.clone() as TowerMaterial;
            if (src.userData.towerPaint) m.map = atlas;
            if (src.userData.towerGlow) m.emissiveMap = atlas;
            cloned.set(src, m);
            colors.set(m, m.color.clone());
          }
          return m;
        };
        node.traverse(o => {
          if (this.type === 'side' && AIM_PIVOT.test(o.name) && !pivot) pivot = o;
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = Array.isArray(m.material) ? m.material.map(material) : material(m.material);
          // small glowing lamps and signs add a shadow pass each but no visible shadow
          m.castShadow = this.shadows && !(Array.isArray(m.material) ? m.material : [m.material]).some((x) => x.userData.towerGlow);
          m.receiveShadow = this.shadows;
        });
        const aimPivot = pivot as THREE.Object3D | null;
        v = { node, pivot: aimPivot, origin: aimPivot?.position.clone() ?? new THREE.Vector3(), materials: colors };
        this.variants.set(stage, v);
      }
    }
    if (this.active !== v) {
      this.active?.node.removeFromParent();
      if (v) this.root.add(v.node);
      this.active = v ?? null;
      this.status = '';
    }
    this.root.visible = !!v;
    this.root.userData.artStage = v ? stage : null;
    this.root.userData.artArena = this.pack.arena;
    this.root.userData.artTier = this.pack.tier;
    return !!v;
  }
  stand() { this.root.position.y = 0; this.root.rotation.set(0, 0, 0); this.root.scale.setScalar(1); }
  fall(ease: number, lean: number) {
    this.root.position.y = -ease * 0.95;
    this.root.rotation.set(ease * 0.22, 0, lean * ease * 0.42);
    this.root.scale.set(1, 1 - ease * 0.75, 1);
  }
  pose(target: number | null, dt: number, recoil: number, frozen: boolean, disabledPulse: boolean) {
    if (!this.active) return;
    const pivot = this.active.pivot;
    if (pivot) {
      if (target !== null) {
        const difference = target - this.aim;
        this.aim += Math.atan2(Math.sin(difference), Math.cos(difference)) * Math.min(1, 8 * dt);
      }
      pivot.rotation.y = this.aim;
      pivot.position.set(this.active.origin.x - Math.sin(this.aim) * recoil, this.active.origin.y,
        this.active.origin.z - Math.cos(this.aim) * recoil);
    }
    const kind = disabledPulse ? 'disabled' : frozen ? 'frozen' : 'normal';
    if (kind !== this.status) {
      this.status = kind;
      for (const [m, color] of this.active.materials) {
        m.color.copy(color);
        if (disabledPulse) m.color.multiplyScalar(0.63);
        else if (frozen) m.color.setRGB(color.r * 0.65, color.g * 0.92, color.b * 1.15);
      }
    }
  }
  dispose() {
    this.root.removeFromParent();
    for (const variant of this.variants.values()) for (const material of variant.materials.keys()) material.dispose();
    this.variants.clear();
    this.active = null;
  }
}
