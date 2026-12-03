// Ultra graphics update: rebuilt models, group 3 (see README.md in this folder).
// The five MYTHICS (Octo Overlord, Junk Golem, Storm Wyrm, Void Colossus, Phoenix) and the
// Legendary Raven Queen, plus their tokens (smallWyrm, voidShard, phoenixEgg, raven).
// Mythics get the most presence of any troop: crowns, horns or halos, glowing cores and runes,
// dramatic silhouettes and the richest detail.
import * as THREE from 'three';
import type { Kit, ModelDef, PartPose, PartSpec } from '../kit';
import { cos, G, part, PI, punchBody, sin, strike, T, TD, TL, U, walk, type Poses, type V3 } from './common';

// ------------------------------------------------------------------ local helpers
type AddFn = (geo: THREE.BufferGeometry, color: string, at: V3, rot?: V3, scale?: V3, glow?: boolean, boxy?: boolean) => Kit;
/** push a custom geometry through the kit (same baking as the built-in shapes) */
const addGeo = (k: Kit, geo: THREE.BufferGeometry, color: string, glow = false) =>
  (k as unknown as { add: AddFn }).add.call(k, geo, color, [0, 0, 0], undefined, undefined, glow);
const hi = (k: Kit) => k.detail === 'high';
/** add a geometry with flat (faceted) shading: rocks, crystals */
function faceted(k: Kit, geo: THREE.BufferGeometry, color: string, at: V3, rot?: V3, scale?: V3, glow = false) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  if (scale) g.scale(...scale);
  g.computeVertexNormals();
  return (k as unknown as { add: AddFn }).add.call(k, g, color, at, rot, undefined, glow);
}
/** faceted, lumpy boulder (an icosahedron with its corners pushed in and out) */
function rock(k: Kit, r: number, color: string, at: V3, scale?: V3, rot?: V3, seed = 1) {
  const g = new THREE.IcosahedronGeometry(r, hi(k) ? 1 : 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = Math.sin(Math.round(x * 97) * 12.9898 + Math.round(y * 97) * 78.233 + Math.round(z * 97) * 37.719 + seed * 4.1) * 43758.5;
    const j = 1 + (h - Math.floor(h) - 0.5) * 0.22;
    pos.setXYZ(i, x * j, y * j, z * j);
  }
  return faceted(k, g, color, at, rot, scale);
}
/** six-sided crystal with a pointed tip, base at `at`, growing along +y (then rotated) */
function crystal(k: Kit, at: V3, r: number, h: number, color: string, rot: V3, glow = false) {
  const g = new THREE.LatheGeometry([[0, -h * 0.1], [r, 0], [r * 0.92, h * 0.68], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)), 6);
  return faceted(k, g, color, at, rot, undefined, glow);
}
/** thick cartoon brows (inner ends down = angry, ang < 0 = worried) */
function brows(k: Kit, at: V3, spacing: number, w: number, color: string, ang = 0.4, tilt = 0) {
  for (const sx of [1, -1]) k.box(w, w * 0.32, w * 0.36, color, [at[0] + sx * spacing, at[1], at[2]], [tilt, 0, sx * ang], false, w * 0.12);
}
/** small low-poly ball (gems, suckers, spots, rivets): a few pixels on screen */
const dot = (k: Kit, r: number, color: string, at: V3, scale?: V3, glow = false) =>
  (k as unknown as { add: AddFn }).add.call(k, new THREE.SphereGeometry(r, hi(k) ? 7 : 5, hi(k) ? 5 : 4), color, at, undefined, scale, glow);

/** tapered tube through points: radius r0 at the start, r1 at the end (tentacles, necks, tails, horns) */
function taper(k: Kit, pts: V3[], r0: number, r1: number, color: string, glow = false, seg = 0, radial = 0) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const ts = seg || (hi(k) ? 12 : 6), rs = radial || (hi(k) ? 8 : 5);
  const g = new THREE.TubeGeometry(curve, ts, 1, rs, false);
  const pos = g.attributes.position;
  const c = new THREE.Vector3();
  for (let i = 0; i <= ts; i++) {
    const u = i / ts;
    curve.getPointAt(u, c);
    const r = r0 + (r1 - r0) * u;
    for (let j = 0; j <= rs; j++) {
      const n = i * (rs + 1) + j;
      pos.setXYZ(n, c.x + (pos.getX(n) - c.x) * r, c.y + (pos.getY(n) - c.y) * r, c.z + (pos.getZ(n) - c.z) * r);
    }
  }
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return addGeo(k, g, color, glow);
}
/** points along a Catmull-Rom curve (for suckers, spines... placed along a taper) */
function along(pts: V3[], n: number, from = 0, to = 1): V3[] {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const out: V3[] = [];
  for (let i = 0; i < n; i++) { const v = curve.getPointAt(from + (to - from) * (n === 1 ? 0.5 : i / (n - 1))); out.push([v.x, v.y, v.z]); }
  return out;
}
/** leaf / feather outline along +y (base at 0, tip at len) */
const leafPts = (len: number, w: number): Array<[number, number]> =>
  [[0, 0], [w * 0.55, len * 0.12], [w, len * 0.42], [w * 0.72, len * 0.76], [0, len], [-w * 0.72, len * 0.76], [-w, len * 0.42], [-w * 0.55, len * 0.12]];
/** flat feather lying (roughly) horizontal, base at `at`, pointing along `yaw` (0 = +z, PI/2 = +x), pitched up */
function feather(k: Kit, at: V3, len: number, w: number, color: string, yaw: number, pitch = 0, depth = 0.04, glow = false) {
  return k.flat(leafPts(len, w), depth, color, at, [PI / 2 - pitch, yaw, 0], glow);
}
/** broad feather with a rounded tip, along +y */
const roundPts = (len: number, w: number): Array<[number, number]> =>
  [[0, 0], [w * 0.6, len * 0.1], [w * 0.95, len * 0.35], [w, len * 0.6], [w * 0.85, len * 0.8], [w * 0.5, len * 0.95], [0, len], [-w * 0.5, len * 0.95], [-w * 0.85, len * 0.8], [-w, len * 0.6], [-w * 0.95, len * 0.35], [-w * 0.6, len * 0.1]];
function rfeather(k: Kit, at: V3, len: number, w: number, color: string, yaw: number, pitch = 0, depth = 0.05, glow = false) {
  return k.flat(roundPts(len, w), depth, color, at, [PI / 2 - pitch, yaw, 0], glow);
}
/** rounded teardrop with real thickness (plumes, feathers, flame licks): narrow at the base,
 *  round at the tip; base at `at`, pointing along yaw (0 = +z) and pitched up by `pitch` */
function teardrop(k: Kit, at: V3, len: number, w: number, thick: number, color: string, yaw: number, pitch = 0, glow = false) {
  const g = new THREE.SphereGeometry(1, hi(k) ? 10 : 7, hi(k) ? 7 : 5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = (z + 1) / 2; // 0 base .. 1 tip
    const f = 0.35 + 0.65 * Math.sqrt(u);
    pos.setXYZ(i, x * w * f, y * thick * f, u * len);
  }
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return (k as unknown as { add: AddFn }).add.call(k, g, color, at, [-pitch, yaw, 0], undefined, glow);
}
/** a point `d` along a teardrop direction */
const dirPt = (at: V3, yaw: number, pitch: number, d: number, up = 0): V3 => [at[0] + sin(yaw) * cos(pitch) * d, at[1] + sin(pitch) * d + up, at[2] + cos(yaw) * cos(pitch) * d];
/** flame tongue outline (wavy, pointed) along +y */
const flamePts = (len: number, w: number): Array<[number, number]> =>
  [[-w, 0], [w, 0], [w * 1.05, len * 0.3], [w * 0.45, len * 0.55], [w * 0.7, len * 0.7], [0.0, len], [-w * 0.35, len * 0.62], [-w * 0.8, len * 0.45], [-w * 0.6, len * 0.25]];
/** zig-zag lightning bolt outline along +y */
const boltPts = (len: number, w: number): Array<[number, number]> =>
  [[0, 0], [w, len * 0.42], [w * 0.15, len * 0.45], [w * 0.75, len], [-w * 0.95, len * 0.5], [-w * 0.1, len * 0.47], [-w * 0.6, 0.0]];
/** glowing rune glyph (a diamond with a bar through it) on a surface facing `yaw` */
function rune(k: Kit, at: V3, s: number, color: string, yaw = 0, tilt = 0) {
  k.flat([[0, s], [s * 0.6, 0], [0, -s], [-s * 0.6, 0], [0, s * 0.62], [-s * 0.3, 0], [0, -s * 0.62], [s * 0.3, 0], [0, s * 0.62]], 0.02, color, at, [tilt, yaw, 0], true);
}
/** add the same offset to several part poses (hover bob / body lunge carried by every part) */
function carry(o: Poses, names: string[], py: number, pz = 0) {
  for (const n of names) { const p = (o[n] ??= {} as PartPose); p.py = (p.py ?? 0) + py; p.pz = (p.pz ?? 0) + pz; }
}

const GOLD = U.gold, GOLD_D = U.goldD, GOLD_L = '#ffe58a';

// ================================================================== OCTO OVERLORD (Mythic)
// A tyrant octopus from the deep: a huge purple mantle with angry golden eyes, an exposed
// glowing brain wrapped in a gold crown, a towering team-coloured emperor's collar, six
// tapering tentacles with suckers and two raised ones: a sceptre and a crackling psychic orb.
const OCT = '#9b4fd6', OCT_D = '#6a2fa0', OCT_L = '#c98af2', SUCK = '#ffc4ee', SPOT = '#ff5fd8', BRAIN = '#ff9ad8', BRAIN_D = '#d45aa8';
function octoTentacle(k: Kit, a: number, len = 1) {
  const x = sin(a), z = cos(a);
  const pts: V3[] = [[x * 0.32, 1.08, z * 0.32], [x * 0.62, 0.72, z * 0.62], [x * 0.86, 0.3, z * 0.86], [x * 1.12 * len, 0.13, z * 1.12 * len], [x * 1.34 * len, 0.2, z * 1.34 * len], [x * 1.42 * len, 0.38, z * 1.38 * len]];
  taper(k, pts, 0.19, 0.035, OCT, false, hi(k) ? 14 : 7);
  k.detailOnly(() => {
    for (const [px, py, pz] of along(pts, 4, 0.22, 0.84)) dot(k, 0.042, SUCK, [px - x * 0.02, py - 0.1, pz - z * 0.02], [1, 0.45, 1]);
  });
  // gold band near the root
  k.detailOnly(() => taper(k, along(pts, 3, 0.3, 0.36), 0.165, 0.16, GOLD, false, 2, 8));
}
function octoParts(k: Kit): PartSpec[] {
  const ground = [40, 98, 150, 210, 262, 320].map((d) => (d / 180) * PI);
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      // the mantle: a big pear-shaped head with a darker underside skirt
      k.sculpt(0.62, OCT, [0, 1.52, 0], { scale: [1.05, 1.05, 0.98], taper: 1.22, bulge: 0.12 });
      k.sculpt(0.52, OCT_D, [0, 1.1, 0], { scale: [1.3, 0.52, 1.3] });
      k.sculpt(0.3, OCT_L, [0, 1.3, 0.42], { scale: [1.3, 0.8, 0.6] }); // paler face/cheeks
      // angry golden eyes under heavy brows, and a sneering fanged mouth
      k.eyes([0, 1.5, 0.64], 0.21, 0.15, { iris: '#ffc21a' });
      brows(k, [0, 1.71, 0.7], 0.21, 0.26, OCT_D, 0.42, 0.2);
      k.mouth([0, 1.22, 0.64], 0.26, 'fangs', [0.12, 0, 0]);
      // glowing bio-runes across the mantle
      for (const [x, y, z, s] of [[0.5, 1.62, 0.22, 1], [-0.52, 1.5, 0.2, 0.9], [0.34, 1.78, -0.42, 0.8], [-0.38, 1.66, -0.44, 1], [0.58, 1.3, -0.12, 0.8], [-0.6, 1.32, -0.05, 0.7]]) dot(k, 0.06 * s, SPOT, [x, y, z], [1, 0.7, 1], true);
      // royal ruff where the tentacles start: team cloth with gold trim
      k.torus(0.6, 0.13, T, [0, 1.06, 0], [PI / 2, 0, 0]);
      k.torus(0.66, 0.035, GOLD, [0, 1.12, 0], [PI / 2, 0, 0]);
      // emperor's collar: a fan of tall team panels standing behind the mantle
      for (let i = -2; i <= 2; i++) {
        const ang = PI + i * 0.46, R = 0.62, h = 1.45 - Math.abs(i) * 0.22;
        const at: V3 = [sin(ang) * R, 1.3, cos(ang) * R];
        const panel: Array<[number, number]> = [[-0.24, 0], [0.24, 0], [0.32, h * 0.55], [0.12, h * 0.78], [0, h], [-0.12, h * 0.78], [-0.32, h * 0.55]];
        k.flat(panel, 0.06, T, at, [-0.42, i * 0.46, 0]);
        const inner: Array<[number, number]> = panel.map(([px, py]) => [px * 0.62, py * 0.8 + 0.06]);
        k.flat(inner, 0.04, TD, [at[0] - sin(ang) * 0.04, at[1] + 0.02, at[2] - cos(ang) * 0.04], [-0.42, i * 0.46, 0]);
        // gold tip knob
        const tip: V3 = [at[0] + sin(ang) * sin(0.42) * h, at[1] + cos(0.42) * h, at[2] + cos(ang) * sin(0.42) * h];
        dot(k, 0.055, GOLD, tip);
      }
      k.sculpt(0.5, T, [0, 1.3, -0.3], { scale: [1.3, 0.75, 0.75], flat: 0.3, seg: 12 }); // team cape over the back of the mantle
      k.torus(0.6, 0.05, GOLD, [0, 1.32, 0], [PI / 2, 0, -PI * 0.05], false, PI * 1.1); // gold collar band
      k.detailOnly(() => k.bolts([0.36, 1.37, -0.36], [-0.36, 1.37, -0.36], 4, GOLD_L, 0.03));
    }),
    part(k, 'head', [0, 1.98, 0], () => {
      // the exposed, glowing brain (two lobes and folds) in a gold crown
      for (const sx of [1, -1]) k.sculpt(0.3, BRAIN, [sx * 0.15, 2.12, -0.04], { scale: [0.85, 0.82, 1.2], bulge: 0.1, seg: 12 });
      k.box(0.03, 0.2, 0.62, BRAIN_D, [0, 2.3, -0.04], undefined, false, 0.01); // central groove
      k.detailOnly(() => { for (const sx of [1, -1]) for (const z of [-0.2, 0.15]) taper(k, [[sx * 0.08, 2.3, z - 0.1], [sx * 0.26, 2.22, z], [sx * 0.3, 2.06, z + 0.04]], 0.025, 0.02, BRAIN_D, false, 4, 4); });
      k.sphere(0.2, '#ffd0f0', [0, 2.16, -0.04], [1.4, 0.9, 1.8], true); // inner light between the lobes
      // crown: gold rim, spikes, team gems
      k.torus(0.44, 0.07, GOLD, [0, 1.98, -0.04], [PI / 2, 0, 0]);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2, h = i === 0 ? 0.42 : 0.3;
        k.cone(0.07, h, GOLD, [sin(a) * 0.44, 2.04 + h / 2, cos(a) * 0.44 - 0.04], [cos(a) * 0.3, 0, -sin(a) * 0.3], 5);
        dot(k, 0.045, G, [sin(a) * 0.45, 2.05, cos(a) * 0.45 - 0.04], undefined, true);
      }
      k.light(0.13, 0.13, 0.08, G, [0, 2.06, 0.43], [0, 0, PI / 4]); // big forehead gem
      k.torus(0.1, 0.025, GOLD_L, [0, 2.06, 0.42]);
    }),
    // floating psychic halo
    part(k, 'halo', [0, 2.6, -0.04], () => {
      k.torus(0.46, 0.045, G, [0, 2.6, -0.04], [PI / 2 - 0.12, 0, 0], true);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; dot(k, 0.06, SPOT, [sin(a) * 0.46, 2.6 + cos(a) * 0.055, cos(a) * 0.46 - 0.04], undefined, true); }
    }),
    ...[0, 1].map((set) => part(k, set ? 'tentB' : 'tentA', [0, 1.0, 0], () => {
      for (let i = set; i < ground.length; i += 2) octoTentacle(k, ground[i], i === 2 || i === 3 ? 1.08 : 1);
    })),
    // raised tentacle with the sceptre (+x)
    part(k, 'armL', [0.32, 1.15, 0.3], () => {
      const pts: V3[] = [[0.3, 1.12, 0.28], [0.62, 1.0, 0.5], [0.84, 1.2, 0.62], [0.88, 1.48, 0.6], [0.74, 1.6, 0.6]];
      taper(k, pts, 0.17, 0.05, OCT);
      k.torus(0.13, 0.04, GOLD, [0.55, 1.03, 0.46], [0.2, 0.6, PI / 2]);
      // the sceptre: gold rod, team orb held in a gold claw
      k.cyl(0.035, 0.04, 1.3, GOLD_D, [0.86, 1.4, 0.64]);
      dot(k, 0.06, GOLD, [0.86, 0.75, 0.64]);
      k.cyl(0.08, 0.05, 0.12, GOLD, [0.86, 2.02, 0.64]);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2 + 0.4; k.cone(0.03, 0.2, GOLD, [0.86 + sin(a) * 0.1, 2.16, 0.64 + cos(a) * 0.1], [cos(a) * 0.5, 0, -sin(a) * 0.5], 4); }
      k.sphere(0.13, G, [0.86, 2.2, 0.64], undefined, true);
      k.detailOnly(() => k.torus(0.17, 0.018, GOLD_L, [0.86, 2.2, 0.64], [0.4, 0, 0.3]));
    }),
    // raised tentacle cradling a crackling psychic orb (-x)
    part(k, 'armR', [-0.32, 1.15, 0.3], () => {
      const pts: V3[] = [[-0.3, 1.12, 0.28], [-0.62, 1.02, 0.52], [-0.86, 1.18, 0.62], [-0.92, 1.38, 0.52], [-0.82, 1.42, 0.42]];
      taper(k, pts, 0.17, 0.05, OCT);
      k.torus(0.13, 0.04, GOLD, [-0.55, 1.05, 0.46], [0.2, -0.6, PI / 2]);
      k.sphere(0.17, SPOT, [-0.74, 1.5, 0.66], undefined, true);
      k.sphere(0.1, '#fff0fb', [-0.74, 1.5, 0.66], undefined, true);
      k.torus(0.23, 0.02, G, [-0.74, 1.5, 0.66], [0.9, 0.3, 0], true);
      k.detailOnly(() => k.torus(0.25, 0.016, SPOT, [-0.74, 1.5, 0.66], [-0.5, 0.8, 0], true));
    }),
  ];
}
const octoOverlord: ModelDef = {
  build: octoParts, height: 2.6, scale: 1.1, hover: 0.25, debris: [OCT, SPOT, GOLD, BRAIN], death: 'splat',
  anim(s, o) {
    const w = s.time * 2.6 + s.seed * 5;
    const a = strike(s, 0.55); // psychic blast: brain flares, sceptre thrusts forward
    const bob = sin(w) * 0.08;
    o.body = { rx: s.move * 0.14 - a * 0.18, sy: 1 + sin(w) * 0.025 + Math.max(0, a) * 0.05, ry: sin(s.time * 0.6 + s.seed) * 0.06 };
    o.head = { rx: -a * 0.15, ry: sin(s.time * 0.8 + s.seed * 3) * 0.12, s: 1 + Math.max(0, a) * 0.12 + sin(s.time * 3) * 0.015 };
    o.halo = { ry: s.time * 1.4, s: 1 + Math.max(0, a) * 0.3 };
    // tentacles ripple (faster when gliding forward)
    const sw = s.move ? s.phase * 0.8 : w;
    o.tentA = { ry: sin(sw) * 0.2, sy: 1 + sin(w) * 0.06, rx: s.move * 0.1 };
    o.tentB = { ry: -sin(sw + 1) * 0.2, sy: 1 - sin(w) * 0.06, rx: s.move * 0.1 };
    o.armL = { rx: -a * 0.7 + sin(w + 1) * 0.05, rz: sin(w * 0.7) * 0.05, pz: Math.max(0, a) * 0.15 };
    o.armR = { rx: -a * 0.4 + sin(w + 2) * 0.06, rz: -0.05 + sin(w * 0.8) * 0.06 };
    carry(o, ['body', 'head', 'halo', 'tentA', 'tentB', 'armL', 'armR'], bob);
    o.halo.py! += sin(s.time * 2) * 0.04;
  },
};

// ================================================================== JUNK GOLEM (Mythic)
// A towering scrap giant, built like a gorilla: a riveted boiler chest with a glowing furnace
// heart, team car-door pauldrons and a team banner on its back, exhaust stacks, a cyclops
// headlight eye under a crown of bent rebar, a tyre-stack arm and a huge wrecking fist.
const RUST = U.rust, RUST_D = U.rustD, RUST_L = '#e08a3a', TIRE = '#2a2a30', TIRE_L = '#44444e', BRASS = '#d9a441', MOLTEN = '#ffb43a', IRON = U.iron;
function golemParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.2, 0], () => {
      // hunched boiler torso: broad shoulders tapering to the hips
      k.sculpt(0.72, RUST, [0, 1.7, -0.02], { scale: [1.32, 0.98, 0.95], taper: 0.62, bulge: 0.12 });
      k.sculpt(0.45, RUST_D, [0, 1.12, 0.02], { scale: [1.2, 0.75, 1.0] }); // gut
      // furnace heart in the chest: iron frame, glowing team core, grill bars
      k.cyl(0.33, 0.33, 0.12, IRON, [0, 1.68, 0.64], [PI / 2 - 0.15, 0, 0], 16);
      k.torus(0.33, 0.06, BRASS, [0, 1.68, 0.68], [-0.15, 0, 0]);
      k.sphere(0.25, G, [0, 1.68, 0.66], [1, 1, 0.45], true);
      k.sphere(0.13, MOLTEN, [0, 1.68, 0.72], [1, 1, 0.5], true);
      for (const x of [-0.16, 0, 0.16]) k.box(0.045, 0.52, 0.05, IRON, [x, 1.68, 0.76], [-0.15, 0, 0], false, 0.015);
      k.detailOnly(() => k.bolts([-0.28, 1.95, 0.6], [0.28, 1.95, 0.6], 5, BRASS, 0.035));
      // welded plates on the chest and gut
      k.plate(0.38, 0.3, 0.07, RUST_L, [0.42, 1.38, 0.5], [0.1, 0.5, 0.15], BRASS);
      k.plate(0.32, 0.26, 0.07, '#8f939c', [-0.4, 1.36, 0.52], [0.1, -0.5, -0.2], BRASS);
      // tyre belt with tread
      k.torus(0.58, 0.17, TIRE, [0, 0.98, 0.02], [PI / 2, 0, 0]);
      k.detailOnly(() => { for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; k.box(0.07, 0.24, 0.07, TIRE_L, [sin(a) * 0.74, 0.98, cos(a) * 0.74 + 0.02], [0, a, 0], false, 0); } });
      k.box(0.24, 0.2, 0.1, BRASS, [0, 0.99, 0.76], undefined, false, 0.03); // buckle (a radiator cap)
      // back: a big team car-hood plate with a racing stripe, two exhaust stacks
      k.plate(1.05, 0.78, 0.1, T, [0, 1.78, -0.62], [0.22, PI, 0], BRASS);
      k.box(0.18, 0.8, 0.04, TL, [0, 1.79, -0.69], [0.22, 0, 0], false, 0.02);
      for (const sx of [1, -1]) {
        k.cyl(0.1, 0.12, 0.75, '#8f939c', [sx * 0.42, 2.25, -0.55], [-0.2, 0, sx * -0.12], 10);
        k.torus(0.11, 0.03, IRON, [sx * 0.45, 2.55, -0.61], [PI / 2 - 0.2, 0, sx * -0.12]);
        k.cyl(0.08, 0.08, 0.05, MOLTEN, [sx * 0.46, 2.62, -0.63], [-0.2, 0, sx * -0.12], 10, true);
      }
      // the team banner on a rebar pole, rising over the back
      k.cyl(0.04, 0.04, 1.9, IRON, [-0.3, 2.65, -0.82], [0.12, 0, 0.1], 6);
      dot(k, 0.08, BRASS, [-0.4, 3.6, -0.94]);
      const flag: Array<[number, number]> = [[0, 0], [0.9, 0.06], [0.8, -0.32], [0.95, -0.7], [0.55, -0.58], [0.3, -0.8], [0, -0.72]];
      k.flat(flag, 0.05, T, [-0.38, 3.48, -0.92], [0.12, 0.3, 0.1]);
      k.flat([[0, 0], [0.16, 0.16], [0, 0.32], [-0.16, 0.16]], 0.06, TL, [0.02, 3.0, -0.86], [0.12, 0.3, 0.1]);
      // shoulder mound / neck
      k.sculpt(0.36, RUST_D, [0, 2.15, 0.02], { scale: [1.5, 0.7, 1.1] });
      k.detailOnly(() => {
        k.bolts([-0.55, 1.4, -0.42], [-0.6, 1.95, -0.35], 4, BRASS, 0.03);
        k.bolts([0.55, 1.4, -0.42], [0.6, 1.95, -0.35], 4, BRASS, 0.03);
        k.tube([[0.5, 1.2, 0.45], [0.66, 1.0, 0.3], [0.62, 0.95, -0.1]], 0.03, '#8f939c'); // dangling chain/hose
      });
    }),
    part(k, 'head', [0, 2.18, 0.2], () => {
      // dented drum head sunk between the shoulders
      k.cyl(0.33, 0.36, 0.5, RUST_L, [0, 2.38, 0.28], [0.1, 0, 0], 14);
      k.cyl(0.34, 0.34, 0.05, IRON, [0, 2.63, 0.25], [0.1, 0, 0], 14);
      for (const y of [2.2, 2.5]) k.torus(0.36, 0.035, IRON, [0, y, 0.28 + (y - 2.38) * 0.1], [PI / 2 + 0.1, 0, 0]);
      // heavy brow and a bear-trap jaw
      k.box(0.62, 0.12, 0.2, IRON, [0, 2.5, 0.58], [0.2, 0, 0], false, 0.04);
      k.box(0.5, 0.16, 0.24, IRON, [0, 2.17, 0.56], [-0.1, 0, 0], false, 0.05);
      for (let i = 0; i < 5; i++) k.cone(0.035, 0.1, U.steelL, [-0.16 + i * 0.08, 2.27, 0.66], undefined, 4);
      // cyclops headlight eye
      k.cyl(0.15, 0.16, 0.1, BRASS, [0, 2.38, 0.61], [PI / 2, 0, 0], 14);
      k.sphere(0.12, G, [0, 2.38, 0.66], [1, 1, 0.5], true);
      dot(k, 0.05, '#ffffff', [0.04, 2.42, 0.71], [1, 1, 0.5], true);
      // crown of bent rebar, spark plugs and bottle-cap gems
      k.torus(0.35, 0.05, BRASS, [0, 2.68, 0.25], [PI / 2 + 0.1, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2 + 0.25, h = i % 2 ? 0.26 : 0.4;
        k.cone(0.05, h, i % 2 ? GOLD : BRASS, [sin(a) * 0.33, 2.7 + h / 2, cos(a) * 0.33 + 0.25], [cos(a) * 0.35, 0, -sin(a) * 0.35], 4);
        if (!(i % 2)) dot(k, 0.05, G, [sin(a) * 0.36, 2.74, cos(a) * 0.36 + 0.25], undefined, true);
      }
      k.cone(0.03, 0.45, IRON, [0.22, 2.95, 0.12], [-0.3, 0, -0.5], 4); // bent antenna
      dot(k, 0.04, MOLTEN, [0.33, 3.15, 0.05], undefined, true);
    }),
    // +x: team car-door pauldron, pipe arm, huge iron wrecking fist with glowing knuckles
    part(k, 'armL', [0.85, 1.95, 0], () => {
      k.sculpt(0.3, IRON, [0.9, 1.92, 0], { scale: [1, 1, 1] });
      k.plate(0.62, 0.18, 0.62, T, [0.98, 2.16, -0.02], [0, 0, -0.4], BRASS);
      k.plate(0.5, 0.12, 0.5, TD, [1.02, 2.27, -0.02], [0, 0, -0.45], BRASS);
      k.cyl(0.14, 0.16, 0.55, '#8f939c', [1.0, 1.55, 0.03], [0, 0, 0.08], 10);
      k.detailOnly(() => k.tube([[0.9, 1.7, -0.15], [1.12, 1.4, -0.18], [1.08, 1.1, -0.12]], 0.035, TIRE));
      k.sculpt(0.27, RUST, [1.04, 1.1, 0.06], { scale: [1, 1.35, 1], taper: 1.3 }); // forearm
      k.torus(0.24, 0.05, IRON, [1.04, 0.92, 0.06], [PI / 2, 0, 0]);
      k.fist([1.06, 0.62, 0.1], 0.62, IRON, 1);
      for (const x of [0.88, 1.06, 1.24]) k.cone(0.06, 0.16, U.steelL, [x, 0.74, 0.44], [PI / 2, 0, 0], 5);
      k.light(0.42, 0.06, 0.05, G, [1.06, 0.58, 0.42]);
    }),
    // -x: stacked-tyre arm ending in a riveted anvil fist
    part(k, 'armR', [-0.85, 1.95, 0], () => {
      k.sculpt(0.3, IRON, [-0.9, 1.92, 0]);
      k.plate(0.62, 0.18, 0.62, T, [-0.98, 2.16, -0.02], [0, 0, 0.4], BRASS);
      k.plate(0.5, 0.12, 0.5, TD, [-1.02, 2.27, -0.02], [0, 0, 0.45], BRASS);
      for (let i = 0; i < 4; i++) k.torus(0.2 + i * 0.012, 0.1, TIRE, [-1.0, 1.62 - i * 0.2, 0.04], [PI / 2, 0, 0]);
      k.cyl(0.08, 0.08, 0.8, IRON, [-1.0, 1.3, 0.04], undefined, 8);
      k.chunk(0.56, 0.5, 0.58, '#8f939c', [-1.06, 0.7, 0.1]);
      k.plate(0.6, 0.18, 0.62, RUST, [-1.06, 0.98, 0.1], undefined, BRASS);
      k.detailOnly(() => k.bolts([-1.3, 0.62, 0.4], [-0.82, 0.62, 0.4], 4, BRASS, 0.035));
      k.cone(0.07, 0.2, U.steelL, [-1.06, 0.38, 0.1], [PI, 0, 0], 5);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.36, 0.95, 0], () => {
      k.sculpt(0.26, RUST_D, [sx * 0.38, 0.78, 0], { scale: [1, 1.0, 1] });
      k.cyl(0.15, 0.18, 0.45, '#8f939c', [sx * 0.38, 0.45, 0.02], undefined, 10);
      k.torus(0.17, 0.04, IRON, [sx * 0.38, 0.55, 0.02], [PI / 2, 0, 0]);
      // big iron feet with a team stripe
      k.chunk(0.5, 0.3, 0.72, IRON, [sx * 0.4, 0.15, 0.1]);
      k.box(0.52, 0.08, 0.6, T, [sx * 0.4, 0.29, 0.06], undefined, false, 0.03);
      for (const dx of [-0.15, 0, 0.15]) k.cone(0.05, 0.12, U.steelL, [sx * 0.4 + dx, 0.1, 0.47], [PI / 2, 0, 0], 4);
    })),
  ];
}
const junkGolem: ModelDef = {
  gait: { legLen: 0.95, swing: 0.32 }, build: golemParts, height: 3.0, scale: 1.15, debris: [RUST, TIRE, BRASS, '#8f939c'], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.32, 0.16, 0.1, 0.1);
    // heavy gorilla arms swing from the shoulders
    o.armL = { rx: (o.armL?.rx ?? 0) * 1.2, rz: 0.08 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 1.2, rz: -0.08 };
    // idle: chest heaves, furnace breathing
    const idle = 1 - s.move;
    o.body!.rx = (o.body!.rx ?? 0) + 0.06 + sin(s.time * 1.8 + s.seed) * 0.02 * idle;
    // double-fisted slam: both arms wind back, then smash down in front
    const a = strike(s, 0.65);
    o.armL.rx! -= a * 1.7; o.armR.rx! -= a * 1.7;
    o.armL.rz! += Math.max(0, -a) * 0.3; o.armR.rz! -= Math.max(0, -a) * 0.3;
    punchBody(o, a, 0.22);
    o.head!.rx = (o.head!.rx ?? 0) + a * 0.15;
  },
};

// ================================================================== STORM WYRM (Mythic)
// A storm dragon: slate-blue scales with glowing veins and runes, a horned head with a crown of
// lightning, team-coloured war-armour and huge team-coloured wing membranes, a lightning tail.
// Same parts/pivots as before (the scanned model uses the same poses).
const SCALE = '#2d4f86', SCALE_D = '#1d3049', SCALE_M = '#3a64a6', SCALE_L = '#5f8fd0', BELLY = '#8fb4e0', HORN = '#e6f4ff', BOLT = '#9ff6ff';
function wyrmParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.85, 0], () => {
      k.sculpt(0.6, SCALE, [0, 0.92, 0.0], { scale: [0.95, 0.8, 1.45], bulge: 0.1 }); // chest + barrel
      k.sculpt(0.4, SCALE, [0, 0.86, -0.55], { scale: [0.9, 0.8, 1.2], taper: 0.8 }); // haunches
      k.sculpt(0.36, BELLY, [0, 0.72, 0.3], { scale: [0.95, 0.7, 1.4] }); // pale underbelly
      // pale belly bands
      for (let i = 0; i < 6; i++) k.box(0.5 - i * 0.04, 0.06, 0.18, BELLY, [0, 0.5 + i * 0.015, 0.55 - i * 0.2], [0.18 - i * 0.06, 0, 0], false, 0.025);
      // neck (tapering into the head)
      taper(k, [[0, 1.0, 0.5], [0, 1.18, 0.75], [0, 1.38, 0.95]], 0.3, 0.2, SCALE);
      taper(k, [[0, 0.98, 0.62], [0, 1.14, 0.86], [0, 1.3, 1.04]], 0.2, 0.15, BELLY, false, 6, 6); // pale throat
      for (let i = 0; i < 3; i++) k.box(0.24, 0.05, 0.12, '#b8d4f4', [0, 1.02 + i * 0.13, 0.86 + i * 0.1], [-0.6, 0, 0], false, 0.02);
      // team war-armour: chest plate, saddle plate on the back with gold rivets
      k.sculpt(0.3, T, [0, 0.98, 0.7], { scale: [1.25, 1.05, 0.55], rot: [-0.5, 0, 0] }); // team breastplate
      k.light(0.1, 0.1, 0.05, G, [0, 1.0, 0.88], [-0.5, 0, PI / 4]);
      k.sculpt(0.5, TD, [0, 1.22, -0.08], { scale: [1.2, 0.36, 1.3] }); // saddle blanket
      k.sculpt(0.4, T, [0, 1.3, -0.06], { scale: [1.05, 0.38, 1.15], bulge: 0.1 }); // armoured saddle
      k.sculpt(0.16, GOLD, [0, 1.42, 0.3], { scale: [1.2, 0.8, 0.7] }); // pommel
      k.light(0.14, 0.14, 0.06, G, [0, 1.44, -0.06], [PI / 2, 0, PI / 4]);
      k.detailOnly(() => { for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; dot(k, 0.03, GOLD_L, [sin(a) * 0.4, 1.32, cos(a) * 0.44 - 0.06]); } });
      for (const sx of [1, -1]) k.box(0.08, 0.5, 0.18, TD, [sx * 0.5, 1.15, -0.05], [0, 0, sx * -0.4], false, 0.03); // saddle skirts
      // dorsal spines (white horn), back to the tail
      for (let i = 0; i < 4; i++) k.cone(0.07 - i * 0.008, 0.3 - i * 0.03, HORN, [0, 1.28 - i * 0.05, -0.58 - i * 0.18], [-0.7, 0, 0], 5);
      for (let i = 0; i < 2; i++) k.cone(0.06, 0.22, HORN, [0, 1.32 + i * 0.05, 0.5 + i * 0.16], [-0.6, 0, 0], 5);
      // glowing veins and runes over the flanks
      for (const sx of [1, -1]) {
        k.tube([[sx * 0.55, 1.02, 0.38], [sx * 0.6, 0.86, 0.0], [sx * 0.5, 0.78, -0.4], [sx * 0.42, 0.84, -0.75]], 0.042, G, true);
        k.tube([[sx * 0.49, 1.14, 0.12], [sx * 0.59, 0.96, -0.2], [sx * 0.54, 0.98, -0.42]], 0.034, BOLT, true);
        k.tube([[sx * 0.2, 1.22, 0.62], [sx * 0.26, 1.12, 0.78], [sx * 0.2, 1.28, 0.92]], 0.03, G, true); // neck vein
        rune(k, [sx * 0.6, 0.82, 0.22], 0.12, BOLT, sx * PI / 2);
        k.detailOnly(() => rune(k, [sx * 0.52, 0.84, -0.6], 0.09, G, sx * PI / 2));
      }
      // folded legs with white talons
      for (const [sx, z] of [[1, 0.42], [-1, 0.42], [1, -0.5], [-1, -0.5]] as const) {
        k.sculpt(0.2, SCALE_M, [sx * 0.42, 0.62, z], { scale: [0.85, 1.2, 1.05] });
        taper(k, [[sx * 0.44, 0.5, z], [sx * 0.46, 0.26, z + 0.1], [sx * 0.44, 0.14, z + 0.24]], 0.1, 0.07, SCALE, false, 5);
        k.detailOnly(() => k.plate(0.16, 0.16, 0.05, T, [sx * 0.52, 0.65, z + 0.05], [0, sx * PI / 2, 0], GOLD));
        for (const dx of [-0.06, 0, 0.06]) k.cone(0.03, 0.12, HORN, [sx * 0.44 + dx, 0.11, z + 0.34], [1.5, 0, 0], 4);
      }
    }),
    part(k, 'head', [0, 1.4, 0.95], () => {
      // skull, long snout with nostrils, underjaw with fangs
      k.sculpt(0.27, SCALE, [0, 1.5, 1.1], { scale: [1.05, 0.88, 1.2], taper: 0.85 });
      k.sculpt(0.2, SCALE, [0, 1.44, 1.42], { scale: [0.85, 0.6, 1.5], bulge: 0.1, taper: 1.05 });
      k.sculpt(0.16, SCALE_M, [0, 1.32, 1.38], { scale: [0.85, 0.42, 1.5] }); // jaw
      k.sculpt(0.1, BELLY, [0, 1.31, 1.42], { scale: [0.8, 0.35, 1.4] }); // pale chin
      for (const sx of [1, -1]) {
        k.cone(0.03, 0.1, HORN, [sx * 0.1, 1.36, 1.64], [PI, 0, 0], 4); // fangs
        dot(k, 0.03, SCALE_D, [sx * 0.07, 1.5, 1.71], [1, 0.6, 0.6]); // nostrils
        // glowing angry eyes under a horned brow
        k.box(0.17, 0.075, 0.08, BOLT, [sx * 0.15, 1.56, 1.3], [0, sx * 0.5, sx * -0.25], true, 0.02);
        k.box(0.2, 0.07, 0.2, SCALE_D, [sx * 0.15, 1.63, 1.25], [0.2, sx * 0.35, sx * -0.35], false, 0.03);
        // big swept-back horns
        taper(k, [[sx * 0.14, 1.62, 1.08], [sx * 0.24, 1.8, 0.92], [sx * 0.3, 1.9, 0.72], [sx * 0.28, 2.04, 0.58]], 0.08, 0.015, HORN);
        taper(k, [[sx * 0.22, 1.48, 1.04], [sx * 0.36, 1.48, 0.9], [sx * 0.42, 1.55, 0.78]], 0.05, 0.012, HORN, false, 6); // cheek horns
        k.detailOnly(() => k.tufts([sx * 0.24, 1.42, 1.0], 3, 0.035, 0.18, SCALE_L, [sx * 1, -0.2, -0.8], 0.4, 3 + sx));
      }
      // team brow plate and a crown of lightning between the horns
      k.plate(0.28, 0.24, 0.06, T, [0, 1.68, 1.22], [-0.7, 0, 0], GOLD);
      for (let i = -1; i <= 1; i++) k.flat(boltPts(0.34 - Math.abs(i) * 0.08, 0.07), 0.04, BOLT, [i * 0.12, 1.72, 1.06 - Math.abs(i) * 0.04], [-0.25, 0, -i * 0.35], true);
      for (let i = 0; i < 3; i++) k.cone(0.04, 0.14, HORN, [0, 1.66, 0.98 - i * 0.1], [-0.6, 0, 0], 4); // crest
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.42, 1.18, 0.2], () => {
      // wing: arm bone, three finger spars and a team membrane with a scalloped trailing edge
      const tilt = 0.5, sh: V3 = [sx * 0.42, 1.18, 0.2];
      const wp = (px: number, pz: number, dy = 0): V3 => [sh[0] + sx * px * cos(tilt), sh[1] + px * sin(tilt) + dy, sh[2] + pz];
      const el = wp(0.62, -0.08), tip = wp(1.32, -0.22);
      const fingers = [wp(1.5, -0.62), wp(1.18, -0.9), wp(0.72, -0.82)];
      const mem: Array<[number, number]> = [[0.02, 0.05], [0.62, -0.04], [1.32, -0.22], [1.44, -0.4], [1.5, -0.62], [1.28, -0.66], [1.18, -0.9], [0.96, -0.76], [0.72, -0.82], [0.48, -0.6], [0.1, -0.5]];
      k.flat(mem.map(([px, pz]) => [sx * px, pz] as [number, number]), 0.05, T, sh, [PI / 2, 0, sx * tilt]);
      const memIn: Array<[number, number]> = [[0.12, -0.02], [0.62, -0.1], [1.2, -0.28], [1.3, -0.5], [1.12, -0.6], [0.9, -0.66], [0.66, -0.66], [0.4, -0.5], [0.16, -0.4]];
      k.flat(memIn.map(([px, pz]) => [sx * px, pz] as [number, number]), 0.03, TD, [sh[0], sh[1] - 0.035, sh[2]], [PI / 2, 0, sx * tilt]);
      taper(k, [sh, el, tip], 0.1, 0.04, SCALE_M);
      for (const f of fingers) taper(k, [el, f], 0.05, 0.015, SCALE_M, false, 4);
      k.sphere(0.08, SCALE_M, el);
      // glowing veins in the membrane
      k.tube([wp(0.7, -0.2, 0.03), wp(1.0, -0.4, 0.03), wp(1.12, -0.62, 0.03)], 0.03, BOLT, true);
      k.tube([wp(0.5, -0.15, 0.03), wp(0.62, -0.45, 0.03), wp(0.58, -0.62, 0.03)], 0.026, G, true);
      k.cone(0.05, 0.2, HORN, [tip[0] + sx * 0.06, tip[1] + 0.06, tip[2]], [0, 0, sx * -0.9], 5); // wing claw
      k.cone(0.04, 0.14, HORN, [el[0], el[1] + 0.08, el[2]], [0, 0, sx * -0.4], 4);
    })),
    part(k, 'tail', [0, 0.85, -0.55], () => {
      const pts: V3[] = [[0, 0.88, -0.6], [0, 0.78, -1.0], [0, 0.72, -1.4], [0, 0.8, -1.75], [0, 0.92, -2.0]];
      taper(k, pts, 0.2, 0.05, SCALE, false, hi(k) ? 14 : 7);
      for (const [x, y, z] of along(pts, 5, 0.08, 0.8)) k.cone(0.05, 0.18, HORN, [x, y + 0.1, z], [-0.7, 0, 0], 4);
      // a team fin and the glowing lightning-bolt tip
      k.flat([[0, 0], [0.22, -0.1], [0.3, -0.34], [0, -0.22], [-0.3, -0.34], [-0.22, -0.1]], 0.04, TD, [0, 0.93, -1.95], [PI / 2 - 0.3, 0, 0]);
      k.flat(boltPts(0.55, 0.14), 0.05, BOLT, [0, 0.95, -2.02], [-0.9, 0, 0.2], true);
      for (const sx of [1, -1]) k.tube([[sx * 0.14, 0.84, -0.8], [sx * 0.12, 0.76, -1.2], [sx * 0.08, 0.8, -1.55], [sx * 0.04, 0.9, -1.85]], 0.03, G, true);
    }),
  ];
}
const stormWyrm: ModelDef = {
  build: wyrmParts, height: 2.2, scale: 1.0, hover: 1.7, debris: [SCALE, '#2f7dff', HORN, BOLT], death: 'shatter',
  anim(s, o) {
    const dive = s.dive ?? 0;
    const a = strike(s, 0.7); // lightning breath: head rears then lunges, wings flare
    // slow, powerful wing beats (faster while climbing in a dive); the downstroke lifts the body
    const beat = s.time * (dive ? 6 : 2.6) + s.seed * 6;
    const flap = sin(beat);
    const tuck = dive > 0.45 ? Math.min(1, (dive - 0.45) * 4) : 0; // wings swept back for the plunge
    const wing = (0.15 + flap * 0.62) * (1 - tuck) + tuck * -0.9 + a * 0.35;
    o.armL = { rz: wing, rx: -tuck * 0.6 - a * 0.2 };
    o.armR = { rz: -wing, rx: -tuck * 0.6 - a * 0.2 };
    // hover bob in time with the wings; pitch into the flight; bank into turns
    const turn = Math.max(-1.5, Math.min(1.5, s.turn ?? 0));
    const bob = -flap * 0.1 + sin(s.time * 1.3 + s.seed) * 0.05;
    o.body = { rx: s.move * 0.18 - a * 0.12 + tuck * 0.5, rz: -turn * 0.28 };
    o.head = { rx: -a * 0.45 + sin(s.time * 1.1 + s.seed) * 0.06 + tuck * 0.3, ry: sin(s.time * 0.7 + s.seed * 3) * 0.18 - turn * 0.2, rz: -turn * 0.15 };
    o.tail = { ry: sin(s.time * 1.6 + s.seed) * 0.35 + turn * 0.35, rx: sin(s.time * 1.1) * 0.12 + tuck * 0.3, rz: -turn * 0.2 };
    o.armL.rx! += -turn * 0.0; o.armL.rz! += -turn * 0.18; o.armR.rz! += -turn * 0.18; // wings follow the bank
    carry(o, ['body', 'head', 'armL', 'armR', 'tail'], bob);
  },
};

// ================================================================== VOID COLOSSUS (Mythic)
// A cosmic stone giant: dark rock plates split by violet void-light, a blazing star in its
// chest, team crystals bursting from the shoulders and back, a crown of floating crystals and
// a halo of orbiting rock shards behind its head.
const ROCK = '#4a4458', ROCK_D = '#2f2a3c', ROCK_L = '#6e6688', VOID = '#b56cff', VOID_L = '#e6c8ff', STAR = '#fff4ff';
function colossusParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      // the void star blazing through a split chest
      k.sculpt(0.42, VOID, [0, 1.75, 0.08], { scale: [1.2, 1.2, 0.85] });
      k.sphere(0.25, VOID_L, [0, 1.78, 0.4], [1, 1, 0.5], true);
      k.sphere(0.13, STAR, [0, 1.78, 0.5], [1, 1, 0.5], true);
      k.torus(0.34, 0.035, G, [0, 1.78, 0.44], undefined, true);
      // chest: two big faceted pectoral rocks leaving the core visible, collar slab, belly, hips
      for (const sx of [1, -1]) rock(k, 0.5, ROCK, [sx * 0.46, 1.95, 0.0], [0.85, 1.0, 1.0], [0.1, sx * 0.3, sx * 0.2], 2 + sx);
      rock(k, 0.55, ROCK_D, [0, 2.3, -0.12], [1.35, 0.6, 0.95], [0.1, 0.3, 0], 5);
      rock(k, 0.5, ROCK_D, [0, 1.3, 0.0], [1.05, 0.75, 0.85], [0, 0.5, 0], 6);
      rock(k, 0.45, ROCK, [0, 0.92, 0], [1.05, 0.6, 0.85], [0, 0.2, 0], 7);
      // team loincloth front and back, gold belt
      for (const z of [0.36, -0.36]) k.flat([[-0.26, 0], [0.26, 0], [0.22, -0.52], [0.06, -0.44], [0, -0.58], [-0.08, -0.46], [-0.22, -0.52]], 0.04, T, [0, 0.95, z], [z > 0 ? 0.12 : -0.12, 0, 0]);
      k.torus(0.44, 0.055, GOLD, [0, 1.0, 0], [PI / 2, 0, 0]);
      k.light(0.12, 0.12, 0.05, G, [0, 1.0, 0.47], [0, 0, PI / 4]);
      // void seams between the plates
      for (const [a, b] of [[[0.1, 2.2, 0.45], [0.05, 1.45, 0.42]], [[-0.1, 2.2, 0.45], [-0.05, 1.45, 0.42]], [[0.35, 1.12, 0.36], [-0.35, 1.12, 0.36]]] as Array<[V3, V3]>) k.tube([a, b], 0.03, VOID, true);
      // team crystals bursting from the back (big, readable from behind and above)
      for (const [x, y, z, r, h, rx, rz] of [[0, 2.35, -0.45, 0.17, 0.95, -0.55, 0], [0.34, 2.2, -0.45, 0.13, 0.7, -0.6, -0.45], [-0.34, 2.2, -0.45, 0.13, 0.7, -0.6, 0.45], [0.18, 1.8, -0.5, 0.11, 0.5, -0.95, -0.2], [-0.2, 1.75, -0.5, 0.1, 0.45, -0.95, 0.3]]) crystal(k, [x, y, z], r, h, T, [rx, 0, rz]);
      k.detailOnly(() => {
        for (const [x, y, z] of [[0.6, 1.6, 0.4], [-0.55, 2.1, 0.42], [0.25, 1.15, 0.4], [-0.3, 1.32, 0.4]]) dot(k, 0.025, STAR, [x, y, z], undefined, true);
        rune(k, [0.48, 2.02, 0.45], 0.1, G, 0.3, 0);
        rune(k, [-0.48, 2.02, 0.45], 0.1, G, -0.3, 0);
        rune(k, [0, 1.4, -0.42], 0.12, G, PI, 0);
      });
    }),
    // halo of orbiting rock shards and a void ring behind the head
    part(k, 'halo', [0, 2.8, -0.42], () => {
      k.torus(0.66, 0.04, VOID, [0, 2.8, -0.42], undefined, true);
      k.torus(0.54, 0.022, G, [0, 2.8, -0.44], undefined, true);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        if (i % 2) rock(k, 0.12, ROCK_L, [sin(a) * 0.66, 2.8 + cos(a) * 0.66, -0.42], [1, 1.2, 0.8], [0.3, 0.2, a], i);
        else crystal(k, [sin(a) * 0.62, 2.8 + cos(a) * 0.62, -0.42], 0.07, 0.3, T, [0, 0, -a]);
      }
    }),
    part(k, 'head', [0, 2.4, 0.12], () => {
      // small, heavy head sunk between the shoulders: brow ridge, glowing eyes, glowing mouth slit
      rock(k, 0.32, ROCK_L, [0, 2.66, 0.3], [0.95, 0.9, 0.9], [0, 0.3, 0], 11);
      rock(k, 0.2, ROCK_D, [0, 2.8, 0.5], [1.6, 0.45, 0.7], [0.2, 0, 0], 12);
      rock(k, 0.21, ROCK_D, [0, 2.46, 0.44], [1.25, 0.55, 0.85], [0, 0.4, 0], 13); // jaw
      for (const sx of [1, -1]) k.light(0.15, 0.08, 0.05, G, [sx * 0.13, 2.69, 0.58], [0, 0, sx * -0.25]);
      k.light(0.22, 0.04, 0.04, VOID, [0, 2.54, 0.62]);
      // crown of floating crystals (team) around a violet gem
      for (let i = -2; i <= 2; i++) crystal(k, [i * 0.13, 2.98 + (2 - Math.abs(i)) * 0.04, 0.28], 0.065, 0.3 + (2 - Math.abs(i)) * 0.1, T, [0, 0, -i * 0.28]);
      k.sphere(0.07, VOID_L, [0, 2.97, 0.46], undefined, true);
      for (const sx of [1, -1]) k.cone(0.09, 0.34, ROCK_D, [sx * 0.32, 2.88, 0.26], [-0.2, 0, sx * -0.7], 5); // horns
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.85, 2.2, 0], () => {
      // huge shoulder boulder with a team crystal cluster
      rock(k, 0.42, ROCK_L, [sx * 0.98, 2.32, 0], [1.0, 0.85, 1.0], [0.2, 0.3, sx * -0.25], 20 + sx);
      crystal(k, [sx * 1.02, 2.6, -0.05], 0.14, 0.6, T, [0, 0, sx * -0.4]);
      crystal(k, [sx * 1.2, 2.5, 0.12], 0.1, 0.42, T, [0.4, 0, sx * -0.9]);
      crystal(k, [sx * 0.85, 2.6, -0.22], 0.09, 0.38, TL, [-0.4, 0, sx * -0.1]);
      rock(k, 0.27, ROCK, [sx * 1.03, 1.78, 0.02], [0.9, 1.25, 0.9], [0, 0, sx * 0.08], 22 + sx);
      k.sphere(0.15, VOID, [sx * 1.05, 1.44, 0.04], [1, 0.6, 1], true); // glowing elbow joint
      rock(k, 0.28, ROCK_D, [sx * 1.06, 1.15, 0.06], [0.95, 1.0, 0.95], [0, 0.4, 0], 24 + sx);
      // huge fist with a glowing rune
      rock(k, 0.4, ROCK_L, [sx * 1.08, 0.72, 0.12], [1.0, 0.9, 1.0], [0.15, sx * 0.25, 0], 26 + sx);
      k.light(0.2, 0.2, 0.04, G, [sx * 1.08, 0.74, 0.5], [0, 0, PI / 4]);
      k.tube([[sx * 0.82, 0.9, 0.42], [sx * 1.08, 0.82, 0.48], [sx * 1.34, 0.95, 0.4]], 0.025, VOID, true);
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.36, 0.8, 0], () => {
      rock(k, 0.3, ROCK_D, [sx * 0.4, 0.56, 0], [0.95, 1.0, 0.95], [0, 0.5, 0], 30 + sx);
      k.sphere(0.12, VOID, [sx * 0.4, 0.3, 0.02], [1, 0.5, 1], true);
      rock(k, 0.34, ROCK, [sx * 0.42, 0.15, 0.1], [1.0, 0.45, 1.2], undefined, 32 + sx);
      k.light(0.16, 0.05, 0.04, G, [sx * 0.42, 0.18, 0.5]);
    })),
  ];
}
const voidColossus: ModelDef = {
  gait: { legLen: 0.8, swing: 0.28 }, build: colossusParts, height: 3.4, scale: 1.25, debris: [ROCK, ROCK_D, VOID, '#2f7dff'], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.28, 0.08, 0.06, 0.06);
    const a = strike(s, 0.8); // both fists rise and hammer down
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.9 - a * 1.4, rz: 0.05 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.9 - a * 1.4, rz: -0.05 };
    punchBody(o, a, 0.15);
    o.head = { rx: (o.head?.rx ?? 0) + a * 0.12, ry: (o.head?.ry ?? 0) * 0.6 };
    o.halo = { rz: s.time * 0.6, py: (o.body?.py ?? 0) + sin(s.time * 1.5 + s.seed) * 0.05, s: 1 + Math.max(0, a) * 0.12 };
  },
};
// the shard the Colossus sheds: a little rock imp with a team crystal back and one void eye
function shardParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.5, 0], () => {
      rock(k, 0.34, ROCK, [0, 0.62, 0], [0.95, 0.95, 0.85], [0.1, 0.3, 0.05], 3);
      rock(k, 0.22, ROCK_D, [0, 0.92, -0.02], [1.2, 0.55, 1.0], [0.2, 0.1, 0], 4);
      k.sphere(0.13, '#fbfbf6', [0, 0.68, 0.26], [1, 1.1, 0.5]);
      k.sphere(0.08, VOID, [0, 0.68, 0.31], [1, 1.1, 0.5], true);
      dot(k, 0.035, STAR, [0.03, 0.72, 0.35], undefined, true);
      brows(k, [0, 0.84, 0.3], 0.07, 0.16, ROCK_D, 0.35);
      for (const [x, z, h, rz, rx] of [[0, -0.12, 0.55, 0, -0.35], [0.18, -0.08, 0.4, -0.5, -0.25], [-0.2, -0.06, 0.36, 0.6, -0.3]]) crystal(k, [x, 0.95, z], 0.1, h, T, [rx, 0, rz]);
      k.light(0.16, 0.04, 0.03, VOID, [0, 0.47, 0.3]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.17, 0.35, 0], () => {
      rock(k, 0.15, ROCK_D, [sx * 0.18, 0.13, 0.04], [1, 0.9, 1.2], undefined, 5 + sx);
    })),
  ];
}
const voidShard: ModelDef = {
  gait: { legLen: 0.35, swing: 0.5 }, build: shardParts, height: 1.3, scale: 1.3, debris: [ROCK, VOID, '#2f7dff'], death: 'shatter',
  anim(s, o) {
    const m = s.move, sw = sin(s.phase);
    const a = strike(s, 0.4);
    o.legL = { rx: sw * 0.5 * m }; o.legR = { rx: -sw * 0.5 * m };
    o.body = { py: Math.abs(sw) * 0.08 * m + sin(s.time * 3 + s.seed * 5) * 0.02, rz: sw * 0.12 * m, rx: a * 0.45 };
  },
};

// ================================================================== PHOENIX (Mythic)
// A blazing firebird: a flame-orange body with a white-hot heart, layered flame wings (team
// coverts, orange flight feathers, glowing yellow tips), a fiery crest in a gold crown, and long
// tail plumes with glowing eye-spots.
const FLAME = '#ff7a1a', FLAME_L = '#ffd23d', FLAME_D = '#d8361a', EMBER = '#fff0a8', FIRE = '#ff9a2a';
function phoenixWing(k: Kit, sx: 1 | -1) {
  // three clean tiers of broad rounded feathers fanning out in an arc from the wing root:
  // long glowing yellow tips underneath, orange flight feathers, team coverts on top
  const fan = (n: number, len: number, w: number, color: string, y: number, out: number, glow: boolean, from = 0.1, to = 1.25) => {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), yaw = sx * (PI / 2 - from + t * (to + from) - 0.0);
      const root: V3 = [sx * (0.26 + out * (1 - t * 0.5)), y - t * 0.02, 0.04 - t * 0.08];
      teardrop(k, root, len * (1 - t * 0.28), w, 0.035, color, yaw, 0.45 - t * 0.15, glow);
    }
  };
  fan(5, 0.98, 0.17, FLAME_L, 0.88, 0.16, true);
  fan(5, 0.72, 0.17, FLAME, 0.93, 0.1, false);
  fan(4, 0.44, 0.16, T, 0.98, 0.02, false, 0.05, 1.1);
  k.detailOnly(() => fan(4, 0.3, 0.1, TD, 1.01, 0.0, false, 0.0, 0.9));
  k.sculpt(0.12, FLAME, [sx * 0.26, 0.94, 0.02], { scale: [1.6, 0.8, 1] }); // wing root
}
function phoenixParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.7, 0], () => {
      k.sculpt(0.34, FLAME, [0, 0.74, -0.04], { scale: [0.8, 0.9, 1.25], bulge: 0.15, taper: 0.8 }); // body
      k.sculpt(0.23, FLAME_L, [0, 0.7, 0.16], { scale: [0.85, 1.0, 0.8], bulge: 0.2 }); // breast
      k.flat(flamePts(0.24, 0.08), 0.04, EMBER, [0, 0.6, 0.34], [-0.15, 0, 0], true); // a flame emblem burning on the breast
      // team gorget with gold trim around the neck
      k.torus(0.18, 0.06, T, [0, 0.88, 0.18], [PI / 2 - 0.6, 0, 0]);
      k.torus(0.2, 0.02, GOLD, [0, 0.86, 0.2], [PI / 2 - 0.6, 0, 0]);
      k.light(0.08, 0.08, 0.05, G, [0, 0.82, 0.37], [0, 0, PI / 4]);
      // flames rising off the back
      for (let i = 0; i < 3; i++) teardrop(k, [(i - 1) * 0.12, 0.9, -0.14], 0.36 - Math.abs(i - 1) * 0.08, 0.07, 0.06, i === 1 ? FLAME_L : FIRE, PI + (i - 1) * 0.4, 1.0, true);
      // team back mantle feathers
      for (let i = 0; i < 3; i++) feather(k, [(i - 1) * 0.1, 0.92, 0.06], 0.42, 0.12, i === 1 ? T : TD, PI + (i - 1) * 0.35, -0.25, 0.05);
      // legs tucked under with gold talons
      for (const sx of [1, -1]) {
        taper(k, [[sx * 0.1, 0.5, 0.02], [sx * 0.12, 0.36, -0.04], [sx * 0.12, 0.3, -0.14]], 0.05, 0.03, FLAME_D, false, 4, 5);
        for (const dx of [-0.03, 0.03]) k.cone(0.02, 0.08, GOLD, [sx * 0.12 + dx, 0.28, -0.2], [-1.5, 0, 0], 4);
      }
    }),
    part(k, 'head', [0, 0.94, 0.28], () => {
      k.sculpt(0.23, FLAME, [0, 1.1, 0.34], { scale: [1, 0.98, 1.05], bulge: 0.1 });
      k.sculpt(0.1, FLAME_L, [0, 1.0, 0.5], { scale: [1.3, 0.7, 0.8] }); // pale throat
      // hooked gold beak
      k.cone(0.08, 0.22, GOLD, [0, 1.05, 0.68], [PI / 2 + 0.25, 0, 0], 8);
      k.sculpt(0.075, GOLD_D, [0, 1.0, 0.6], { scale: [0.9, 0.6, 1.2] });
      // fierce glossy eyes (no whites), a glint each, and angled brows
      for (const sx of [1, -1]) {
        k.sphere(0.058, '#2a0c08', [sx * 0.105, 1.14, 0.55], [0.85, 1.15, 0.5]);
        dot(k, 0.02, '#ffffff', [sx * 0.105 + 0.015, 1.165, 0.585], undefined, true);
      }
      brows(k, [0, 1.215, 0.56], 0.1, 0.12, FLAME_D, 0.5, 0.2);
      // gold crown with a team gem, and a crest of flame feathers rising through it
      k.torus(0.14, 0.032, GOLD, [0, 1.3, 0.28], [PI / 2 + 0.2, 0, 0]);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; k.cone(0.032, 0.13, GOLD, [sin(a) * 0.14, 1.36, cos(a) * 0.14 + 0.28], [cos(a) * 0.3, 0, -sin(a) * 0.3], 4); }
      k.light(0.08, 0.08, 0.04, G, [0, 1.31, 0.43], [0.2, 0, PI / 4]);
      // crest: chunky flame teardrops rising, each curling back into a smaller lick
      for (let i = 0; i < 4; i++) {
        const o = i - 1.5, base: V3 = [o * 0.07, 1.3, 0.3 - Math.abs(o) * 0.03], yaw = PI + o * 0.3, len = 0.32 - Math.abs(o) * 0.06;
        teardrop(k, base, len, 0.075, 0.065, i % 2 ? FLAME_L : FLAME_D, yaw, 1.15, i % 2 === 1);
        teardrop(k, dirPt(base, yaw, 1.15, len * 0.85), len * 0.6, 0.05, 0.045, i % 2 ? FLAME_D : FLAME_L, yaw, 0.35, i % 2 === 0);
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.2, 0.88, 0.04], () => phoenixWing(k, sx as 1 | -1))),
    part(k, 'tail', [0, 0.68, -0.3], () => {
      // long rounded plumes with glowing eye-spots
      for (const [x, l, yaw] of [[0, 1.05, PI], [0.1, 0.9, PI - 0.28], [-0.1, 0.9, PI + 0.28], [0.18, 0.7, PI - 0.55], [-0.18, 0.7, PI + 0.55]] as Array<[number, number, number]>) {
        const base: V3 = [x, 0.7, -0.3];
        teardrop(k, base, l, 0.13, 0.05, Math.abs(x) > 0.15 ? FLAME_D : FLAME, yaw, -0.2);
        const e = dirPt(base, yaw, -0.2, l * 0.78, 0.04);
        k.sphere(0.065, FLAME_L, e, [1, 0.5, 1.3], true);
        k.detailOnly(() => k.sphere(0.032, G, [e[0], e[1] + 0.025, e[2]], [1, 0.5, 1.3], true));
      }
    }),
  ];
}
const phoenix: ModelDef = {
  build: phoenixParts, height: 1.4, scale: 1.75, hover: 1.8, debris: [FLAME, FLAME_L, FLAME_D, GOLD], death: 'poof',
  anim(s, o) {
    const f = sin(s.time * 6.5 + s.seed * 4);
    const a = strike(s, 0.45); // fire bolt: wings flare back, head darts forward
    o.armL = { rz: f * 0.5 + 0.2 + a * 0.4, rx: -a * 0.2 };
    o.armR = { rz: -f * 0.5 - 0.2 - a * 0.4, rx: -a * 0.2 };
    const bob = f * 0.06;
    o.body = { rx: 0.2 * s.move - a * 0.2, rz: -(s.turn ?? 0) * 0.15 };
    o.head = { rx: -a * 0.35 + sin(s.time * 1.3) * 0.05, ry: sin(s.time * 0.9 + s.seed * 3) * 0.2, pz: Math.max(0, a) * 0.06 };
    o.tail = { rx: -f * 0.12 + 0.1 * s.move, ry: sin(s.time * 1.7 + s.seed) * 0.15 };
    carry(o, ['body', 'head', 'armL', 'armR', 'tail'], bob);
  },
};
// the egg the Phoenix leaves when it falls: glowing cracks, wobbling in a nest of embers
function eggParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.1, 0], () => {
      k.sculpt(0.3, '#f0d6a4', [0, 0.44, 0], { scale: [0.88, 1.15, 0.88], taper: 1.12 });
      // flame pattern speckles and glowing cracks
      for (let i = 0; i < 5; i++) { const a = i * 1.26; k.sphere(0.05, i % 2 ? FLAME : FLAME_L, [sin(a) * 0.24, 0.32 + (i % 3) * 0.12, cos(a) * 0.24], [1, 1.3, 0.5]); }
      const egg = (a: number, ph: number): V3 => { const r = 0.275 * (1.04 - ph * 0.12); return [sin(a) * r * cos(ph), 0.44 + 0.35 * sin(ph), cos(a) * r * cos(ph)]; };
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.4;
        k.tube([egg(a, 0.9), egg(a + 0.18, 0.55), egg(a - 0.12, 0.3), egg(a + 0.15, 0.0), egg(a - 0.05, -0.3)], 0.03, FIRE, true);
        k.detailOnly(() => k.tube([egg(a - 0.12, 0.3), egg(a - 0.4, 0.2), egg(a - 0.5, 0.35)], 0.02, FLAME_D, true));
      }
      k.sphere(0.06, EMBER, [0, 0.79, 0], [1, 0.5, 1], true); // light leaking from the top
      // nest of charred twigs with a team ribbon and glowing embers
      k.torus(0.3, 0.09, '#4a2c1c', [0, 0.1, 0], [PI / 2, 0, 0]);
      k.torus(0.36, 0.045, T, [0, 0.16, 0], [PI / 2, 0, 0]);
      k.detailOnly(() => { for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; k.cyl(0.02, 0.02, 0.3, '#3a2216', [sin(a) * 0.34, 0.08, cos(a) * 0.34], [0.3, a, 1.3], 4); } });
      for (let i = 0; i < 6; i++) k.sphere(0.05, i % 2 ? FLAME : FLAME_L, [cos(i) * 0.36, 0.08, sin(i) * 0.36], undefined, true);
      for (let i = 0; i < 3; i++) { const a = i * 2.1; k.flat(flamePts(0.22, 0.05), 0.03, FIRE, [sin(a) * 0.3, 0.12, cos(a) * 0.3], [0, a, 0], true); }
    }),
  ];
}
const phoenixEgg: ModelDef = {
  build: eggParts, height: 0.9, scale: 1.4, debris: ['#f6e6c4', FLAME, FLAME_L], death: 'pop',
  anim(s, o) { o.body = { rz: sin(s.time * 9 + s.seed) * 0.12 * Math.min(1, s.age / 2), sy: 1 + sin(s.time * 4) * 0.03 }; },
};

// ================================================================== RAVEN QUEEN (Legendary)
// A flying sorceress: a team-coloured gown under a black feather mantle, raven wings, a
// pale face with glowing violet eyes, a gold-and-feather crown, and a staff topped by a raven
// skull holding a violet orb.
const FEATH = '#26232e', FEATH_L = '#3b3650', SKIN_Q = '#ffdcc6', SKIN_QD = '#f0b49a', HAIR_Q = '#3a2352', HAIR_QL = '#5a3a7e', VIOLET = '#b56cff';
function queenWing(k: Kit, sx: 1 | -1) {
  // broad raven wing: a fan of clearly separated rounded primaries, team secondaries, black coverts
  for (let i = 0; i < 6; i++) { // primaries, outermost first
    const t = i / 5;
    rfeather(k, [sx * (1.0 - t * 0.48), 1.48 - t * 0.06, -0.16], 0.8 - t * 0.22, 0.12, i % 2 ? FEATH_L : FEATH, sx * (PI / 2 + 0.02 + t * 0.95), 0.3 - t * 0.35, 0.05);
  }
  for (let i = 0; i < 4; i++) { // secondaries, team coloured
    const t = i / 3;
    rfeather(k, [sx * (0.62 - t * 0.3), 1.46, -0.12], 0.5 - t * 0.08, 0.13, i % 2 ? TD : T, sx * (PI / 2 + 0.55 + t * 0.6), -0.1 - t * 0.25, 0.06);
  }
  for (let i = 0; i < 3; i++) { // coverts over the arm
    const t = i / 2;
    rfeather(k, [sx * (0.75 - t * 0.35), 1.5, -0.1], 0.3, 0.11, FEATH_L, sx * (PI / 2 + 0.5 + t * 0.5), 0.0, 0.07);
  }
  taper(k, [[sx * 0.18, 1.2, -0.05], [sx * 0.55, 1.46, -0.14], [sx * 1.0, 1.5, -0.18]], 0.08, 0.03, FEATH, false, 6, 5); // wing arm
  k.detailOnly(() => dot(k, 0.045, GOLD, [sx * 0.55, 1.5, -0.1]));
}
function ravenQueenParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      // flowing team gown with a feathered hem
      k.lathe([[0.02, 0.16], [0.4, 0.18], [0.44, 0.3], [0.34, 0.55], [0.22, 0.85], [0.16, 1.05], [0.16, 1.16], [0.02, 1.2]], T, [0, 0, 0]);
      k.lathe([[0.41, 0.19], [0.45, 0.28], [0.43, 0.33]], GOLD, [0, 0, 0]);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; k.cone(0.08, 0.38 + (i % 2) * 0.1, i % 2 ? FEATH : FEATH_L, [sin(a) * 0.38, 0.1, cos(a) * 0.38], [PI - cos(a) * 0.35, 0, sin(a) * 0.35], 4); }
      k.detailOnly(() => { for (let i = 0; i < 4; i++) dot(k, 0.03, GOLD, [0, 0.95 - i * 0.18, 0.2 + i * 0.055]); }); // gold buttons
      // dark bodice with a gold belt and a team jewel
      k.sculpt(0.21, FEATH_L, [0, 1.12, 0.0], { scale: [1.1, 0.95, 0.85], taper: 0.75 });
      k.torus(0.17, 0.03, GOLD, [0, 0.98, 0], [PI / 2, 0, 0]);
      k.light(0.1, 0.1, 0.04, G, [0, 1.08, 0.19], [0, 0, PI / 4]);
      // black feather mantle over the shoulders and a tall feather collar behind the head
      for (const sx of [1, -1]) k.tufts([sx * 0.16, 1.26, -0.02], 4, 0.06, 0.24, FEATH, [sx * 1, -0.3, -0.3], 0.5, 4 + sx);
      for (let i = -3; i <= 3; i++) feather(k, [i * 0.04, 1.24, -0.12], 0.5 - Math.abs(i) * 0.05, 0.07, i % 2 ? FEATH : FEATH_L, i * 0.28, 1.15, 0.03);
      // little arms: the right hand holds the staff, the left casts
      taper(k, [[0.2, 1.22, 0.0], [0.27, 1.06, 0.06], [0.3, 0.96, 0.2]], 0.05, 0.04, FEATH_L, false, 5, 6); // sleeve
      k.sphere(0.05, SKIN_Q, [0.3, 0.95, 0.24]);
      k.sphere(0.06, VIOLET, [0.31, 0.98, 0.3], undefined, true);
    }),
    part(k, 'head', [0, 1.3, 0], () => {
      // a bigger head: warm pale face, violet eyes, a knowing smile
      k.sculpt(0.21, SKIN_Q, [0, 1.49, 0.04], { scale: [1, 1.05, 0.98], taper: 0.85 });
      k.eyes([0, 1.5, 0.215], 0.08, 0.06, { iris: VIOLET, lidColor: '#7a4a9a', squint: 0.2 });
      brows(k, [0, 1.58, 0.23], 0.08, 0.08, HAIR_Q, 0.3, 0.2);
      k.mouth([0, 1.38, 0.22], 0.07, 'smile');
      k.detailOnly(() => { for (const sx of [1, -1]) dot(k, 0.035, SKIN_QD, [sx * 0.13, 1.43, 0.19], [1, 0.6, 0.4]); });
      // big swept dark-violet hair: volume on top and behind, a swept fringe, long locks
      k.sculpt(0.25, HAIR_Q, [0, 1.6, -0.1], { scale: [1.12, 1.15, 1.05], taper: 1.1 });
      // tall swept-back crest ending in a bun and a point
      taper(k, [[0, 1.7, -0.02], [0, 1.86, -0.14], [0, 1.92, -0.3], [0, 1.86, -0.46]], 0.2, 0.03, HAIR_Q, false, 10, 8);
      k.sculpt(0.13, HAIR_QL, [0, 1.84, -0.3], { scale: [1.0, 0.95, 1.1] }); // bun
      k.torus(0.1, 0.022, GOLD, [0, 1.84, -0.22], [0.3, 0, 0]); // gold bun ring
      k.sculpt(0.13, HAIR_QL, [-0.06, 1.69, 0.1], { scale: [1.7, 0.55, 1.0], rot: [0.2, 0, 0.3] }); // swept fringe
      k.sculpt(0.24, HAIR_Q, [0, 1.36, -0.2], { scale: [1.2, 1.5, 0.75] }); // falls down the back
      k.tufts([0, 1.84, -0.4], 3, 0.06, 0.28, HAIR_Q, [0, 0.3, -1], 0.5, 5); // swept points behind the bun
      for (const sx of [1, -1]) taper(k, [[sx * 0.18, 1.58, 0.0], [sx * 0.26, 1.4, 0.0], [sx * 0.24, 1.18, -0.02], [sx * 0.3, 1.04, -0.06]], 0.09, 0.025, HAIR_Q, false, 6, 6);
      // crown: gold diadem with a violet gem, rising black and team feathers
      k.torus(0.21, 0.026, GOLD, [0, 1.66, -0.02], [PI / 2 + 0.25, 0, 0]);
      k.sphere(0.042, VIOLET, [0, 1.7, 0.18], undefined, true);
      for (let i = -2; i <= 2; i++) k.flat(leafPts(0.36 - Math.abs(i) * 0.05, 0.055), 0.03, i === 0 ? GOLD : i % 2 ? T : FEATH, [i * 0.07, 1.72, -0.06], [-0.3, 0, -i * 0.3]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.2, 1.18, -0.05], () => queenWing(k, sx as 1 | -1))),
    part(k, 'staff', [-0.32, 1.0, 0.15], () => {
      k.cyl(0.028, 0.03, 1.4, '#4a3a2a', [-0.32, 0.88, 0.18], undefined, 6);
      k.sphere(0.05, SKIN_Q, [-0.32, 0.98, 0.2]); // hand
      for (const y of [0.4, 1.3]) k.torus(0.036, 0.015, GOLD, [-0.32, y, 0.18], [PI / 2, 0, 0]);
      // raven skull clutching a glowing orb inside a gold crescent
      k.sculpt(0.07, '#ece4d2', [-0.32, 1.6, 0.2], { scale: [0.9, 0.9, 1.1] });
      k.cone(0.035, 0.12, '#ece4d2', [-0.32, 1.58, 0.3], [PI / 2 + 0.3, 0, 0], 5);
      k.sphere(0.02, VIOLET, [-0.29, 1.62, 0.26], undefined, true);
      k.torus(0.12, 0.022, GOLD, [-0.32, 1.78, 0.18], [0, 0, PI], false, PI * 1.5);
      k.sphere(0.075, VIOLET, [-0.32, 1.78, 0.18], undefined, true);
      k.sphere(0.035, '#f4e4ff', [-0.32, 1.78, 0.22], undefined, true);
    }),
  ];
}
const ravenQueen: ModelDef = {
  build: ravenQueenParts, height: 1.9, scale: 1.45, hover: 1.2, debris: [FEATH, FEATH_L, VIOLET, '#2f7dff'], death: 'poof',
  anim(s, o) {
    const flap = sin(s.time * 5 + s.seed * 5);
    const a = strike(s, 0.5); // the staff swings forward to cast
    o.armL = { rz: 0.15 + flap * 0.45, rx: -0.1 };
    o.armR = { rz: -0.15 - flap * 0.45, rx: -0.1 };
    const bob = -flap * 0.05 + sin(s.time * 1.4 + s.seed) * 0.06;
    o.body = { rx: s.move * 0.15 - a * 0.05, rz: -(s.turn ?? 0) * 0.2, ry: sin(s.time * 0.6) * 0.05 };
    o.staff = { rx: -a * 0.9 + sin(s.time * 1.2) * 0.05, pz: Math.max(0, a) * 0.1, rz: -(s.turn ?? 0) * 0.2 };
    o.head = { rx: -a * 0.2 + s.move * 0.05, ry: sin(s.time * 0.8 + s.seed * 3) * 0.2 };
    carry(o, ['body', 'head', 'armL', 'armR', 'staff'], bob);
  },
};
// the queen's raven: a cocky crow with glowing eyes and a team bandana
function ravenParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      k.sculpt(0.14, FEATH, [0, 0.3, -0.02], { scale: [0.85, 0.8, 1.45], bulge: 0.15 });
      k.sculpt(0.11, FEATH, [0, 0.4, 0.17], { scale: [1, 1, 1] }); // head
      k.cone(0.04, 0.16, GOLD, [0, 0.38, 0.33], [PI / 2 + 0.15, 0, 0], 5); // beak
      k.eyes([0, 0.44, 0.25], 0.055, 0.035, { iris: VIOLET });
      brows(k, [0, 0.49, 0.27], 0.055, 0.07, FEATH_L, 0.5, 0.2);
      k.torus(0.085, 0.03, T, [0, 0.33, 0.14], [PI / 2 - 0.5, 0, 0]); // bandana
      k.flat([[0, 0], [0.06, -0.1], [-0.06, -0.1]], 0.02, T, [0, 0.35, 0.04], [-0.6, 0, 0]);
      k.tufts([0, 0.5, 0.14], 3, 0.02, 0.09, FEATH_L, [0, 1, -0.6], 0.4, 2); // head crest
      for (let i = -1; i <= 1; i++) feather(k, [i * 0.03, 0.31, -0.2], 0.22, 0.05, i === 0 ? FEATH_L : FEATH, PI + i * 0.3, -0.1, 0.03);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.08, 0.34, 0], () => {
      for (let i = 0; i < 3; i++) feather(k, [sx * 0.08, 0.34 + (i === 0 ? 0.02 : 0), 0.04 - i * 0.05], 0.32 - i * 0.04, 0.07, i === 0 ? T : FEATH_L, sx * (PI / 2 + 0.2 + i * 0.3), 0.05, 0.03);
    })),
  ];
}
const raven: ModelDef = {
  build: ravenParts, height: 0.6, scale: 1.8, hover: 1.0, debris: [FEATH, VIOLET], death: 'poof',
  anim(s, o) {
    const f = sin(s.time * 18 + s.seed * 9);
    const a = strike(s, 0.3);
    o.armL = { rz: f * 0.7 }; o.armR = { rz: -f * 0.7 };
    o.body = { rx: 0.3 + s.move * 0.2 + a * 0.4, py: f * 0.02 };
    carry(o, ['armL', 'armR'], f * 0.02);
  },
};

export const UNIT_MODELS_G3: Record<string, ModelDef> = {
  octoOverlord, junkGolem, stormWyrm, smallWyrm: { ...stormWyrm, hover: 1.4 },
  voidColossus, voidShard, phoenix, phoenixEgg, ravenQueen, raven,
};
