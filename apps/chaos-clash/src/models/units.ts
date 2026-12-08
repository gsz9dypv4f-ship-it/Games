import { titanModel } from './titan';
// Unit models, built in code to match apps/chaos-clash/concept.
// Chunky stylised proportions (big heads and hands), rounded shapes and
// secondary details (bolts, straps, cables, glowing bits).
// Every model faces +z, stands on y = 0. +x is the character's LEFT.
// 'panel' / 'glow' = team colours (light panels and lights turn blue / red).
import { C, ease, type AnimFn, type Kit, type ModelDef, type PartSpec } from './kit';
import { UNIT_MODELS_A } from './unitsA';
import { UNIT_MODELS_C } from './unitsC';
import { EXPANSION_MODELS } from './expansion';
import { UNIT_MODELS_F } from './unitsF';
import { UNIT_MODELS_U } from './ultra';

const P = 'panel', G = 'glow';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
type V3 = [number, number, number];

function part(k: Kit, name: string, pivot: V3, fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

/** Shared biped walk. `s.phase` advances with distance walked (see gait), so
 *  a full cycle (2 steps) covers exactly two strides: planted feet don't slide.
 *  Legs swing ±swing, the swinging foot lifts, the body is highest when the
 *  legs pass each other and dips at each heel strike, arms counter-swing and
 *  the body leans into the movement. */
function bipedWalk(s: Parameters<AnimFn>[0], o: Parameters<AnimFn>[1], swing = 0.6, bob = 0.08, lift = 0.08) {
  const m = s.move;
  const sw = sin(s.phase), cw = cos(s.phase);
  const w = sw * swing * m;
  o.legL = { rx: w, py: Math.max(0, -cw) * lift * m };
  o.legR = { rx: -w, py: Math.max(0, cw) * lift * m };
  o.armL = { rx: -w * 0.8, rz: 0.05 };
  o.armR = { rx: w * 0.8, rz: -0.05 };
  const breathe = sin(s.time * 2.2 + s.seed * 6) * (1 - m);
  const passing = Math.abs(cw); // 1 when legs pass each other, 0 at heel strike
  o.body = { py: (passing - 0.5) * bob * m + breathe * 0.02, sy: 1 + breathe * 0.015 - (1 - passing) * 0.03 * m, rz: sw * 0.05 * m, rx: 0.08 * m };
}

// ------------------------------------------------------------------ Scrap Bot
function scrapBotParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.9, 0], () => {
      // big rusty round head with the giant glowing eye
      k.blob(0.64, C.rust, [0, 1.66, 0], [1, 0.93, 0.97]);
      k.blob(0.5, C.rustLight, [0.12, 1.86, 0.18], [0.9, 0.5, 0.8]); // sun-bleached top patch
      k.cyl(0.41, 0.41, 0.2, C.metalDark, [0, 1.66, 0.5], [PI / 2, 0, 0]);
      k.torus(0.34, 0.06, C.metal, [0, 1.66, 0.6]);
      k.cyl(0.29, 0.29, 0.06, G, [0, 1.66, 0.62], [PI / 2, 0, 0], 0, true);
      k.sphere(0.08, '#f4ffff', [0.09, 1.75, 0.65], [1, 1, 0.4], true); // eye glint
      k.bolts([-0.3, 1.66, 0.62], [0.3, 1.66, 0.62], 2, C.metal, 0.04);
      // riveted patch plates
      k.box(0.36, 0.3, 0.06, C.metal, [-0.4, 1.96, 0.32], [0.35, -0.55, 0.25]);
      k.bolts([-0.5, 2.06, 0.32], [-0.3, 1.86, 0.4], 3, C.metalDark);
      k.box(0.3, 0.24, 0.06, C.metal, [0.46, 1.36, 0.36], [-0.25, 0.75, 0.1]);
      // exhaust pipe (top, robot's right), antenna (left)
      k.cyl(0.12, 0.14, 0.48, C.metalDark, [-0.36, 2.2, -0.02], [0, 0, 0.4]);
      k.cyl(0.16, 0.16, 0.1, C.metal, [-0.46, 2.43, -0.02], [0, 0, 0.4]);
      k.cyl(0.1, 0.1, 0.03, C.black, [-0.47, 2.48, -0.02], [0, 0, 0.4]);
      k.cyl(0.025, 0.025, 0.6, C.metalDark, [0.34, 2.25, -0.06], [0, 0, -0.22]);
      k.sphere(0.075, C.metal, [0.41, 2.55, -0.06]);
      // ear bolts
      for (const sx of [1, -1]) {
        k.cyl(0.17, 0.17, 0.12, C.metal, [sx * 0.63, 1.66, 0], [0, 0, PI / 2]);
        k.cyl(0.08, 0.08, 0.06, C.metalDark, [sx * 0.71, 1.66, 0], [0, 0, PI / 2]);
      }
      // X of tape on the back of the head
      k.box(0.55, 0.09, 0.05, P, [0, 1.86, -0.52], [0.45, 0, 0.75]);
      k.box(0.55, 0.09, 0.05, P, [0, 1.86, -0.52], [0.45, 0, -0.75]);
      k.cyl(0.17, 0.21, 0.2, C.metalDark, [0, 1.12, 0]); // neck
      // torso: rust with a light chest plate (team) and vents
      k.box(0.84, 0.56, 0.58, C.rustDark, [0, 0.98, 0]);
      k.box(0.6, 0.36, 0.1, P, [0, 1.02, 0.29]);
      for (const x of [-0.1, 0, 0.1]) k.box(0.045, 0.18, 0.03, C.dark, [x, 1.0, 0.345], undefined, false, 0.01);
      k.bolts([-0.25, 1.16, 0.35], [0.25, 1.16, 0.35], 2, C.metalDark);
      k.box(0.92, 0.17, 0.64, C.brown, [0, 0.7, 0]); // tool belt
      k.box(0.2, 0.2, 0.12, C.leather, [0.3, 0.66, 0.31]);
      k.box(0.2, 0.2, 0.12, C.leather, [-0.3, 0.66, 0.31]);
      k.gear(0.12, 0.05, 8, C.metal, [0, 0.7, 0.34]);
      // back tank + red cables looping up to the head
      k.box(0.34, 0.3, 0.2, C.metal, [0, 1.02, -0.36]);
      k.detailOnly(() => { for (const y of [0.95, 1.02, 1.09]) k.box(0.24, 0.025, 0.02, C.dark, [0, y, -0.465], undefined, false, 0.005); });
      for (const sx of [1, -1]) k.tube([[sx * 0.14, 0.92, -0.42], [sx * 0.3, 1.18, -0.44], [sx * 0.2, 1.36, -0.36], [sx * 0.1, 1.3, -0.3]], 0.04, C.cable);
      // shoulder pads
      for (const sx of [1, -1]) {
        k.chunk(0.36, 0.22, 0.4, P, [sx * 0.53, 1.24, 0]);
        k.bolts([sx * 0.45, 1.36, 0.12], [sx * 0.6, 1.36, -0.12], 2, C.metalDark);
      }
    }),
    // robot's left (+x): the big open-end wrench for a hand
    part(k, 'armL', [0.56, 1.18, 0], () => {
      k.sphere(0.13, C.metalDark, [0.58, 1.12, 0]);
      k.cyl(0.08, 0.08, 0.3, C.metalDark, [0.62, 0.94, 0]);
      k.box(0.28, 0.32, 0.28, C.rust, [0.64, 0.72, 0.02]);
      k.torus(0.15, 0.04, C.orange, [0.64, 0.86, 0.02], [PI / 2, 0, 0]);
      k.bolts([0.79, 0.65, 0.08], [0.79, 0.65, -0.04], 2, C.metal);
      k.box(0.14, 0.34, 0.1, C.metal, [0.66, 0.42, 0.06]); // handle
      k.torus(0.15, 0.07, C.metal, [0.66, 0.16, 0.06], [0, 0, -0.225 * PI], false, PI * 1.45); // open jaw
      k.box(0.2, 0.1, 0.12, C.metal, [0.66, 0.3, 0.06]);
    }),
    // robot's right (-x): rusty forearm + three-finger claw
    part(k, 'armR', [-0.56, 1.18, 0], () => {
      k.sphere(0.13, C.metalDark, [-0.58, 1.12, 0]);
      k.cyl(0.08, 0.08, 0.3, C.metalDark, [-0.62, 0.94, 0]);
      k.box(0.3, 0.32, 0.3, C.rust, [-0.64, 0.7, 0.02]);
      k.torus(0.15, 0.04, C.metal, [-0.64, 0.85, 0.02], [PI / 2, 0, 0]);
      k.box(0.26, 0.14, 0.24, C.metal, [-0.65, 0.5, 0.04]);
      for (const dz of [-0.07, 0.07]) k.box(0.07, 0.2, 0.07, C.metalDark, [-0.56, 0.36, 0.04 + dz], [0, 0, -0.15]);
      k.box(0.07, 0.2, 0.07, C.metalDark, [-0.74, 0.36, 0.04], [0, 0, 0.15]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.22, 0.62, 0], () => {
      k.cyl(0.09, 0.09, 0.3, C.metalDark, [sx * 0.22, 0.48, 0]);
      k.sphere(0.12, C.metal, [sx * 0.22, 0.34, 0.02]);
      k.box(0.32, 0.22, 0.4, C.rust, [sx * 0.22, 0.12, 0.04]);
      k.box(0.34, 0.15, 0.2, P, [sx * 0.22, 0.09, 0.22]); // toe cap
      k.bolts([sx * 0.12, 0.12, 0.33], [sx * 0.32, 0.12, 0.33], 3, C.metalDark, 0.03);
    })),
  ];
}

const scrapBot: ModelDef = {
  gait: { legLen: 0.55, swing: 0.6 }, build: scrapBotParts, height: 2.6, scale: 1.25, debris: [C.rust, C.metal, C.rustDark, C.metalDark], death: 'shatter',
  anim(s, o) {
    bipedWalk(s, o, 0.6, 0.12, 0.1); // stubby legs: short, bouncy steps
    const a = ease.strike(s.attack, 0.5);
    o.armL = { rx: (o.armL?.rx ?? 0) - a * 1.7, rz: a * 0.35 }; // wrench overhead swing
    o.body = { ...o.body, rx: a * 0.18, ry: sin(s.time * 1.3 + s.seed * 9) * 0.06 * (1 - s.move) + a * 0.15 };
  },
};

// ------------------------------------------------------------------ Laser Drone
function laserDroneParts(k: Kit): PartSpec[] {
  const arms: Array<[number, number]> = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  const parts = [
    part(k, 'body', [0, 0.5, 0], () => {
      k.blob(0.55, C.dark, [0, 0.48, 0], [1.2, 0.55, 1.08]);
      k.shell(0.6, P, [0, 0.5, 0], 0, PI * 2, PI / 2.5, [1.16, 0.62, 1.04]); // light armour shell
      k.box(0.46, 0.08, 0.3, P, [0, 0.86, -0.06]);
      for (const x of [-0.14, 0.14]) k.light(0.05, 0.03, 0.42, G, [x, 0.84, 0.02]);
      k.detailOnly(() => { for (const x of [-0.1, 0, 0.1]) k.light(0.05, 0.04, 0.16, G, [x, 0.58, -0.6]); });
      // red lens in a housing at the nose (stays red)
      k.cyl(0.22, 0.27, 0.2, C.darker, [0, 0.4, 0.5], [PI / 2 - 0.45, 0, 0]);
      k.torus(0.2, 0.035, C.metal, [0, 0.38, 0.57], [-0.45, 0, 0]);
      k.sphere(0.14, C.red, [0, 0.36, 0.6], undefined, true);
      k.sphere(0.05, '#ffd0d0', [0.05, 0.4, 0.7], undefined, true);
      k.bolts([-0.45, 0.62, 0.3], [0.45, 0.62, 0.3], 4, C.metalDark);
      for (const [x, z] of arms) k.box(0.66, 0.1, 0.14, C.metalDark, [x * 0.5, 0.58, z * 0.42], [0, x * z * 0.7, 0]);
    }),
  ];
  for (const [i, [x, z]] of arms.entries()) {
    const cx = x * 0.86, cz = z * 0.72;
    parts.push(part(k, `rotor${i}`, [cx, 0.62, cz], () => {
      k.cyl(0.38, 0.38, 0.12, C.dark, [cx, 0.62, cz], undefined, 20);
      k.torus(0.35, 0.04, G, [cx, 0.69, cz], [PI / 2, 0, 0], true);
      k.cyl(0.07, 0.07, 0.08, C.metal, [cx, 0.71, cz]);
      k.box(0.62, 0.025, 0.09, C.metal, [cx, 0.72, cz], undefined, false, 0.01);
      k.box(0.09, 0.025, 0.62, C.metal, [cx, 0.72, cz], undefined, false, 0.01);
    }));
  }
  return parts;
}

const laserDrone: ModelDef = {
  build: laserDroneParts, height: 1.0, scale: 1.35, hover: 1.6, debris: [C.dark, C.panel, C.metal], death: 'shatter',
  anim(s, o) {
    const a = ease.strike(s.attack, 0.35);
    const bob = sin(s.time * 3 + s.seed * 7) * 0.08;
    o.body = { py: bob, rx: s.move * 0.2 - a * 0.3, rz: sin(s.time * 1.7 + s.seed) * 0.05, pz: -a * 0.1 };
    for (let i = 0; i < 4; i++) o[`rotor${i}`] = { ry: s.time * 28 * (i % 2 ? 1 : -1), py: bob, rx: o.body.rx };
  },
};

// ------------------------------------------------------------------ Street Brawler
function brawlerParts(k: Kit): PartSpec[] {
  // heroic bruiser (concept: street-brawler.png): V-shaped torso in a black tank
  // top under an open hoodie vest, huge deltoids, one muscled arm and one
  // robot arm with glowing knuckles, small head with a strong jaw and swept
  // hair, baggy cargo pants, chunky sneakers. Rounded forms, no hard blocks.
  const H = C.hoodie, HD = C.hoodieDark, T = C.hoodieTrim;
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      // torso: wide chest tapering to the waist
      k.blob(0.5, C.cloth, [0, 1.4, 0.02], [1.02, 0.86, 0.62]);
      k.blob(0.34, C.cloth, [0, 1.06, 0.0], [1.05, 0.7, 0.75]);
      k.sphere(0.2, C.cloth, [0.15, 1.5, 0.17], [1.1, 0.7, 0.55]); // pecs
      k.sphere(0.2, C.cloth, [-0.15, 1.5, 0.17], [1.1, 0.7, 0.55]);
      k.box(0.3, 0.035, 0.02, C.dark, [0, 1.32, 0.31], undefined, false, 0.01); // tank-top stripes
      k.box(0.3, 0.035, 0.02, C.dark, [0, 1.25, 0.31], undefined, false, 0.01);
      // open hoodie vest: rounded side panels, zip trim, hem and a deep hood
      for (const sx of [1, -1]) {
        k.box(0.2, 0.72, 0.52, H, [sx * 0.46, 1.36, -0.04], [0, 0, -sx * 0.12], false, 0.09);
        k.box(0.05, 0.64, 0.04, T, [sx * 0.35, 1.34, 0.23], [0, 0, -sx * 0.12], false, 0.02);
        k.sphere(0.27, H, [sx * 0.55, 1.68, 0], [1.1, 0.8, 1.05]); // vest shoulder over the deltoid
      }
      k.box(0.98, 0.62, 0.16, H, [0, 1.38, -0.27], undefined, false, 0.08); // back panel
      k.flat([[-0.2, 0.07], [0, -0.07], [0.2, 0.07], [0.2, -0.02], [0, -0.16], [-0.2, -0.02]], 0.03, T, [0, 1.36, -0.36]);
      k.torus(0.4, 0.07, HD, [0, 0.98, 0], [PI / 2, 0, 0]); // hem band
      k.box(0.13, 0.1, 0.05, C.metal, [0, 0.96, 0.4], undefined, false, 0.02); // belt buckle
      // neck + head
      k.cyl(0.13, 0.17, 0.18, C.skin, [0, 1.78, 0.04]);
      k.blob(0.25, C.skin, [0, 2.0, 0.06], [0.92, 1.05, 0.95]);
      k.blob(0.2, C.skin, [0, 1.88, 0.13], [1.05, 0.7, 0.9]); // square jaw
      for (const sx of [1, -1]) {
        k.sphere(0.06, C.skin, [sx * 0.23, 1.98, 0.03], [0.5, 1, 0.8]); // ears
        k.sphere(0.034, C.black, [sx * 0.085, 2.02, 0.29]); // eyes
        k.box(0.12, 0.035, 0.04, C.hair, [sx * 0.09, 2.08, 0.28], [0, 0, sx * -0.25], false, 0.012); // stern brows
      }
      k.sphere(0.045, C.skin, [0, 1.96, 0.32], [0.8, 1, 1]); // nose
      k.box(0.1, 0.05, 0.02, C.panel, [0.16, 1.92, 0.27], [0, 0.4, 0], false, 0.01); // plaster
      // swept-back hair: a big quiff and sides
      k.blob(0.21, C.hair, [0, 2.18, 0.04], [1.05, 0.55, 1.15]);
      k.blob(0.14, C.hair, [0.02, 2.24, 0.2], [1.2, 0.7, 0.9], -1, [0.5, 0, 0]);
      k.cone(0.09, 0.22, C.hair, [0.06, 2.3, 0.22], [0.9, 0, -0.2], 6);
      k.cone(0.08, 0.2, C.hair, [-0.08, 2.28, 0.17], [0.7, 0, 0.3], 6);
      // hood bunched behind the neck
      k.shell(0.32, H, [0, 1.86, -0.1], PI / 2 + 0.9, PI * 2 - 1.8, PI * 0.55, [1.1, 0.9, 0.95]);
      k.torus(0.3, 0.1, H, [0, 1.7, -0.03], [PI / 2 + 0.2, 0, 0]);
    }),
    // robot arm (+x): rounded plates, glowing shoulder ring, giant fist with glowing knuckles
    part(k, 'armL', [0.62, 1.62, 0], () => {
      k.sphere(0.25, C.metal, [0.72, 1.6, 0]);
      k.torus(0.13, 0.035, G, [0.97, 1.6, 0], [0, PI / 2, 0], true);
      k.capsule(0.14, 0.2, C.metalDark, [0.77, 1.3, 0]);
      k.sphere(0.14, C.dark, [0.78, 1.1, 0.01]);
      k.capsule(0.17, 0.18, C.metal, [0.8, 0.9, 0.02]);
      k.box(0.22, 0.2, 0.06, P, [0.8, 0.92, 0.2], undefined, false, 0.04);
      k.box(0.44, 0.38, 0.44, C.dark, [0.81, 0.6, 0.05], undefined, false, 0.13); // huge fist
      for (const x of [0.67, 0.81, 0.95]) k.light(0.1, 0.1, 0.05, G, [x, 0.66, 0.28]);
    }),
    // muscled human arm (-x): deltoid, bicep bulge, forearm, wrap (team), glove
    part(k, 'armR', [-0.62, 1.62, 0], () => {
      k.sphere(0.25, C.skin, [-0.71, 1.58, 0]);
      k.capsule(0.16, 0.2, C.skin, [-0.76, 1.3, 0.02]);
      k.sphere(0.15, C.skin, [-0.75, 1.32, 0.09], [0.9, 1.1, 0.8]); // bicep
      k.capsule(0.15, 0.2, C.skin, [-0.8, 0.99, 0.05]);
      k.cyl(0.155, 0.155, 0.14, P, [-0.81, 0.82, 0.05]);
      k.box(0.42, 0.36, 0.42, C.dark, [-0.82, 0.6, 0.07], undefined, false, 0.13);
      for (const x of [-0.68, -0.82, -0.96]) k.light(0.1, 0.09, 0.05, G, [x, 0.65, 0.29]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.22, 0.95, 0], () => {
      k.capsule(0.2, 0.4, C.cloth, [sx * 0.22, 0.62, 0]); // baggy cargo pants
      k.capsule(0.19, 0.08, C.cloth, [sx * 0.22, 0.32, 0.02]); // bunched at the ankle
      k.box(0.13, 0.18, 0.08, C.dark, [sx * 0.4, 0.62, 0.06], [0, sx * 0.6, 0], false, 0.03); // pocket
      k.box(0.34, 0.24, 0.52, P, [sx * 0.22, 0.13, 0.07], undefined, false, 0.1); // chunky sneakers (team)
      k.box(0.37, 0.07, 0.55, '#f2f2f2', [sx * 0.22, 0.04, 0.07], undefined, false, 0.03); // white sole
      k.box(0.2, 0.04, 0.2, C.dark, [sx * 0.22, 0.2, 0.22], undefined, false, 0.015); // laces
    })),
  ];
}

const streetBrawler: ModelDef = {
  gait: { legLen: 0.95, swing: 0.5 }, build: brawlerParts, height: 2.35, scale: 1.55, debris: [C.hoodie, C.cloth, C.metal], death: 'poof',
  anim(s, o) {
    bipedWalk(s, o, 0.5, 0.09, 0.1); // confident stride: chest up, shoulders roll
    o.armL = { rx: (o.armL?.rx ?? 0) * 1.2, rz: 0.12 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 1.2, rz: -0.12 };
    o.body = { ...o.body, ry: sin(s.phase) * 0.14 * s.move, rx: 0.02 * s.move };
    const a = ease.strike(s.attack, 0.45);
    // alternate punches: seed + time picks the arm
    const left = Math.floor(s.time * 0.7 + s.seed * 4) % 2 === 1;
    if (left) o.armL = { rx: -a * 1.55, pz: a * 0.3 }; else o.armR = { rx: -a * 1.55, pz: a * 0.3 };
    o.body = { ...o.body, ry: (o.body?.ry ?? 0) + (left ? -1 : 1) * a * 0.3, rx: (o.body?.rx ?? 0) + a * 0.08 };
  },
};

// ------------------------------------------------------------------ Alien
function alienParts(k: Kit): PartSpec[] {
  const leg = (side: number, i: number) => {
    const z = [0.32, 0, -0.32][i];
    const hip: V3 = [side * 0.42, 0.5, z];
    const knee: V3 = [side * 0.78, 0.66, z + 0.06];
    const foot: V3 = [side * 0.9, 0.12, z + 0.12];
    k.limb(hip, knee, 0.065, C.purple);
    k.sphere(0.075, C.purpleDark, knee);
    k.limb(knee, foot, 0.055, C.purpleDark, 0.035);
    k.cone(0.045, 0.22, C.bone, [foot[0], 0.03, foot[2]], [PI, 0, 0], 6);
  };
  return [
    part(k, 'body', [0, 0.5, 0], () => {
      k.blob(0.56, C.purple, [0, 0.6, -0.1], [1.05, 0.74, 1.15]);
      k.blob(0.4, C.purpleDark, [0, 0.46, -0.12], [1.15, 0.5, 1.1]); // belly
      for (const z of [0.12, -0.14, -0.4]) k.cone(0.1, 0.24, C.purpleDark, [0, 1.0 - Math.abs(z + 0.14) * 0.3, z - 0.1], [-0.3, 0, 0], 6); // ridge spikes
      k.sphere(0.09, G, [0, 1.16, -0.2], undefined, true); // team-coloured crest so you can tell sides apart
      k.blob(0.3, C.purpleDark, [0, 0.48, 0.42], [1.05, 0.85, 0.95]); // head
      for (const sx of [1, -1]) {
        k.sphere(0.12, C.eyeGreen, [sx * 0.13, 0.55, 0.62], undefined, true);
        k.sphere(0.05, C.black, [sx * 0.13, 0.56, 0.73]);
        k.cone(0.05, 0.2, C.bone, [sx * 0.08, 0.3, 0.66], [PI * 0.88, 0, sx * 0.15], 6); // fangs
        k.cone(0.04, 0.16, C.purple, [sx * 0.18, 0.74, 0.5], [-0.4, 0, -sx * 0.5], 5); // little horns
      }
      for (const [x, y, z, r] of [[0.28, 0.9, 0.02, 0.11], [-0.32, 0.86, -0.18, 0.12], [0.12, 0.8, -0.48, 0.1], [-0.16, 0.95, 0.12, 0.08], [0.4, 0.68, -0.3, 0.08], [-0.44, 0.64, 0.12, 0.07], [0.0, 0.86, -0.62, 0.08]]) {
        k.sphere(r, C.lime, [x, y, z], [1, 0.55, 1], true); // glowing spots
      }
    }),
    part(k, 'legsA', [0, 0.45, 0], () => { leg(1, 0); leg(-1, 1); leg(1, 2); }),
    part(k, 'legsB', [0, 0.45, 0], () => { leg(-1, 0); leg(1, 1); leg(-1, 2); }),
  ];
}

const alienSwarm: ModelDef = {
  gait: { legLen: 0.5, swing: 0.4 }, build: alienParts, height: 1.2, scale: 1.7, debris: [C.purple, C.lime], death: 'pop',
  anim(s, o) {
    // skitter: leg sets alternate with distance walked (+ a little idle twitch)
    const f = s.phase * 1.0 + (1 - s.move) * s.time * 6 + s.seed * 10;
    const m = Math.max(0.2, s.move);
    o.legsA = { rx: sin(f) * 0.35 * m, py: Math.max(0, sin(f)) * 0.07 * m };
    o.legsB = { rx: -sin(f) * 0.35 * m, py: Math.max(0, -sin(f)) * 0.07 * m };
    const a = ease.strike(s.attack, 0.3);
    o.body = { py: Math.abs(sin(f)) * 0.05 * m, pz: a * 0.3, rx: a * 0.35, rz: sin(f * 0.5) * 0.05, sy: 1 + sin(f) * 0.04 * m, sz: 1 - a * 0.1 };
  },
};

// ------------------------------------------------------------------ Hacker
function hackerParts(k: Kit): PartSpec[] {
  // slim techie: long purple coat with teal trim, tall antenna backpack and a
  // big glowing holo-keyboard held flat in front (readable from above)
  const CO = C.coat, CD = C.coatDark, TL = C.teal;
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      k.blob(0.3, CO, [0, 1.33, 0], [0.92, 1.0, 0.62]); // slim torso (rounded)
      k.lathe([[0.25, 0.3], [0.29, 0.1], [0.36, -0.18], [0.37, -0.22]], CO, [0, 0.98, 0]); // coat skirt flaring to the knees
      for (const sx of [1, -1]) k.box(0.05, 0.98, 0.04, TL, [sx * 0.12, 1.1, 0.19], [0.06, 0, 0], false, 0.015); // teal trims
      k.box(0.54, 0.08, 0.36, TL, [0, 1.0, 0]);
      k.light(0.12, 0.09, 0.04, G, [0, 1.42, 0.17]); // chest light (team)
      // hood with a dark face and a glowing visor (team)
      k.sphere(0.27, C.darker, [0, 1.86, 0.04], [1, 1.08, 1]);
      k.shell(0.32, CO, [0, 1.88, -0.02], PI / 2 + 0.7, PI * 2 - 1.4, PI * 0.74, [1.05, 1.15, 1.06]);
      k.torus(0.24, 0.06, TL, [0, 1.62, -0.02], [PI / 2 + 0.15, 0, 0]);
      k.light(0.36, 0.11, 0.06, G, [0, 1.9, 0.29]);
      k.light(0.16, 0.05, 0.04, G, [0, 1.75, 0.29]);
      // backpack with a TALL antenna and blinking tip, red cables
      k.box(0.42, 0.5, 0.26, CD, [0, 1.36, -0.3], undefined, false, 0.08);
      k.box(0.3, 0.12, 0.05, TL, [0, 1.54, -0.44]);
      k.bolts([-0.14, 1.18, -0.44], [0.14, 1.18, -0.44], 3, C.metal);
      k.cyl(0.03, 0.035, 1.1, C.metalDark, [0.14, 2.12, -0.34]);
      k.cyl(0.02, 0.02, 0.6, C.metalDark, [-0.12, 1.86, -0.34]);
      k.sphere(0.08, G, [0.14, 2.7, -0.34], undefined, true);
      k.sphere(0.05, TL, [-0.12, 2.18, -0.34], undefined, true);
      k.tube([[0.2, 1.2, -0.3], [0.3, 1.05, -0.1], [0.27, 1.18, 0.1], [0.18, 1.12, 0.22]], 0.022, C.cable);
      k.tube([[-0.2, 1.2, -0.3], [-0.3, 1.05, -0.1], [-0.27, 1.18, 0.1], [-0.18, 1.12, 0.22]], 0.022, C.cable);
    }),
    // big floating holo keyboard, almost flat, plus side screens
    part(k, 'keyboard', [0, 1.18, 0.55], () => {
      k.light(1.3, 0.035, 0.5, G, [0, 1.18, 0.6], [0.12, 0, 0]);
      for (let i = 0; i < 4; i++) k.box(1.2, 0.012, 0.014, C.coatDark, [0, 1.2, 0.43 + i * 0.11], [0.12, 0, 0], false, 0);
      k.light(0.34, 0.26, 0.02, G, [-0.82, 1.42, 0.48], [0, 0.55, 0]);
      k.light(0.34, 0.26, 0.02, G, [0.82, 1.42, 0.48], [0, -0.55, 0]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.3, 1.56, 0], () => {
      k.sphere(0.11, CO, [sx * 0.3, 1.54, 0]);
      k.limb([sx * 0.31, 1.5, 0], [sx * 0.33, 1.22, 0.32], 0.075, CO);
      k.cyl(0.085, 0.085, 0.07, TL, [sx * 0.33, 1.24, 0.29], [PI / 2 - 0.8, 0, 0]);
      k.sphere(0.075, C.skin, [sx * 0.33, 1.19, 0.38]);
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.12, 0.95, 0], () => {
      k.capsule(0.11, 0.5, C.black, [sx * 0.12, 0.55, 0]); // jeans
      k.capsule(0.12, 0.06, C.black, [sx * 0.12, 0.27, 0.01]); // bunched at the boot
      k.box(0.21, 0.18, 0.38, P, [sx * 0.12, 0.1, 0.05], undefined, false, 0.08); // light sneakers (team)
      k.box(0.22, 0.05, 0.38, C.dark, [sx * 0.12, 0.03, 0.05], undefined, false, 0.02);
      k.light(0.1, 0.04, 0.04, G, [sx * 0.12, 0.14, 0.23]);
    })),
  ];
}

const hacker: ModelDef = {
  gait: { legLen: 0.95, swing: 0.34 }, build: hackerParts, height: 2.75, scale: 1.55, debris: [C.coat, C.teal, C.black], death: 'poof',
  anim(s, o) {
    bipedWalk(s, o, 0.34, 0.1, 0.07); // quick, light, bouncy steps
    const a = ease.strike(s.attack, 0.5);
    // typing: hands tap the holo keyboard
    const type = sin(s.time * 16 + s.seed * 5) * 0.08 * (1 - s.move);
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.4 + type - a * 0.45 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.4 - type - a * 0.45 };
    o.keyboard = { py: sin(s.time * 2 + s.seed) * 0.03, s: 1 + Math.max(0, a) * 0.3 };
  },
};

// ------------------------------------------------------------------ Mech Titan
function titanParts(k: Kit): PartSpec[] {
  const pod = (sx: number) => {
    k.chunk(0.56, 0.46, 0.56, C.dark, [sx * 0.8, 2.36, 0.02]);
    k.box(0.58, 0.13, 0.58, P, [sx * 0.8, 2.64, 0.02]);
    k.box(0.1, 0.3, 0.4, C.orange, [sx * 1.08, 2.36, 0.02]);
    for (const [dx, dy] of [[-0.12, -0.1], [0.12, -0.1], [-0.12, 0.1], [0.12, 0.1]]) {
      k.cyl(0.08, 0.08, 0.12, C.darker, [sx * 0.8 + dx, 2.36 + dy, 0.33], [PI / 2, 0, 0], 10);
      k.cyl(0.055, 0.055, 0.04, C.red, [sx * 0.8 + dx, 2.36 + dy, 0.4], [PI / 2, 0, 0], 10, true);
    }
  };
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      k.chunk(1.3, 1.0, 0.9, P, [0, 1.76, 0]); // torso armour
      k.box(0.74, 0.62, 0.14, C.dark, [0, 1.74, 0.43]);
      k.light(0.46, 0.2, 0.06, G, [0, 1.94, 0.5]); // cockpit visor
      k.detailOnly(() => { for (const x of [-0.12, 0, 0.12]) k.light(0.05, 0.13, 0.03, G, [x, 1.56, 0.51]); });
      for (const sx of [1, -1]) {
        k.box(0.2, 0.2, 0.1, C.orange, [sx * 0.47, 2.12, 0.42]);
        k.bolts([sx * 0.58, 1.4, 0.44], [sx * 0.58, 1.95, 0.44], 3, C.metalDark, 0.04);
      }
      k.box(0.86, 0.38, 0.64, C.dark, [0, 1.2, 0]); // pelvis
      k.box(0.4, 0.2, 0.1, P, [0, 1.18, 0.33]);
      k.box(0.66, 0.56, 0.34, C.metalDark, [0, 1.82, -0.52]); // back pack + vents
      k.detailOnly(() => { for (const y of [1.68, 1.78, 1.88]) k.box(0.5, 0.03, 0.03, C.dark, [0, y, -0.7], undefined, false, 0.01); });
      k.light(0.44, 0.05, 0.03, G, [0, 2.0, -0.7]);
      pod(1);
      pod(-1);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.86, 2.0, 0], () => {
      k.sphere(0.26, C.metalDark, [sx * 0.92, 1.96, 0]);
      k.chunk(0.5, 0.6, 0.5, P, [sx * 0.98, 1.5, 0.02]);
      k.box(0.12, 0.22, 0.32, C.orange, [sx * 1.24, 1.5, 0.02]);
      k.bolts([sx * 0.84, 1.72, 0.27], [sx * 1.12, 1.72, 0.27], 3, C.metalDark);
      k.chunk(0.68, 0.66, 0.64, C.dark, [sx * 1.0, 0.98, 0.08]); // huge fist
      k.box(0.54, 0.15, 0.12, C.metal, [sx * 1.0, 1.1, 0.42]);
      for (const x of [-0.18, 0, 0.18]) k.box(0.13, 0.16, 0.1, C.metalDark, [sx * 1.0 + x, 0.86, 0.42]);
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.33, 1.1, 0], () => {
      k.box(0.38, 0.5, 0.42, C.metalDark, [sx * 0.35, 0.8, 0]);
      k.chunk(0.5, 0.52, 0.52, P, [sx * 0.37, 0.38, 0.04]);
      k.box(0.14, 0.2, 0.06, C.orange, [sx * 0.37, 0.46, 0.32]);
      k.chunk(0.6, 0.18, 0.72, C.dark, [sx * 0.37, 0.09, 0.09]);
    })),
  ];
}

const mechTitan: ModelDef = {
  gait: { legLen: 1.1, swing: 0.45 }, build: titanParts, height: 2.85, scale: 1.25, debris: [C.panel, C.dark, C.orange, C.metalDark], death: 'shatter',
  anim(s, o) {
    // heavy stomp: slow swing, body drops and squashes on each step
    const w = sin(s.phase) * 0.45 * s.move;
    const strike = Math.abs(sin(s.phase)) ** 3; // heel strike = legs fully apart
    o.legL = { rx: w, py: Math.max(0, -cos(s.phase)) * 0.14 * s.move };
    o.legR = { rx: -w, py: Math.max(0, cos(s.phase)) * 0.14 * s.move };
    o.body = { py: -strike * 0.16 * s.move + sin(s.time * 1.5 + s.seed) * 0.02, rz: sin(s.phase) * 0.07 * s.move, sy: 1 - strike * 0.05 * s.move, rx: 0.05 * s.move };
    const a = ease.strike(s.attack, 0.65);
    // double-fist slam (raises first, then smashes down)
    o.armL = { rx: -w * 0.5 - a * 1.4 };
    o.armR = { rx: w * 0.5 - a * 1.4 };
    o.body.rx = a * 0.22;
  },
};

// ------------------------------------------------------------------ Raptor Rider
function raptorParts(k: Kit): PartSpec[] {
  // robo-raptor (concept master sheet): light armour plates with orange
  // stripes over a dark frame, big skull with an open toothy jaw, strong
  // digitigrade legs, long tapering tail; goblin rider with goggles and ears
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      k.blob(0.5, P, [0, 1.08, 0.05], [0.82, 0.72, 1.35]); // armoured torso
      k.blob(0.42, C.metalDark, [0, 0.9, 0.02], [0.8, 0.6, 1.3]); // dark under-frame
      for (const z of [-0.36, -0.06, 0.24]) k.box(0.62, 0.07, 0.1, C.orange, [0, 1.36 - Math.abs(z) * 0.1, z], [0.1, 0, 0], false, 0.03); // stripes
      for (const sx of [1, -1]) {
        k.bolts([sx * 0.4, 1.02, -0.36], [sx * 0.4, 1.02, 0.36], 4, C.metalDark);
        k.limb([sx * 0.2, 0.95, 0.56], [sx * 0.18, 0.78, 0.76], 0.05, C.dark); // little arms
        k.cone(0.03, 0.1, C.bone, [sx * 0.18, 0.72, 0.8], [PI * 0.8, 0, 0], 4);
      }
      // saddle + goblin rider
      k.box(0.44, 0.1, 0.42, C.leather, [0, 1.42, -0.08], undefined, false, 0.04);
      k.blob(0.2, C.leather, [0, 1.6, -0.1], [1.05, 1.1, 0.9]); // jacket
      k.box(0.3, 0.32, 0.2, C.brown, [0, 1.64, -0.33], undefined, false, 0.06); // backpack
      k.box(0.32, 0.06, 0.06, C.orange, [0, 1.74, -0.43], undefined, false, 0.02);
      k.blob(0.19, C.goblin, [0, 1.92, 0.0], [1.1, 0.95, 1.0]); // head
      k.blob(0.07, C.goblin, [0, 1.86, 0.2], [0.9, 0.8, 1.3]); // big nose
      for (const sx of [1, -1]) {
        k.cone(0.09, 0.4, C.goblin, [sx * 0.29, 1.98, -0.04], [0, 0, -sx * 1.25], 6); // long ears
        k.torus(0.07, 0.026, C.orange, [sx * 0.08, 2.0, 0.17]);
        k.sphere(0.05, '#9ff6ff', [sx * 0.08, 2.0, 0.18], [1, 1, 0.4], true);
        k.limb([sx * 0.17, 1.66, 0.02], [sx * 0.14, 1.48, 0.28], 0.045, C.goblin); // hands on the reins
      }
      k.shell(0.2, C.leather, [0, 1.98, -0.01], 0, PI * 2, PI * 0.45); // leather cap
      k.box(0.32, 0.045, 0.05, C.leather, [0, 2.0, 0.15], undefined, false, 0.01);
    }),
    part(k, 'head', [0, 1.2, 0.6], () => {
      k.limb([0, 1.16, 0.55], [0, 1.4, 0.86], 0.16, P); // neck
      k.blob(0.33, P, [0, 1.52, 1.0], [0.88, 0.78, 1.15]); // big skull
      k.box(0.38, 0.2, 0.42, P, [0, 1.48, 1.32], [0.12, 0, 0], false, 0.09); // snout
      k.box(0.32, 0.09, 0.5, C.dark, [0, 1.24, 1.2], [-0.32, 0, 0], false, 0.04); // open lower jaw
      k.box(0.28, 0.05, 0.38, '#b02a2a', [0, 1.33, 1.2], [-0.16, 0, 0], false, 0.02); // mouth
      for (const sx of [1, -1]) {
        for (const z of [1.14, 1.28, 1.42]) k.cone(0.032, 0.11, C.bone, [sx * 0.14, 1.36, z], [PI, 0, 0], 4); // top teeth
        for (const z of [1.16, 1.32]) k.cone(0.028, 0.09, C.bone, [sx * 0.12, 1.24, z], [0, 0, 0], 4); // bottom teeth
        k.sphere(0.075, C.red, [sx * 0.2, 1.62, 1.08], undefined, true); // red eyes (stay red)
        k.box(0.06, 0.08, 0.28, C.orange, [sx * 0.12, 1.76, 0.92], [0.25, 0, 0], false, 0.02); // crest
      }
    }),
    part(k, 'tail', [0, 1.0, -0.6], () => {
      k.limb([0, 1.02, -0.55], [0, 1.08, -1.0], 0.21, P, 0.15);
      k.limb([0, 1.08, -1.0], [0, 1.14, -1.45], 0.15, C.metalDark, 0.09);
      k.limb([0, 1.14, -1.45], [0, 1.2, -1.85], 0.09, P, 0.03);
      for (const z of [-0.85, -1.25, -1.65]) k.torus(0.16 - (Math.abs(z) - 0.85) * 0.12, 0.03, C.orange, [0, 1.08 + (Math.abs(z) - 0.85) * 0.12, z], undefined, false);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.26, 0.86, 0], () => {
      k.blob(0.24, P, [sx * 0.3, 0.74, 0.0], [0.75, 1.1, 1.0]); // big thigh
      k.sphere(0.09, C.metal, [sx * 0.32, 0.48, -0.1]); // knee joint
      k.limb([sx * 0.32, 0.48, -0.1], [sx * 0.31, 0.16, -0.16], 0.075, C.metalDark); // shin, bent back
      k.box(0.2, 0.08, 0.34, C.dark, [sx * 0.31, 0.06, 0.02], undefined, false, 0.03); // foot
      for (const dx of [-0.07, 0, 0.07]) k.cone(0.03, 0.14, C.bone, [sx * 0.31 + dx, 0.05, 0.22], [PI / 2, 0, 0], 5); // claws
    })),
  ];
}

const raptorRider: ModelDef = {
  gait: { legLen: 0.86, swing: 0.8 }, build: raptorParts, height: 2.15, scale: 1.3, debris: [C.panel, C.orange, C.metalDark, C.goblin], death: 'shatter',
  anim(s, o) {
    // bounding run: legs nearly together (a hop), the body rises and pitches
    // each bound, the tail swings to balance
    const ph = s.phase;
    o.legL = { rx: sin(ph) * 0.8 * s.move, py: Math.max(0, -cos(ph)) * 0.12 * s.move };
    o.legR = { rx: sin(ph - 0.6) * 0.8 * s.move, py: Math.max(0, -cos(ph - 0.6)) * 0.12 * s.move };
    const lean = s.move * 0.12 + (s.special ? 0.14 : 0);
    const air = Math.max(0, -cos(ph - 0.3));
    const bob = air * 0.22 * s.move;
    o.body = { py: bob, rx: lean - sin(ph) * 0.06 * s.move, sy: 1 + (air - 0.5) * 0.06 * s.move };
    o.tail = { ry: sin(ph * 0.5 + s.time) * 0.22, rx: lean + sin(ph) * 0.12 * s.move, py: bob };
    const a = ease.strike(s.attack, 0.4);
    o.head = { rx: -a * 0.55 + sin(s.phase) * 0.06 * s.move + lean, pz: a * 0.28, py: bob };
  },
};

// ------------------------------------------------------------------ Goo Monster
function gooParts(k: Kit): PartSpec[] {
  const Z = 0.88; // front-to-back squash of the body
  // bell-shaped body, wide melted base
  const profile: Array<[number, number]> = [[0, 0], [1.12, 0.0], [1.3, 0.08], [1.22, 0.25], [1.02, 0.55], [0.9, 0.9], [0.82, 1.25], [0.66, 1.55], [0.4, 1.74], [0, 1.8]];
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.lathe(profile, C.goo, [0, 0, 0], [1, 1, Z]);
      k.blob(0.42, C.goo, [0, 1.72, 0.06], [1, 0.75, 0.95]); // head lump
      for (const sx of [1, -1]) k.blob(0.38, C.goo, [sx * 0.72, 1.42, 0.0], [1.1, 0.8, 0.9]); // shoulders
      k.blob(0.5, C.gooDark, [0, 0.12, 0], [2.3, 0.25, 2.0]); // puddle
      // drips sliding down the surface all round (placed on the bell's skin)
      const R = (y: number) => {
        for (let i = 1; i < profile.length; i++) {
          const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
          if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
        }
        return 0;
      };
      const drips: Array<[number, number, number, number]> = [[0.5, 0.62, 0.09, 0.3], [-0.55, 0.7, 0.08, 0.26], [1.4, 0.55, 0.1, 0.25], [-1.35, 0.5, 0.09, 0.3], [2.4, 0.6, 0.09, 0.28], [-2.5, 0.55, 0.09, 0.26], [PI, 0.62, 0.1, 0.3], [0.15, 1.05, 0.07, 0.26], [-0.3, 1.3, 0.06, 0.3], [2.0, 1.1, 0.07, 0.3], [-2.0, 1.2, 0.065, 0.3]];
      for (const [a, y, r, len] of drips) {
        const rr = R(y) + r * 0.35;
        k.drip(r, len, C.goo, [sin(a) * rr, y, cos(a) * rr * Z]);
      }
      // angry glowing face (stays yellow) on a dark mouth backing
      const eye = (sx: number): Array<[number, number]> => [[0, 0], [sx * 0.24, 0.1], [sx * 0.2, -0.08], [sx * 0.04, -0.1]];
      k.flat(eye(1), 0.06, C.yellow, [0.1, 1.42, 0.69], [-0.4, 0.3, 0], true);
      k.flat(eye(-1), 0.06, C.yellow, [-0.1, 1.42, 0.69], [-0.4, -0.3, 0], true);
      const mouth: Array<[number, number]> = [[-0.34, 0.06], [-0.22, -0.02], [-0.12, 0.06], [0, -0.03], [0.12, 0.06], [0.22, -0.02], [0.34, 0.06], [0.26, -0.14], [0, -0.22], [-0.26, -0.14]];
      k.flat(mouth, 0.06, C.yellow, [0, 1.12, 0.79], [-0.25, 0, 0], true);
      k.flat(mouth.map(([x, y]) => [x * 1.12, y * 1.25 - 0.01] as [number, number]), 0.03, C.black, [0, 1.12, 0.765], [-0.25, 0, 0]); // dark backing
      // junk stuck in the goo: metal plates (team) with bolts, gears, scraps
      for (const sx of [1, -1]) {
        k.box(0.42, 0.32, 0.1, P, [sx * 0.78, 1.62, 0.12], [0.3, sx * 0.7, sx * 0.5]);
        k.bolts([sx * 0.66, 1.68, 0.3], [sx * 0.86, 1.56, 0.32], 2, C.metalDark);
      }
      k.gear(0.2, 0.08, 9, C.brown, [-0.22, 0.6, 0.98 * Z + 0.02], [-0.15, 0.2, 0]);
      k.gear(0.17, 0.07, 8, C.brown, [0.25, 1.05, -0.82 * Z - 0.02], [0.2, PI + 0.3, 0]);
      k.box(0.28, 0.14, 0.08, P, [0.45, 0.72, 0.82 * Z + 0.06], [0, 0.5, 0.4]);
      k.box(0.22, 0.14, 0.1, C.metalDark, [-0.62, 1.0, 0.55], [0.4, -0.8, 0.3]);
      k.box(0.3, 0.16, 0.08, P, [-0.2, 0.7, -0.92 * Z], [0, PI - 0.3, 0.3]);
    }),
    // droopy arms that hang down from the shoulders, dripping off the fingers
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.8, 1.4, 0], () => {
      k.limb([sx * 0.8, 1.45, 0.05], [sx * 1.18, 0.75, 0.18], 0.24, C.goo);
      k.blob(0.28, C.goo, [sx * 1.22, 0.62, 0.2], [1, 1.15, 1]);
      for (const [dx, dz, len] of [[-0.12, 0.12, 0.25], [0.08, 0.2, 0.18], [0.14, 0.0, 0.3]]) k.drip(0.07, len, C.goo, [sx * 1.22 + sx * dx, 0.45, 0.2 + dz]);
      k.box(0.2, 0.12, 0.08, C.metalDark, [sx * 1.0, 1.05, 0.26], [0.2, 0, sx * 0.6]);
    })),
  ];
}

const gooMonster: ModelDef = {
  gait: { legLen: 0.7, swing: 0.5 }, build: gooParts, height: 1.95, scale: 0.98, debris: [C.goo, C.panel], death: 'splat',
  anim(s, o) {
    const t = s.time * 4 + s.seed * 9;
    const sq = sin(t) * 0.06 + sin(s.phase * 2) * 0.06 * s.move;
    const a = ease.strike(s.attack, 0.5);
    o.body = { sx: 1 + sq - a * 0.05, sy: 1 - sq + a * 0.12, sz: 1 + sq, rz: sin(s.phase) * 0.07 * s.move, rx: a * 0.12 };
    o.armL = { rx: -a * 1.3 + sin(t * 1.3) * 0.12, sy: 1 + sq, rz: sin(t * 0.9) * 0.06 };
    o.armR = { rx: -a * 1.3 - sin(t * 1.2) * 0.12, sy: 1 + sq, rz: -sin(t * 0.8) * 0.06 };
  },
};

// ------------------------------------------------------------------ Turret (building)
function turretParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0, 0], () => {
      k.cyl(0.98, 1.12, 0.36, C.dark, [0, 0.18, 0], [0, PI / 8, 0], 8);
      k.cyl(0.8, 0.94, 0.3, P, [0, 0.5, 0], [0, PI / 8, 0], 8);
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2 + PI / 4;
        k.light(0.3, 0.08, 0.05, G, [sin(a) * 0.84, 0.5, cos(a) * 0.84], [0, a, 0]);
        k.bolts([sin(a + 0.4) * 1.0, 0.3, cos(a + 0.4) * 1.0], [sin(a - 0.4) * 1.0, 0.3, cos(a - 0.4) * 1.0], 2, C.metal);
      }
      k.cyl(0.4, 0.48, 0.42, C.dark, [0, 0.86, 0], undefined, 10);
      k.torus(0.42, 0.05, C.metal, [0, 0.72, 0], [PI / 2, 0, 0]);
    }),
    part(k, 'head', [0, 1.3, 0], () => {
      k.chunk(1.02, 0.72, 0.88, P, [0, 1.36, 0]);
      k.box(1.06, 0.24, 0.62, C.dark, [0, 1.28, 0.05]);
      k.light(0.38, 0.06, 0.04, G, [0, 1.15, -0.46]);
      k.bolts([-0.38, 1.6, 0.42], [0.38, 1.6, 0.42], 4, C.metalDark);
      k.sphere(0.34, G, [0, 1.74, -0.05], [1, 0.8, 1], true); // glowing dome
      k.torus(0.34, 0.05, C.dark, [0, 1.72, -0.05], [PI / 2, 0, 0]);
      // twin barrels with red muzzles (stay red)
      for (const x of [-0.27, 0.27]) {
        k.cyl(0.16, 0.18, 0.72, C.darker, [x, 1.3, 0.64], [PI / 2, 0, 0]);
        k.torus(0.17, 0.035, C.metal, [x, 1.3, 0.5]);
        k.cyl(0.19, 0.19, 0.1, C.dark, [x, 1.3, 0.96], [PI / 2, 0, 0]);
        k.cyl(0.12, 0.12, 0.04, C.red, [x, 1.3, 1.02], [PI / 2, 0, 0], 0, true);
      }
    }),
  ];
}

const turret: ModelDef = {
  build: turretParts, height: 2.0, scale: 0.95, debris: [C.panel, C.dark], death: 'shatter',
  anim(s, o) {
    const a = Math.max(0, ease.strike(s.attack, 0.25));
    o.head = { pz: -a * 0.2, ry: 0, sz: 1 - a * 0.06 };
    o.base = { py: 0 };
  },
};

// ================================================================== M3 cards
// ------------------------------------------------------------------ Sewer Rats
function ratParts(k: Kit): PartSpec[] {
  const FUR = '#8a8f9c', FUR_D = '#5f6470', PINK = '#ff9fb0';
  const leg = (sx: number, z: number) => { k.limb([sx * 0.2, 0.32, z], [sx * 0.26, 0.06, z + 0.04], 0.05, FUR_D, 0.035); k.sphere(0.05, PINK, [sx * 0.26, 0.04, z + 0.08], [1, 0.5, 1.4]); };
  return [
    part(k, 'body', [0, 0.35, 0], () => {
      k.blob(0.34, FUR, [0, 0.42, -0.05], [1, 0.82, 1.45]);
      k.blob(0.24, FUR_D, [0, 0.5, -0.18], [1.05, 0.6, 1.1]); // darker back
      k.blob(0.2, FUR, [0, 0.5, 0.42], [0.9, 0.85, 1.2]); // head
      k.cone(0.12, 0.26, FUR, [0, 0.46, 0.66], [PI / 2, 0, 0], 8); // snout
      k.sphere(0.04, PINK, [0, 0.46, 0.8]);
      for (const sx of [1, -1]) {
        k.sphere(0.11, PINK, [sx * 0.15, 0.68, 0.36], [1, 1, 0.4]); // ears
        k.sphere(0.035, C.red, [sx * 0.09, 0.56, 0.58], undefined, true); // beady red eyes
        k.box(0.08, 0.02, 0.02, '#f4f4f4', [sx * 0.04, 0.4, 0.74], undefined, false, 0.005); // teeth
      }
      k.torus(0.16, 0.035, P, [0, 0.48, 0.28], [PI / 2 - 0.3, 0, 0]); // team bandana
      k.tube([[0, 0.42, -0.5], [0.05, 0.36, -0.8], [-0.08, 0.42, -1.05], [0, 0.55, -1.2]], 0.035, PINK); // tail
    }),
    part(k, 'legsA', [0, 0.32, 0], () => { leg(1, 0.22); leg(-1, -0.2); }),
    part(k, 'legsB', [0, 0.32, 0], () => { leg(-1, 0.22); leg(1, -0.2); }),
  ];
}
const ratPack: ModelDef = {
  gait: { legLen: 0.3, swing: 0.5 }, build: ratParts, height: 0.8, scale: 1.55, debris: ['#8a8f9c', '#ff9fb0'], death: 'pop',
  anim(s, o) {
    const f = s.phase + (1 - s.move) * s.time * 3, m = Math.max(0.15, s.move);
    o.legsA = { rx: sin(f) * 0.5 * m }; o.legsB = { rx: -sin(f) * 0.5 * m };
    const a = ease.strike(s.attack, 0.3);
    o.body = { py: Math.abs(sin(f)) * 0.05 * m, rx: a * 0.3, pz: a * 0.2, rz: sin(f * 0.5) * 0.06 * m };
  },
};

// ------------------------------------------------------------------ Rocket Kid
function rocketKidParts(k: Kit): PartSpec[] {
  const HOOD = '#2bb3a0', HOOD_D = '#1b7d70';
  return [
    part(k, 'board', [0, 0.1, 0], () => {
      k.box(0.6, 0.08, 1.15, C.dark, [0, 0.1, 0], undefined, false, 0.04);
      k.light(0.5, 0.04, 1.0, G, [0, 0.05, 0]); // hover glow
      for (const z of [-0.42, 0.42]) k.cyl(0.08, 0.1, 0.1, C.orange, [0, 0.02, z], undefined, 10);
    }),
    part(k, 'body', [0, 0.7, 0], () => {
      k.blob(0.26, HOOD, [0, 0.72, 0], [1, 1.15, 0.8]); // hoodie
      k.box(0.36, 0.06, 0.04, '#ffd23d', [0, 0.72, 0.21], undefined, false, 0.02); // stripe
      for (const sx of [1, -1]) { k.capsule(0.08, 0.32, C.cloth, [sx * 0.12, 0.38, 0]); k.box(0.16, 0.1, 0.26, P, [sx * 0.12, 0.18, 0.04], undefined, false, 0.04); }
      k.blob(0.21, C.skin, [0, 1.14, 0.02]); // head
      k.shell(0.24, P, [0, 1.18, 0], 0, PI * 2, PI * 0.45, [1, 1, 1.05]); // team helmet
      k.light(0.3, 0.07, 0.05, G, [0, 1.17, 0.2]); // visor
      for (const sx of [1, -1]) k.sphere(0.03, C.black, [sx * 0.07, 1.08, 0.2]);
      // backpack of bottle rockets
      k.box(0.36, 0.38, 0.18, HOOD_D, [0, 0.8, -0.24], undefined, false, 0.06);
      for (const x of [-0.12, 0, 0.12]) { k.cyl(0.04, 0.04, 0.42, C.red, [x, 1.08, -0.26]); k.cone(0.05, 0.1, '#ffd23d', [x, 1.34, -0.26]); }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.24, 0.9, 0], () => {
      k.limb([sx * 0.24, 0.9, 0], [sx * 0.3, 0.66, 0.16], 0.06, HOOD);
      k.sphere(0.06, C.skin, [sx * 0.31, 0.62, 0.2]);
    })),
  ];
}
const rocketKid: ModelDef = {
  build: rocketKidParts, height: 1.5, scale: 1.5, hover: 0.35, debris: ['#2bb3a0', C.dark, C.red], death: 'poof',
  anim(s, o) {
    const bob = sin(s.time * 3 + s.seed * 7) * 0.06;
    const a = ease.strike(s.attack, 0.4);
    o.board = { py: bob, rx: s.move * 0.12 };
    o.body = { py: bob, rx: s.move * 0.15 - a * 0.2 };
    o.armL = { rx: -a * 1.4, py: bob }; o.armR = { rx: -a * 0.6, py: bob };
  },
};

// ------------------------------------------------------------------ Tesla Coil
function teslaParts(k: Kit): PartSpec[] {
  const COPPER = '#d07a3a';
  return [
    part(k, 'base', [0, 0, 0], () => {
      k.cyl(0.95, 1.05, 0.3, C.dark, [0, 0.15, 0], [0, PI / 6, 0], 6);
      k.cyl(0.7, 0.82, 0.3, P, [0, 0.42, 0], [0, PI / 6, 0], 6);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; k.light(0.08, 0.3, 0.08, G, [sin(a) * 0.72, 0.42, cos(a) * 0.72]); }
      k.cyl(0.24, 0.32, 1.4, C.metalDark, [0, 1.2, 0], undefined, 12);
    }),
    part(k, 'coil', [0, 1.3, 0], () => {
      for (let i = 0; i < 5; i++) k.torus(0.36 - i * 0.03, 0.07, COPPER, [0, 0.75 + i * 0.22, 0], [PI / 2, 0, 0]);
    }),
    part(k, 'orb', [0, 2.2, 0], () => {
      k.torus(0.42, 0.06, C.metal, [0, 2.1, 0], [PI / 2, 0, 0]);
      k.sphere(0.32, G, [0, 2.3, 0], undefined, true);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2; k.cone(0.04, 0.3, C.metal, [sin(a) * 0.42, 2.32, cos(a) * 0.42], [cos(a) * 1.2, 0, -sin(a) * 1.2], 5); }
    }),
  ];
}
const teslaCoil: ModelDef = {
  build: teslaParts, height: 2.6, scale: 0.95, debris: [C.panel, '#d07a3a', C.dark], death: 'shatter',
  anim(s, o) {
    const a = Math.max(0, ease.strike(s.attack, 0.25));
    o.coil = { ry: s.time * 2 };
    o.orb = { s: 1 + a * 0.25 + sin(s.time * 9) * 0.03 };
  },
};

// ------------------------------------------------------------------ Cyber Yeti
function yetiParts(k: Kit): PartSpec[] {
  const FUR = '#eef3fa', FUR_D = '#c8d4e6', ICE = '#9feaff';
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      k.blob(0.72, FUR, [0, 1.45, 0], [1.15, 1.0, 0.9]); // huge furry torso
      k.blob(0.5, FUR_D, [0, 1.25, 0.28], [1.0, 0.9, 0.6]); // belly
      for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2; k.cone(0.12, 0.3, FUR, [sin(a) * 0.72, 1.85, cos(a) * 0.5], [cos(a) * 0.6, 0, -sin(a) * 0.6], 5); } // shaggy fur tufts
      k.blob(0.38, FUR, [0, 2.15, 0.22], [1.05, 0.9, 0.95]); // head
      k.box(0.5, 0.14, 0.12, C.dark, [0, 2.2, 0.52], undefined, false, 0.05); // visor frame
      k.light(0.42, 0.08, 0.06, G, [0, 2.2, 0.57]); // glowing visor
      k.blob(0.16, FUR_D, [0, 2.0, 0.52], [1.3, 0.6, 0.8]); // muzzle
      for (const sx of [1, -1]) {
        k.box(0.06, 0.08, 0.04, '#ffffff', [sx * 0.08, 1.92, 0.62], undefined, false, 0.01); // fangs
        k.cone(0.1, 0.38, '#5a6474', [sx * 0.3, 2.45, 0.05], [0, 0, -sx * 0.7], 6); // horns
      }
      k.box(0.6, 0.3, 0.4, C.metalDark, [0, 1.55, -0.55], undefined, false, 0.08); // cyber backpack
      k.light(0.3, 0.06, 0.04, G, [0, 1.6, -0.76]);
    }),
    part(k, 'armL', [0.8, 1.75, 0], () => { // cyber arm with ice knuckles
      k.sphere(0.3, C.metal, [0.85, 1.72, 0]);
      k.capsule(0.2, 0.36, C.metalDark, [0.95, 1.3, 0.05]);
      k.box(0.5, 0.42, 0.5, P, [1.0, 0.85, 0.1], undefined, false, 0.14);
      for (const x of [0.86, 1.0, 1.14]) k.cone(0.06, 0.2, ICE, [x, 0.9, 0.4], [PI / 2, 0, 0], 5);
    }),
    part(k, 'armR', [-0.8, 1.75, 0], () => { // furry arm
      k.blob(0.32, FUR, [-0.88, 1.65, 0]);
      k.capsule(0.24, 0.4, FUR, [-0.98, 1.2, 0.05]);
      k.blob(0.3, FUR_D, [-1.02, 0.82, 0.1]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.32, 0.85, 0], () => {
      k.capsule(0.26, 0.4, FUR, [sx * 0.34, 0.55, 0]);
      k.blob(0.28, FUR_D, [sx * 0.36, 0.14, 0.12], [1, 0.55, 1.35]); // big feet
    })),
  ];
}
const cyberYeti: ModelDef = {
  gait: { legLen: 0.85, swing: 0.4 }, build: yetiParts, height: 2.7, scale: 1.2, debris: ['#eef3fa', '#9feaff', C.metal], death: 'shatter',
  anim(s, o) {
    bipedWalk(s, o, 0.4, 0.12, 0.12);
    const a = ease.strike(s.attack, 0.55);
    o.armL = { rx: (o.armL?.rx ?? 0) - a * 1.5, rz: 0.1 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.8, rz: -0.1 };
    o.body = { ...o.body, rx: (o.body?.rx ?? 0) + a * 0.15, ry: -a * 0.25 };
  },
};

// ------------------------------------------------------------------ Octo Overlord
function octoParts(k: Kit): PartSpec[] {
  const SKIN = '#9b4fd6', SKIN_D = '#6a2fa0', SPOT = '#ff6ae0';
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      k.blob(0.62, SKIN, [0, 1.5, 0], [1, 0.95, 1]); // head/mantle
      k.blob(0.4, SKIN_D, [0, 1.2, 0], [1.25, 0.6, 1.25]);
      k.shell(0.5, '#cfefff', [0, 1.88, -0.05], 0, PI * 2, PI * 0.5, [1, 1.05, 1]); // glass brain dome
      k.blob(0.38, '#ff9fd8', [0, 1.9, -0.05], [1.05, 0.8, 1]); // the brain
      k.light(0.16, 0.16, 0.16, G, [0, 2.36, -0.05]); // team gem on top
      for (const sx of [1, -1]) { k.sphere(0.13, '#ffffff', [sx * 0.24, 1.5, 0.52]); k.sphere(0.07, C.black, [sx * 0.24, 1.5, 0.62]); }
      for (const [x, y, z] of [[0.42, 1.6, 0.25], [-0.45, 1.45, 0.2], [0.3, 1.3, -0.4], [-0.25, 1.7, -0.45]]) k.sphere(0.07, SPOT, [x, y, z], [1, 0.6, 1]);
    }),
    ...[0, 1].map((set) => part(k, set ? 'tentB' : 'tentA', [0, 1.0, 0], () => {
      for (let i = set; i < 8; i += 2) {
        const a = (i / 8) * PI * 2;
        const x = sin(a), z = cos(a);
        k.tube([[x * 0.35, 1.05, z * 0.35], [x * 0.7, 0.6, z * 0.7], [x * 0.85, 0.25, z * 0.85], [x * 1.05, 0.15, z * 1.05]], 0.09, i % 4 === 0 ? SKIN_D : SKIN);
        k.sphere(0.06, SPOT, [x * 0.7, 0.6, z * 0.7]);
      }
    })),
  ];
}
const octoOverlord: ModelDef = {
  build: octoParts, height: 2.4, scale: 1.1, hover: 0.25, debris: ['#9b4fd6', '#ff6ae0', '#cfefff'], death: 'splat',
  anim(s, o) {
    const w = s.time * 3 + s.seed * 5;
    const a = ease.strike(s.attack, 0.45);
    o.body = { py: sin(w) * 0.08, rx: s.move * 0.15 - a * 0.25, sy: 1 + a * 0.08 };
    o.tentA = { ry: sin(w) * 0.25, sy: 1 + sin(w) * 0.06, py: sin(w) * 0.05 };
    o.tentB = { ry: -sin(w + 1) * 0.25, sy: 1 - sin(w) * 0.06, py: sin(w) * 0.05 };
  },
};

// ------------------------------------------------------------------ Junk Golem
function golemParts(k: Kit): PartSpec[] {
  const RUST = C.rust, TIRE = '#2a2a30', WOOD = '#a8663e';
  return [
    part(k, 'body', [0, 1.2, 0], () => {
      k.box(1.2, 0.9, 0.8, WOOD, [0, 1.55, 0], [0, 0.05, 0.04], false, 0.08); // crate chest
      k.box(1.24, 0.1, 0.84, C.metalDark, [0, 1.75, 0], undefined, false, 0.03);
      k.box(1.24, 0.1, 0.84, C.metalDark, [0, 1.25, 0], undefined, false, 0.03);
      k.torus(0.48, 0.2, TIRE, [0, 1.0, 0], [PI / 2, 0, 0]); // tyre belt
      k.cyl(0.4, 0.4, 0.6, RUST, [0, 2.25, 0.05], undefined, 14); // barrel head
      for (const y of [2.05, 2.45]) k.torus(0.41, 0.04, C.metalDark, [0, y, 0.05], [PI / 2, 0, 0]);
      k.light(0.22, 0.14, 0.06, G, [0, 2.3, 0.44]); // glowing eye slot
      k.cone(0.05, 0.4, C.metal, [0.25, 2.68, 0], [0, 0, -0.5], 5); // bent antenna
      k.gear(0.3, 0.1, 8, C.metal, [-0.62, 1.6, 0.12], [0, PI / 2, 0]); // shoulder gear
      k.bolts([-0.5, 1.45, 0.41], [0.5, 1.45, 0.41], 4, C.metal);
    }),
    part(k, 'armL', [0.75, 1.85, 0], () => { // scrap-pipe arm with a girder fist
      k.sphere(0.24, C.metalDark, [0.78, 1.82, 0]);
      k.cyl(0.14, 0.16, 0.7, C.metal, [0.86, 1.35, 0.05]);
      k.box(0.46, 0.5, 0.46, RUST, [0.9, 0.85, 0.08], undefined, false, 0.06);
    }),
    part(k, 'armR', [-0.75, 1.85, 0], () => { // tyre-stack arm
      k.sphere(0.24, C.metalDark, [-0.78, 1.82, 0]);
      for (let i = 0; i < 3; i++) k.torus(0.2, 0.1, TIRE, [-0.88, 1.5 - i * 0.24, 0.05], [PI / 2, 0, 0]);
      k.box(0.4, 0.4, 0.4, C.metalDark, [-0.9, 0.85, 0.08], undefined, false, 0.06);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.34, 0.95, 0], () => {
      k.cyl(0.2, 0.24, 0.6, C.metal, [sx * 0.36, 0.62, 0]);
      k.box(0.46, 0.3, 0.6, RUST, [sx * 0.36, 0.17, 0.08], undefined, false, 0.06);
    })),
  ];
}
const junkGolem: ModelDef = {
  gait: { legLen: 0.95, swing: 0.32 }, build: golemParts, height: 2.8, scale: 1.15, debris: [C.rust, '#2a2a30', '#a8663e', C.metal], death: 'shatter',
  anim(s, o) {
    bipedWalk(s, o, 0.32, 0.14, 0.1);
    const a = ease.strike(s.attack, 0.6);
    o.armL = { rx: (o.armL?.rx ?? 0) - a * 1.6 };
    o.body = { ...o.body, rx: (o.body?.rx ?? 0) + a * 0.12, rz: sin(s.phase) * 0.06 * s.move };
  },
};

// ------------------------------------------------------------------ Storm Wyrm (Mythic)
// A huge storm dragon (concept: assets-src/models/_storm-wyrm-preview.jpg): dark slate-blue
// scales, glowing cyan veins, lightning-bolt horns and tail tip, big bat wings. Faces +Z.
// The wings, head and tail are separate parts so they move from the shoulders / neck / hips;
// the scanned Tripo model uses the same poses (see scripts/build-models.mjs, rig 'wyrm').
function wyrmParts(k: Kit): PartSpec[] {
  const SCALE = '#2e4a6b', SCALE_D = '#1d3049', BELLY = '#4f7fa8', MEMB = '#5fb8d8', HORN = '#c9e8ff';
  return [
    part(k, 'body', [0, 0.85, 0], () => {
      k.blob(0.62, SCALE, [0, 0.9, 0.05], [1.0, 0.82, 1.35]); // chest + barrel
      k.blob(0.42, BELLY, [0, 0.72, 0.28], [0.9, 0.7, 1.0]); // pale belly plates
      for (let i = 0; i < 5; i++) k.box(0.36 - i * 0.03, 0.05, 0.16, BELLY, [0, 0.62 - i * 0.02, 0.5 - i * 0.2], [0.15, 0, 0], false, 0.02);
      k.tube([[0, 1.05, 0.55], [0, 1.25, 0.8], [0, 1.4, 0.95]], 0.22, SCALE); // neck
      for (let i = 0; i < 6; i++) k.cone(0.07, 0.22, SCALE_D, [0, 1.36 - i * 0.12 + (i < 2 ? 0.15 : 0), 0.85 - i * 0.28], [-0.3, 0, 0], 5); // back spines
      // glowing veins over the flanks
      for (const sx of [1, -1]) {
        k.tube([[sx * 0.52, 1.0, 0.35], [sx * 0.6, 0.85, 0.05], [sx * 0.5, 0.75, -0.3]], 0.025, G, true);
        k.tube([[sx * 0.45, 1.15, 0.0], [sx * 0.58, 0.95, -0.2]], 0.02, G, true);
      }
      // folded legs (it hovers)
      for (const [sx, z] of [[1, 0.42], [-1, 0.42], [1, -0.38], [-1, -0.38]] as const) {
        k.blob(0.18, SCALE_D, [sx * 0.42, 0.55, z], [0.9, 1.2, 1]);
        k.tube([[sx * 0.42, 0.45, z], [sx * 0.44, 0.22, z + 0.12], [sx * 0.42, 0.12, z + 0.22]], 0.07, SCALE_D);
        for (const dx of [-0.05, 0, 0.05]) k.cone(0.025, 0.09, HORN, [sx * 0.42 + dx, 0.08, z + 0.3], [1.4, 0, 0], 4);
      }
    }),
    part(k, 'head', [0, 1.4, 0.95], () => {
      k.blob(0.26, SCALE, [0, 1.5, 1.15], [1, 0.85, 1.3]); // skull
      k.blob(0.18, SCALE_D, [0, 1.42, 1.42], [0.9, 0.6, 1.2]); // snout
      k.blob(0.13, SCALE_D, [0, 1.32, 1.35], [0.85, 0.4, 1.3]); // jaw
      for (const sx of [1, -1]) {
        k.light(0.09, 0.04, 0.03, G, [sx * 0.15, 1.56, 1.32], [0, sx * 0.4, 0]); // glowing eyes
        // lightning-bolt horns: zig-zag
        k.tube([[sx * 0.12, 1.64, 1.05], [sx * 0.2, 1.82, 0.95], [sx * 0.14, 1.92, 0.82], [sx * 0.24, 2.1, 0.7]], 0.045, HORN);
        k.cone(0.04, 0.16, HORN, [sx * 0.25, 2.16, 0.66], [-0.6, 0, sx * -0.3], 5);
      }
      for (let i = 0; i < 3; i++) k.cone(0.04, 0.14, SCALE_D, [0, 1.66, 1.08 - i * 0.12], [-0.5, 0, 0], 4); // crest
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.42, 1.18, 0.2], () => {
      // wing: an arm bone, three finger spars and the membrane between them
      const sh: [number, number, number] = [sx * 0.42, 1.18, 0.2], el: [number, number, number] = [sx * 0.95, 1.65, 0.05], tip: [number, number, number] = [sx * 1.55, 1.95, -0.1];
      k.tube([sh, el, tip], 0.07, SCALE_D);
      const fingers: Array<[number, number, number]> = [[sx * 1.75, 1.35, -0.35], [sx * 1.5, 0.95, -0.5], [sx * 1.05, 0.8, -0.45]];
      for (const f of fingers) k.tube([el, f], 0.035, SCALE_D);
      // membrane: overlapping flattened blobs between the spars
      const pts: Array<[number, number, number]> = [tip, ...fingers, [sx * 0.55, 0.95, -0.2]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const c: [number, number, number] = [(a[0] + b[0] + el[0]) / 3, (a[1] + b[1] + el[1]) / 3, (a[2] + b[2] + el[2]) / 3];
        k.blob(0.34, i % 2 ? MEMB : '#4aa0c4', c, [1.15, 1.0, 0.08], -1, [0, sx * 0.25, sx * 0.2]);
      }
      k.tube([[sx * 1.2, 1.5, -0.1], [sx * 1.35, 1.15, -0.32]], 0.018, G, true); // a glowing vein in the membrane
      k.cone(0.045, 0.16, HORN, [sx * 1.6, 2.02, -0.12], [0, 0, sx * -0.6], 5); // wing claw
    })),
    part(k, 'tail', [0, 0.85, -0.55], () => {
      k.tube([[0, 0.85, -0.55], [0, 0.78, -0.95], [0, 0.72, -1.35], [0, 0.78, -1.7]], 0.17, SCALE);
      k.tube([[0, 0.78, -1.7], [0, 0.86, -1.95]], 0.08, SCALE_D);
      // lightning-bolt tip (glowing)
      k.tube([[0, 0.86, -1.95], [0.12, 1.02, -2.05], [-0.05, 1.12, -2.12], [0.08, 1.32, -2.2]], 0.045, G, true);
      for (let i = 0; i < 4; i++) k.cone(0.05, 0.16, SCALE_D, [0, 0.98 - i * 0.03, -0.75 - i * 0.3], [-0.6, 0, 0], 4);
    }),
  ];
}
const stormWyrm: ModelDef = {
  build: wyrmParts, height: 2.2, scale: 1.0, hover: 1.7, debris: ['#2e4a6b', '#5fb8d8', '#c9e8ff', '#1d3049'], death: 'shatter',
  anim(s, o) {
    const dive = s.dive ?? 0;
    const a = ease.strike(s.attack, 0.7); // lightning breath: head lunges, wings flare
    // slow, powerful wing beats (faster while climbing in a dive); the downstroke lifts the body
    const beat = s.time * (dive ? 6 : 2.6) + s.seed * 6;
    const flap = Math.sin(beat);
    const tuck = dive > 0.45 ? Math.min(1, (dive - 0.45) * 4) : 0; // wings swept back for the plunge
    const wing = (0.15 + flap * 0.62) * (1 - tuck) + tuck * -0.9 + a * 0.35;
    o.armL = { rz: wing, rx: -tuck * 0.6 - a * 0.2 };
    o.armR = { rz: -wing, rx: -tuck * 0.6 - a * 0.2 };
    // hover bob in time with the wings; pitch into the flight; bank into turns
    const turn = Math.max(-1.5, Math.min(1.5, s.turn ?? 0));
    o.body = { py: -flap * 0.1 + Math.sin(s.time * 1.3 + s.seed) * 0.05, rx: s.move * 0.18 - a * 0.12 + tuck * 0.5, rz: -turn * 0.28 };
    o.head = { rx: -a * 0.45 + Math.sin(s.time * 1.1 + s.seed) * 0.06, ry: Math.sin(s.time * 0.7 + s.seed * 3) * 0.18 - turn * 0.2 };
    o.tail = { ry: Math.sin(s.time * 1.6 + s.seed) * 0.35 + turn * 0.35, rx: Math.sin(s.time * 1.1) * 0.12 + tuck * 0.3 };
  },
};

// Placeholders are kept cheap and used only if a deferred authored GLB is missing.
// They are not presented as final art.
export const FRONTIER_UNIT_MODELS = {
  titan: titanModel,
  sneakquake:{...streetBrawler,scale:1},
  bumperworks:turret,
  whistleworks:turret,
  lidLarcenists:ratPack,
  bellhopBehemoth:junkGolem,
  mutinyMoon:{...laserDrone,hover:1.3},
  jetRinkCourier:scrapBot,
  zeppelinZapper:{...laserDrone,hover:1},
  theGrandBrass:{...junkGolem,scale:1.25},
} satisfies Record<string,ModelDef>;

const UNIT_MODELS_OLD = {
  scrapBot, miniBot: { ...scrapBot, scale: scrapBot.scale * 1.15 } as ModelDef,
  laserDrone, streetBrawler, alienSwarm, hacker, mechTitan, raptorRider,
  gooMonster, smallGoo: { ...gooMonster, scale: gooMonster.scale * 1.15 } as ModelDef,
  turret,
  ratPack, rocketKid, teslaCoil, cyberYeti, octoOverlord, junkGolem,
  stormWyrm, smallWyrm: { ...stormWyrm, hover: 1.4 } as ModelDef,
  ...UNIT_MODELS_A,
  ...UNIT_MODELS_C,
  ...UNIT_MODELS_F,
  ...EXPANSION_MODELS,
  ...FRONTIER_UNIT_MODELS,
};
// Ultra graphics update: the rebuilt models replace the older ones of the same name
export const UNIT_MODELS: typeof UNIT_MODELS_OLD = { ...UNIT_MODELS_OLD, ...UNIT_MODELS_U } as typeof UNIT_MODELS_OLD;
export type UnitModelKind = keyof typeof UNIT_MODELS;
