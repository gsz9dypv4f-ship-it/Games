// Ultra graphics update: rebuilt models, group 5 (see README.md in this folder).
// Mushroom Mob, Sky Harpoon, Mirror Knight, Snowball Roller, Lantern Ghost, Beehive (+ bee).
import { C, type Kit, type ModelDef, type PartSpec } from '../kit';
import { cos, G, part, PI, punchBody, sin, strike, T, TD, TL, U, walk, type V3 } from './common';

// ------------------------------------------------------------------ shared little helpers
/** cheap cartoon eyes (for small troops spawned in groups): white, pupil, glint, brow */
function lightEyes(k: Kit, at: V3, spacing: number, r: number, angry = 0.6, brow: string = U.black, pupil = '#120d12') {
  const [cx, cy, cz] = at;
  for (const sx of [1, -1]) {
    const x = cx + sx * spacing;
    k.sculpt(r, '#ffffff', [x, cy, cz], { scale: [1, 1.12, 0.55], seg: 8 });
    k.sculpt(r * 0.6, pupil, [x - sx * r * 0.1, cy - r * 0.1, cz + r * 0.45], { scale: [1, 1.15, 0.5], seg: 6 });
    k.detailOnly(() => k.sculpt(r * 0.18, '#ffffff', [x - sx * r * 0.1 + r * 0.2, cy + r * 0.2, cz + r * 0.62], { scale: [1, 1, 0.4], seg: 5 }));
    if (angry !== 0) k.box(r * 2.2, r * 0.45, r * 0.5, brow, [x, cy + r * 1.35, cz + r * 0.25], [0, 0, sx * angry * 0.45], false, k.detail === 'high' ? r * 0.15 : 0);
  }
}

/** position on an upright ellipsoid dome (radius r, height h) at angle a and fraction f of the radius */
function onDome(c: V3, r: number, h: number, a: number, f: number): { at: V3; rot: V3 } {
  const x = cos(a) * f * r, z = sin(a) * f * r;
  const y = c[1] + h * Math.sqrt(Math.max(0, 1 - f * f));
  const tilt = Math.asin(Math.min(1, f)) * 0.95;
  return { at: [c[0] + x, y, c[2] + z], rot: [sin(a) * tilt, 0, -cos(a) * tilt] };
}

// ------------------------------------------------------------------ Mushroom Mob (Common swarm)
// Seven grumpy toadstools: a big team-coloured spotted cap (that's what you see from above),
// a chubby cream stem with a cross little face, stubby arms and booties. They waddle and headbutt.
const STEM = '#f6e7c6', STEM_D = '#d9bf8f', GILL_D = '#5e3a22', SPOT = '#fff8ea', BOOT = '#7a4a28';
function mushroomParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      const hi = k.detail === 'high';
      k.sculpt(0.21, STEM, [0, 0.31, 0], { scale: [1, 1.28, 0.95], taper: 1.3, bulge: 0.14, seg: hi ? 12 : 8 }); // pear stem
      lightEyes(k, [0, 0.34, 0.245], 0.082, 0.06, 0.9);
      k.cyl(0.17, 0.18, 0.05, GILL_D, [0, 0.47, 0], undefined, hi ? 12 : 8); // shadow line under the cap
      k.sculpt(0.05, '#3a1018', [0, 0.215, 0.245], { scale: [1.3, 0.45, 0.4], rot: [0, 0, 0], seg: 6 }); // pouting mouth
      k.detailOnly(() => { for (const sx of [1, -1]) k.sculpt(0.035, '#ff9a86', [sx * 0.16, 0.26, 0.2], { scale: [1.2, 0.6, 0.5], seg: 6 }); });
    }),
    part(k, 'cap', [0, 0.5, 0], () => {
      const c: V3 = [0, 0.53, 0], R = 0.38, H = 0.3, hi = k.detail === 'high';
      k.shell(R, T, c, 0, PI * 2, PI * 0.5, [1, H / R, 1]); // team cap
      k.cyl(R * 0.97, 0.12, 0.08, GILL_D, [0, 0.5, 0], undefined, hi ? 16 : 10); // gills underneath
      k.cyl(R * 1.0, R * 0.97, 0.06, TD, [0, 0.53, 0], undefined, hi ? 18 : 10); // rim band
      const spots: Array<[number, number, number]> = [[0.9, 0.22, 0.068], [0.5, 0.62, 0.085], [2.4, 0.6, 0.085], [4.4, 0.64, 0.08], [1.5, 0.84, 0.06], [3.4, 0.82, 0.065], [5.5, 0.84, 0.06], [3.6, 0.3, 0.06]];
      for (const [a, f, r] of spots) {
        const d = onDome(c, R, H, a, f);
        k.sculpt(r, SPOT, d.at, { scale: [1, 0.14, 1], rot: d.rot, seg: hi ? 8 : 6 });
        k.pieces[k.pieces.length - 1].thin = true; // flush disc: no outline ring
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.17, 0.33, 0], () => {
      k.sculpt(0.055, STEM_D, [sx * 0.22, 0.27, 0.02], { scale: [0.9, 1.3, 0.9], rot: [0, 0, sx * 0.5], seg: 7 });
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.09, 0.15, 0], () => {
      k.sculpt(0.05, STEM_D, [sx * 0.09, 0.1, 0], { scale: [1, 1.4, 1], seg: 7 });
      k.sculpt(0.07, BOOT, [sx * 0.095, 0.035, 0.035], { scale: [1, 0.6, 1.35], flat: 0.2, seg: 8 });
    })),
  ];
}
const mushroomMob: ModelDef = {
  gait: { legLen: 0.16, swing: 0.7 },
  build: mushroomParts, height: 0.8, scale: 1.9, debris: [STEM, SPOT, C.cloth], death: 'pop',
  anim(s, o) {
    walk(s, o, 0.8, 0.14, 0.09, 0.08, false);
    const sw = sin(s.phase) * s.move, idle = 1 - s.move;
    // arms out, pumping with the waddle; idle: little fists on the hips, grumbling
    o.armL = { rx: -sw * 0.9, rz: 0.35 + idle * 0.25 * sin(s.time * 3 + s.seed * 7) * 0.4 };
    o.armR = { rx: sw * 0.9, rz: -0.35 - idle * 0.25 * sin(s.time * 3 + s.seed * 7) * 0.4 };
    const b = o.body!;
    b.rz = (b.rz ?? 0) + sw * 0.1; // waddle side to side
    // headbutt: lean back, then whip the whole cap forward
    const a = strike(s, 0.35);
    b.rx = (b.rx ?? 0) + a * 0.55;
    o.armL.rx! += a * 0.9; o.armR.rx! += a * 0.9;
    const lean = b.rx ?? 0, py = b.py ?? 0;
    o.cap = {
      rx: -0.12 + lean + a * 0.35 + sin(s.time * 9 + s.seed * 5) * 0.05 * s.move,
      rz: (b.rz ?? 0) * 1.3,
      py: py - 0.2 * (1 - cos(lean)), pz: 0.2 * sin(lean),
      sy: 1 + Math.max(0, -a) * 0.1 - Math.max(0, a) * 0.08,
    };
  },
};

// ------------------------------------------------------------------ Sky Harpoon (Rare building, anti-air)
// A whaler's harpoon cannon on a round timber deck: a team-painted gun with a big riveted
// shield, a long barbed harpoon, a rope reel that whirs to haul flyers in, and a team pennant.
const WOOD = '#a8693a', WOOD_D = '#6b3f1f', WOOD_L = '#c98a52', ROPE = '#dcc28a', ROPE_D = '#b39560';
function harpoonParts(k: Kit): PartSpec[] {
  const hi = k.detail === 'high';
  return [
    part(k, 'base', [0, 0.2, 0], () => {
      // round timber deck with iron hoops and a team-painted top
      k.cyl(0.8, 0.88, 0.28, WOOD, [0, 0.14, 0], undefined, hi ? 20 : 12);
      for (const y of [0.05, 0.24]) k.torus(0.84 - y * 0.2, 0.03, U.iron, [0, y, 0], [PI / 2, 0, 0]);
      k.cyl(0.76, 0.78, 0.06, T, [0, 0.3, 0], undefined, hi ? 20 : 12);
      k.cyl(0.6, 0.6, 0.065, TD, [0, 0.305, 0], undefined, hi ? 20 : 12);
      k.cyl(0.42, 0.44, 0.08, WOOD_L, [0, 0.32, 0], undefined, hi ? 16 : 10);
      k.bolts([0.68, 0.34, 0], [-0.68, 0.34, 0], 2, U.steelL, 0.04);
      k.bolts([0, 0.34, 0.68], [0, 0.34, -0.68], 2, U.steelL, 0.04);
      // turntable bearing and the gun's forked cradle
      k.gear(0.3, 0.08, 14, U.goldD, [0, 0.4, 0], [PI / 2, 0, 0]);
      k.cyl(0.18, 0.24, 0.28, U.iron, [0, 0.52, 0], undefined, hi ? 14 : 8);
      for (const sx of [1, -1]) {
        k.plate(0.1, 0.5, 0.34, U.steelD, [sx * 0.3, 0.72, 0], [0, 0, sx * 0.08], U.gold);
        k.cyl(0.08, 0.08, 0.08, U.gold, [sx * 0.36, 0.88, 0], [0, 0, PI / 2], 10);
      }
      // rope coils and a crate of spare harpoons
      for (let i = 0; i < 3; i++) k.torus(0.17 - i * 0.025, 0.05, i % 2 ? ROPE_D : ROPE, [0.5, 0.39 + i * 0.07, -0.32], [PI / 2, 0, 0]);
      k.chunk(0.34, 0.24, 0.3, WOOD_D, [-0.5, 0.46, 0.28], [0, 0.5, 0]);
      k.detailOnly(() => {
        k.box(0.36, 0.04, 0.32, WOOD_L, [-0.5, 0.5, 0.28], [0, 0.5, 0], false, 0.01);
        for (const dx of [-0.06, 0.06]) {
          k.cyl(0.025, 0.025, 0.3, WOOD, [-0.5 + dx, 0.66, 0.28 + dx], [0.2, 0, dx * 3], 6);
          k.cone(0.05, 0.14, U.steel, [-0.5 + dx * 1.3, 0.86, 0.31 + dx], [0.2, 0, dx * 3], 6);
        }
      });
      // pennant pole
      k.cyl(0.035, 0.04, 1.5, WOOD_D, [-0.62, 1.0, -0.4], undefined, 8);
      k.sphere(0.06, U.gold, [-0.62, 1.78, -0.4]);
    }),
    part(k, 'flag', [-0.62, 1.6, -0.4], () => {
      k.flat([[0, 0], [0.32, -0.04], [0.6, -0.1], [0.44, -0.2], [0.6, -0.32], [0.3, -0.3], [0, -0.36]], 0.03, T, [-0.6, 1.68, -0.4]);
      k.flat([[0, 0], [0.2, -0.02], [0.2, -0.1], [0, -0.1]], 0.04, TL, [-0.58, 1.6, -0.4]);
    }),
    // rope reel at the back: whirs to haul the harpoon (and whatever it caught) back in
    part(k, 'reel', [0, 0.62, -0.56], () => {
      k.cyl(0.16, 0.16, 0.42, ROPE, [0, 0.62, -0.56], [0, 0, PI / 2], hi ? 14 : 8);
      for (const sx of [1, -1]) {
        k.cyl(0.25, 0.25, 0.05, WOOD_D, [sx * 0.23, 0.62, -0.56], [0, 0, PI / 2], hi ? 14 : 8);
        k.box(0.05, 0.42, 0.06, T, [sx * 0.27, 0.62, -0.56], undefined, false, 0.015); // painted spokes
        k.box(0.05, 0.06, 0.42, T, [sx * 0.27, 0.62, -0.56], undefined, false, 0.015);
      }
      k.detailOnly(() => { for (const y of [-0.08, 0, 0.08]) k.torus(0.165, 0.018, ROPE_D, [0, 0.62 + y * 0.6, -0.56], [0, PI / 2, 0]); });
      k.box(0.06, 0.06, 0.26, U.iron, [0.33, 0.62, -0.68], undefined, false, 0.02); // crank
      k.cyl(0.035, 0.035, 0.14, WOOD_L, [0.39, 0.62, -0.8], [0, 0, PI / 2], 6);
    }),
    part(k, 'gun', [0, 0.88, 0], () => {
      // team-painted breech with gold bands
      k.sculpt(0.28, T, [0, 0.9, -0.12], { scale: [1.05, 0.95, 1.45], flat: 0.1, seg: hi ? 16 : 8 });
      k.cyl(0.29, 0.29, 0.08, U.gold, [0, 0.9, -0.1], [PI / 2, 0, 0], hi ? 16 : 8);
      k.sculpt(0.15, TD, [0, 0.9, -0.5], { scale: [1, 1, 0.6], seg: 10 });
      // long barrel, flared muzzle
      k.cyl(0.1, 0.12, 1.0, U.steelD, [0, 0.9, 0.55], [PI / 2, 0, 0], hi ? 14 : 8);
      for (const z of [0.4, 0.75]) k.torus(0.112, 0.022, U.goldD, [0, 0.9, z], undefined);
      k.cyl(0.16, 0.11, 0.18, U.steel, [0, 0.9, 1.08], [PI / 2, 0, 0], hi ? 14 : 8);
      k.torus(0.155, 0.025, U.gold, [0, 0.9, 1.17], undefined);
      // the big gun shield (team), with a slot for the barrel
      for (const sx of [1, -1]) k.plate(0.36, 0.56, 0.07, T, [sx * 0.24, 0.92, 0.16], [0.12, sx * -0.28, 0], U.steelL);
      k.chunk(0.18, 0.2, 0.07, T, [0, 1.12, 0.18], [0.12, 0, 0]);
      k.box(0.86, 0.06, 0.09, U.goldD, [0, 1.21, 0.16], [0.12, 0, 0], false, 0.02);
      // sight, handles, team light
      k.torus(0.06, 0.015, U.gold, [0, 1.3, 0.16], undefined);
      k.cyl(0.015, 0.015, 0.1, U.gold, [0, 1.24, 0.16], undefined, 5);
      for (const sx of [1, -1]) {
        k.limb([sx * 0.14, 0.86, -0.5], [sx * 0.22, 0.78, -0.78], 0.035, U.iron);
        k.capsule(0.05, 0.1, WOOD, [sx * 0.24, 0.76, -0.82], [0.6, 0, 0]);
      }
      k.light(0.22, 0.07, 0.05, G, [0, 1.15, -0.25], [0.3, 0, 0]);
      k.bolts([-0.2, 1.08, -0.35], [0.2, 1.08, -0.35], 4, U.gold, 0.025);
    }),
    // the harpoon in the barrel (hidden while it flies, then hauled back in)
    part(k, 'harpoon', [0, 0.88, 0], () => {
      k.cyl(0.035, 0.035, 0.6, WOOD_L, [0, 0.9, 1.3], [PI / 2, 0, 0], 6);
      k.cyl(0.055, 0.045, 0.1, U.gold, [0, 0.9, 1.6], [PI / 2, 0, 0], 8);
      k.cone(0.1, 0.34, U.steelL, [0, 0.9, 1.82], [PI / 2, 0, 0], hi ? 8 : 5);
      for (const sx of [1, -1]) k.cone(0.035, 0.2, U.steel, [sx * 0.08, 0.9, 1.68], [-PI / 2 + 0.2, 0, sx * -0.55], 5); // barbs
      k.detailOnly(() => k.cone(0.035, 0.2, U.steel, [0, 0.98, 1.68], [-PI / 2 - 0.55, 0, 0], 5));
    }),
  ];
}
const skyHarpoon: ModelDef = {
  build: harpoonParts, height: 1.8, scale: 1.25, debris: [WOOD, U.steel, ROPE], death: 'shatter',
  anim(s, o) {
    const a = strike(s, 0.5);
    const sweep = sin(s.time * 0.8 + s.seed * 3);
    // idle: the gun hunts the sky, nodding; attack: kick back, harpoon flies, reel hauls it in
    const pitch = -0.38 + sweep * 0.05 - Math.max(0, a) * 0.14 + Math.max(0, -a) * 0.1;
    const kick = Math.max(0, a) * 0.16;
    o.gun = { rx: pitch, ry: sin(s.time * 0.5 + s.seed * 7) * 0.1, py: kick * sin(-pitch) * -1, pz: -kick * cos(pitch) };
    const t = s.attack;
    const out = t > 0.2 && t < 0.9;
    const back = t >= 0.9 && t < 1.4 ? 1 - (t - 0.9) / 0.5 : 0; // reeling back in along the barrel
    const slide = back * back * 1.2;
    o.harpoon = { rx: pitch, ry: o.gun.ry, s: out ? 0.01 : 1, py: (o.gun.py ?? 0) - slide * sin(pitch), pz: (o.gun.pz ?? 0) + slide * cos(pitch) };
    // the reel spins fast while hauling in, ticks over idly otherwise
    const haul = t > 0.2 && t < 1.4 ? 1 : 0;
    o.reel = { rx: s.time * (0.4 + haul * 14) };
    o.flag = { ry: sin(s.time * 2.2 + s.seed * 4) * 0.35, rz: sin(s.time * 3.1 + s.seed) * 0.05 };
  },
};

// ------------------------------------------------------------------ Mirror Knight (Legendary)
// A towering champion in polished mirror plate (pale chrome with bright, glinting highlights):
// a great helm with angry glowing eye slits and a huge team plume, a team tabard and cape,
// a kite shield whose mirror face shines, and a long rune-lit sword.
const MIRROR = '#d3def2', MIRROR_D = '#6676b0', MIRROR_L = '#ffffff', MIRROR_M = '#8d9dcc', HELM = '#e8f0ff', VISOR = '#1a2140', GOLD = '#ffc83a';
function knightParts(k: Kit): PartSpec[] {
  const hi = k.detail === 'high';
  return [
    part(k, 'body', [0, 1.05, 0], () => {
      // V-shaped mirror cuirass with a gold-trimmed team tabard over it
      k.sculpt(0.44, MIRROR, [0, 1.3, 0.0], { scale: [1.15, 0.95, 0.8], taper: 0.66, bulge: 0.18 });
      k.sculpt(0.2, MIRROR_L, [0.12, 1.42, 0.24], { scale: [1.2, 0.8, 0.5] }); // chest glint
      k.chunk(0.46, 0.7, 0.08, T, [0, 0.98, 0.3], [-0.1, 0, 0]);
      k.flat([[-0.23, 0], [0.23, 0], [0.15, -0.16], [0, -0.26], [-0.15, -0.16]], 0.08, T, [0, 0.64, 0.33]);
      k.box(0.5, 0.05, 0.09, GOLD, [0, 1.33, 0.29], [-0.1, 0, 0], false, 0.02);
      k.flat([[0, 0.13], [0.1, 0], [0, -0.13], [-0.1, 0]], 0.04, GOLD, [0, 1.06, 0.35], [-0.1, 0, 0]); // gold diamond crest
      k.sphere(0.04, MIRROR_L, [0, 1.06, 0.38], undefined, true);
      // gorget, belt, faulds
      k.cyl(0.2, 0.26, 0.14, MIRROR_D, [0, 1.68, 0], undefined, hi ? 14 : 8);
      k.torus(0.4, 0.06, U.leatherD, [0, 0.9, 0], [PI / 2, 0, 0]);
      k.box(0.16, 0.13, 0.06, GOLD, [0, 0.9, 0.42], undefined, false, 0.025);
      for (const sx of [1, -1]) k.plate(0.3, 0.3, 0.08, MIRROR_M, [sx * 0.27, 0.72, 0.12], [0.1, sx * 0.5, sx * 0.15], GOLD);
      k.plate(0.5, 0.3, 0.08, MIRROR_M, [0, 0.74, -0.3], [-0.15, PI, 0], GOLD);
      // back of the tabard (team) under the cape
      k.sculpt(0.42, T, [0, 1.28, -0.1], { scale: [1.12, 0.95, 0.7], taper: 0.7, flat: 0.2 });
    }),
    part(k, 'cape', [0, 1.62, -0.25], () => {
      k.sculpt(0.5, T, [0, 1.05, -0.38], { scale: [1.05, 1.35, 0.26], taper: 1.45, flat: 0.1 });
      k.sculpt(0.48, TD, [0, 1.05, -0.34], { scale: [1.0, 1.32, 0.2], taper: 1.45 });
      k.box(0.95, 0.07, 0.14, GOLD, [0, 0.43, -0.4], [0.15, 0, 0], false, 0.03); // gold hem
      for (const sx of [1, -1]) k.sculpt(0.1, GOLD, [sx * 0.3, 1.62, -0.18], { scale: [1, 1, 0.6] }); // clasps
      k.detailOnly(() => k.flat([[0, 0.16], [0.13, 0], [0, -0.16], [-0.13, 0]], 0.03, TL, [0, 1.1, -0.5], [0, PI, 0]));
    }),
    part(k, 'head', [0, 1.72, 0], () => {
      // great helm: barrel shape, angry glowing eye slits, gold crown band and crest ridge
      k.sculpt(0.34, HELM, [0, 2.0, 0.02], { scale: [0.95, 1.1, 1.0], taper: 1.08, bulge: 0.12, seg: hi ? 18 : 9 });
      k.sculpt(0.14, MIRROR_L, [0.1, 2.14, 0.18], { scale: [1, 1, 0.6] });
      k.chunk(0.62, 0.26, 0.16, VISOR, [0, 1.98, 0.28], [0.05, 0, 0]); // dark visor band
      for (const sx of [1, -1]) k.flat([[0, 0.025], [0.13, 0.06], [0.14, 0.0], [0.01, -0.03]], 0.04, G, [sx > 0 ? 0.02 : -0.02, 1.99, 0.375], [0, sx > 0 ? 0 : PI, 0], true);
      k.box(0.07, 0.3, 0.06, MIRROR_D, [0, 1.86, 0.33], undefined, false, 0.02); // nose guard
      k.detailOnly(() => { for (const sx of [1, -1]) for (const dy of [0, 0.06]) k.cyl(0.015, 0.015, 0.03, U.black, [sx * 0.15, 1.82 + dy, 0.3], [PI / 2, 0, 0], 5); });
      k.torus(0.3, 0.035, GOLD, [0, 2.12, 0.02], [PI / 2, 0, 0]);
      k.box(0.07, 0.4, 0.56, GOLD, [0, 2.3, 0.0], [0, 0, 0], false, 0.03);
      for (let i = 0; i < 3; i++) k.cone(0.04, 0.1, GOLD, [0, 2.24 + i * 0.03, 0.26 - i * 0.14], [0.3, 0, 0], 5);
      // huge team plume sweeping back
      k.tufts([0, 2.44, 0.04], 8, 0.085, 0.66, T, [0, 0.8, -0.6], 0.45, 4);
      k.tufts([0, 2.38, -0.14], 6, 0.07, 0.6, TL, [0, 0.3, -1], 0.4, 9);
      k.tufts([0, 2.3, -0.3], 5, 0.06, 0.42, T, [0, -0.4, -1], 0.35, 2);
    }),
    // shield arm (+x): huge pauldron, kite shield with a mirror face and a team back
    part(k, 'armL', [0.5, 1.6, 0], () => {
      k.sculpt(0.27, MIRROR, [0.6, 1.66, 0], { scale: [1.1, 0.85, 1.1], rot: [0, 0, -0.35] });
      k.shell(0.3, MIRROR_M, [0.62, 1.7, 0], 0, PI * 2, PI * 0.4, [1.1, 0.8, 1.1], [0, 0, -0.4]);
      k.sculpt(0.1, MIRROR_L, [0.58, 1.86, 0.1], { scale: [1.2, 0.5, 1] });
      k.torus(0.26, 0.035, GOLD, [0.66, 1.62, 0], [PI / 2, 0, -0.4]);
      k.limb([0.66, 1.45, 0], [0.72, 1.1, 0.12], 0.11, MIRROR_D);
      k.sculpt(0.12, MIRROR, [0.72, 1.05, 0.15]);
      const sh: Array<[number, number]> = [[-0.36, 0.38], [0.36, 0.38], [0.32, -0.12], [0, -0.58], [-0.32, -0.12]];
      const scaled = (f: number) => sh.map(([x, y]) => [x * f, y * f] as [number, number]);
      k.flat(sh, 0.1, MIRROR_D, [0.82, 1.02, 0.32], [0, -0.25, 0]);
      k.flat(scaled(0.84), 0.06, MIRROR_L, [0.825, 1.03, 0.36], [0, -0.25, 0], true);
      k.flat(scaled(0.94), 0.06, T, [0.81, 1.02, 0.26], [0, -0.25, 0]); // team back
      k.flat(scaled(0.38), 0.06, T, [0.835, 1.05, 0.4], [0, -0.25, 0]); // team emblem
      k.sphere(0.07, GOLD, [0.84, 1.06, 0.44], [1, 1, 0.6]);
      k.detailOnly(() => k.bolts([0.55, 1.38, 0.42], [1.1, 1.24, 0.28], 5, GOLD, 0.03));
    }),
    // sword arm (-x): pauldron, gauntlet, long rune-lit blade angled forward
    part(k, 'armR', [-0.5, 1.6, 0], () => {
      k.sculpt(0.27, MIRROR, [-0.6, 1.66, 0], { scale: [1.1, 0.85, 1.1], rot: [0, 0, 0.35] });
      k.shell(0.3, MIRROR_M, [-0.62, 1.7, 0], 0, PI * 2, PI * 0.4, [1.1, 0.8, 1.1], [0, 0, 0.4]);
      k.sculpt(0.1, MIRROR_L, [-0.58, 1.86, 0.1], { scale: [1.2, 0.5, 1] });
      k.torus(0.26, 0.035, GOLD, [-0.66, 1.62, 0], [PI / 2, 0, 0.4]);
      k.limb([-0.66, 1.45, 0], [-0.7, 1.1, 0.08], 0.11, MIRROR_D);
      k.sculpt(0.15, MIRROR, [-0.71, 1.02, 0.1], { scale: [1, 1.2, 1], taper: 1.2 });
      k.fist([-0.71, 0.86, 0.12], 0.24, MIRROR_M, -1);
      // sword: grip through the fist, gold guard, glowing fuller
      const ang = 0.95, dy = cos(ang), dz = sin(ang), hx = -0.71, hy = 0.86, hz = 0.14;
      const at = (d: number): V3 => [hx, hy + dy * d, hz + dz * d];
      k.cyl(0.04, 0.04, 0.34, U.leatherD, at(0), [ang, 0, 0], 8);
      k.sphere(0.07, GOLD, at(-0.2));
      k.box(0.46, 0.08, 0.1, GOLD, at(0.18), [ang, 0, 0], false, 0.03);
      k.sphere(0.06, T, at(0.18), [1, 1, 1.2]);
      k.box(0.16, 1.15, 0.05, MIRROR_L, at(0.8), [ang, 0, 0], false, 0.02);
      k.light(0.05, 0.9, 0.07, G, at(0.74), [ang, 0, 0]);
      k.cone(0.08, 0.2, MIRROR_L, at(1.47), [ang, 0, 0], 4);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.22, 0.85, 0], () => {
      k.sculpt(0.2, MIRROR_D, [sx * 0.23, 0.62, 0], { scale: [1, 1.4, 1], taper: 0.8 });
      k.sculpt(0.12, MIRROR_L, [sx * 0.24, 0.44, 0.1], { scale: [1, 0.9, 0.8] }); // knee cop
      k.cyl(0.13, 0.16, 0.26, MIRROR, [sx * 0.24, 0.26, 0.02], undefined, hi ? 12 : 8);
      k.boot([sx * 0.24, 0, 0.06], 0.44, MIRROR, MIRROR_D, GOLD);
    })),
  ];
}
const mirrorKnight: ModelDef = {
  gait: { legLen: 0.85, swing: 0.45 },
  build: knightParts, height: 2.5, scale: 1.45, debris: [MIRROR, MIRROR_L, MIRROR_D], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.45, 0.08, 0.1, 0.1);
    const idle = 1 - s.move;
    // shield held up in front, sword ready
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.4 - 0.35, rz: 0.12, ry: -0.15 + sin(s.time * 1.5 + s.seed) * 0.03 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.8 - 0.2 - idle * 0.1, rz: -0.1 };
    // overhead chop: raise high behind the head, slam down through the target
    const a = strike(s, 0.5);
    const wind = Math.max(0, -a) / 0.35, hit = Math.max(0, a);
    o.armR.rx = o.armR.rx! * (1 - Math.min(1, wind + hit)) - 2.4 * wind - 0.75 * hit;
    o.armR.rz = -0.1 - wind * 0.2;
    punchBody(o, a, 0.16, 0.25);
    o.head!.rx = (o.head!.rx ?? 0) + a * 0.12 - wind * 0.1;
    // cape trails behind when walking and flaps with the strike
    o.cape = { rx: -0.12 * s.move - Math.abs(sin(s.phase)) * 0.08 * s.move - hit * 0.15 + sin(s.time * 1.8 + s.seed * 3) * 0.03, ry: o.body!.ry, py: o.body!.py };
  },
};

// ------------------------------------------------------------------ Snowball Roller (Epic)
// A cheeky ice goblin in a team bobble hat, scarf, sweater and mittens, scrambling on top of a
// huge lumpy snowball full of junk it has picked up. The ball grows as it rolls (the sim scales it).
const SNOW = '#deedff', SNOW_D = '#bcd4f6', SNOW_B = '#9dbcec', GOB = '#7ccad8', GOB_D = '#4b98b2', GOB_L = '#a8e4ee';
function snowballParts(k: Kit): PartSpec[] {
  const hi = k.detail === 'high';
  return [
    part(k, 'ball', [0, 0.62, 0], () => {
      k.sculpt(0.62, SNOW, [0, 0.62, 0], { seg: hi ? 20 : 10 });
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, b = 0.4 + (i * 0.37) % 2.4;
        const n: V3 = [cos(a) * sin(b), cos(b), sin(a) * sin(b)];
        k.sculpt(0.13 + (i % 3) * 0.05, i % 3 === 1 ? SNOW_D : '#ffffff', [n[0] * 0.56, 0.62 + n[1] * 0.56, n[2] * 0.56], { scale: [1, 0.5, 1], rot: [b * sin(a), 0, -b * cos(a)], seg: hi ? 12 : 7 }); // lumps
      }
      // junk it rolled over
      k.cyl(0.03, 0.04, 0.5, U.leather, [0.32, 0.98, 0.38], [0.9, 0, 0.5], 6); // a stick
      k.detailOnly(() => { k.cyl(0.02, 0.02, 0.16, U.leather, [0.38, 1.12, 0.46], [0.3, 0, -0.6], 5); });
      k.cyl(0.07, 0.07, 0.16, U.rust, [-0.5, 0.42, 0.36], [0.6, 0.4, 1.2], 8); // a can
      k.cyl(0.072, 0.072, 0.03, U.steelL, [-0.56, 0.46, 0.4], [0.6, 0.4, 1.2], 8);
      k.boot([0.2, 0.06, -0.62], 0.3, U.leather, U.leatherD); // somebody's boot
      k.cone(0.07, 0.3, U.rust, [-0.3, 0.95, -0.42], [-0.9, 0, 0.5], 6); // carrot
      k.flat([[0, 0], [0.2, 0.04], [0.2, -0.12], [0, -0.14]], 0.02, T, [0.55, 0.3, -0.12], [0.3, 1.2, 0.4]); // torn team flag
      k.detailOnly(() => { for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.4; k.sculpt(0.045, SNOW_B, [cos(a) * 0.6, 0.62 + sin(i * 2.3) * 0.25, sin(a) * 0.6], { seg: 5 }); } });
    }),
    part(k, 'body', [0, 1.36, 0], () => {
      // little round goblin in a team sweater
      k.sculpt(0.2, T, [0, 1.46, -0.02], { scale: [1, 1.05, 0.9], taper: 1.25, bulge: 0.15 });
      k.torus(0.16, 0.035, TL, [0, 1.3, -0.02], [PI / 2, 0, 0]);
      k.detailOnly(() => { for (const y of [1.42, 1.5]) k.torus(0.19, 0.014, TL, [0, y, 0], [PI / 2, 0, 0]); });
      // scarf: thick wrap + two long tails flying back
      k.torus(0.15, 0.065, TD, [0, 1.62, 0], [PI / 2, 0, 0]);
      k.tube([[0.08, 1.62, -0.14], [0.18, 1.6, -0.36], [0.3, 1.66, -0.58], [0.38, 1.6, -0.74]], 0.055, TD);
      k.tube([[-0.06, 1.6, -0.14], [-0.12, 1.52, -0.32], [-0.2, 1.5, -0.48]], 0.05, TL);
      // big head: pear jowls, long ears, pointy nose, mischievous grin
      k.sculpt(0.26, GOB, [0, 1.86, 0.04], { scale: [1.15, 0.95, 1], taper: 1.18, bulge: 0.1 });
      for (const sx of [1, -1]) {
        k.sculpt(0.11, GOB, [sx * 0.34, 1.92, -0.02], { scale: [1.8, 0.55, 0.5], rot: [0, 0, sx * 0.45], seg: 10 });
        k.sculpt(0.07, GOB_D, [sx * 0.36, 1.92, 0.01], { scale: [1.6, 0.4, 0.3], rot: [0, 0, sx * 0.45], seg: 8 });
      }
      k.eyes([0, 1.94, 0.27], 0.115, 0.09, { iris: '#ffb21a', angry: 0.6, brow: '#2c5a70', browW: 0.15 });
      k.sculpt(0.07, GOB_L, [0, 1.84, 0.34], { scale: [0.9, 0.8, 1.6], seg: 9 }); // nose
      k.detailOnly(() => k.sculpt(0.028, '#ff8a9a', [0, 1.86, 0.44], { seg: 6 }));
      k.mouth([0.02, 1.74, 0.3], 0.2, 'grin', [0.2, 0, -0.15]);
      k.detailOnly(() => { for (const sx of [1, -1]) k.sculpt(0.035, '#ff9ab0', [sx * 0.18, 1.8, 0.25], { scale: [1.3, 0.6, 0.5], seg: 6 }); });
      // team bobble hat flopping back
      k.sculpt(0.25, T, [0, 2.1, -0.04], { scale: [1.05, 0.7, 1.05], taper: 1.2, seg: hi ? 14 : 8 });
      k.torus(0.235, 0.055, TL, [0, 2.05, -0.03], [PI / 2 + 0.25, 0, 0]);
      k.cone(0.16, 0.32, T, [0, 2.26, -0.16], [-0.7, 0, 0], hi ? 10 : 6);
      k.sculpt(0.09, U.white, [0, 2.34, -0.31], { seg: 9 });
      k.detailOnly(() => k.tufts([0, 2.34, -0.31], 5, 0.03, 0.08, U.white, [0, 0.3, -1], 0.9, 3));
      // arms out for balance, team mittens
      for (const sx of [1, -1]) {
        k.limb([sx * 0.16, 1.54, 0], [sx * 0.38, 1.48, 0.1], 0.055, T);
        k.sculpt(0.085, TL, [sx * 0.44, 1.46, 0.13], { scale: [1, 1, 1.1], seg: 9 });
        k.sculpt(0.04, TL, [sx * 0.42, 1.52, 0.18], { seg: 6 });
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.09, 1.34, 0], () => {
      k.limb([sx * 0.09, 1.34, 0], [sx * 0.11, 1.26, 0.04], 0.05, GOB_D);
      k.boot([sx * 0.11, 1.18, 0.02], 0.22, U.leather, U.leatherD, TL);
    })),
  ];
}
const snowballRoller: ModelDef = {
  build: snowballParts, height: 2.2, scale: 1.2, debris: [SNOW, SNOW_D, GOB], death: 'poof',
  anim(s, o) {
    // the ball rolls with distance; the rider runs on top of it to keep it going
    o.ball = { rx: s.phase * 0.5 };
    const m = s.move, idle = 1 - m;
    const run = sin(s.phase * 2.4);
    const a = strike(s, 0.4);
    const wob = sin(s.time * 2.1 + s.seed * 6);
    o.body = {
      py: Math.abs(run) * 0.05 * m + Math.max(0, a) * 0.12 + sin(s.time * 2.6 + s.seed) * 0.015 * idle,
      rx: 0.2 * m + a * 0.25, rz: run * 0.06 * m + wob * 0.06 * idle,
      ry: sin(s.time * 0.7 + s.seed * 9) * 0.25 * idle,
    };
    o.legL = { rx: run * 0.8 * m, py: Math.max(0, run) * 0.04 * m + (o.body.py ?? 0) };
    o.legR = { rx: -run * 0.8 * m, py: Math.max(0, -run) * 0.04 * m + (o.body.py ?? 0) };
  },
};

// ------------------------------------------------------------------ Lantern Ghost (Rare flyer)
// A friendly-spooky sheet ghost in a floppy team nightcap: plump pear body, a wavy hem with a
// curling tail wisp, big shiny black eyes, a little "ooo" mouth and blush, a stitched team patch,
// and a big brass lantern that glows in the team colour. Fades from view while hidden.
const SHEET = '#f2f3ff', SHEET_D = '#c4c8f0', SHEET_S = '#dfe2fb', BRASS = '#d9a23a', BRASS_D = '#8a5a1e';
function ghostParts(k: Kit): PartSpec[] {
  const hi = k.detail === 'high';
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.sculpt(0.42, SHEET, [0, 0.74, 0], { scale: [1, 1.22, 0.96], taper: 1.32, bulge: 0.08, seg: hi ? 18 : 10 });
      // wavy hem: drooping folds around the bottom, a tail wisp curling up behind
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2 + 0.2;
        k.sculpt(0.17, i % 2 ? SHEET_S : SHEET, [cos(a) * 0.4, 0.36 - (i % 2) * 0.04, sin(a) * 0.4], { scale: [1.05, 0.9, 0.7], taper: 0.7, rot: [0, -a + PI / 2, 0], seg: hi ? 10 : 6 });
      }
      k.tube([[0, 0.4, -0.4], [0.05, 0.22, -0.6], [0.0, 0.2, -0.82], [-0.08, 0.32, -0.9]], 0.08, SHEET);
      k.sculpt(0.07, SHEET, [-0.08, 0.34, -0.9], { seg: 8 });
      // face: big shiny black eyes, worried-cute brows, "ooo" mouth, blush
      for (const sx of [1, -1]) {
        k.sculpt(0.12, U.black, [sx * 0.16, 0.88, 0.44], { scale: [0.85, 1.25, 0.5], rot: [0, sx * 0.35, 0], seg: 12 });
        k.sculpt(0.04, '#ffffff', [sx * 0.16 + 0.035, 0.95, 0.5], { scale: [1, 1, 0.5], seg: 6 });
        k.detailOnly(() => k.sculpt(0.02, '#ffffff', [sx * 0.16 - 0.035, 0.82, 0.5], { scale: [1, 1, 0.5], seg: 5 }));
        k.sculpt(0.06, '#ff9ab3', [sx * 0.29, 0.74, 0.42], { scale: [1.2, 0.6, 0.4], rot: [0, sx * 0.6, 0], seg: 8 });
      }
      k.sculpt(0.055, '#2a1420', [0, 0.7, 0.5], { scale: [0.9, 1.2, 0.5], seg: 8 });
      k.detailOnly(() => k.sculpt(0.028, '#e0505a', [0, 0.675, 0.53], { scale: [1, 0.6, 0.4], seg: 6 }));
      // team patch stitched on the back
      k.plate(0.34, 0.3, 0.05, T, [0.04, 0.72, -0.43], [0.15, PI + 0.1, 0.12], TL);
      k.detailOnly(() => { for (let i = 0; i < 4; i++) k.box(0.02, 0.07, 0.02, TL, [-0.1 + i * 0.09, 0.88, -0.4], [0.15, 0.1, 0.5], false, 0); });
      // floppy team nightcap with a pompom drooping over the side
      k.sculpt(0.33, T, [0, 1.18, -0.02], { scale: [1.0, 0.55, 1.0], taper: 1.15, seg: hi ? 14 : 8 });
      k.torus(0.3, 0.06, TL, [0, 1.12, -0.02], [PI / 2 + 0.08, 0, 0]);
      k.tube([[0, 1.26, -0.04], [0.06, 1.42, -0.1], [0.2, 1.48, -0.12], [0.34, 1.38, -0.1]], 0.12, T);
      k.cone(0.1, 0.18, T, [0.38, 1.3, -0.1], [0, 0, 2.4], hi ? 8 : 5);
      k.sculpt(0.09, TL, [0.44, 1.22, -0.1], { seg: 9 });
      k.detailOnly(() => k.tufts([0.44, 1.22, -0.1], 5, 0.03, 0.07, TL, [0.4, -1, 0], 0.9, 5));
    }),
    part(k, 'armL', [0.36, 0.7, 0.05], () => {
      k.sculpt(0.12, SHEET, [0.47, 0.64, 0.12], { scale: [0.8, 1.5, 0.8], taper: 0.6, rot: [0, 0, 0.5] });
      k.sculpt(0.06, SHEET_S, [0.55, 0.52, 0.14], { seg: 8 });
    }),
    part(k, 'armR', [-0.36, 0.7, 0.05], () => {
      k.sculpt(0.12, SHEET, [-0.47, 0.64, 0.12], { scale: [0.8, 1.5, 0.8], taper: 0.6, rot: [0, 0, -0.5] });
      // brass lantern hanging from a ring
      k.torus(0.05, 0.014, BRASS_D, [-0.55, 0.5, 0.18], undefined);
      k.cyl(0.012, 0.012, 0.08, BRASS_D, [-0.55, 0.43, 0.18], undefined, 5);
      k.cone(0.15, 0.1, BRASS, [-0.55, 0.36, 0.18], undefined, hi ? 8 : 6); // roof
      k.cyl(0.13, 0.13, 0.04, BRASS_D, [-0.55, 0.3, 0.18], undefined, hi ? 8 : 6);
      k.cyl(0.1, 0.1, 0.22, G, [-0.55, 0.17, 0.18], undefined, 8, true); // glowing glass
      k.detailOnly(() => k.sculpt(0.05, '#fff3b0', [-0.55, 0.17, 0.18], { scale: [0.8, 1.3, 0.8], seg: 6 }));
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; k.box(0.025, 0.24, 0.025, BRASS_D, [-0.55 + cos(a) * 0.105, 0.17, 0.18 + sin(a) * 0.105], undefined, false, 0.006); }
      k.cyl(0.14, 0.12, 0.05, BRASS_D, [-0.55, 0.04, 0.18], undefined, hi ? 8 : 6);
      k.detailOnly(() => k.sphere(0.03, BRASS, [-0.55, 0.0, 0.18]));
    }),
  ];
}
const lanternGhost: ModelDef = {
  build: ghostParts, height: 1.5, scale: 1.6, hover: 1.2, debris: [SHEET, SHEET_D, BRASS], death: 'poof',
  anim(s, o) {
    const f = sin(s.time * 2.6 + s.seed * 5);
    const a = strike(s, 0.45);
    // drifts and sways; stretches up, then swings the lantern at its target
    o.body = {
      py: f * 0.08, rx: 0.15 * s.move - a * 0.15, rz: sin(s.time * 1.3 + s.seed * 3) * 0.06, ry: sin(s.time * 0.7 + s.seed * 9) * 0.15 * (1 - s.move),
      sx: 1 - Math.max(0, a) * 0.06 + f * 0.015, sy: 1 + Math.max(0, a) * 0.1 - f * 0.02,
    };
    o.armL = { rz: 0.3 + f * 0.2, rx: -0.2 * s.move + sin(s.time * 3.3 + s.seed) * 0.1, py: f * 0.08 };
    const swing = sin(s.time * 2.0 + s.seed * 2) * 0.12;
    o.armR = { rz: -0.15 - f * 0.1 + swing, rx: -a * 1.0 + 0.2 * s.move, py: f * 0.08 };
  },
};

// ------------------------------------------------------------------ Beehive (Epic building)
// A plump woven straw skep on a little wooden stand dressed in a team cloth, a team-painted lid
// with a gold knob, a team banner over the doorway, honey dripping, comb peeking out, flowers
// in pots and a couple of bees buzzing around it. It hums, and heaves as a swarm pours out.
const STRAW = '#efb540', STRAW_D = '#c07f1e', STRAW_L = '#ffd877', HONEY = '#ffae12', COMB = '#ffcf3d';
function hiveParts(k: Kit): PartSpec[] {
  const hi = k.detail === 'high';
  return [
    part(k, 'base', [0, 0.2, 0], () => {
      k.chunk(1.24, 0.14, 1.04, WOOD, [0, 0.42, 0]); // tabletop
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        k.cyl(0.06, 0.08, 0.4, WOOD_D, [sx * 0.5, 0.2, sz * 0.4], [sz * 0.08, 0, -sx * 0.08], 8);
        k.detailOnly(() => k.cyl(0.09, 0.1, 0.05, WOOD_D, [sx * 0.52, 0.025, sz * 0.42], undefined, 8));
      }
      // team cloth draped over the table, with a scalloped light edge
      k.box(1.3, 0.04, 1.1, T, [0, 0.505, 0], undefined, false, 0.02);
      for (const [w, d, x, z, ry] of [[1.3, 0.04, 0, 0.55, 0], [1.3, 0.04, 0, -0.55, 0], [1.1, 0.04, 0.65, 0, PI / 2], [1.1, 0.04, -0.65, 0, PI / 2]] as const) {
        k.box(w, 0.22, d, T, [x, 0.41, z], [0, ry, 0], false, 0.015);
        k.detailOnly(() => { for (let i = 0; i < 5; i++) { const o = (i - 2) * w * 0.2; k.sculpt(0.07, TL, [x + (ry ? 0 : o) + (ry ? Math.sign(x) * 0.01 : 0), 0.3, z + (ry ? o : 0) + (ry ? 0 : Math.sign(z) * 0.01)], { scale: [1, 0.7, 0.4], rot: [0, ry, 0], seg: 6 }); } });
      }
      // flower pots on the corners
      for (const [x, z, c] of [[0.5, 0.38, '#ff6fa8'], [-0.5, -0.36, '#ffffff'], [-0.52, 0.38, '#b38cff']] as const) {
        k.cyl(0.08, 0.06, 0.12, U.rust, [x, 0.59, z], undefined, 8);
        k.detailOnly(() => k.sculpt(0.05, '#5aa83a', [x, 0.66, z], { scale: [1.4, 0.6, 1.4], seg: 6 }));
        for (let i = 0; i < 5; i++) k.sculpt(0.035, c, [x + cos(i * 1.26) * 0.05, 0.72, z + sin(i * 1.26) * 0.05], { scale: [1, 0.5, 1], seg: 5 });
        k.sculpt(0.03, U.gold, [x, 0.74, z], { seg: 5 });
      }
    }),
    part(k, 'hive', [0, 0.52, 0], () => {
      // woven skep: fat straw coils stepping in to a dome
      const rows = 6;
      for (let i = 0; i < rows; i++) {
        const t = i / (rows - 1), r = 0.56 - t * t * 0.4, y = 0.64 + i * 0.16;
        k.cyl(r, r + 0.02, 0.16, STRAW, [0, y, 0], undefined, hi ? 20 : 12);
        k.torus(r + 0.02, 0.075, i % 2 ? STRAW_D : STRAW_L, [0, y - 0.08, 0], [PI / 2, 0, 0]);
      }
      // team lid with a gold knob
      k.sculpt(0.26, T, [0, 1.47, 0], { scale: [1.12, 0.6, 1.12], taper: 1.2, seg: hi ? 16 : 8 });
      k.torus(0.27, 0.05, TD, [0, 1.42, 0], [PI / 2, 0, 0]);
      k.sculpt(0.08, U.gold, [0, 1.65, 0], { seg: 10 });
      // doorway with a landing board and a gold plaque over it
      k.sculpt(0.2, STRAW_D, [0, 0.74, 0.56], { scale: [1.25, 0.95, 0.45] });
      k.sculpt(0.16, '#2a160a', [0, 0.73, 0.62], { scale: [1.25, 0.9, 0.4] });
      k.box(0.42, 0.05, 0.2, WOOD_L, [0, 0.6, 0.72], [0.1, 0, 0], false, 0.015);
      k.detailOnly(() => { for (const sx of [1, -1]) k.cyl(0.015, 0.015, 0.1, WOOD_D, [sx * 0.15, 0.56, 0.76], undefined, 5); });
      // honeycomb peeking out of a gap, honey drips
      for (const [x, y] of [[0.34, 1.0], [0.39, 0.92], [0.3, 0.9]]) k.cyl(0.055, 0.055, 0.06, COMB, [x, y, 0.38], [PI / 2, 0, 0], 6);
      k.drip(0.06, 0.22, HONEY, [0.3, 0.88, 0.42]);
      k.drip(0.05, 0.16, HONEY, [-0.36, 1.0, 0.34]);
      k.drip(0.045, 0.12, HONEY, [-0.1, 0.62, 0.5]);
      k.light(0.2, 0.05, 0.04, G, [0, 0.91, 0.62], [-0.3, 0, 0]);
    }),
    // two bees circling the hive
    part(k, 'buzz', [0, 1.1, 0], () => {
      for (const [a, y] of [[0, 1.3], [PI, 0.95]]) {
        const x = cos(a) * 0.78, z = sin(a) * 0.78;
        k.sculpt(0.07, '#ffd23d', [x, y, z], { scale: [1.35, 1, 1], seg: 8 });
        k.box(0.03, 0.12, 0.12, U.black, [x - 0.01, y, z], undefined, false, 0.01);
        k.sculpt(0.06, '#d8f4ff', [x, y + 0.08, z], { scale: [0.6, 0.2, 1.4], seg: 6 });
      }
    }),
  ];
}
const beehive: ModelDef = {
  build: hiveParts, height: 1.8, scale: 1.15, debris: [STRAW, STRAW_D, HONEY], death: 'shatter',
  anim(s, o) {
    const hum = sin(s.time * 14 + s.seed * 3) * 0.012;
    const breathe = sin(s.time * 2 + s.seed * 5) * 0.02;
    // spawning: the hive sucks in, then heaves out as the swarm pours from the door
    const a = strike(s, 0.6);
    o.hive = { sx: 1 + hum + breathe + a * 0.09, sz: 1 + hum + breathe + a * 0.09, sy: 1 - breathe * 0.5 - a * 0.06 + Math.max(0, -a) * 0.1, rz: hum * 2 };
    o.buzz = { ry: s.time * (2.6 + Math.max(0, a) * 6) + s.seed * 6, py: sin(s.time * 5 + s.seed) * 0.05 };
  },
};

// a bee from the hive: a fat fuzzy body, a big head with goggle eyes, a team flying cap
// and scarf, buzzing wings and a stinger
const BEE = '#ffd23d', BEE_D = '#e8a21a', WING = '#cfeaff', WING_D = '#a9d6f5';
function beeParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.4, 0], () => {
      k.sculpt(0.18, BEE, [0, 0.38, -0.1], { scale: [1, 0.95, 1.3], taper: 0.9 });
      for (const z of [-0.06, -0.2]) k.torus(0.16 - Math.abs(z) * 0.18, 0.04, U.black, [0, 0.38, z], undefined);
      k.cone(0.04, 0.14, U.black, [0, 0.36, -0.36], [-PI / 2, 0, 0], 6); // stinger
      k.detailOnly(() => k.tufts([0, 0.5, 0.02], 6, 0.025, 0.07, BEE_D, [0, 1, 0.3], 0.9, 4));
      // big head
      k.sculpt(0.15, BEE_D, [0, 0.46, 0.14], { scale: [1.1, 1, 1], bulge: 0.15 });
      k.eyes([0, 0.48, 0.27], 0.07, 0.055, { iris: '#3a2a1e', angry: 0.7, brow: U.black, browW: 0.07 });
      k.mouth([0, 0.39, 0.29], 0.08, 'grin');
      // team flying cap with goggles pushed up, team scarf
      k.shell(0.15, T, [0, 0.5, 0.13], 0, PI * 2, PI * 0.45, [1.12, 1.05, 1.1]);
      k.detailOnly(() => { for (const sx of [1, -1]) k.torus(0.03, 0.012, U.gold, [sx * 0.06, 0.6, 0.23], [-0.4, 0, 0]); });
      k.torus(0.11, 0.04, TL, [0, 0.4, 0.04], [PI / 2 - 0.3, 0, 0]);
      k.tube([[0.04, 0.4, -0.04], [0.1, 0.42, -0.16], [0.14, 0.48, -0.26]], 0.03, T);
      for (const sx of [1, -1]) {
        k.limb([sx * 0.05, 0.62, 0.14], [sx * 0.1, 0.74, 0.2], 0.012, U.black);
        k.sculpt(0.03, T, [sx * 0.1, 0.75, 0.2], { seg: 6 });
        k.detailOnly(() => k.limb([sx * 0.08, 0.28, 0.0], [sx * 0.11, 0.22, 0.06], 0.018, U.black));
      }
    }),
    part(k, 'armL', [0.05, 0.55, -0.05], () => {
      k.sculpt(0.105, WING, [0.11, 0.6, -0.12], { scale: [0.6, 0.08, 1], rot: [0.5, 0.5, 0.4], seg: 12 });
      k.sculpt(0.03, WING_D, [0.055, 0.56, -0.06], { seg: 6 }); // wing root on the body
      k.detailOnly(() => k.sculpt(0.063, WING_D, [0.115, 0.606, -0.125], { scale: [0.6, 0.06, 1], rot: [0.5, 0.5, 0.4], seg: 8 })); }),
    part(k, 'armR', [-0.05, 0.55, -0.05], () => {
      k.sculpt(0.105, WING, [-0.11, 0.6, -0.12], { scale: [0.6, 0.08, 1], rot: [0.5, -0.5, -0.4], seg: 12 });
      k.sculpt(0.03, WING_D, [-0.055, 0.56, -0.06], { seg: 6 }); // wing root on the body
      k.detailOnly(() => k.sculpt(0.063, WING_D, [-0.115, 0.606, -0.125], { scale: [0.6, 0.06, 1], rot: [0.5, -0.5, -0.4], seg: 8 })); }),
  ];
}
const bee: ModelDef = {
  build: beeParts, height: 0.8, scale: 1.9, hover: 1.1, debris: [BEE, U.black], death: 'pop',
  anim(s, o) {
    const f = sin(s.time * 40 + s.seed * 9);
    o.armL = { rz: 0.15 + f * 0.45 }; o.armR = { rz: -0.15 - f * 0.45 };
    const a = strike(s, 0.3);
    // bobs in the air, leans into its flight, jabs the stinger forward (tail swings under)
    o.body = { py: sin(s.time * 5 + s.seed * 4) * 0.05 - Math.max(0, a) * 0.05, pz: a * 0.18, rx: a * 0.6 + s.move * 0.25, rz: sin(s.time * 3 + s.seed) * 0.08 };
  },
};

export const UNIT_MODELS_G5: Record<string, ModelDef> = { mushroomMob, skyHarpoon, mirrorKnight, snowballRoller, lanternGhost, beehive, bee };
