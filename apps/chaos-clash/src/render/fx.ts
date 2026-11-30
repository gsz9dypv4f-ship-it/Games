// Visual effects driven by simulation events (Phase 2). Everything is pooled:
// particles are one InstancedMesh per blend mode, bursts/meshes are reused.
import * as THREE from 'three/webgpu';
import { type SimEvent, type Simulation } from '@games/chaos-core';
import { UnitRenderer } from './units';
import { TEAM_COLORS, toWorld } from './world';

// ---------------------------------------------------------------- particles
interface Particle {
  p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size0: number; size1: number;
  color: THREE.Color; gravity: number; drag: number; spin: number;
}

function softTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

class ParticleSystem {
  readonly mesh: THREE.InstancedMesh;
  private list: Particle[] = [];
  private free: Particle[] = [];
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, private max: number, additive: boolean, tex: THREE.Texture, private fade: boolean) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: additive ? 1 : 0.55, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 15 : 14;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
  }

  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size0: number, size1: number, color: THREE.ColorRepresentation, gravity = 0, drag = 0) {
    if (this.list.length >= this.max) return;
    const q = this.free.pop() ?? { p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 1, size0: 1, size1: 1, color: new THREE.Color(), gravity: 0, drag: 0, spin: 0 };
    q.p.copy(p); q.v.copy(v); q.age = 0; q.life = life; q.size0 = size0; q.size1 = size1; q.color.set(color); q.gravity = gravity; q.drag = drag;
    this.list.push(q);
  }

  update(dt: number, camQ: THREE.Quaternion) {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i];
      q.age += dt;
      if (q.age >= q.life) { this.free.push(q); this.list[i] = this.list[this.list.length - 1]; this.list.pop(); continue; }
      q.v.y -= q.gravity * dt;
      if (q.drag) q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
      q.p.addScaledVector(q.v, dt);
      const t = q.age / q.life;
      const size = q.size0 + (q.size1 - q.size0) * t;
      this.m.compose(q.p, camQ, this.s.set(size, size, size));
      this.mesh.setMatrixAt(n, this.m);
      // additive particles fade by darkening; smoke by shrinking colour intensity
      this.c.copy(q.color).multiplyScalar(this.fade ? 1 - t : 1 - t * 0.6);
      this.mesh.setColorAt(n, this.c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { this.free.push(...this.list); this.list.length = 0; }
}

// ---------------------------------------------------------------- bursts (rings, domes, flashes)
type BurstKind = 'ring' | 'dome' | 'flash' | 'disc' | 'swirl';
interface Burst { mesh: THREE.Mesh; age: number; life: number; from: number; to: number; kind: BurstKind; spin: number; opacity: number }
interface Debris { mesh: THREE.InstancedMesh; items: Array<{ p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; age: number; life: number; s: number; color: THREE.Color }> }
interface Num { el: HTMLDivElement; pos: THREE.Vector3; age: number; active: boolean }

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

export class FxRenderer {
  private add: ParticleSystem;
  private smoke: ParticleSystem;
  private bursts: Burst[] = [];
  private free: Record<BurstKind, THREE.Mesh[]> = { ring: [], dome: [], flash: [], disc: [], swirl: [] };
  private debris: Debris;
  private shots: THREE.InstancedMesh;
  private rockets: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh;
  private beamList: Array<{ a: THREE.Vector3; b: THREE.Vector3; age: number; life: number; color: THREE.Color; width: number }> = [];
  private zones: THREE.InstancedMesh;
  private spikes: THREE.InstancedMesh;
  private spikeList: Array<{ p: THREE.Vector3; age: number; life: number; h: number; tilt: number; yaw: number }> = [];
  private nums: Num[] = [];
  private numLayer: HTMLDivElement;
  private towerSmokeTimer = 0;
  shake = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private v = new THREE.Vector3();

  constructor(private scene: THREE.Scene, uiRoot: HTMLElement, private quality: 'low' | 'high') {
    const tex = softTexture();
    this.add = new ParticleSystem(scene, quality === 'high' ? 900 : 380, true, tex, true);
    this.smoke = new ParticleSystem(scene, quality === 'high' ? 260 : 110, false, tex, false);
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
    for (const im of [this.shots, this.rockets, this.beams, this.zones, this.spikes]) { im.count = 0; im.frustumCulled = false; im.setColorAt(0, new THREE.Color()); scene.add(im); }
    this.zones.renderOrder = 2;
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
    const mesh = this.take(kind);
    mesh.visible = true;
    mesh.position.copy(pos);
    mesh.rotation.set(0, Math.random() * 6, 0);
    (mesh.material as THREE.MeshBasicMaterial).color.set(color);
    this.bursts.push({ mesh, age: 0, life, from, to, kind, spin, opacity });
  }

  private sparks(p: THREE.Vector3, n: number, color: THREE.ColorRepresentation, speed = 5, size = 0.25, life = 0.5, gravity = 8) {
    for (let i = 0; i < n; i++) this.add.emit(p, this.v.set(rnd(speed), Math.random() * speed, rnd(speed)), life * (0.6 + Math.random() * 0.6), size, size * 0.2, color, gravity, 1.5);
  }

  private puff(p: THREE.Vector3, n: number, color: THREE.ColorRepresentation, size = 1, rise = 1.2, life = 1.2) {
    for (let i = 0; i < n; i++) this.smoke.emit(this.v.copy(p).add(new THREE.Vector3(rnd(0.5), Math.random() * 0.3, rnd(0.5))), new THREE.Vector3(rnd(0.6), rise * (0.5 + Math.random()), rnd(0.6)), life * (0.7 + Math.random() * 0.6), size * 0.5, size * 1.4, color, -0.2, 0.8);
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

  private number(pos: THREE.Vector3, text: string, cls: string) {
    const n = this.nums.find((x) => !x.active) ?? this.nums.reduce((a, b) => (a.age > b.age ? a : b));
    n.active = true; n.age = 0; n.pos.copy(pos);
    n.el.textContent = text;
    n.el.className = `cc-num ${cls}`;
    n.el.style.display = '';
  }

  /** a titan footstep */
  stomp(x: number, y: number) {
    this.shake = Math.max(this.shake, 0.12);
    const p = toWorld(x, y, 0.1);
    for (let i = 0; i < 4; i++) this.smoke.emit(p, new THREE.Vector3(rnd(1.2), 0.3, rnd(1.2)), 0.6, 0.4, 1.0, '#cdb894', 0, 2);
  }

  // ---------------------------------------------------------------- events
  onEvents(events: SimEvent[], sim: Simulation, myTeam: number) {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit': {
          const e = sim.entity(ev.id) ?? sim.entities.find((x) => x.id === ev.id);
          const h = e?.kind === 'tower' ? (e.towerType === 'main' ? 3.2 : 2.6) : e?.flying ? 2.0 : 1.1;
          const p = toWorld(ev.x, ev.y, h);
          if (ev.amount >= 1) this.number(p.clone().setY(h + 0.6), String(ev.amount), ev.team === myTeam ? 'mine' : 'theirs');
          this.sparks(p, this.quality === 'high' ? 6 : 3, '#ffe9a8', 3, 0.22, 0.3);
          break;
        }
        case 'beam':
          this.beamList.push({ a: toWorld(ev.x1, ev.y1, 1.6), b: toWorld(ev.x2, ev.y2, 0.9), age: 0, life: 0.22, color: new THREE.Color('#5ff7ff'), width: 0.12 });
          break;
        case 'spawn': {
          const p = toWorld(ev.x, ev.y, 0.05);
          this.burst('ring', p, TEAM_COLORS[ev.team], 0.2, 1.3, 0.45);
          if (this.quality === 'high') this.puff(p, 3, '#e8dcc4', 0.5, 0.6, 0.6);
          break;
        }
        case 'death': {
          if (ev.kind === 'tower') break;
          const info = UnitRenderer.deathInfo(ev);
          const p = toWorld(ev.x, ev.y, 0.6);
          const n = this.quality === 'high' ? 1 : 0.5;
          if (!info || info.style === 'poof') {
            this.puff(p, Math.ceil(6 * n), '#f2eee6', 0.9, 1.4, 0.8);
            this.sparks(p, Math.ceil(10 * n), TEAM_COLORS[ev.team], 4, 0.3, 0.5);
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
            const p = toWorld(ev.x, ev.y, 0.4);
            this.burst('flash', p, '#fff1b0', 0.4, ev.radius * 0.9, 0.3, 1);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffb13d', 0.4, ev.radius * 1.2, 0.5);
            this.burst('disc', toWorld(ev.x, ev.y, 0.04), '#3a1a08', ev.radius * 0.6, ev.radius * 0.9, 2.2, 0.5);
            const n = this.quality === 'high' ? 40 : 18;
            for (let i = 0; i < n; i++) {
              const a = Math.random() * Math.PI * 2, r = Math.random() * ev.radius * 0.8;
              this.add.emit(toWorld(ev.x + Math.cos(a) * r * 0.3, ev.y + Math.sin(a) * r * 0.3, 0.4), new THREE.Vector3(Math.cos(a) * r * 3, 2 + Math.random() * 5, Math.sin(a) * r * 3), 0.7, 0.9, 0.2, Math.random() < 0.5 ? '#ff7a1f' : '#ffd23d', 6, 2);
            }
            this.puff(p, this.quality === 'high' ? 10 : 4, '#5a5250', 1.6, 2.2, 1.6);
            this.shake = Math.max(this.shake, 0.35);
          } else if (ev.card === 'plasmaBomb') {
            // falling orb
            const p = toWorld(ev.x, ev.y, 12);
            this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffb13d', ev.radius, ev.radius, 0.7, 0.6);
            for (let i = 0; i < 12; i++) this.add.emit(p.clone().setY(12 - i * 0.9), new THREE.Vector3(0, -16, 0), 0.7 - i * 0.04, 0.9, 0.5, '#ffcf6a', 0, 0);
          } else if (ev.card === 'portal') {
            this.burst('swirl', toWorld(ev.x, ev.y, 0.08), '#ff3df2', 0.3, 1.6, 0.6, 0.9, 8);
          }
          break;
        case 'freeze': {
          const p = toWorld(ev.x, ev.y, 0.05);
          this.burst('disc', p, '#bdf2ff', ev.radius * 0.3, ev.radius, 1.0, 0.55);
          this.burst('dome', toWorld(ev.x, ev.y, 0), '#9be8ff', ev.radius * 0.3, ev.radius, 0.5, 0.35);
          const n = this.quality === 'high' ? 16 : 8;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            const r = ev.radius * (0.55 + Math.random() * 0.4);
            this.spikeList.push({ p: toWorld(ev.x + Math.cos(a) * r, ev.y + Math.sin(a) * r, 0), age: 0, life: 1.1, h: 0.6 + Math.random() * 0.7, tilt: (Math.random() - 0.5) * 0.6, yaw: a });
          }
          for (let i = 0; i < n * 2; i++) this.add.emit(toWorld(ev.x + rnd(ev.radius), ev.y + rnd(ev.radius), 2.5), new THREE.Vector3(rnd(0.3), -1.2, rnd(0.3)), 1.4, 0.18, 0.1, '#ffffff', 0, 0);
          break;
        }
        case 'teleport': {
          for (const [x, y, c] of [[ev.fromX, ev.fromY, '#ff3df2'], [ev.x, ev.y, '#2ff3ff']] as const) {
            this.burst('swirl', toWorld(x, y, 0.08), c, 1.4, 0.2, 0.6, 0.9, 10);
            for (let i = 0; i < 12; i++) {
              const a = i * 0.52;
              this.add.emit(toWorld(x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, 0.2), new THREE.Vector3(-Math.cos(a) * 1.5, 2.5, Math.sin(a) * 1.5), 0.6, 0.3, 0.05, c, 0, 1);
            }
          }
          this.burst('flash', toWorld(ev.x, ev.y, 1), '#ff9cf8', 0.2, 1.1, 0.3, 0.8);
          break;
        }
        case 'stomp':
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), '#ffe7a0', 0.5, 3.2, 0.45, 0.8);
          this.puff(toWorld(ev.x, ev.y, 0.1), 6, '#cdb894', 1.0, 0.6, 0.7);
          this.shake = Math.max(this.shake, 0.35);
          break;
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
        case 'towerDestroyed': {
          const p = toWorld(ev.x, ev.y, 1.5);
          const main = ev.towerType === 'main';
          this.burst('flash', p, '#ffffff', 0.5, main ? 5 : 4, 0.45, 1);
          this.burst('ring', toWorld(ev.x, ev.y, 0.06), TEAM_COLORS[ev.team], 1, main ? 8 : 6, 0.8);
          this.chunks(p, ['#4a4d57', '#dfe2e8', '#ff8a1f', `#${TEAM_COLORS[ev.team].getHexString()}`], this.quality === 'high' ? 30 : 16, 8, 0.4);
          for (let i = 0; i < (this.quality === 'high' ? 50 : 20); i++) this.add.emit(p, new THREE.Vector3(rnd(6), 2 + Math.random() * 8, rnd(6)), 0.9, 1.2, 0.2, Math.random() < 0.5 ? '#ff7a1f' : '#ffe14d', 8, 1.5);
          this.puff(p, this.quality === 'high' ? 16 : 7, '#45403f', 2.2, 2.6, 2.4);
          this.shake = Math.max(this.shake, main ? 1.0 : 0.6);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, sim: Simulation, alpha: number, camera: THREE.Camera, width: number, height: number) {
    const camQ = camera.quaternion;
    // bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      const s = b.from + (b.to - b.from) * (1 - (1 - t) * (1 - t));
      b.mesh.scale.set(s, b.kind === 'ring' || b.kind === 'disc' || b.kind === 'swirl' ? 1 : s, s);
      if (b.spin) b.mesh.rotation.y += b.spin * dt;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * b.opacity;
      if (t >= 1) { b.mesh.visible = false; this.free[b.kind].push(b.mesh); this.bursts.splice(i, 1); }
    }
    // projectiles from the simulation
    let n = 0, nr = 0;
    const hackers: Array<[THREE.Vector3, THREE.Vector3]> = [];
    for (const p of sim.projectiles) {
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      const src = sim.entity(p.sourceId);
      const tgt = sim.entity(p.targetId);
      const h = p.kind === 'tower' ? 2.8 : src?.flying ? 1.7 : 1.2;
      const pos = toWorld(x, y, h);
      const dir = tgt ? toWorld(tgt.x, tgt.y, tgt.flying ? 1.7 : 0.8).sub(pos).normalize() : new THREE.Vector3(0, 0, 1);
      this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      if (p.kind === 'rocket') {
        if (nr < 40) { this.rockets.setMatrixAt(nr, this.m.compose(pos, this.q, this.s.set(1.3, 1.3, 1.3))); this.rockets.setColorAt(nr++, new THREE.Color('#ffffff')); }
        this.smoke.emit(pos.clone().addScaledVector(dir, -0.4), new THREE.Vector3(rnd(0.2), 0.3, rnd(0.2)), 0.6, 0.3, 0.7, '#9a9590', 0, 1);
        this.add.emit(pos.clone().addScaledVector(dir, -0.35), new THREE.Vector3(), 0.12, 0.35, 0.1, '#ffb13d', 0, 0);
        continue;
      }
      if (p.sourceCard === 'hacker' && src) { hackers.push([toWorld(src.x, src.y, 1.4), pos]); continue; }
      if (n >= 160) continue;
      const color = p.kind === 'laser' ? new THREE.Color('#ff4a5a') : p.sourceCard === 'turret' ? new THREE.Color('#ffe14d') : TEAM_COLORS[p.team].clone().multiplyScalar(1.6);
      const len = p.kind === 'laser' ? 2.2 : p.kind === 'tower' ? 1.6 : 1.2;
      this.shots.setMatrixAt(n, this.m.compose(pos, this.q, this.s.set(p.kind === 'tower' ? 1.4 : 1, p.kind === 'tower' ? 1.4 : 1, len)));
      this.shots.setColorAt(n++, color);
      if (p.kind === 'tower' && this.quality === 'high') this.add.emit(pos, new THREE.Vector3(), 0.18, 0.4, 0.1, color, 0, 0);
    }
    this.shots.count = n; this.rockets.count = nr;
    for (const im of [this.shots, this.rockets]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    // beams: chain lasers + live hack beams (zigzag)
    let nb = 0;
    const beam = (a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color, width: number) => {
      if (nb >= 60) return;
      const len = a.distanceTo(b);
      this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.v.subVectors(b, a).normalize());
      this.beams.setMatrixAt(nb, this.m.compose(this.v.copy(a).add(b).multiplyScalar(0.5), this.q, this.s.set(width, width, len)));
      this.beams.setColorAt(nb++, color);
    };
    for (let i = this.beamList.length - 1; i >= 0; i--) {
      const b = this.beamList[i];
      b.age += dt;
      if (b.age > b.life) { this.beamList.splice(i, 1); continue; }
      beam(b.a, b.b, b.color.clone().multiplyScalar(1 - b.age / b.life), b.width);
    }
    const hackColor = new THREE.Color('#4dff6a');
    for (const [a, b] of hackers) {
      // 4-segment zigzag that jitters every frame
      let prev = a;
      for (let k = 1; k <= 4; k++) {
        const t = k / 4;
        const next = k === 4 ? b : a.clone().lerp(b, t).add(new THREE.Vector3(rnd(0.25), rnd(0.25), rnd(0.25)));
        beam(prev, next, hackColor, 0.07);
        prev = next;
      }
    }
    this.beams.count = nb; this.beams.instanceMatrix.needsUpdate = true; if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    // zones: bombs-in-flight, burning ground, slime
    let nz = 0;
    for (const z of sim.zones) {
      if (nz >= 60) break;
      const flicker = z.kind === 'burn' ? 0.9 + Math.random() * 0.15 : 1;
      this.zones.setMatrixAt(nz, this.m.compose(toWorld(z.x, z.y, 0.03 + nz * 0.002), this.q.identity(), this.s.set(z.radius * flicker, 1, z.radius * flicker)));
      this.zones.setColorAt(nz++, new THREE.Color(z.kind === 'burn' ? '#ff5a1f' : z.kind === 'slime' ? '#7be02a' : '#ffb13d'));
      if (z.kind === 'burn' && Math.random() < (this.quality === 'high' ? 0.9 : 0.4)) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * z.radius;
        this.add.emit(toWorld(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 0.2), new THREE.Vector3(rnd(0.3), 2 + Math.random() * 1.5, rnd(0.3)), 0.6, 0.7, 0.15, Math.random() < 0.5 ? '#ff6a1f' : '#ffc23d', -1, 0);
      }
    }
    this.zones.count = nz; this.zones.instanceMatrix.needsUpdate = true; if (this.zones.instanceColor) this.zones.instanceColor.needsUpdate = true;
    // ice spikes
    let ns = 0;
    for (let i = this.spikeList.length - 1; i >= 0; i--) {
      const sp = this.spikeList[i];
      sp.age += dt;
      if (sp.age > sp.life) { this.spikeList.splice(i, 1); continue; }
      const t = sp.age / sp.life;
      const grow = t < 0.15 ? t / 0.15 : t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
      this.q.setFromEuler(new THREE.Euler(sp.tilt, sp.yaw, sp.tilt * 0.5));
      this.spikes.setMatrixAt(ns, this.m.compose(sp.p, this.q, this.s.set(grow, sp.h * grow, grow)));
      this.spikes.setColorAt(ns++, new THREE.Color('#ffffff'));
      if (t > 0.8 && Math.random() < 0.2) this.sparks(sp.p.clone().setY(0.4), 2, '#dff8ff', 2, 0.15, 0.3);
    }
    this.spikes.count = ns; this.spikes.instanceMatrix.needsUpdate = true;
    // damaged towers smoke and spark
    this.towerSmokeTimer += dt;
    if (this.towerSmokeTimer > 0.18) {
      this.towerSmokeTimer = 0;
      for (const t of sim.entities) {
        if (t.kind !== 'tower' || !t.alive || t.hp > t.maxHp * 0.5) continue;
        const p = toWorld(t.x + rnd(0.5), t.y + rnd(0.5), t.towerType === 'main' ? 3 : 2.4);
        this.smoke.emit(p, new THREE.Vector3(rnd(0.3), 1.2, rnd(0.3)), 1.6, 0.5, 1.4, '#55504c', -0.1, 0.5);
        if (t.hp < t.maxHp * 0.3 && Math.random() < 0.5) this.sparks(p, 3, '#ffd36b', 3, 0.18, 0.35);
      }
    }
    // debris chunks
    let nd = 0;
    const items = this.debris.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const d = items[i];
      d.age += dt;
      if (d.age > d.life) { items.splice(i, 1); continue; }
      d.v.y -= 20 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < d.s * 0.5) { d.p.y = d.s * 0.5; d.v.multiplyScalar(0.45); d.v.y = Math.abs(d.v.y) * 0.4; d.w.multiplyScalar(0.6); }
      d.r.addScaledVector(d.w, dt);
      const sc = d.age > d.life - 0.3 ? (d.life - d.age) / 0.3 : 1;
      this.q.setFromEuler(new THREE.Euler(d.r.x, d.r.y, d.r.z));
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
  }

  dispose() {
    for (const im of [this.shots, this.rockets, this.beams, this.zones, this.spikes, this.debris.mesh, this.add.mesh, this.smoke.mesh]) this.scene.remove(im);
    for (const b of this.bursts) this.scene.remove(b.mesh);
    for (const pool of Object.values(this.free)) for (const m of pool) this.scene.remove(m);
    this.numLayer.remove();
  }
}
