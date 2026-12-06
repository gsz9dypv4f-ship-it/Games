import * as THREE from 'three/webgpu';
import { float, instancedBufferAttribute, texture, uv, vec2 } from 'three/tsl';
import {
  billboardSize, flipbookSample, FLIPBOOK_COLUMNS, FLIPBOOK_ROWS, type BattleFlipbook,
} from './battleFlipbookData';

type Tier = 'low' | 'high';
// A single quality-selected decode and a single draw for all six effects. Keep
// at most two immutable GPU textures across matches; do not recreate on rematch.
const cache = new Map<string, Promise<THREE.Texture | null>>();
function load(tier: Tier, worldsplitter: boolean): Promise<THREE.Texture | null> {
  const key = `${worldsplitter ? 'worldsplitter' : 'battle'}-${tier}`;
  const previous = cache.get(key);
  if (previous) return previous;
  const cell = tier === 'high' ? 128 : 64;
  const file = `${import.meta.env.BASE_URL}vfx/${key}.webp`;
  const cols = worldsplitter ? 4 : FLIPBOOK_COLUMNS, rows = worldsplitter ? 3 : FLIPBOOK_ROWS;
  const job = new THREE.TextureLoader().loadAsync(file).then((sheet) => {
    if (worldsplitter ? sheet.image.width % cols !== 0 || sheet.image.width / cols !== sheet.image.height / rows : sheet.image.width !== cell * cols || sheet.image.height !== cell * rows) {
      sheet.dispose();
      return null;
    }
    sheet.colorSpace = THREE.SRGBColorSpace;
    sheet.minFilter = THREE.LinearFilter; // no cross-cell mip sampling
    sheet.magFilter = THREE.LinearFilter;
    sheet.generateMipmaps = false;
    sheet.premultiplyAlpha = false;
    return sheet;
  }).catch(() => null);
  cache.set(key, job);
  void job.then((result) => { if (!result && cache.get(key) === job) cache.delete(key); });
  return job;
}

interface Entry { kind: BattleFlipbook; pos: THREE.Vector3; age: number; css: number }

/** Presentation-only. Call emit at the original event time and fall back if the sheet is not ready. */
export class BattleFlipbooks {
  readonly ready: Promise<void>;
  private readonly cap: number;
  private readonly prefs = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private data: THREE.InstancedBufferAttribute | null = null;
  private entries: Entry[] = [];
  private free: Entry[] = [];
  private disposed = false;
  private playable = false;
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private size = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private center = new THREE.Vector3();
  private sample = { frame: 0, opacity: 0 };

  constructor(private scene: THREE.Scene, quality: Tier, warm?: (mesh: THREE.Object3D) => Promise<void>, private worldsplitter = false) {
    this.cap = worldsplitter ? 6 : quality === 'high' ? 32 : 16;
    const tier = this.prefs?.matches ? 'low' : quality;
    const cols = worldsplitter ? 4 : FLIPBOOK_COLUMNS, rows = worldsplitter ? 3 : FLIPBOOK_ROWS;
    this.ready = load(tier, worldsplitter).then(async (value) => {
      const atlas = value ?? (tier === 'high' && !this.disposed ? await load('low', worldsplitter) : null);
      if (!atlas || this.disposed) return;
      this.data = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 2), 2);
      this.data.setUsage(THREE.DynamicDrawUsage);
      const frameData = vec2(instancedBufferAttribute(this.data, 'vec2') as unknown as ReturnType<typeof vec2>);
      // Recover the integer after varying interpolation, before modulo/division.
      const index = frameData.x.add(0.5).floor();
      const col = index.mod(cols);
      const row = index.div(cols).floor();
      const coords = vec2(uv().x.add(col).div(cols), uv().y.add(float(rows - 1).sub(row)).div(rows));
      const sample = texture(atlas, coords);
      const mat = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, depthTest: !worldsplitter,
        blending: THREE.NormalBlending, toneMapped: false,
      });
      mat.colorNode = sample.rgb;
      mat.opacityNode = sample.a.mul(frameData.y);
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, this.cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = worldsplitter ? 'Riftjaw Worldsplitter' : 'Approved battle flipbooks';
      mesh.count = 0;
      mesh.frustumCulled = false;
      // Above cosmetic particles, below the existing range/telegraph rings.
      // Worldsplitter is mainly negative space. Show its perimeter in front of
      // the impact pile-up; keep its transparent centre open for both teams.
      mesh.renderOrder = worldsplitter ? 18 : 15;
      this.mesh = mesh;
      this.scene.add(mesh);
      if (warm) {
        // Normal fallback remains valid while the first atlas or pipeline warms.
        mesh.setMatrixAt(0, this.m.makeScale(0, 0, 0));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = 1;
        try { await warm(mesh); } catch { /* draw on first use on other backends */ }
        mesh.count = 0;
      }
      this.playable = !this.disposed;
    });
  }

  emit(kind: BattleFlipbook, pos: THREE.Vector3, css: number): boolean {
    if ((kind === 'worldsplitter') !== this.worldsplitter || !this.playable || this.entries.length >= this.cap) return false;
    const e = this.free.pop() ?? { kind, pos: new THREE.Vector3(), age: 0, css };
    e.kind = kind;
    e.pos.copy(pos);
    e.age = 0;
    e.css = css;
    this.entries.push(e);
    return true;
  }

  update(dt: number, camera: THREE.Camera, cssWidth: number, cssHeight: number) {
    if (!this.mesh || !this.data || !this.entries.length) return;
    const reduced = this.prefs?.matches ?? false;
    const viewportScale = THREE.MathUtils.clamp(Math.min(cssWidth / 390, cssHeight / 845), 0.65, 1.30);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    const fa = this.data.array as Float32Array;
    let active = 0;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      e.age += dt * 1000;
      const sample = flipbookSample(e.kind, e.age * (e.kind === 'electricity' ? 2 : 1), reduced, this.sample);
      if (!sample) {
        this.free.push(e);
        this.entries[i] = this.entries[this.entries.length - 1];
        this.entries.pop();
        continue;
      }
      const depth = -this.v.copy(e.pos).applyMatrix4(camera.matrixWorldInverse).z;
      const diameter = billboardSize(e.css * viewportScale * (reduced ? 0.82 : 1), depth, camera.projectionMatrix.elements[5], cssHeight);
      if (diameter <= 0) continue;
      // Keep the camera-facing plane from slicing through the raised terrain.
      // Move and shrink together along the sightline: the screen anchor and
      // CSS size stay exact, while standard scene depth testing stays enabled.
      const near = Math.min(0.10, diameter * 0.49 / depth);
      this.center.copy(e.pos).lerp(this.eye, near);
      this.m.compose(this.center, camera.quaternion, this.size.setScalar(diameter * (1 - near)));
      this.mesh.setMatrixAt(active, this.m);
      fa[active * 2] = sample.frame;
      fa[active * 2 + 1] = sample.opacity;
      active++;
    }
    this.mesh.count = active;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }

  dispose() {
    this.disposed = true;
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh.dispose();
      this.mesh = null;
    }
    this.entries.length = 0;
    this.free.length = 0;
  }
}
