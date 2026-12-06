import * as THREE from 'three/webgpu';
import { float, instancedBufferAttribute, length, mix, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import type { Simulation } from '@games/chaos-core';
import { billboardSize } from './battleFlipbookData';
import { toWorldInto } from './coords';
import {
  MYTHIC_CELL, MYTHIC_COLUMNS, MYTHIC_ROWS, MYTHIC_SIGNATURES,
  mythicSignatureFrame, mythicSignatureSize, type MythicSignature,
} from './mythicSignatureData';

let atlas: Promise<THREE.Texture | null> | undefined;
function load() {
  if (atlas) return atlas;
  const path = `${import.meta.env.BASE_URL}vfx/mythic-signatures.webp`;
  const next = new THREE.TextureLoader().loadAsync(path).then(t => {
    if (t.image.width !== MYTHIC_CELL * MYTHIC_COLUMNS || t.image.height !== MYTHIC_CELL * MYTHIC_ROWS) {
      t.dispose(); return null;
    }
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  }).catch(() => null);
  atlas = next;
  void next.then(t => { if (!t && atlas === next) atlas = undefined; });
  return next;
}

type Effect = { kind: MythicSignature; at: THREE.Vector3; age: number; seconds: number; css: number; actor: number };
/** Presentation-only signature layer. Existing ground telegraphs and damage remain authoritative. */
export class MythicSignatures {
  private mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private samples: THREE.InstancedBufferAttribute | null = null;
  private items: Effect[] = [];
  private free: Effect[] = [];
  private closed = false;
  private usable = false;
  private readonly prefs = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private readonly matrix = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly camSpace = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private pending: Promise<void> | null = null;

  constructor(private scene: THREE.Scene, private capacity = 12, private warm?: (obj: THREE.Object3D) => Promise<void>) {}

  get ready(): Promise<void> { return this.prepare(); }

  prepare(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.pending) return this.pending;
    const warm = this.warm;
    this.pending = load().then(async t => {
      if (!t || this.closed) return;
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      const entry = vec3(instancedBufferAttribute(attr, 'vec3') as unknown as ReturnType<typeof vec3>);
      const index = entry.x.add(0.5).floor();
      const col = index.mod(MYTHIC_COLUMNS), row = index.div(MYTHIC_COLUMNS).floor();
      const uvSample = vec2(uv().x.add(col).div(MYTHIC_COLUMNS), uv().y.add(float(MYTHIC_ROWS - 1).sub(row)).div(MYTHIC_ROWS));
      const stamp = texture(t, uvSample);
      // Painted air layer must stay visible above tall actors. The separate
      // ground cue still depth-tests; the DOM health/controls remain above both.
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      mat.colorNode = stamp.rgb;
      // Keep bold wings/bolts at the outer silhouette, but make the overlap
      // over the caster/target readable at peak without shrinking the effect.
      const bodyDistance = length(uv().sub(vec2(0.5, 0.54)));
      const visibility = mix(float(1).sub(entry.z), float(1), smoothstep(0.14, 0.40, bodyDistance));
      mat.opacityNode = stamp.a.mul(entry.y).mul(visibility);
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, this.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = 'Mythic signature flipbooks';
      mesh.renderOrder = 16; mesh.frustumCulled = false; mesh.count = 0;
      this.mesh = mesh; this.samples = attr; this.scene.add(mesh);
      if (warm) {
        mesh.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = 1;
        try { await warm(mesh); } catch { /* first visible frame can still compile */ }
        mesh.count = 0;
      }
      this.usable = !this.closed;
    });
    return this.pending;
  }

  emit(kind: MythicSignature, at: THREE.Vector3, radius: number, actor = -1, elapsed = 0) {
    if (!this.pending) void this.prepare();
    if (!this.usable || this.items.length >= this.capacity) return false;
    const e = this.free.pop() ?? { kind, at: new THREE.Vector3(), age: 0, seconds: 0, css: 0, actor };
    e.kind = kind; e.at.copy(at); e.age = Math.max(0, elapsed);
    e.seconds = MYTHIC_SIGNATURES[kind].seconds; e.css = mythicSignatureSize(kind, radius); e.actor = actor;
    if (e.age >= e.seconds) { this.free.push(e); return false; }
    this.items.push(e);
    return true;
  }

  update(dt: number, sim: Simulation, alpha: number, camera: THREE.Camera, width: number, height: number) {
    if (!this.mesh || !this.samples || !this.usable) return;
    if (!this.items.length && this.mesh.count === 0) return;
    const reduce = !!this.prefs?.matches;
    const screen = THREE.MathUtils.clamp(Math.min(width / 390, height / 845), 0.65, 1.30);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    let i = 0;
    for (let n = this.items.length - 1; n >= 0; n--) {
      const e = this.items[n];
      e.age += Math.max(0, dt);
      if (e.actor >= 0) {
        const unit = sim.entity(e.actor);
        if (unit?.alive) toWorldInto(e.at, unit.px + (unit.x - unit.px) * alpha, unit.py + (unit.y - unit.py) * alpha, 2.0);
        else e.age = e.seconds;
      }
      const progress = e.age / e.seconds;
      if (progress >= 1) {
        this.free.push(e);
        this.items[n] = this.items[this.items.length - 1];
        this.items.pop();
        continue;
      }
      const depth = -this.camSpace.copy(e.at).applyMatrix4(camera.matrixWorldInverse).z;
      const diameter = billboardSize(e.css * screen * (reduce ? 0.87 : 1), depth, camera.projectionMatrix.elements[5], height);
      if (diameter <= 0) continue;
      // Place the temporary air overlay ahead of the clip plane while
      // preserving the exact authored screen footprint.
      const bias = Math.min(0.25, diameter * 1.16 / depth);
      this.aim.copy(e.at).lerp(this.eye, bias);
      this.matrix.compose(this.aim, camera.quaternion, this.scale.setScalar(diameter * (1 - bias)));
      this.mesh.setMatrixAt(i, this.matrix);
      const opacity = reduce ? 0.64 * Math.min(1, (1 - progress) * 4)
        : Math.min(e.kind === 'hole' ? 0.76 : e.kind === 'ink' ? 0.89 : e.kind === 'rebirth' ? 0.91 : 0.97, (1 - progress) * 6);
      this.samples.setXYZ(i++, mythicSignatureFrame(e.kind, progress, reduce), opacity, MYTHIC_SIGNATURES[e.kind].aperture);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true; this.samples.needsUpdate = true;
  }

  dispose() {
    this.closed = true; this.usable = false;
    if (this.mesh) {
      this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose();
      this.mesh = null;
    }
    this.samples = null;this.items.length = 0;this.free.length = 0;
  }
}
