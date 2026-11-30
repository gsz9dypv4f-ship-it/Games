// Units, buildings and towers as stylised placeholder shapes (Phase 1).
// Every unit type is ONE InstancedMesh (one draw call), recoloured per team.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MOD_BY_ID, type Entity, type Simulation } from '@games/chaos-core';
import { TEAM_COLORS, toWorld } from './world';

type Kind = 'scrapBot' | 'miniBot' | 'laserDrone' | 'streetBrawler' | 'alienSwarm' | 'hacker' | 'mechTitan' | 'raptorRider' | 'gooMonster' | 'smallGoo' | 'turret';

/** Colour a geometry with a vertex colour (multiplied by the team tint). */
function tint(g: THREE.BufferGeometry, color: string, at?: [number, number, number], rot?: [number, number, number]): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (rot) geo.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  if (at) geo.translate(...at);
  const c = new THREE.Color(color);
  const arr = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.deleteAttribute('uv');
  return geo;
}
const W = '#ffffff', G = '#8a8aa0', D = '#3a3a52', V = '#fffbd0';

/** Geometry for each unit type, sized for radius 1 (scaled by the unit's radius). */
function shape(kind: Kind): THREE.BufferGeometry {
  const B = THREE;
  switch (kind) {
    case 'scrapBot': case 'miniBot':
      return mergeGeometries([
        tint(new B.BoxGeometry(1.3, 1.1, 1.0), W, [0, 0.75, 0]),
        tint(new B.BoxGeometry(0.9, 0.6, 0.8), G, [0, 1.6, 0]),
        tint(new B.BoxGeometry(0.6, 0.15, 0.1), V, [0, 1.65, 0.42]),
        tint(new B.CylinderGeometry(0.05, 0.05, 0.6), G, [0.25, 2.1, 0]),
        tint(new B.BoxGeometry(0.35, 0.4, 0.35), D, [-0.4, 0.2, 0]), tint(new B.BoxGeometry(0.35, 0.4, 0.35), D, [0.4, 0.2, 0]),
      ])!;
    case 'laserDrone':
      return mergeGeometries([
        tint(new B.CylinderGeometry(1.0, 1.15, 0.28, 18), W),
        tint(new B.SphereGeometry(0.45, 14, 10), G, [0, 0.2, 0]),
        tint(new B.CylinderGeometry(0.12, 0.2, 0.5, 8), V, [0, -0.35, 0.3], [0.6, 0, 0]),
        tint(new B.TorusGeometry(0.95, 0.06, 6, 24), V, [0, 0, 0], [Math.PI / 2, 0, 0]),
      ])!;
    case 'streetBrawler':
      return mergeGeometries([
        tint(new B.CylinderGeometry(0.62, 0.7, 1.6, 12), W, [0, 0.8, 0]),
        tint(new B.SphereGeometry(0.42, 12, 10), G, [0, 1.95, 0]),
        tint(new B.BoxGeometry(0.45, 0.45, 0.45), V, [-0.85, 1.1, 0.35]), tint(new B.BoxGeometry(0.45, 0.45, 0.45), V, [0.85, 1.1, 0.35]),
      ])!;
    case 'alienSwarm':
      return mergeGeometries([
        tint(new B.OctahedronGeometry(1.0), W, [0, 1.0, 0]),
        tint(new B.SphereGeometry(0.3, 8, 6), V, [0.35, 1.3, 0.6]), tint(new B.SphereGeometry(0.3, 8, 6), V, [-0.35, 1.3, 0.6]),
      ])!;
    case 'hacker':
      return mergeGeometries([
        tint(new B.ConeGeometry(0.75, 1.7, 10), W, [0, 0.85, 0]),
        tint(new B.SphereGeometry(0.38, 12, 10), G, [0, 1.95, 0]),
        tint(new B.BoxGeometry(0.6, 0.12, 0.2), V, [0, 1.98, 0.3]),
        tint(new B.BoxGeometry(0.8, 0.06, 0.55), D, [0, 1.15, 0.6], [0.3, 0, 0]),
      ])!;
    case 'mechTitan':
      return mergeGeometries([
        tint(new B.BoxGeometry(1.6, 1.3, 1.1), W, [0, 1.85, 0]),
        tint(new B.BoxGeometry(0.75, 0.6, 0.75), G, [-1.2, 2.2, 0]), tint(new B.BoxGeometry(0.75, 0.6, 0.75), G, [1.2, 2.2, 0]),
        tint(new B.BoxGeometry(0.5, 1.2, 0.5), D, [-1.2, 1.4, 0.1]), tint(new B.BoxGeometry(0.5, 1.2, 0.5), D, [1.2, 1.4, 0.1]),
        tint(new B.BoxGeometry(0.55, 1.2, 0.6), G, [-0.45, 0.6, 0]), tint(new B.BoxGeometry(0.55, 1.2, 0.6), G, [0.45, 0.6, 0]),
        tint(new B.BoxGeometry(0.9, 0.2, 0.1), V, [0, 2.1, 0.56]),
      ])!;
    case 'raptorRider':
      return mergeGeometries([
        tint(new B.BoxGeometry(0.8, 0.7, 1.7), W, [0, 0.9, 0]),
        tint(new B.BoxGeometry(0.5, 0.5, 0.8), W, [0, 1.25, 1.1]),
        tint(new B.ConeGeometry(0.22, 1.1, 6), G, [0, 0.95, -1.25], [-Math.PI / 2, 0, 0]),
        tint(new B.BoxGeometry(0.2, 0.6, 0.2), D, [-0.25, 0.3, 0.3]), tint(new B.BoxGeometry(0.2, 0.6, 0.2), D, [0.25, 0.3, 0.3]),
        tint(new B.SphereGeometry(0.3, 10, 8), V, [0, 1.6, -0.1]),
      ])!;
    case 'gooMonster': case 'smallGoo':
      return mergeGeometries([
        tint(new B.SphereGeometry(1.0, 18, 14), W, [0, 0.8, 0], [0, 0, 0]),
        tint(new B.SphereGeometry(0.22, 8, 6), V, [0.35, 1.25, 0.8]), tint(new B.SphereGeometry(0.22, 8, 6), V, [-0.35, 1.25, 0.8]),
      ])!.scale(1, 0.8, 1);
    case 'turret':
      return mergeGeometries([
        tint(new B.CylinderGeometry(0.9, 1.05, 0.9, 10), G, [0, 0.45, 0]),
        tint(new B.SphereGeometry(0.62, 14, 10), W, [0, 1.15, 0]),
        tint(new B.BoxGeometry(0.22, 0.22, 1.2), D, [0, 1.2, 0.7]),
        tint(new B.BoxGeometry(0.5, 0.08, 0.08), V, [0, 1.45, 0.4]),
      ])!;
  }
}

const KINDS: Kind[] = ['scrapBot', 'miniBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'mechTitan', 'raptorRider', 'gooMonster', 'smallGoo', 'turret'];
const RARITY_COLOR = { common: new THREE.Color('#3dff8a'), rare: new THREE.Color('#3db1ff'), epic: new THREE.Color('#ffcc3d') };

function kindOf(e: Entity): Kind | null {
  if (e.variant === 'miniBot') return 'miniBot';
  if (e.variant === 'smallGoo') return 'smallGoo';
  return (e.card as Kind) ?? null;
}

export interface TowerView { group: THREE.Group; body: THREE.Mesh; top: THREE.Mesh; rubble: THREE.Mesh; destroyed: boolean; entityId: number }

export class UnitRenderer {
  private meshes = new Map<Kind, THREE.InstancedMesh>();
  private rings: THREE.InstancedMesh;
  private auras: THREE.InstancedMesh;
  private barBg: THREE.InstancedMesh;
  private barFill: THREE.InstancedMesh;
  readonly towers = new Map<number, TowerView>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(private scene: THREE.Scene, sim: Simulation) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25, emissive: new THREE.Color('#1a1a2a') });
    for (const k of KINDS) {
      const max = k === 'alienSwarm' || k === 'miniBot' ? 80 : 40;
      const im = new THREE.InstancedMesh(shape(k), mat, max);
      im.count = 0;
      im.frustumCulled = false;
      im.setColorAt(0, new THREE.Color());
      scene.add(im);
      this.meshes.set(k, im);
    }
    const ringGeo = new THREE.RingGeometry(0.85, 1.05, 28).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }), 220);
    this.auras = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }), 220);
    for (const im of [this.rings, this.auras]) { im.count = 0; im.frustumCulled = false; im.setColorAt(0, new THREE.Color()); scene.add(im); }
    const barGeo = new THREE.PlaneGeometry(1, 1);
    this.barBg = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: '#06060c', transparent: true, opacity: 0.75, depthTest: false }), 240);
    this.barFill = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }), 240);
    for (const im of [this.barBg, this.barFill]) { im.count = 0; im.frustumCulled = false; im.renderOrder = 10; scene.add(im); }
    this.barFill.setColorAt(0, new THREE.Color());

    // towers: individual meshes (only 6)
    for (const t of sim.entities.filter((e) => e.kind === 'tower')) {
      const main = t.towerType === 'main';
      const r = t.radius;
      const g = new THREE.Group();
      const team = TEAM_COLORS[t.team];
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, main ? 3.4 : 2.6, 8), new THREE.MeshStandardMaterial({ color: '#2b2840', roughness: 0.5, metalness: 0.5, emissive: team.clone().multiplyScalar(0.15) }));
      body.position.y = (main ? 3.4 : 2.6) / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.9, 0.6, 8), new THREE.MeshBasicMaterial({ color: team }));
      top.position.y = (main ? 3.4 : 2.6) + 0.3;
      const crown = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.08, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: team }));
      crown.position.y = (main ? 3.4 : 2.6) * 0.62;
      const rubble = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.15, 0.5, 7), new THREE.MeshStandardMaterial({ color: '#1b1a24', roughness: 1 }));
      rubble.position.y = 0.25;
      rubble.visible = false;
      g.add(body, top, crown, rubble);
      g.position.copy(toWorld(t.x, t.y));
      scene.add(g);
      this.towers.set(t.id, { group: g, body, top, rubble, destroyed: false, entityId: t.id });
    }
  }

  /** Draw the current state. alpha blends between the last two sim ticks. */
  update(sim: Simulation, alpha: number, time: number, camera: THREE.Camera) {
    const counts = new Map<Kind, number>();
    let rings = 0, auras = 0, bars = 0;
    const camQ = camera.quaternion;
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ);

    const bar = (pos: THREE.Vector3, width: number, frac: number, color: THREE.Color) => {
      if (bars >= 240) return;
      this.m.compose(pos, camQ, this.s.set(width + 0.08, 0.2, 1));
      this.barBg.setMatrixAt(bars, this.m);
      const fill = this.p.copy(pos).addScaledVector(camRight, -(1 - frac) * width / 2);
      this.m.compose(fill, camQ, this.s.set(Math.max(0.001, width * frac), 0.13, 1));
      this.barFill.setMatrixAt(bars, this.m);
      this.barFill.setColorAt(bars, color);
      bars++;
    };

    for (const e of sim.entities) {
      if (e.kind === 'tower') {
        const tv = this.towers.get(e.id);
        if (!tv) continue;
        if (!e.alive && !tv.destroyed) {
          tv.destroyed = true;
          tv.body.visible = false; tv.top.visible = false; tv.group.children[2].visible = false; tv.rubble.visible = true;
        }
        if (tv.destroyed) continue;
        // hacked / frozen look
        const topMat = tv.top.material as THREE.MeshBasicMaterial;
        if (e.frozen > 0) topMat.color.set('#bff6ff');
        else if (e.disabled > 0) topMat.color.set(Math.floor(time * 12) % 2 ? '#ffffff' : '#222233');
        else topMat.color.copy(TEAM_COLORS[e.team]);
        if (e.lastHit < 3) (tv.body.material as THREE.MeshStandardMaterial).emissive.set('#ffffff').multiplyScalar(0.35);
        else (tv.body.material as THREE.MeshStandardMaterial).emissive.copy(TEAM_COLORS[e.team]).multiplyScalar(0.15);
        const h = e.towerType === 'main' ? 4.6 : 3.7;
        bar(toWorld(e.x, e.y, h), e.towerType === 'main' ? 2.6 : 2, e.hp / e.maxHp, TEAM_COLORS[e.team]);
        continue;
      }
      if (!e.alive) continue;
      const kind = kindOf(e);
      if (!kind) continue;
      const im = this.meshes.get(kind)!;
      const i = counts.get(kind) ?? 0;
      if (i >= im.instanceMatrix.count) continue;
      counts.set(kind, i + 1);
      const x = e.px + (e.x - e.px) * alpha, y = e.py + (e.y - e.py) * alpha;
      const fly = e.flying ? 1.6 + Math.sin(time * 3 + e.id) * 0.12 : 0;
      const pos = toWorld(x, y, fly);
      // face the walking direction (renderer only, so trig is fine here)
      const yaw = Math.atan2(e.dirX, -e.dirY);
      this.q.setFromAxisAngle(this.up, yaw);
      // drawn 35% larger than the collision body so units read well on a phone
      let r = e.radius * 1.35;
      if (e.deployTicks > 0) r *= 0.6 + 0.4 * (1 - Math.min(1, e.deployTicks / 20));
      const squash = kind === 'gooMonster' || kind === 'smallGoo' ? 1 + Math.sin(time * 5 + e.id) * 0.06 : 1;
      this.m.compose(pos, this.q, this.s.set(r * squash, r / squash, r * squash));
      im.setMatrixAt(i, this.m);
      // team colour, hit flash, frozen/stunned tint
      this.c.copy(TEAM_COLORS[e.team]);
      if (e.frozen > 0) this.c.set('#bff6ff');
      else if (e.stunned > 0) this.c.lerp(new THREE.Color('#ffffff'), 0.35);
      if (e.lastHit < 2) this.c.lerp(new THREE.Color('#ffffff'), 0.7);
      if (e.deployTicks > 0) this.c.multiplyScalar(0.6);
      im.setColorAt(i, this.c);
      // neon ring underfoot
      if (rings < 220) {
        this.m.compose(this.p.copy(pos).setY(0.03), new THREE.Quaternion(), this.s.set(r * 1.25, 1, r * 1.25));
        this.rings.setMatrixAt(rings, this.m);
        this.rings.setColorAt(rings, TEAM_COLORS[e.team]);
        rings++;
      }
      // modifier aura: colour of the best rarity on this unit's card
      if (e.mods.length && auras < 220) {
        const best = e.mods.map((id) => MOD_BY_ID[id].rarity).sort((a, b) => (b === 'epic' ? 3 : b === 'rare' ? 2 : 1) - (a === 'epic' ? 3 : a === 'rare' ? 2 : 1))[0];
        const pulse = 1.45 + Math.sin(time * 4 + e.id) * 0.12;
        this.m.compose(this.p.copy(pos).setY(0.02), new THREE.Quaternion(), this.s.set(r * pulse, 1, r * pulse));
        this.auras.setMatrixAt(auras, this.m);
        this.auras.setColorAt(auras, RARITY_COLOR[best]);
        auras++;
      }
      // health bar when damaged (buildings always)
      if (e.hp < e.maxHp || e.kind === 'building' || e.shield > 0) {
        const top = (e.flying ? 1.6 : 0) + r * (kind === 'mechTitan' ? 2.9 : 2.4) + 0.35;
        bar(toWorld(x, y, top), Math.max(0.8, Math.min(1.8, r * 2.2)), e.hp / e.maxHp, TEAM_COLORS[e.team]);
      }
    }
    for (const [k, im] of this.meshes) {
      im.count = counts.get(k) ?? 0;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    for (const [im, n] of [[this.rings, rings], [this.auras, auras]] as const) {
      im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    this.barBg.count = bars; this.barFill.count = bars;
    this.barBg.instanceMatrix.needsUpdate = true; this.barFill.instanceMatrix.needsUpdate = true;
    if (this.barFill.instanceColor) this.barFill.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const im of this.meshes.values()) { this.scene.remove(im); im.geometry.dispose(); }
    for (const im of [this.rings, this.auras, this.barBg, this.barFill]) { this.scene.remove(im); im.geometry.dispose(); }
    for (const t of this.towers.values()) this.scene.remove(t.group);
  }
}
