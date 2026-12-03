// Ultra graphics update: rebuilt models, group 1 (see README.md in this folder).
// Robots and tech: Scrap Bot (+ Mini Bot), Laser Drone, Hacker, Mech Titan, Turret, Tesla Coil,
// Rocket Kid, Bubble Cannon and Boom Box.
import * as THREE from 'three';
import { C, type Kit, type ModelDef, type PartSpec } from '../kit';
import { G, part, PI, punchBody, sin, cos, strike, T, TD, TL, U, walk, type Poses, type V3 } from './common';

// ------------------------------------------------------------------ shared bits
const RUST = '#d36a1e', RUST_SPOT = '#6e3312';
const DARK = '#2c2e37', DARKER = '#1c1d24', STEEL = U.steel, STEEL_D = U.steelD, STEEL_L = U.steelL;
const ORANGE = '#ff8a1f', HAZ = '#ffc51c', CABLE = '#d8333a', COPPER = '#d9783a', COPPER_D = '#9c4f22';
const HOT = '#ff3a2a', EYE_CORE = '#eafcff';

/** budget: tiny glow strips are plain boxes, and on the low tier every small box is too
 *  (a bevelled box costs ~108 triangles whatever its size). Kits are built fresh per model. */
function lean(k: Kit) {
  const box = k.box.bind(k), low = k.detail === 'low';
  k.box = ((w: number, h: number, d: number, color: string, at: V3, rot?: V3, glow = false, r = -1) => {
    const m = Math.min(w, h, d);
    return box(w, h, d, color, at, rot, glow, (low && m < 0.2) || (glow && m < 0.07) ? 0 : r);
  }) as Kit['box'];
}
/** a small rivet/bolt head (cheap, high tier only) */
const stud = (k: Kit, r: number, color: string, at: V3) => k.bolts(at, at, 1, color, r);

/** keeps a part riding on the body: the body's bob and lean move it too (parts aren't parented) */
function carry(o: Poses, names: string[], dy: number) {
  const b = o.body ?? {};
  for (const n of names) {
    const p = o[n] ?? (o[n] = {});
    p.py = (p.py ?? 0) + (b.py ?? 0);
    p.pz = (p.pz ?? 0) + Math.sin(b.rx ?? 0) * dy;
    p.px = (p.px ?? 0) - Math.sin(b.rz ?? 0) * dy;
  }
}

/** a black plate with yellow hazard stripes, facing +z before `rot` */
function hazard(k: Kit, w: number, h: number, at: V3, rot: V3 = [0, 0, 0], n = 3) {
  k.box(w, h, 0.05, '#25252c', at, rot, false, 0.015);
  const v = new THREE.Vector3(0, 0, 0.032).applyEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'ZYX'));
  const sk = h * 0.7, s = (w - sk) / (n * 2);
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + s * 0.5 + i * 2 * s, y0 = -h / 2 + h * 0.08, y1 = h / 2 - h * 0.08;
    k.flat([[x0, y0], [x0 + s, y0], [x0 + s + sk * 0.84, y1], [x0 + sk * 0.84, y1]], 0.02, HAZ, [at[0] + v.x, at[1] + v.y, at[2] + v.z], rot);
  }
}

/** glowing robot eye looking down +z: housing, steel bezel, team-glow iris, hot white core, glint */
function robotEye(k: Kit, at: V3, r: number, bezel: string = STEEL, iris: string = G) {
  const [x, y, z] = at;
  k.cyl(r * 1.22, r * 1.3, r * 0.6, DARKER, [x, y, z - r * 0.2], [PI / 2, 0, 0], 0);
  k.torus(r * 1.08, r * 0.2, bezel, [x, y, z + r * 0.12]);
  k.cyl(r, r, r * 0.12, iris, [x, y, z + r * 0.1], [PI / 2, 0, 0], 0, true);
  k.cyl(r * 0.6, r * 0.6, r * 0.1, iris, [x, y, z + r * 0.18], [PI / 2, 0, 0], 0, true);
  k.cyl(r * 0.36, r * 0.36, r * 0.1, EYE_CORE, [x, y, z + r * 0.24], [PI / 2, 0, 0], 0, true);
  k.sphere(r * 0.16, '#ffffff', [x + r * 0.38, y + r * 0.38, z + r * 0.28], [1, 1, 0.4], true);
}

// ------------------------------------------------------------------ Scrap Bot
// A plucky junkyard bot: a huge rusty dome head with one giant glowing eye under a grumpy
// steel brow, an exhaust stack, team-colour patch plates, a giant wrench and a claw.
function scrapBotParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'body', [0, 0.66, 0], () => {
      // barrel torso: rust, with a team chest plate (3 vents) and team shoulder pads
      k.sculpt(0.4, TD, [0, 0.98, 0], { scale: [1.18, 0.95, 0.88], taper: 0.78, bulge: 0.1 });
      k.plate(0.56, 0.36, 0.12, TL, [0, 1.06, 0.3], [-0.12, 0, 0]);
      for (const x of [-0.08, 0, 0.08]) k.box(0.04, 0.17, 0.04, DARKER, [x, 1.03, 0.37], [-0.12, 0, 0], false, 0.01);
      k.chunk(0.2, 0.1, 0.06, TD, [0, 1.25, 0.31], [-0.12, 0, 0]);
      // tool belt with pouches and a gear buckle
      k.torus(0.42, 0.075, U.leather, [0, 0.72, 0], [PI / 2, 0, 0]);
      for (const sx of [1, -1]) {
        k.chunk(0.2, 0.2, 0.12, U.leatherD, [sx * 0.3, 0.7, 0.34], [0, sx * 0.35, 0]);
        k.detailOnly(() => k.box(0.2, 0.06, 0.13, U.leather, [sx * 0.3, 0.79, 0.35], [0, sx * 0.35, 0], false, 0.02));
      }
      k.plate(0.24, 0.18, 0.08, RUST, [0, 0.72, 0.42]);
      k.gear(0.1, 0.05, 6, STEEL, [0, 0.72, 0.47]);
      k.chunk(0.22, 0.2, 0.12, U.leather, [0, 0.7, -0.42]);
      // shoulder joints + chunky team pads
      for (const sx of [1, -1]) {
        k.sphere(0.15, STEEL_D, [sx * 0.46, 1.18, 0]);
        k.plate(0.4, 0.16, 0.46, T, [sx * 0.52, 1.32, 0], [0, 0, -sx * 0.32]);
        k.chunk(0.36, 0.08, 0.4, TD, [sx * 0.6, 1.22, 0], [0, 0, -sx * 0.32]);
      }
      // back: an air tank with red cables up into the head
      k.cyl(0.15, 0.15, 0.36, RUST, [0, 1.04, -0.4], undefined, 0);
      k.sphere(0.15, RUST, [0, 1.22, -0.4], [1, 0.6, 1]);
      k.cyl(0.05, 0.05, 0.1, STEEL_D, [0, 1.3, -0.4]);
      k.torus(0.155, 0.03, STEEL, [0, 1.0, -0.4], [PI / 2, 0, 0]);
      for (const sx of [1, -1]) k.tube([[sx * 0.1, 0.92, -0.44], [sx * 0.28, 1.1, -0.48], [sx * 0.2, 1.32, -0.38], [sx * 0.08, 1.36, -0.26]], 0.04, CABLE);
      k.cyl(0.18, 0.22, 0.2, STEEL_D, [0, 1.38, 0]); // neck
    }),
    part(k, 'head', [0, 1.38, 0], () => {
      // big rusty dome, sun-bleached on top, rust spots
      k.sculpt(0.6, T, [0, 1.84, 0], { scale: [1.02, 0.95, 0.98], taper: 1.08, bulge: 0.04 });
      k.sculpt(0.46, TL, [0.06, 2.08, 0.04], { scale: [1.0, 0.42, 0.95] });
      k.torus(0.585, 0.035, RUST, [0, 1.6, 0], [PI / 2, 0, 0]); // rusty panel seam
      k.detailOnly(() => {
        for (const [x, y, z, r] of [[0.4, 2.05, 0.3, 0.07], [-0.12, 2.3, 0.22, 0.05], [0.52, 1.72, -0.18, 0.08], [-0.45, 1.68, -0.32, 0.06], [0.1, 1.52, -0.54, 0.07], [-0.3, 2.12, -0.35, 0.06]] as const) {
          stud(k, r, RUST_SPOT, [x, y, z]);
        }
      });
      // the giant eye + a grumpy steel brow (the expression)
      robotEye(k, [0, 1.8, 0.56], 0.3);
      k.plate(0.64, 0.2, 0.16, RUST, [0.03, 2.03, 0.6], [0.3, 0, -0.22]);
      k.chunk(0.16, 0.08, 0.06, DARKER, [0, 1.42, 0.52], [-0.3, 0, 0]); // little mouth grille
      // team patch plates bolted over the dents
      k.plate(0.34, 0.3, 0.08, RUST, [-0.44, 2.02, 0.3], [0.35, -0.8, 0.25]);
      k.plate(0.28, 0.24, 0.08, STEEL, [0.5, 1.62, 0.3], [-0.15, 0.95, 0.1]);
      k.plate(0.36, 0.3, 0.08, RUST, [0.16, 2.3, -0.22], [-0.9, 0.2, 0]);
      // ear discs
      for (const sx of [1, -1]) {
        k.cyl(0.18, 0.18, 0.12, STEEL, [sx * 0.6, 1.82, 0], [0, 0, PI / 2]);
        k.cyl(0.1, 0.1, 0.06, STEEL_D, [sx * 0.67, 1.82, 0], [0, 0, PI / 2]);
        for (let i = 0; i < 4; i++) stud(k, 0.025, STEEL_L, [sx * 0.665, 1.82 + sin(i * PI / 2) * 0.13, cos(i * PI / 2) * 0.13]);
      }
      // exhaust stack (robot's right) and antenna with a team light (left)
      k.cyl(0.12, 0.14, 0.5, STEEL_D, [-0.34, 2.38, -0.04], [0, 0, 0.38]);
      k.cyl(0.16, 0.15, 0.12, STEEL, [-0.44, 2.62, -0.04], [0, 0, 0.38]);
      k.cyl(0.11, 0.11, 0.04, DARKER, [-0.465, 2.68, -0.04], [0, 0, 0.38]);
      k.cyl(0.025, 0.03, 0.62, STEEL_D, [0.36, 2.42, -0.08], [0, 0, -0.22]);
      k.sphere(0.08, G, [0.43, 2.74, -0.08], undefined, true);
      // big team X of tape on the back of the head
      k.box(0.62, 0.12, 0.05, STEEL_L, [0, 1.98, -0.5], [0.55, 0, 0.75], false, 0.02);
      k.box(0.62, 0.12, 0.05, STEEL_L, [0, 1.98, -0.5], [0.55, 0, -0.75], false, 0.02);
    }),
    // robot's left (+x): a giant open-end wrench
    part(k, 'armL', [0.56, 1.2, 0], () => {
      k.cyl(0.075, 0.075, 0.3, STEEL_D, [0.62, 0.98, 0]);
      k.chunk(0.32, 0.34, 0.32, RUST, [0.66, 0.74, 0.02]);
      k.torus(0.17, 0.045, U.leather, [0.66, 0.9, 0.02], [PI / 2, 0, 0]);
      k.bolts([0.83, 0.68, 0.1], [0.83, 0.68, -0.06], 2, STEEL_L);
      k.box(0.15, 0.46, 0.1, STEEL, [0.68, 0.38, 0.08], undefined, false, 0.03); // handle
      k.torus(0.2, 0.085, STEEL, [0.68, 0.06, 0.08], [0, 0, -0.225 * PI], false, PI * 1.42); // open jaw
      k.box(0.24, 0.12, 0.13, STEEL, [0.68, 0.18, 0.08], undefined, false, 0.03);
      k.detailOnly(() => { k.sphere(0.04, RUST_SPOT, [0.66, 0.44, 0.13], [1, 1, 0.3]); k.box(0.05, 0.26, 0.02, STEEL_D, [0.68, 0.4, 0.135], undefined, false, 0.01); });
    }),
    // robot's right (-x): rusty gauntlet with a three-finger claw
    part(k, 'armR', [-0.56, 1.2, 0], () => {
      k.cyl(0.075, 0.075, 0.3, STEEL_D, [-0.62, 0.98, 0]);
      k.chunk(0.34, 0.36, 0.34, RUST, [-0.66, 0.72, 0.02]);
      k.plate(0.24, 0.2, 0.06, T, [-0.66, 0.74, 0.2]);
      k.torus(0.16, 0.04, STEEL, [-0.66, 0.88, 0.02], [PI / 2, 0, 0]);
      k.chunk(0.28, 0.16, 0.26, STEEL_D, [-0.67, 0.48, 0.04]);
      for (const [dx, dz, rz] of [[0.09, 0.08, -0.25], [0.09, -0.08, -0.25], [-0.1, 0, 0.25]] as const) {
        k.chunk(0.09, 0.2, 0.09, STEEL, [-0.67 + dx, 0.33, 0.04 + dz], [0, 0, rz]);
        k.cone(0.045, 0.1, STEEL_D, [-0.67 + dx * 1.4, 0.2, 0.04 + dz], [PI, 0, rz], 5);
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.22, 0.62, 0], () => {
      k.cyl(0.08, 0.08, 0.24, STEEL_D, [sx * 0.22, 0.5, 0]);
      k.sphere(0.1, STEEL, [sx * 0.22, 0.4, 0.02]);
      k.chunk(0.3, 0.2, 0.3, RUST, [sx * 0.22, 0.27, 0.02]);
      k.chunk(0.38, 0.18, 0.5, T, [sx * 0.22, 0.12, 0.08]); // big team boot
      k.box(0.4, 0.06, 0.52, DARKER, [sx * 0.22, 0.03, 0.08], undefined, false, 0.02);
      k.bolts([sx * 0.1, 0.15, 0.34], [sx * 0.34, 0.15, 0.34], 3, STEEL_L, 0.03);
    })),
  ];
}

const scrapBot: ModelDef = {
  gait: { legLen: 0.55, swing: 0.6 }, build: scrapBotParts, height: 2.6, scale: 1.25, debris: [C.panel, RUST, STEEL, STEEL_D], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.6, 0.12, 0.1, 0.1); // stubby legs: short, bouncy steps
    const a = strike(s, 0.5);
    // wrench: wound up behind, then a big overhead clang
    o.armL = { rx: (o.armL?.rx ?? 0) - a * 1.9, rz: 0.06 + Math.max(0, a) * 0.3 };
    o.armR = { rx: (o.armR?.rx ?? 0) + a * 0.3, rz: -0.06 };
    o.body!.ry = (o.body!.ry ?? 0) + sin(s.time * 1.3 + s.seed * 9) * 0.06 * (1 - s.move) + a * 0.25;
    punchBody(o, a, 0.18);
    o.head!.rx = (o.head!.rx ?? 0) + a * 0.15;
    o.head!.rz = sin(s.time * 1.1 + s.seed * 4) * 0.06 * (1 - s.move); // curious head tilt
    carry(o, ['head', 'armL', 'armR'], 0.6);
  },
};

// ------------------------------------------------------------------ Laser Drone
// A black ball drone in team armour: four ringed rotors, a hot red lens under slanted
// "angry" glow slits, a back panel with three team lights.
function laserDroneParts(k: Kit): PartSpec[] {
  lean(k);
  const arms: Array<[number, number]> = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  const parts = [
    part(k, 'body', [0, 0.5, 0], () => {
      k.sculpt(0.48, DARK, [0, 0.5, 0], { scale: [1.12, 0.92, 1.06], taper: 0.92 });
      // team armour: top cap, a ridge, side cheeks and the back panel
      k.shell(0.5, T, [0, 0.52, -0.02], 0, PI * 2, PI * 0.34, [1.14, 0.96, 1.1]);
      k.chunk(0.26, 0.12, 0.74, TL, [0, 0.96, -0.02]);
      k.detailOnly(() => { k.box(0.06, 0.04, 0.6, TD, [0, 1.03, -0.02], undefined, false, 0.01); });
      for (const sx of [1, -1]) {
        k.plate(0.3, 0.34, 0.12, T, [sx * 0.48, 0.5, 0.18], [0, sx * 1.0, 0]);
        k.light(0.24, 0.055, 0.06, G, [sx * 0.2, 0.74, 0.44], [-0.6, 0, sx * 0.42]); // angry slits
      }
      k.plate(0.5, 0.34, 0.12, T, [0, 0.52, -0.5], [0.05, PI, 0]);
      k.box(0.3, 0.22, 0.06, DARKER, [0, 0.52, -0.57], undefined, false, 0.02);
      for (const y of [0.45, 0.52, 0.59]) k.light(0.22, 0.035, 0.04, G, [0, y, -0.6]);
      // the hot red lens, low at the front (stays red: it's the laser)
      k.cyl(0.22, 0.28, 0.24, DARKER, [0, 0.36, 0.46], [PI / 2 - 0.45, 0, 0]);
      k.torus(0.2, 0.045, STEEL, [0, 0.33, 0.56], [-0.45, 0, 0]);
      k.sphere(0.16, HOT, [0, 0.33, 0.58], [1, 1, 0.7], true);
      k.sphere(0.07, '#ffe0d0', [0, 0.32, 0.68], [1, 1, 0.5], true);
      k.sphere(0.035, '#ffffff', [0.06, 0.38, 0.7], undefined, true);
      k.torus(0.52, 0.035, TD, [0, 0.47, 0], [PI / 2, 0, 0]); // equator seam
      k.cyl(0.02, 0.025, 0.3, STEEL_D, [-0.16, 1.12, -0.22], [-0.3, 0, 0.2]);
      k.sphere(0.045, G, [-0.19, 1.27, -0.27], undefined, true);
      for (const sx of [1, -1]) {
        k.cyl(0.08, 0.1, 0.14, DARKER, [sx * 0.24, 0.3, -0.42], [PI / 2 + 0.5, 0, 0], 10); // exhausts
        k.detailOnly(() => k.bolts([sx * 0.5, 0.66, 0.08], [sx * 0.5, 0.34, 0.18], 3, STEEL_L, 0.03));
      }
      // belly sensor and struts out to the rotors
      k.cyl(0.14, 0.1, 0.12, DARKER, [0, 0.1, 0]);
      k.light(0.1, 0.03, 0.1, G, [0, 0.04, 0]);
      for (const [x, z] of arms) {
        k.chunk(0.62, 0.12, 0.16, DARK, [x * 0.56, 0.6, z * 0.46], [0, -x * z * 0.68, 0]);
        k.detailOnly(() => k.bolts([x * 0.42, 0.67, z * 0.36], [x * 0.66, 0.67, z * 0.54], 2, STEEL_L));
      }
    }),
  ];
  for (const [i, [x, z]] of arms.entries()) {
    const cx = x * 0.86, cz = z * 0.72;
    parts.push(part(k, `rotor${i}`, [cx, 0.64, cz], () => {
      k.cyl(0.26, 0.2, 0.16, DARKER, [cx, 0.54, cz], undefined, 16);
      k.torus(0.34, 0.075, T, [cx, 0.66, cz], [PI / 2, 0, 0]);
      k.torus(0.27, 0.03, TD, [cx, 0.64, cz], [PI / 2, 0, 0]);
      k.cyl(0.3, 0.3, 0.03, DARKER, [cx, 0.6, cz], undefined, 16);
      for (let b = 0; b < 3; b++) k.light(0.5, 0.025, 0.08, G, [cx, 0.66, cz], [0, (b / 3) * PI, 0]);
      k.cyl(0.08, 0.09, 0.08, STEEL, [cx, 0.7, cz], undefined, 10);
    }));
  }
  return parts;
}

const laserDrone: ModelDef = {
  build: laserDroneParts, height: 1.3, scale: 1.35, hover: 1.6, debris: [DARK, C.panel, STEEL], death: 'shatter',
  anim(s, o) {
    const a = strike(s, 0.35);
    const bob = sin(s.time * 3 + s.seed * 7) * 0.08;
    const bank = Math.max(-0.35, Math.min(0.35, (s.turn ?? 0) * 0.12));
    o.body = { py: bob, rx: s.move * 0.22 - a * 0.3, rz: sin(s.time * 1.7 + s.seed) * 0.05 - bank, pz: -a * 0.12 };
    for (let i = 0; i < 4; i++) o[`rotor${i}`] = { ry: s.time * 28 * (i % 2 ? 1 : -1), py: bob, rx: o.body.rx, rz: o.body.rz };
  },
};

// ------------------------------------------------------------------ Hacker
// A hooded techie: black hood with a team stripe, glowing goggles and mask, a shock of
// white hair, team armour on the shoulders and sneakers, a cable-laced backpack with an
// antenna, and a big floating holo keyboard.
const JACKET = '#262730', JACKET_L = '#3a3c48', PANTS = '#2c2d38';
function hackerParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      k.sculpt(0.36, JACKET, [0, 1.36, 0], { scale: [1.12, 1.0, 0.82], taper: 0.78, bulge: 0.1 });
      k.sculpt(0.3, JACKET, [0, 1.06, 0], { scale: [1.12, 0.6, 0.92], taper: 1.1 }); // jacket hem
      k.torus(0.3, 0.05, TL, [0, 0.96, 0], [PI / 2, 0, 0], false); // hem band
      // open zip with team trim and a glowing chest light
      for (const sx of [1, -1]) k.box(0.05, 0.64, 0.05, TL, [sx * 0.09, 1.3, 0.3], [-0.1, 0, sx * 0.05], false, 0.015);
      k.box(0.12, 0.52, 0.04, DARKER, [0, 1.3, 0.29], [-0.1, 0, 0], false, 0.02);
      k.chunk(0.14, 0.16, 0.06, DARKER, [0, 1.42, 0.31]);
      for (const x of [-0.025, 0.025]) k.light(0.025, 0.09, 0.04, G, [x, 1.42, 0.345]);
      // harness straps + belt
      for (const sx of [1, -1]) k.box(0.07, 0.6, 0.05, DARKER, [sx * 0.2, 1.4, 0.27], [-0.15, 0, sx * 0.05], false, 0.015);
      k.torus(0.31, 0.04, DARKER, [0, 1.06, 0], [PI / 2, 0, 0]);
      k.box(0.12, 0.08, 0.05, STEEL, [0, 1.06, 0.31], undefined, false, 0.015);
      // pouch with a glowing vial on the hip
      k.chunk(0.12, 0.2, 0.12, DARKER, [0.32, 0.94, 0.08]);
      k.detailOnly(() => k.light(0.04, 0.12, 0.04, G, [0.32, 0.96, 0.15]));
      // backpack: team frame, '///' lights, antenna, red cables
      k.chunk(0.46, 0.52, 0.24, DARK, [0, 1.38, -0.36]);
      for (const sx of [1, -1]) k.chunk(0.08, 0.56, 0.28, T, [sx * 0.24, 1.38, -0.36]);
      k.chunk(0.46, 0.1, 0.28, T, [0, 1.12, -0.36]);
      for (const dx of [-0.08, 0, 0.08]) k.light(0.04, 0.16, 0.04, G, [dx, 1.42, -0.49], [0, 0, -0.45]);
      k.cyl(0.035, 0.04, 0.7, STEEL_D, [0.16, 1.9, -0.36]);
      k.cyl(0.055, 0.055, 0.16, G, [0.16, 2.24, -0.36], undefined, 8, true);
      k.cyl(0.06, 0.06, 0.04, STEEL, [0.16, 2.33, -0.36], undefined, 8);
      for (const sx of [1, -1]) k.tube([[sx * 0.18, 1.16, -0.46], [sx * 0.36, 1.0, -0.36], [sx * 0.34, 1.22, -0.12], [sx * 0.24, 1.0, 0.12]], 0.03, CABLE);
      k.tube([[-0.12, 1.62, -0.42], [0.0, 1.78, -0.48], [0.12, 1.62, -0.42]], 0.03, CABLE);
      k.cyl(0.15, 0.18, 0.14, JACKET_L, [0, 1.66, 0]); // neck
    }),
    part(k, 'head', [0, 1.7, 0], () => {
      // the hood: a big rounded cowl, team trim around the face, a team stripe over the top
      k.sculpt(0.42, T, [0, 2.1, -0.1], { scale: [1.22, 1.14, 1.12], taper: 1.12 });
      k.sculpt(0.33, TL, [0, 2.38, -0.12], { scale: [1.3, 0.44, 1.25] }); // bright top of the hood
      k.sculpt(0.22, T, [0, 2.42, -0.32], { scale: [1.0, 0.9, 1.4] }); // the hood's point
      k.torus(0.49, 0.07, T, [0, 2.1, -0.1], [0, PI / 2, 0], false, PI);
      k.torus(0.3, 0.08, TL, [0, 2.06, 0.27], [-0.12, 0, -0.2 * PI], false, PI * 1.4); // the hood's rim
      k.sculpt(0.24, T, [0, 2.3, 0.26], { scale: [1.25, 0.5, 0.9], bulge: 0.2 }); // peak over the brow
      // the face in the shadow, goggles and a glowing mask
      k.sculpt(0.28, '#8a5236', [0, 2.04, 0.18], { scale: [1, 1.05, 0.9] });
      k.chunk(0.5, 0.2, 0.18, DARKER, [0, 2.12, 0.38]);
      for (const sx of [1, -1]) k.light(0.2, 0.13, 0.06, G, [sx * 0.115, 2.12, 0.47], [0, sx * 0.15, sx * -0.08]);
      k.detailOnly(() => { for (const sx of [1, -1]) k.box(0.08, 0.025, 0.02, EYE_CORE, [sx * 0.11, 2.16, 0.505], [0, 0, sx * 0.25], true, 0.005); });
      k.sculpt(0.2, '#3d404c', [0, 1.92, 0.32], { scale: [1.1, 0.6, 0.8], bulge: 0.2 }); // mask
      for (const x of [-0.05, 0.05]) k.light(0.035, 0.08, 0.04, G, [x, 1.9, 0.48]);
      // a shock of white hair spilling out of the hood
      k.sculpt(0.13, '#e4e6ef', [0.08, 2.24, 0.42], { scale: [1.5, 0.55, 0.9], rot: [0, 0, 0.3] });
      k.tufts([0.12, 2.24, 0.46], 5, 0.06, 0.24, '#e4e6ef', [-0.9, -0.5, 0.4], 0.45, 4);
      k.detailOnly(() => { for (const sx of [1, -1]) k.flat([[-0.07, 0.05], [0.07, 0], [-0.07, -0.05], [-0.03, 0]], 0.03, T, [sx * 0.43, 2.12, -0.04], [0, sx * PI / 2, 0]); });
    }),
    // big floating holo keyboard + two side screens
    part(k, 'keyboard', [0, 1.22, 0.6], () => {
      k.light(1.2, 0.035, 0.44, G, [0, 1.2, 0.66], [0.15, 0, 0]);
      k.box(1.26, 0.03, 0.05, TL, [0, 1.23, 0.42], [0.15, 0, 0], false, 0.01);
      k.detailOnly(() => {
        for (let i = 0; i < 3; i++) k.box(1.08, 0.012, 0.016, '#0f3446', [0, 1.225, 0.54 + i * 0.11], [0.15, 0, 0], false, 0);
        for (let i = 0; i < 6; i++) k.box(0.012, 0.012, 0.36, '#0f3446', [-0.45 + i * 0.18, 1.225, 0.66], [0.15, 0, 0], false, 0);
      });
      for (const sx of [1, -1]) {
        k.light(0.34, 0.26, 0.02, G, [sx * 0.8, 1.5, 0.5], [0, -sx * 0.55, 0]);
        k.detailOnly(() => { for (let i = 0; i < 3; i++) k.box(0.22 - i * 0.05, 0.02, 0.01, '#0f3446', [sx * 0.8, 1.56 - i * 0.06, 0.515], [0, -sx * 0.55, 0], false, 0); });
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.38, 1.6, 0], () => {
      k.plate(0.38, 0.16, 0.42, T, [sx * 0.44, 1.7, 0], [0, 0, -sx * 0.4]); // team shoulder armour
      k.chunk(0.28, 0.06, 0.34, TL, [sx * 0.42, 1.79, 0], [0, 0, -sx * 0.4]);
      k.sculpt(0.14, JACKET, [sx * 0.42, 1.56, 0], { scale: [1, 1.1, 1] });
      k.limb([sx * 0.44, 1.5, 0.0], [sx * 0.44, 1.26, 0.1], 0.1, JACKET);
      k.limb([sx * 0.44, 1.24, 0.1], [sx * 0.38, 1.2, 0.38], 0.09, JACKET);
      k.cyl(0.1, 0.1, 0.12, TL, [sx * 0.41, 1.21, 0.27], [PI / 2 - 0.15, 0, 0]);
      k.sculpt(0.085, DARKER, [sx * 0.37, 1.2, 0.44], { scale: [1.1, 0.75, 1.1] }); // fingerless glove
      k.detailOnly(() => { for (const dx of [-0.04, 0, 0.04]) k.capsule(0.022, 0.06, '#9a6040', [sx * 0.37 + dx, 1.18, 0.53], [PI / 2 + 0.3, 0, 0]); });
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.16, 0.95, 0], () => {
      k.sculpt(0.19, PANTS, [sx * 0.17, 0.64, 0], { scale: [1, 1.72, 1.05], taper: 0.9 });
      k.chunk(0.2, 0.18, 0.08, T, [sx * 0.17, 0.52, 0.18]); // knee pad
      k.chunk(0.1, 0.16, 0.08, DARKER, [sx * 0.34, 0.68, 0.02], [0, sx * 0.4, 0]); // pocket
      k.torus(0.18, 0.03, TD, [sx * 0.17, 0.78, 0], [PI / 2, 0, 0]);
      k.boot([sx * 0.17, 0, 0.06], 0.46, T, '#eceef3', DARK);
      k.light(0.16, 0.035, 0.04, G, [sx * 0.17, 0.2, 0.3]);
    })),
  ];
}

const hacker: ModelDef = {
  gait: { legLen: 0.95, swing: 0.34 }, build: hackerParts, height: 2.75, scale: 1.55, debris: [JACKET, C.teal, C.black], death: 'poof',
  anim(s, o) {
    walk(s, o, 0.34, 0.1, 0.07, 0.08); // quick, light steps
    const a = strike(s, 0.5);
    const idle = 1 - s.move;
    const type = sin(s.time * 16 + s.seed * 5) * 0.08 * idle;
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.3 + type - a * 0.45 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.3 - type - a * 0.45 };
    o.keyboard = { py: sin(s.time * 2 + s.seed) * 0.03 + (o.body?.py ?? 0), s: 1 + Math.max(0, a) * 0.3 };
    o.head!.rx = (o.head!.rx ?? 0) + 0.08 * idle - a * 0.1; // eyes on the screen
    carry(o, ['head', 'armL', 'armR'], 0.7);
  },
};

// ------------------------------------------------------------------ Mech Titan
// A walking fortress: team armour plates over a dark frame, orange accents, a glowing
// cockpit face with angry eye slits, missile pods on the shoulders, huge fists and
// hazard-striped shins.
function titanParts(k: Kit): PartSpec[] {
  lean(k);
  const pod = (sx: number) => {
    const x = sx * 0.6, y = 2.66, z = -0.12;
    k.chunk(0.44, 0.4, 0.56, DARK, [x, y, z]);
    k.chunk(0.48, 0.18, 0.6, ORANGE, [x, y + 0.2, z]);
    k.chunk(0.1, 0.34, 0.5, T, [x + sx * 0.24, y, z]);
    k.light(0.04, 0.08, 0.26, G, [x + sx * 0.3, y, z]);
    for (const [dx, dy] of [[-0.1, -0.09], [0.1, -0.09], [-0.1, 0.09], [0.1, 0.09]]) {
      k.cyl(0.085, 0.085, 0.14, DARKER, [x + dx, y + dy, z + 0.28], [PI / 2, 0, 0], 10);
      k.cyl(0.055, 0.055, 0.04, G, [x + dx, y + dy, z + 0.355], [PI / 2, 0, 0], 10, true);
    }
    k.tube([[x, y - 0.1, z - 0.28], [x * 0.7, y - 0.3, z - 0.45], [x * 0.3, y - 0.5, -0.56]], 0.06, DARK);
  };
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      // pelvis + segmented abdomen (dark frame)
      k.chunk(0.82, 0.36, 0.62, DARK, [0, 1.2, 0]);
      k.plate(0.36, 0.26, 0.1, T, [0, 1.16, 0.32]);
      k.chunk(0.66, 0.24, 0.52, DARKER, [0, 1.42, 0]);
      // big chest armour (team), faceted front plates
      k.chunk(1.24, 0.8, 0.86, T, [0, 1.9, 0]);
      k.chunk(1.0, 0.5, 0.2, T, [0, 1.84, 0.4], [-0.08, 0, 0]);
      k.chunk(0.9, 0.12, 0.8, TL, [0, 2.32, 0]);
      for (const sx of [1, -1]) {
        k.chunk(0.3, 0.2, 0.1, DARKER, [sx * 0.36, 1.92, 0.5], [-0.08, 0, 0]);
        for (const dx of [-0.08, 0, 0.08]) k.light(0.04, 0.13, 0.04, G, [sx * 0.36 + dx, 1.92, 0.55], [-0.08, 0, 0]);
        k.chunk(0.14, 0.24, 0.08, ORANGE, [sx * 0.56, 1.6, 0.4]);
        k.detailOnly(() => k.bolts([sx * 0.56, 2.2, 0.45], [sx * 0.56, 1.76, 0.46], 3, STEEL_L, 0.035));
      }
      k.tube([[-0.22, 1.56, 0.5], [-0.18, 1.42, 0.56], [0.18, 1.42, 0.56], [0.22, 1.56, 0.5]], 0.04, ORANGE); // grab bar
      // back reactor: team frame, glow core, vents
      k.chunk(0.66, 0.6, 0.3, DARK, [0, 1.92, -0.5]);
      k.chunk(0.3, 0.36, 0.08, DARKER, [0, 1.94, -0.66]);
      for (const dx of [-0.07, 0.07]) k.light(0.06, 0.26, 0.04, G, [dx, 1.94, -0.7]);
      hazard(k, 0.5, 0.12, [0, 1.62, -0.66], [0, PI, 0], 3);
      pod(1);
      pod(-1);
    }),
    part(k, 'head', [0, 2.2, 0.2], () => {
      // cockpit face: team helmet, glowing visor, angry white eye slits
      k.chunk(0.6, 0.44, 0.48, T, [0, 2.3, 0.3]);
      k.chunk(0.36, 0.1, 0.46, ORANGE, [0, 2.54, 0.28]);
      k.chunk(0.46, 0.28, 0.1, DARKER, [0, 2.28, 0.53]);
      k.light(0.38, 0.2, 0.06, G, [0, 2.28, 0.57]);
      for (const sx of [1, -1]) k.box(0.13, 0.045, 0.03, EYE_CORE, [sx * 0.09, 2.3, 0.605], [0, 0, sx * 0.3], true, 0.01);
      k.chunk(0.4, 0.07, 0.08, DARKER, [0, 2.42, 0.56], [0.2, 0, 0]); // brow
      for (const sx of [1, -1]) k.chunk(0.08, 0.2, 0.3, STEEL_D, [sx * 0.33, 2.3, 0.3]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.76, 2.04, 0], () => {
      k.sphere(0.24, DARK, [sx * 0.82, 2.0, 0]);
      k.chunk(0.6, 0.48, 0.66, T, [sx * 0.94, 2.14, 0]); // pauldron
      k.chunk(0.18, 0.36, 0.5, ORANGE, [sx * 1.22, 2.08, 0]);
      k.capsule(0.15, 0.28, DARK, [sx * 0.98, 1.66, 0.02]);
      k.chunk(0.58, 0.56, 0.6, T, [sx * 1.02, 1.3, 0.06]); // forearm
      k.chunk(0.16, 0.42, 0.44, ORANGE, [sx * 1.28, 1.34, 0.06]);
      k.light(0.04, 0.1, 0.28, G, [sx * 1.37, 1.34, 0.06]);
      k.chunk(0.6, 0.48, 0.56, DARK, [sx * 1.02, 0.86, 0.12]); // huge fist
      for (const x of [-0.18, 0, 0.18]) k.chunk(0.16, 0.2, 0.14, DARKER, [sx * 1.02 + x, 0.78, 0.4]);
      k.chunk(0.18, 0.26, 0.18, DARKER, [sx * 0.78, 0.86, 0.2]); // thumb
      k.detailOnly(() => k.bolts([sx * 0.84, 1.52, 0.37], [sx * 1.2, 1.52, 0.37], 3, STEEL_L, 0.035));
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.34, 1.12, 0], () => {
      k.chunk(0.36, 0.42, 0.4, DARK, [sx * 0.36, 0.86, 0]);
      k.sphere(0.17, STEEL_D, [sx * 0.37, 0.6, 0.06]);
      k.chunk(0.44, 0.24, 0.2, ORANGE, [sx * 0.37, 0.72, 0.2]); // knee cap
      k.chunk(0.5, 0.5, 0.52, T, [sx * 0.37, 0.4, 0.04]); // shin armour
      hazard(k, 0.34, 0.16, [sx * 0.37, 0.36, 0.31], [0, 0, 0], 3);
      k.chunk(0.6, 0.2, 0.74, DARK, [sx * 0.37, 0.1, 0.1]); // foot
      k.chunk(0.4, 0.1, 0.16, ORANGE, [sx * 0.37, 0.16, 0.44]);
    })),
  ];
}

const mechTitan: ModelDef = {
  gait: { legLen: 1.1, swing: 0.45 }, build: titanParts, height: 2.85, scale: 1.25, debris: [C.panel, DARK, ORANGE, STEEL_D], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.45, 0.1, 0.14, 0.06);
    // heavy stomp: the body drops and squashes as each foot lands
    const stomp = Math.abs(sin(s.phase)) ** 3 * s.move;
    o.body!.py = (o.body!.py ?? 0) - stomp * 0.12;
    o.body!.sy = (o.body!.sy ?? 1) - stomp * 0.04;
    const a = strike(s, 0.65);
    // double-fist slam: both arms up, then smash down
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.5 - a * 1.4, rz: 0.04 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.5 - a * 1.4, rz: -0.04 };
    punchBody(o, a, 0.22);
    carry(o, ['head', 'armL', 'armR'], 0.8);
  },
};

// ------------------------------------------------------------------ Turret
// The aiming head is the part named 'head' (the renderer sets its yaw).
function turretParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'base', [0, 0, 0], () => {
      k.cyl(1.0, 1.12, 0.32, DARK, [0, 0.16, 0], [0, PI / 8, 0], 8);
      k.cyl(0.84, 0.96, 0.3, T, [0, 0.46, 0], [0, PI / 8, 0], 8);
      k.cyl(0.7, 0.8, 0.08, TL, [0, 0.64, 0], [0, PI / 8, 0], 8);
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2;
        k.light(0.34, 0.08, 0.05, G, [sin(a) * 0.89, 0.46, cos(a) * 0.89], [0, a, 0]);
        const b = a + PI / 4;
        hazard(k, 0.5, 0.14, [sin(b) * 1.03, 0.17, cos(b) * 1.03], [0, b, 0], 3);
      }
      k.cyl(0.4, 0.5, 0.5, DARK, [0, 0.9, 0], undefined, 12);
      k.torus(0.44, 0.06, STEEL, [0, 0.72, 0], [PI / 2, 0, 0]);
      k.torus(0.4, 0.05, STEEL_D, [0, 1.12, 0], [PI / 2, 0, 0]);
      for (let i = 0; i < 4; i++) { // hydraulic pistons
        const a = i * PI / 2 + PI / 4;
        k.limb([sin(a) * 0.62, 0.66, cos(a) * 0.62], [sin(a) * 0.42, 1.06, cos(a) * 0.42], 0.06, STEEL);
        k.cyl(0.08, 0.08, 0.16, DARKER, [sin(a) * 0.6, 0.72, cos(a) * 0.6], [cos(a) * -0.4, 0, sin(a) * 0.4], 8);
      }
      k.detailOnly(() => { for (let i = 0; i < 8; i++) { const a = i * PI / 4; stud(k, 0.035, STEEL_L, [sin(a) * 1.06, 0.3, cos(a) * 1.06]); } });
    }),
    part(k, 'head', [0, 1.3, 0], () => {
      k.chunk(0.82, 0.62, 0.86, DARK, [0, 1.38, 0]);
      // armoured team cheeks and roof
      for (const sx of [1, -1]) {
        k.chunk(0.34, 0.72, 0.9, T, [sx * 0.52, 1.42, -0.02]);
        k.chunk(0.3, 0.14, 0.8, TL, [sx * 0.52, 1.82, -0.04]);
        k.detailOnly(() => k.bolts([sx * 0.7, 1.6, 0.3], [sx * 0.7, 1.6, -0.3], 3, STEEL_L, 0.035));
      }
      k.chunk(0.74, 0.16, 0.86, T, [0, 1.74, -0.02]);
      // an angry glowing visor between the barrels
      k.chunk(0.36, 0.2, 0.1, DARKER, [0, 1.52, 0.43]);
      for (const sx of [1, -1]) k.light(0.14, 0.06, 0.05, G, [sx * 0.08, 1.52, 0.48], [0, 0, sx * 0.3]);
      // twin barrels with hot red muzzles (they stay red)
      for (const x of [-0.3, 0.3]) {
        k.cyl(0.2, 0.22, 0.5, DARKER, [x, 1.26, 0.56], [PI / 2, 0, 0]);
        k.torus(0.21, 0.04, STEEL, [x, 1.26, 0.46]);
        k.cyl(0.24, 0.24, 0.14, DARK, [x, 1.26, 0.84], [PI / 2, 0, 0]);
        k.cyl(0.14, 0.14, 0.04, HOT, [x, 1.26, 0.92], [PI / 2, 0, 0], 0, true);
        k.cyl(0.07, 0.07, 0.04, '#ffd8c8', [x, 1.26, 0.935], [PI / 2, 0, 0], 0, true);
      }
      // ammo drum on the left cheek with a brass belt feeding the barrels
      k.cyl(0.2, 0.2, 0.2, DARK, [0.78, 1.36, -0.12], [0, 0, PI / 2], 12);
      k.torus(0.2, 0.03, HAZ, [0.88, 1.36, -0.12], [0, PI / 2, 0]);
      k.detailOnly(() => { for (let i = 0; i < 4; i++) k.box(0.06, 0.1, 0.05, U.gold, [0.7 - i * 0.02, 1.18 - i * 0.04, 0.1 + i * 0.08], [0.3, 0, 0], false, 0.015); });
      // glass dome sensor + back panel
      k.cyl(0.32, 0.36, 0.08, DARK, [0, 1.84, -0.06], undefined, 16);
      k.sphere(0.3, G, [0, 1.88, -0.06], [1, 0.8, 1], true);
      k.sphere(0.08, EYE_CORE, [0.1, 2.0, 0.06], [1, 0.7, 1], true);
      k.chunk(0.5, 0.34, 0.1, TD, [0, 1.42, -0.46]);
      for (const y of [1.36, 1.44, 1.52]) k.light(0.3, 0.035, 0.04, G, [0, y, -0.52]);
    }),
  ];
}

const turret: ModelDef = {
  build: turretParts, height: 2.0, scale: 0.95, debris: [C.panel, DARK], death: 'shatter',
  anim(s, o) {
    const a = Math.max(0, strike(s, 0.25));
    o.head = { pz: -a * 0.2, ry: 0, sz: 1 - a * 0.06, py: sin(s.time * 2 + s.seed * 5) * 0.015 };
    o.base = { py: 0 };
  },
};

// ------------------------------------------------------------------ Tesla Coil
function teslaParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'base', [0, 0, 0], () => {
      k.cyl(0.95, 1.05, 0.3, DARK, [0, 0.15, 0], [0, PI / 6, 0], 6);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        hazard(k, 0.7, 0.14, [sin(a) * 0.91, 0.16, cos(a) * 0.91], [0, a, 0], 3);
      }
      k.cyl(0.72, 0.84, 0.32, T, [0, 0.45, 0], [0, PI / 6, 0], 6);
      k.cyl(0.6, 0.7, 0.08, TL, [0, 0.64, 0], [0, PI / 6, 0], 6);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2 + PI / 3;
        k.light(0.08, 0.24, 0.08, G, [sin(a) * 0.75, 0.45, cos(a) * 0.75], [0, a, 0]);
        // team buttress fins up the column
        k.chunk(0.12, 0.7, 0.36, T, [sin(a) * 0.42, 0.98, cos(a) * 0.42], [0, a, 0]);
        k.tube([[sin(a + 0.5) * 0.6, 0.66, cos(a + 0.5) * 0.6], [sin(a + 0.5) * 0.4, 0.8, cos(a + 0.5) * 0.4], [sin(a + 0.5) * 0.28, 1.2, cos(a + 0.5) * 0.28]], 0.035, CABLE);
      }
      // ceramic insulator column
      k.lathe([[0.3, 0], [0.3, 0.05], [0.2, 0.1], [0.24, 0.2], [0.17, 0.27], [0.22, 0.36], [0.15, 0.44], [0.2, 0.52], [0.14, 0.6], [0, 0.6]], '#f2ede2', [0, 0.66, 0]);
      k.cyl(0.18, 0.22, 0.7, STEEL_D, [0, 1.55, 0], undefined, 12);
    }),
    part(k, 'coil', [0, 1.6, 0], () => {
      for (let i = 0; i < 5; i++) k.torus(0.32 - i * 0.025, 0.065, i % 2 ? COPPER_D : COPPER, [0, 1.3 + i * 0.13, 0], [PI / 2, 0, 0]);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        k.box(0.06, 0.7, 0.06, DARK, [sin(a) * 0.32, 1.56, cos(a) * 0.32], undefined, false, 0.015);
        k.sphere(0.06, TL, [sin(a) * 0.32, 1.93, cos(a) * 0.32]);
      }
    }),
    part(k, 'orb', [0, 2.3, 0], () => {
      k.torus(0.42, 0.07, T, [0, 2.06, 0], [PI / 2, 0, 0]);
      k.cyl(0.2, 0.26, 0.12, DARK, [0, 2.06, 0], undefined, 12);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2 + PI / 4;
        k.cone(0.05, 0.36, STEEL, [sin(a) * 0.42, 2.26, cos(a) * 0.42], [cos(a) * 0.9, 0, -sin(a) * 0.9], 6);
        k.sphere(0.05, COPPER, [sin(a) * 0.5, 2.42, cos(a) * 0.5]);
      }
      k.sphere(0.34, G, [0, 2.36, 0], undefined, true);
      k.sphere(0.16, EYE_CORE, [0, 2.38, 0], undefined, true);
      k.detailOnly(() => {
        // crackling arcs between the orb and the prongs
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * PI * 2;
          k.tube([[sin(a) * 0.3, 2.4, cos(a) * 0.3], [sin(a + 0.3) * 0.45, 2.56, cos(a + 0.3) * 0.45], [sin(a - 0.1) * 0.55, 2.5, cos(a - 0.1) * 0.55], [sin(a + 0.2) * 0.7, 2.66, cos(a + 0.2) * 0.7]], 0.022, G, true);
        }
      });
    }),
  ];
}

const teslaCoil: ModelDef = {
  build: teslaParts, height: 2.6, scale: 0.95, debris: [C.panel, COPPER, DARK], death: 'shatter',
  anim(s, o) {
    const a = Math.max(0, strike(s, 0.25));
    o.coil = { ry: s.time * 2 };
    o.orb = { s: 1 + a * 0.25 + sin(s.time * 9) * 0.03, ry: Math.floor(s.time * 12) * 1.7 }; // the arcs jump around
  },
};

// ------------------------------------------------------------------ Rocket Kid
const HOODIE = '#ffb22e', HOODIE_D = '#d6801a', KID_SKIN = '#ffc79e', KID_SKIN_D = '#eba57c';
function rocketKidParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'board', [0, 0.12, 0], () => {
      k.sculpt(0.36, T, [0, 0.12, 0], { scale: [0.9, 0.2, 1.7], flat: 0 });
      k.box(0.12, 0.03, 0.9, TL, [0, 0.18, 0], undefined, false, 0.01);
      hazard(k, 0.4, 0.12, [0, 0.165, -0.52], [-PI / 2, 0, 0], 3);
      k.light(0.42, 0.04, 0.9, G, [0, 0.04, 0]); // hover glow underneath
      for (const sx of [1, -1]) {
        k.cyl(0.09, 0.11, 0.3, DARK, [sx * 0.22, 0.08, -0.48], [PI / 2, 0, 0], 10);
        k.cone(0.08, 0.28, '#ffb02e', [sx * 0.22, 0.08, -0.74], [-PI / 2, 0, 0], 8);
        k.cone(0.045, 0.2, '#fff2a0', [sx * 0.22, 0.08, -0.7], [-PI / 2, 0, 0], 6);
      }
    }),
    part(k, 'body', [0, 0.6, 0], () => {
      // legs in a surfer stance, team sneakers
      for (const sx of [1, -1]) {
        k.limb([sx * 0.12, 0.58, 0], [sx * 0.16, 0.36, 0.04], 0.09, U.denim);
        k.limb([sx * 0.16, 0.36, 0.04], [sx * 0.15, 0.24, -0.02], 0.08, U.denim);
        k.boot([sx * 0.15, 0.17, 0.0], 0.26, T, '#f4f2ea', TL);
      }
      // hoodie with a big zip stripe and a pocket
      k.sculpt(0.25, T, [0, 0.76, 0], { scale: [1.05, 1.08, 0.86], taper: 1.08, bulge: 0.12 });
      k.box(0.05, 0.36, 0.04, TL, [0, 0.78, 0.22], [-0.08, 0, 0], false, 0.015);
      k.box(0.26, 0.1, 0.06, TD, [0, 0.66, 0.21], undefined, false, 0.03);
      k.sculpt(0.17, HOODIE, [0, 0.98, -0.12], { scale: [1.3, 0.6, 0.9] }); // hood (mustard lining)
      // backpack of bottle rockets
      k.chunk(0.36, 0.38, 0.18, TD, [0, 0.82, -0.25]);
      k.chunk(0.38, 0.08, 0.2, HOODIE_D, [0, 0.66, -0.25]);
      for (const [x, h] of [[-0.12, 0.42], [0, 0.52], [0.12, 0.42]] as const) {
        k.cyl(0.045, 0.045, h, '#e8382c', [x, 0.9 + h / 2, -0.28], undefined, 8);
        k.cone(0.06, 0.12, '#ffe14d', [x, 0.96 + h, -0.28], undefined, 8);
        k.detailOnly(() => k.flat([[0, 0], [0.07, -0.05], [0.07, -0.13], [0, -0.06]], 0.015, '#ffffff', [x, 1.02, -0.28], [0, x >= 0 ? 0 : PI, 0]));
      }
      // big head: freckles, wide eyes, cheeky grin
      k.cyl(0.08, 0.09, 0.08, KID_SKIN_D, [0, 0.98, 0.02]);
      k.sculpt(0.27, KID_SKIN, [0, 1.2, 0.04], { scale: [1.04, 0.98, 0.95], taper: 1.1, bulge: 0.05 });
      for (const sx of [1, -1]) k.sculpt(0.06, KID_SKIN, [sx * 0.27, 1.18, 0.02], { scale: [0.5, 1, 0.8] });
      k.eyes([0, 1.21, 0.255], 0.11, 0.09, { iris: '#3a7a3a', angry: 0.35, brow: U.hair, browW: 0.12 });
      k.sculpt(0.04, KID_SKIN, [0, 1.12, 0.3]);
      k.mouth([0.02, 1.04, 0.265], 0.15, 'open', [0.1, 0, 0]);
      k.detailOnly(() => { for (const sx of [1, -1]) for (const d of [-0.025, 0.025]) stud(k, 0.008, '#e9a07a', [sx * 0.16 + d, 1.13, 0.245]); });
      k.sculpt(0.18, U.hair, [0, 1.36, 0.14], { scale: [1.35, 0.45, 1.0], bulge: 0.2 }); // fringe
      k.tufts([0.0, 1.34, 0.26], 3, 0.05, 0.12, U.hair, [0.2, -0.8, 0.6], 0.8, 2);
      // team helmet with goggles pushed up
      k.shell(0.29, T, [0, 1.22, 0.02], 0, PI * 2, PI * 0.48, [1.04, 1.06, 1.06]);
      k.box(0.08, 0.04, 0.5, TL, [0, 1.52, 0.0], [0.1, 0, 0], false, 0.015);
      k.torus(0.29, 0.035, TD, [0, 1.36, 0.02], [PI / 2 + 0.2, 0, 0]);
      for (const sx of [1, -1]) {
        k.cyl(0.075, 0.075, 0.06, DARK, [sx * 0.09, 1.42, 0.24], [PI / 2 - 0.6, 0, 0], 10);
        k.cyl(0.055, 0.055, 0.03, '#7fe4ff', [sx * 0.09, 1.44, 0.27], [PI / 2 - 0.6, 0, 0], 10, true);
      }
      // a team scarf flapping behind
      k.torus(0.14, 0.05, HOODIE, [0, 0.98, 0.0], [PI / 2, 0, 0]);
      k.box(0.1, 0.04, 0.3, HOODIE, [0.06, 0.98, -0.26], [0.3, 0.2, 0], false, 0.015);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.24, 0.9, 0], () => {
      k.sculpt(0.08, T, [sx * 0.25, 0.88, 0], {});
      k.limb([sx * 0.26, 0.86, 0], [sx * 0.34, 0.7, 0.12], 0.065, T);
      k.cyl(0.07, 0.07, 0.05, TL, [sx * 0.34, 0.69, 0.13], [0.7, 0, 0]);
      k.fist([sx * 0.35, 0.64, 0.17], 0.12, KID_SKIN, sx > 0 ? 1 : -1);
      if (sx > 0) { // a lit bottle rocket in the throwing hand
        k.cyl(0.035, 0.035, 0.26, '#e8382c', [0.35, 0.68, 0.24], [PI / 2 - 0.4, 0, 0], 8);
        k.cone(0.05, 0.09, '#ffe14d', [0.35, 0.73, 0.38], [PI / 2 - 0.4, 0, 0], 8);
        k.sphere(0.04, '#ffcf3a', [0.35, 0.62, 0.11], undefined, true);
      }
    })),
  ];
}

const rocketKid: ModelDef = {
  build: rocketKidParts, height: 1.5, scale: 1.5, hover: 0.35, debris: [C.panel, HOODIE, DARK, '#e8382c'], death: 'poof',
  anim(s, o) {
    const bob = sin(s.time * 3 + s.seed * 7) * 0.06;
    const a = strike(s, 0.4);
    const lean = s.move * 0.14, carve = Math.max(-0.3, Math.min(0.3, (s.turn ?? 0) * 0.1));
    o.board = { py: bob, rx: lean, rz: -carve };
    o.body = { py: bob + sin(s.time * 6 + s.seed) * 0.01, rx: lean * 1.2 - a * 0.2, rz: -carve * 0.8, ry: a * 0.3 };
    o.armL = { rx: -a * 1.6 - s.move * 0.2, rz: 0.1, py: bob };
    o.armR = { rx: -a * 0.4 + s.move * 0.3, rz: -0.3 - s.move * 0.3, py: bob }; // arm out for balance
  },
};

// ------------------------------------------------------------------ Bubble Cannon
const AQUA = '#4fc6ea', AQUA_D = '#2f97c4', GLASS = '#a8ecff';
function bubbleCannonParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'base', [0, 0.3, 0], () => {
      k.cyl(0.62, 0.72, 0.36, DARK, [0, 0.18, 0], undefined, 18);
      k.torus(0.66, 0.07, T, [0, 0.34, 0], [PI / 2, 0, 0]);
      k.cyl(0.5, 0.56, 0.12, T, [0, 0.42, 0], undefined, 18);
      k.detailOnly(() => k.bolts([-0.5, 0.18, 0.52], [0.5, 0.18, 0.52], 5, STEEL_L, 0.03));
      hazard(k, 0.44, 0.12, [0, 0.16, 0.68], [0, 0, 0], 3);
      // a glass soap tank with bubbles, piped to the cannon
      k.cyl(0.18, 0.18, 0.5, GLASS, [-0.5, 0.64, -0.24], undefined, 14);
      k.cyl(0.2, 0.2, 0.06, STEEL, [-0.5, 0.9, -0.24], undefined, 14);
      k.cyl(0.2, 0.2, 0.06, STEEL, [-0.5, 0.4, -0.24], undefined, 14);
      for (let i = 0; i < 4; i++) k.sphere(0.05 + (i % 2) * 0.02, '#ffffff', [-0.5 + (i - 1.5) * 0.06, 0.5 + i * 0.1, -0.08], undefined, true);
      k.tube([[-0.5, 0.92, -0.24], [-0.36, 1.04, -0.2], [-0.18, 0.92, -0.12]], 0.035, DARK);
    }),
    part(k, 'head', [0, 0.8, 0], () => {
      // a round team dome with cute eyes, a fat striped barrel and a bubble wand muzzle
      k.sculpt(0.38, T, [0, 0.88, -0.04], { scale: [1.04, 0.9, 1.0], taper: 1.12 });
      k.torus(0.37, 0.04, TD, [0, 0.74, -0.04], [PI / 2, 0, 0]);
      k.eyes([0, 1.07, 0.27], 0.13, 0.09, { iris: '#2a6a9a', angry: -0.25, brow: DARKER, browW: 0.11 });
      k.cyl(0.16, 0.21, 0.6, AQUA, [0, 0.8, 0.5], [PI / 2 - 0.25, 0, 0], 14);
      for (const z of [0.38, 0.56]) k.torus(0.19 - (z - 0.38) * 0.15, 0.03, '#ffffff', [0, 0.8 + (z - 0.48) * 0.25, z], [-0.25, 0, 0]);
      k.torus(0.2, 0.05, AQUA_D, [0, 0.89, 0.8], [-0.25, 0, 0]);
      k.torus(0.15, 0.025, TL, [0, 0.92, 0.86], [-0.25, 0, 0]);
      k.sphere(0.14, GLASS, [0, 0.94, 0.94], [1, 1, 0.7], true); // a bubble forming at the muzzle
      k.sphere(0.035, '#ffffff', [0.05, 0.99, 1.02], undefined, true);
      k.cyl(0.03, 0.03, 0.24, STEEL_D, [0.18, 1.24, -0.12], [0, 0, -0.3]);
      k.sphere(0.07, GLASS, [0.22, 1.37, -0.12], undefined, true);
      k.light(0.2, 0.06, 0.05, G, [0, 0.86, -0.4]);
    }),
  ];
}

const bubbleCannon: ModelDef = {
  build: bubbleCannonParts, height: 1.3, scale: 1.45, debris: [AQUA, DARK, '#ffffff'], death: 'shatter',
  anim(s, o) {
    const a = strike(s, 0.4);
    o.head = { rx: -a * 0.15, pz: -Math.max(0, a) * 0.08, sy: 1 + a * 0.08 + sin(s.time * 2.4 + s.seed) * 0.015, sx: 1 - a * 0.04, rz: sin(s.time * 1.3 + s.seed * 3) * 0.04 };
    o.base = { sy: 1 + sin(s.time * 2 + s.seed) * 0.01 };
  },
};

// ------------------------------------------------------------------ Boom Box
// A huge retro boombox with attitude: the two speakers are its eyes (with steel brows),
// the cassette window its mouth; team end caps, a stage with hazard stripes.
const BOX = '#30333f', CHROME = '#d4d8e0';
function boomBoxParts(k: Kit): PartSpec[] {
  lean(k);
  return [
    part(k, 'base', [0, 0.15, 0], () => {
      k.chunk(1.6, 0.22, 0.96, DARK, [0, 0.11, 0]);
      k.chunk(1.5, 0.06, 0.86, T, [0, 0.24, 0]);
      hazard(k, 1.3, 0.12, [0, 0.11, 0.49], [0, 0, 0], 7);
      k.detailOnly(() => k.bolts([-0.72, 0.11, 0.49], [0.72, 0.11, 0.49], 2, STEEL_L, 0.03));
      k.tube([[0.7, 0.28, -0.3], [0.85, 0.2, -0.5], [0.6, 0.06, -0.6]], 0.035, CABLE);
    }),
    part(k, 'box', [0, 0.75, 0], () => {
      k.chunk(1.4, 0.84, 0.58, T, [0, 0.74, 0]);
      for (const sx of [1, -1]) {
        k.chunk(0.16, 0.92, 0.64, TD, [sx * 0.74, 0.74, 0]); // team end caps
        k.chunk(0.1, 0.6, 0.66, BOX, [sx * 0.8, 0.74, 0]);
        k.chunk(0.1, 0.12, 0.2, DARKER, [sx * 0.6, 0.29, 0]); // feet
        // steel brows over the speaker eyes (the attitude)
        k.chunk(0.42, 0.09, 0.08, CHROME, [sx * 0.42, 1.06, 0.31], [0, 0, sx * 0.22]);
      }
      k.chunk(1.3, 0.08, 0.5, TL, [0, 1.17, 0]);
      k.tube([[-0.5, 1.18, 0], [-0.46, 1.44, 0], [0.46, 1.44, 0], [0.5, 1.18, 0]], 0.05, CHROME); // handle
      k.cyl(0.075, 0.075, 0.24, DARKER, [0, 1.44, 0], [0, 0, PI / 2]); // rubber grip
      // cassette window = the mouth: two reels behind
      k.chunk(0.36, 0.22, 0.06, DARKER, [0, 0.82, 0.29]);
      k.box(0.3, 0.14, 0.02, TL, [0, 0.82, 0.31], undefined, false, 0.01);
      for (const sx of [1, -1]) k.cyl(0.04, 0.04, 0.03, DARKER, [sx * 0.07, 0.82, 0.32], [PI / 2, 0, 0], 8);
      for (let i = 0; i < 5; i++) k.light(0.04, 0.05 + ((i * 7) % 5) * 0.03, 0.03, G, [-0.12 + i * 0.06, 0.58, 0.3]); // equaliser
      const btn = ['#ff5a4a', '#ffd23d', '#5ee06a', CHROME];
      for (let i = 0; i < 4; i++) k.chunk(0.07, 0.05, 0.06, btn[i], [-0.12 + i * 0.08, 1.22, 0.12]);
      k.cyl(0.015, 0.02, 0.5, CHROME, [0.55, 1.42, -0.16], [0, 0, -0.3]);
      k.sphere(0.03, CHROME, [0.63, 1.66, -0.16]);
      k.chunk(0.9, 0.4, 0.06, TD, [0, 0.74, -0.3]);
      for (const y of [0.66, 0.74, 0.82]) k.light(0.6, 0.03, 0.03, G, [0, y, -0.335]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'speakerL' : 'speakerR', [sx * 0.42, 0.72, 0.3], () => {
      k.cyl(0.29, 0.29, 0.07, CHROME, [sx * 0.42, 0.72, 0.29], [PI / 2, 0, 0], 20);
      k.torus(0.26, 0.04, T, [sx * 0.42, 0.72, 0.33]);
      k.cone(0.24, 0.12, DARKER, [sx * 0.42, 0.72, 0.31], [-PI / 2, 0, 0], 18);
      k.torus(0.15, 0.015, '#3a3d48', [sx * 0.42, 0.72, 0.33]);
      k.sphere(0.08, G, [sx * 0.42, 0.72, 0.33], [1, 1, 0.6], true); // dust cap = a glowing pupil
      k.sphere(0.025, '#ffffff', [sx * 0.42 + 0.03, 0.75, 0.37], undefined, true);
    })),
  ];
}

const boomBox: ModelDef = {
  build: boomBoxParts, height: 1.5, scale: 1.3, debris: [C.panel, BOX, CHROME, C.black], death: 'shatter',
  anim(s, o) {
    const beat = Math.max(0, sin(s.time * 8 + s.seed * 3)) * 0.04;
    const a = strike(s, 0.35);
    const thump = 1 + Math.max(0, a) * 0.35 + beat;
    o.speakerL = { sx: thump, sy: thump, pz: Math.max(0, a) * 0.08 };
    o.speakerR = { sx: thump, sy: thump, pz: Math.max(0, a) * 0.08 };
    o.box = { sy: 1 + Math.max(0, a) * 0.04 + beat * 0.3, rz: sin(s.time * 4 + s.seed) * 0.02 };
  },
};

export const UNIT_MODELS_G1: Record<string, ModelDef> = {
  scrapBot,
  miniBot: { ...scrapBot, scale: scrapBot.scale * 1.15 },
  laserDrone, hacker, mechTitan, turret, teslaCoil, rocketKid, bubbleCannon, boomBox,
};
