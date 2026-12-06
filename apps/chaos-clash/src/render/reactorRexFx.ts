import * as THREE from 'three/webgpu';
import type { SimEvent } from '@games/chaos-core';
import { toWorldInto } from './coords';
import type { ModelUnitRenderer } from './modelUnits';

type Breath = { type: 'atomicBreath'; phase: 'windup' | 'fire' | 'end'; id: number; team: 0 | 1;
  x1: number; y1: number; x2: number; y2: number; target: number | null; ticksLeft: number };
type Lane = { id: number; x: number; y: number; fromX: number; fromY: number; strength: number;
  phase: Breath['phase']; age: number; fade: number; track: boolean; scorchIn: number;
  group: THREE.Group; aura: THREE.Mesh; core: THREE.Mesh; glint: THREE.Mesh; impact: THREE.Mesh; aim: THREE.Mesh;
  a: THREE.Vector3; b: THREE.Vector3; end: THREE.Vector3 };
type Mark = { mesh: THREE.Mesh; age: number };
const up = new THREE.Vector3(0, 1, 0);
const CAP = 4, SCORCH_CAP = 8;
const OFF = -1;

/** Presentation only: the simulation owns endpoints and timing. Four reusable beam
 * lanes, a small ground-effect pool, no lights, no per-tick meshes or allocations. */
export class ReactorRexFx {
  private readonly root = new THREE.Group();
  private readonly tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  private readonly flare = new THREE.IcosahedronGeometry(1, 0);
  private readonly ring = new THREE.RingGeometry(0.73, 1, 20);
  private readonly scorch = new THREE.CircleGeometry(1, 16);
  private readonly axis = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  private readonly lanes: Lane[] = [];
  private readonly marks: Mark[] = [];
  private readonly reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private cursor = 0;

  constructor(scene: THREE.Scene, private low: boolean) {
    this.root.name = 'Reactor Rex FX';
    scene.add(this.root);
    for (let i = 0; i < CAP; i++) {
      const group = new THREE.Group();
      const aura = this.mesh(this.tube, '#20d9ff', 0.31, true);
      const core = this.mesh(this.tube, '#f3fbdd', 0.94, true);
      const glint = this.mesh(this.flare, '#a3faff', 0.77, true);
      const impact = this.mesh(this.flare, '#70e7ff', 0.55, true);
      const aim = this.mesh(this.ring, '#7befff', 0.8, true);
      aim.rotation.x = -Math.PI / 2;
      group.add(aura, core, glint, impact, aim); group.visible = false; this.root.add(group);
      this.lanes.push({ id: OFF, x: 0, y: 0, fromX: 0, fromY: 0, strength: 0,
        phase: 'end', age: 0, fade: 0, track: false, scorchIn: 0, group, aura, core, glint, impact, aim,
        a: new THREE.Vector3(), b: new THREE.Vector3(), end: new THREE.Vector3() });
    }
    for (let i = 0; i < SCORCH_CAP; i++) {
      const mesh = this.mesh(this.scorch, '#603319', 0, false);
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; this.root.add(mesh);
      this.marks.push({ mesh, age: 99 });
    }
  }

  private mesh(geo: THREE.BufferGeometry, color: string, opacity: number, add: boolean) {
    const material = new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: !add, polygonOffsetFactor: -1 });
    const m = new THREE.Mesh(geo, material); m.frustumCulled = false;
    return m;
  }

  private opacity(mesh: THREE.Mesh, opacity: number) { (mesh.material as THREE.MeshBasicMaterial).opacity = opacity; }

  /** Reuse the lane object as the renderer's directional/charge state. */
  readonly charge = (id: number): Lane | undefined => {
    for (const lane of this.lanes) if (lane.id === id && lane.phase !== 'end') return lane;
    return undefined;
  };

  onEvents(events: SimEvent[]) {
    for (const base of events) {
      // Open union at this boundary also makes the renderer work in a renderer-only build.
      const ev = base as SimEvent | Breath;
      if (ev.type !== 'atomicBreath') continue;
      let lane: Lane | undefined;
      let free: Lane | undefined;
      for (const l of this.lanes) {
        if (l.id === ev.id) { lane = l; break; }
        if (l.id === OFF && !free) free = l;
      }
      if (ev.phase === 'end') {
        if (lane) { lane.phase = 'end'; lane.fade = lane.track ? 0.14 : 0; }
        continue;
      }
      lane ??= free ?? this.lanes.find((l) => l.phase === 'end');
      if (!lane) continue;
      if (lane.id !== ev.id || lane.phase === 'end') {
        lane.age = 0; lane.scorchIn = 0; lane.strength = 0; lane.track = false; lane.id = ev.id;
      }
      lane.phase = ev.phase;
      lane.x = ev.x2; lane.y = ev.y2; lane.fromX = ev.x1; lane.fromY = ev.y1;
      if (lane.phase === 'fire') { lane.strength = 1; lane.track = true; }
    }
  }

  update(dt: number, models: ModelUnitRenderer) {
    const calm = !!this.reduced?.matches;
    for (const lane of this.lanes) {
      if (lane.id === OFF) continue;
      lane.age += dt;
      if (lane.phase === 'end') {
        lane.fade = Math.max(0, lane.fade - dt);
        if (!lane.fade) { lane.id = OFF; lane.group.visible = false; continue; }
      }
      if (lane.phase === 'windup') lane.strength = Math.min(0.94, lane.age / 0.75);
      const hasMouth = models.mouthOf(lane.id, lane.a);
      if (!hasMouth) {
        toWorldInto(lane.a, lane.fromX, lane.fromY, 3.1);
        toWorldInto(this.delta, lane.x, lane.y, lane.a.y);
        this.delta.sub(lane.a).normalize();
        lane.a.addScaledVector(this.delta, 0.8);
      }
      toWorldInto(lane.end, lane.x, lane.y, this.low ? 0.44 : 0.58);
      const firing = lane.phase !== 'windup';
      if (!lane.group.visible) lane.b.copy(lane.end);
      lane.b.lerp(lane.end, Math.min(1, dt * 34));
      lane.group.visible = true;
      lane.aura.visible = firing;
      lane.core.visible = firing;
      lane.impact.visible = firing && !calm;
      lane.glint.position.copy(lane.a);
      lane.glint.scale.setScalar(firing ? calm ? 0.44 : 0.54 : 0.11 + lane.strength * 0.4);
      this.opacity(lane.glint, firing ? 0.68 : 0.31 + lane.strength * 0.43);
      lane.aim.visible = !firing && !calm;
      if (!firing) {
        this.delta.copy(lane.b).sub(lane.a).multiplyScalar(0.8).add(lane.a);
        lane.aim.position.copy(this.delta); lane.aim.position.y = 0.105;
        lane.aim.scale.setScalar(0.6 + lane.strength * 0.5);
        continue;
      }
      const alpha = lane.phase === 'end' ? lane.fade / 0.14 : 1;
      const flicker = calm ? 1 : 0.92 + 0.08 * Math.sin(lane.age * 31);
      this.axis.copy(lane.b).sub(lane.a);
      const length = Math.max(0.001, this.axis.length());
      this.axis.divideScalar(length);
      lane.aura.quaternion.setFromUnitVectors(up, this.axis);
      lane.core.quaternion.copy(lane.aura.quaternion);
      lane.aura.position.copy(lane.a).lerp(lane.b, 0.5);
      lane.core.position.copy(lane.aura.position);
      // Keep the solid core narrow enough to read the damaging line. A wider
      // translucent shell gives the charge its weight at the battle camera.
      const width = (this.low ? 0.63 : 0.69) * flicker;
      lane.aura.scale.set(width, length, width); lane.core.scale.set(width * 0.48, length, width * 0.48);
      lane.impact.position.copy(lane.b);
      lane.impact.scale.setScalar(width * 1.45);
      this.opacity(lane.impact, alpha * 0.57);
      this.opacity(lane.aura, alpha * (calm ? 0.23 : 0.53)); this.opacity(lane.core, alpha * 0.94);
      lane.scorchIn -= dt;
      if (lane.phase === 'fire' && lane.scorchIn <= 0) {
        lane.scorchIn = this.low || calm ? 0.26 : 0.16;
        this.mark(lane.a, lane.b, 0.42); this.mark(lane.a, lane.b, 0.85);
      }
    }
    for (const mark of this.marks) {
      if (!mark.mesh.visible) continue;
      mark.age += dt;
      if (mark.age >= 1.25) { mark.mesh.visible = false; continue; }
      this.opacity(mark.mesh, 0.39 * (1 - mark.age / 1.25));
    }
  }

  private mark(a: THREE.Vector3, b: THREE.Vector3, t: number) {
    const mark = this.marks[this.cursor++ % this.marks.length];
    mark.age = 0;
    mark.mesh.position.copy(a).lerp(b, t);
    mark.mesh.position.y = 0.072;
    mark.mesh.scale.set(t > 0.5 ? 0.62 : 0.46, 0.39, 1);
    mark.mesh.visible = true;
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) (mesh.material as THREE.Material).dispose(); });
    for (const g of [this.tube, this.flare, this.ring, this.scorch]) g.dispose();
  }
}
