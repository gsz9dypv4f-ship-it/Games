// Visual effects driven by simulation events. Everything is pooled: meshes
// and DOM nodes are created once and reused, so nothing is allocated per hit.
import * as THREE from 'three/webgpu';
import type { SimEvent, Simulation } from '@games/chaos-core';
import { NEON, TEAM_COLORS, toWorld } from './world';

interface Burst { mesh: THREE.Mesh; age: number; life: number; from: number; to: number; kind: 'ring' | 'dome' | 'flash' | 'orb'; y0?: number; y1?: number }
interface Beam { age: number; a: THREE.Vector3; b: THREE.Vector3; color: THREE.Color }
interface Debris { p: THREE.Vector3; v: THREE.Vector3; age: number; spin: number; color: THREE.Color }
interface Num { el: HTMLDivElement; pos: THREE.Vector3; age: number; active: boolean }

export class FxRenderer {
  private bursts: Burst[] = [];
  private free: Record<Burst['kind'], THREE.Mesh[]> = { ring: [], dome: [], flash: [], orb: [] };
  private shots: THREE.InstancedMesh;
  private beamMesh: THREE.InstancedMesh;
  private beams: Beam[] = [];
  private debrisMesh: THREE.InstancedMesh;
  private debris: Debris[] = [];
  private zoneMesh: THREE.InstancedMesh;
  private nums: Num[] = [];
  private numLayer: HTMLDivElement;
  shake = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private v = new THREE.Vector3();

  constructor(private scene: THREE.Scene, uiRoot: HTMLElement) {
    this.shots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 160);
    this.beamMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 40);
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), 160);
    this.zoneMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 60);
    for (const im of [this.shots, this.beamMesh, this.debrisMesh, this.zoneMesh]) {
      im.count = 0; im.frustumCulled = false; im.setColorAt(0, new THREE.Color()); scene.add(im);
    }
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

  private take(kind: Burst['kind']): THREE.Mesh {
    const pool = this.free[kind];
    if (pool.length) return pool.pop()!;
    let geo: THREE.BufferGeometry;
    if (kind === 'ring') geo = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2);
    else if (kind === 'dome') geo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    else if (kind === 'orb') geo = new THREE.SphereGeometry(0.45, 16, 12);
    else geo = new THREE.SphereGeometry(1, 16, 12);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.scene.add(mesh);
    return mesh;
  }

  private burst(kind: Burst['kind'], pos: THREE.Vector3, color: string | THREE.Color, from: number, to: number, life: number, extra: Partial<Burst> = {}) {
    const mesh = this.take(kind);
    mesh.visible = true;
    mesh.position.copy(pos);
    (mesh.material as THREE.MeshBasicMaterial).color.set(color);
    this.bursts.push({ mesh, age: 0, life, from, to, kind, ...extra });
  }

  private number(pos: THREE.Vector3, text: string, cls: string) {
    const n = this.nums.find((x) => !x.active) ?? this.nums.reduce((a, b) => (a.age > b.age ? a : b));
    n.active = true; n.age = 0; n.pos.copy(pos);
    n.el.textContent = text;
    n.el.className = `cc-num ${cls}`;
    n.el.style.display = '';
  }

  /** React to one tick's simulation events. */
  onEvents(events: SimEvent[], sim: Simulation, myTeam: number) {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit': {
          const e = sim.entity(ev.id) ?? sim.entities.find((x) => x.id === ev.id);
          const h = e?.kind === 'tower' ? 4.2 : e?.flying ? 2.6 : 1.8;
          if (ev.amount >= 1) this.number(toWorld(ev.x + (Math.random() - 0.5) * 0.6, ev.y, h), String(ev.amount), ev.team === myTeam ? 'mine' : 'theirs');
          break;
        }
        case 'beam': {
          this.beams.push({ age: 0, a: toWorld(ev.x1, ev.y1, 1.2), b: toWorld(ev.x2, ev.y2, 1.0), color: new THREE.Color(NEON.cyan) });
          break;
        }
        case 'spawn':
          this.burst('ring', toWorld(ev.x, ev.y, 0.05), TEAM_COLORS[ev.team], 0.3, 1.4, 0.45);
          break;
        case 'death':
          if (ev.kind !== 'tower') this.burst('flash', toWorld(ev.x, ev.y, 0.8), TEAM_COLORS[ev.team], 0.2, 0.9, 0.3);
          break;
        case 'spell':
          if (ev.card === 'plasmaBomb' && ev.phase === 'cast') {
            this.burst('orb', toWorld(ev.x, ev.y, 14), NEON.amber, 1, 1, 0.7, { y0: 14, y1: 0.4 });
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), NEON.amber, ev.radius, ev.radius, 0.7);
          } else if (ev.card === 'plasmaBomb' && ev.phase === 'impact') {
            this.burst('flash', toWorld(ev.x, ev.y, 0.5), '#ffd27a', 0.4, ev.radius, 0.35);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), NEON.amber, 0.5, ev.radius * 1.15, 0.5);
            this.shake = Math.max(this.shake, 0.25);
          } else if (ev.card === 'portal') {
            this.burst('ring', toWorld(ev.x, ev.y, 0.08), NEON.magenta, 0.2, 1.6, 0.6);
          }
          break;
        case 'freeze':
          this.burst('dome', toWorld(ev.x, ev.y, 0), '#9be8ff', ev.radius * 0.3, ev.radius, 0.6);
          break;
        case 'teleport':
          this.burst('ring', toWorld(ev.fromX, ev.fromY, 0.08), NEON.magenta, 1.2, 0.1, 0.5);
          this.burst('ring', toWorld(ev.x, ev.y, 0.08), NEON.magenta, 0.1, 1.6, 0.6);
          this.burst('flash', toWorld(ev.x, ev.y, 1), NEON.magenta, 0.2, 1.0, 0.35);
          break;
        case 'stomp':
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffe7a0', 0.5, 3.2, 0.45);
          this.shake = Math.max(this.shake, 0.35);
          break;
        case 'hack':
          this.burst('ring', toWorld(sim.entity(ev.id)?.x ?? 0, sim.entity(ev.id)?.y ?? 0, 0.1), NEON.lime, 1.6, 0.2, 0.6);
          break;
        case 'towerDestroyed': {
          const p = toWorld(ev.x, ev.y, 1.5);
          this.burst('flash', p, '#ffffff', 0.5, 4, 0.5);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), TEAM_COLORS[ev.team], 1, 6, 0.8);
          for (let i = 0; i < 28; i++) {
            this.debris.push({
              p: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 2, (Math.random() - 0.5) * 1.5)),
              v: new THREE.Vector3((Math.random() - 0.5) * 9, 6 + Math.random() * 8, (Math.random() - 0.5) * 9),
              age: 0, spin: Math.random() * 10, color: Math.random() < 0.5 ? TEAM_COLORS[ev.team].clone() : new THREE.Color('#3a3850'),
            });
          }
          if (this.debris.length > 160) this.debris.splice(0, this.debris.length - 160);
          this.shake = Math.max(this.shake, ev.towerType === 'main' ? 0.9 : 0.55);
          break;
        }
      }
    }
  }

  dispose() {
    for (const im of [this.shots, this.beamMesh, this.debrisMesh, this.zoneMesh]) { this.scene.remove(im); im.geometry.dispose(); }
    for (const b of this.bursts) this.scene.remove(b.mesh);
    for (const pool of Object.values(this.free)) for (const m of pool) this.scene.remove(m);
    this.numLayer.remove();
  }

  update(dt: number, sim: Simulation, alpha: number, camera: THREE.Camera, width: number, height: number) {
    // spell bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      const s = b.from + (b.to - b.from) * (1 - (1 - t) * (1 - t));
      b.mesh.scale.set(s, b.kind === 'ring' ? 1 : s, s);
      if (b.kind === 'orb' && b.y0 !== undefined) b.mesh.position.y = b.y0 + (b.y1! - b.y0) * t * t;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = b.kind === 'orb' ? 1 : (1 - t) * (b.kind === 'dome' ? 0.45 : 0.85);
      if (t >= 1) { b.mesh.visible = false; this.free[b.kind].push(b.mesh); this.bursts.splice(i, 1); }
    }
    // projectiles
    let n = 0;
    for (const p of sim.projectiles) {
      if (n >= 160) break;
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      const src = sim.entity(p.sourceId);
      const h = p.kind === 'tower' ? 3.4 : src?.flying ? 1.6 : 1.1;
      const scale = p.kind === 'rocket' ? 1.6 : p.kind === 'tower' ? 1.2 : 1;
      this.m.compose(toWorld(x, y, h), this.q.identity(), this.s.set(scale, scale, scale));
      this.shots.setMatrixAt(n, this.m);
      this.shots.setColorAt(n, p.kind === 'laser' ? new THREE.Color(NEON.cyan) : p.kind === 'rocket' ? new THREE.Color(NEON.amber) : TEAM_COLORS[p.team]);
      n++;
    }
    this.shots.count = n; this.shots.instanceMatrix.needsUpdate = true; if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;
    // beams (chain lasers)
    n = 0;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      if (b.age > 0.18) { this.beams.splice(i, 1); continue; }
      const len = b.a.distanceTo(b.b);
      const mid = this.v.copy(b.a).add(b.b).multiplyScalar(0.5);
      this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().subVectors(b.b, b.a).normalize());
      this.m.compose(mid, this.q, this.s.set(1 + (1 - b.age / 0.18) * 2, 1 + (1 - b.age / 0.18) * 2, len));
      this.beamMesh.setMatrixAt(n, this.m);
      this.beamMesh.setColorAt(n, b.color);
      n++;
    }
    this.beamMesh.count = n; this.beamMesh.instanceMatrix.needsUpdate = true; if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
    // zones: burning ground, slime, pending bombs
    n = 0;
    for (const z of sim.zones) {
      if (n >= 60) break;
      const flicker = z.kind === 'burn' ? 0.85 + Math.random() * 0.3 : 1;
      this.m.compose(toWorld(z.x, z.y, 0.04 + n * 0.001), this.q.identity(), this.s.set(z.radius * flicker, 1, z.radius * flicker));
      this.zoneMesh.setMatrixAt(n, this.m);
      this.zoneMesh.setColorAt(n, new THREE.Color(z.kind === 'burn' ? '#ff6a1f' : z.kind === 'slime' ? '#5dff3d' : '#ffb13d'));
      n++;
    }
    this.zoneMesh.count = n; this.zoneMesh.instanceMatrix.needsUpdate = true; if (this.zoneMesh.instanceColor) this.zoneMesh.instanceColor.needsUpdate = true;
    // debris
    n = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      d.v.y -= 22 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.15) { d.p.y = 0.15; d.v.multiplyScalar(0.4); d.v.y = Math.abs(d.v.y) * 0.3; }
      if (d.age > 2.4) { this.debris.splice(i, 1); continue; }
      this.q.setFromAxisAngle(new THREE.Vector3(1, 1, 0).normalize(), d.age * d.spin);
      const sc = d.age > 2 ? (2.4 - d.age) / 0.4 : 1;
      this.m.compose(d.p, this.q, this.s.set(sc, sc, sc));
      this.debrisMesh.setMatrixAt(n, this.m);
      this.debrisMesh.setColorAt(n, d.color);
      n++;
    }
    this.debrisMesh.count = n; this.debrisMesh.instanceMatrix.needsUpdate = true; if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    // damage numbers (DOM), projected each frame
    for (const num of this.nums) {
      if (!num.active) continue;
      num.age += dt;
      if (num.age > 0.8) { num.active = false; num.el.style.display = 'none'; continue; }
      this.v.copy(num.pos).setY(num.pos.y + num.age * 1.4).project(camera);
      if (this.v.z > 1) { num.el.style.display = 'none'; continue; }
      num.el.style.display = '';
      num.el.style.transform = `translate(${((this.v.x + 1) / 2) * width}px, ${((1 - this.v.y) / 2) * height}px) translate(-50%, -50%)`;
      num.el.style.opacity = String(1 - Math.max(0, num.age - 0.45) / 0.35);
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }
}
