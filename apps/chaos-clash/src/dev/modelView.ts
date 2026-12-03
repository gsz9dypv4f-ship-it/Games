// DEV ONLY (not in the game build): renders unit models the way the battle shows them, for
// fast art iteration. /modelview.html?kinds=scrapBot,hacker&close=1
// Each kind gets a column: top = battle camera (blue from behind, red from the front, at the
// in-game size), bottom = a 3/4 close-up of the blue model.
import * as THREE from 'three/webgpu';
import { builtUnit, unitDef, type UnitModelKind } from '../models';
import { makeMaterials } from '../render/materials';
import { unitScale as unitScaleR, hoverOf, primeFootprint } from '../render/unitSize';
import { CARDS, TOKENS } from '@games/chaos-core';
const radiusOf = (k: string) => (CARDS as Record<string, { unit?: { radius: number } }>)[k]?.unit?.radius ?? (TOKENS as Record<string, { radius?: number }>)[k]?.radius ?? 0.5;
const unitScale = (k: UnitModelKind) => { primeFootprint(k, builtUnit(k, 'high')); return unitScaleR(k, radiusOf(k)); };
import type { PartPose } from '../models/kit';

const q = new URLSearchParams(location.search);
const kinds = (q.get('kinds') ?? 'scrapBot').split(',') as UnitModelKind[];
const t = Number(q.get('t') ?? 1.3);
const attack = Number(q.get('attack') ?? 99);
const move = Number(q.get('move') ?? 0);
const COL = 300, ROW_TOP = 260, ROW_BOT = 320;

async function main() {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const W = COL * kinds.length, H = ROW_TOP + ROW_BOT;
  const r = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: true });
  await r.init();
  r.setPixelRatio(1);
  r.setSize(W, H);
  r.setScissorTest(true);
  const mats = makeMaterials();
  const mk = (kind: UnitModelKind, team: 0 | 1) => {
    const g = new THREE.Group();
    const def = unitDef(kind);
    const poses: Record<string, PartPose> = {};
    def.anim({ age: 5, phase: t * 3, move, attack, time: t, seed: 0.3, deploy: 1, special: false }, poses);
    for (const p of builtUnit(kind, 'high')) {
      const holder = new THREE.Group();
      const pose = poses[p.name] ?? {};
      holder.position.set(p.pivot.x + (pose.px ?? 0), p.pivot.y + (pose.py ?? 0), p.pivot.z + (pose.pz ?? 0));
      holder.rotation.set(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0, 'YXZ');
      const s = pose.s ?? 1; holder.scale.set((pose.sx ?? 1) * s, (pose.sy ?? 1) * s, (pose.sz ?? 1) * s);
      const inner = new THREE.Group(); inner.position.copy(p.pivot).multiplyScalar(-1); holder.add(inner);
      if (p.lit[team]) { const m = new THREE.Mesh(p.lit[team]!, mats.litTeam[team]); m.castShadow = true; inner.add(m); }
      if (p.glow[team]) inner.add(new THREE.Mesh(p.glow[team]!, mats.glow));
      if (p.outline) inner.add(new THREE.Mesh(p.outline, mats.outline));
      g.add(holder);
    }
    return g;
  };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#86b94e');
  scene.add(new THREE.HemisphereLight('#fff3dc', '#7a9a4e', 1.65));
  const sun = new THREE.DirectionalLight('#ffe6bf', 2.5); sun.position.set(-9, 26, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); const sc = sun.shadow.camera as THREE.OrthographicCamera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30;
  scene.add(sun);
  r.shadowMap.enabled = true;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#8cc350' }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  kinds.forEach((kind, i) => {
    const x0 = i * 40;
    const s = unitScale(kind);
    for (const team of [0, 1] as const) {
      const g = mk(kind, team);
      g.scale.setScalar(s);
      g.position.set(x0 + (team ? 1.6 : -1.6), hoverOf(kind), team ? -1.5 : 1.5);
      g.rotation.y = team ? 0 : Math.PI;
      scene.add(g);
    }
    const close = mk(kind, 0);
    close.position.set(x0, 0, 60);
    close.rotation.y = 0.5;
    scene.add(close);
  });
  const battle = new THREE.PerspectiveCamera(11, COL / ROW_TOP, 0.5, 400);
  const near = new THREE.PerspectiveCamera(30, COL / ROW_BOT, 0.1, 400);
  const tilt = THREE.MathUtils.degToRad(50);
  kinds.forEach((kind, i) => {
    const x0 = i * 40;
    const def = unitDef(kind);
    // battle view: same tilt and distance as a phone match (about 48 tiles, see View.resize), drawn
    // at 2x (half the field of view) = what an iPhone's retina screen shows
    battle.position.set(x0, Math.sin(tilt) * 46, Math.cos(tilt) * 46);
    battle.lookAt(x0, 1, 0);
    r.setViewport(i * COL, 0, COL, ROW_TOP); r.setScissor(i * COL, 0, COL, ROW_TOP);
    r.render(scene, battle);
    const h = def.height * (unitScale(kind)) * 0 + def.height;
    near.position.set(x0 + h * 0.3, h * 0.75, 60 + h * 2.3);
    near.lookAt(x0, h * 0.45, 60);
    r.setViewport(i * COL, ROW_TOP, COL, ROW_BOT); r.setScissor(i * COL, ROW_TOP, COL, ROW_BOT);
    r.render(scene, near);
  });
  (window as unknown as { __ready: boolean }).__ready = true;
}
main();
