// Unit models (Phase 2), built in code to match apps/chaos-clash/concept.
// Every model faces +z, stands on y = 0. 'panel' / 'glow' = team colours.
import { C, ease, type AnimFn, type Kit, type ModelDef, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;

function part(k: Kit, name: string, pivot: [number, number, number], fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

/** Shared biped walk: legs swing, arms counter-swing, body bobs. */
function bipedWalk(s: Parameters<AnimFn>[0], o: Parameters<AnimFn>[1], swing = 0.6, bob = 0.08) {
  const w = sin(s.phase) * swing * s.move;
  o.legL = { rx: w };
  o.legR = { rx: -w };
  o.armL = { rx: -w * 0.7 };
  o.armR = { rx: w * 0.7 };
  const idle = sin(s.time * 2.2 + s.seed * 6) * 0.025;
  o.body = { py: Math.abs(sin(s.phase)) * bob * s.move + idle };
}

// ------------------------------------------------------------------ Scrap Bot
function scrapBotParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.9, 0], () => {
      // big rusty round head with the giant cyan eye
      k.blob(0.62, C.rust, [0, 1.62, 0], [1, 0.92, 0.95]);
      k.cyl(0.36, 0.36, 0.16, C.metal, [0, 1.62, 0.55], [PI / 2, 0, 0]);
      k.cyl(0.29, 0.29, 0.1, G, [0, 1.62, 0.62], [PI / 2, 0, 0], 0, true);
      k.box(0.36, 0.3, 0.12, C.metal, [-0.42, 1.88, 0.36], [0.2, 0.3, 0.3]); // patch plate
      k.cyl(0.11, 0.13, 0.42, C.metalDark, [-0.38, 2.2, -0.05], [0, 0, 0.35]); // exhaust pipe
      k.cyl(0.02, 0.02, 0.5, C.metalDark, [0.32, 2.22, 0], [0, 0, -0.2]); // antenna
      k.sphere(0.06, C.metal, [0.38, 2.47, 0]);
      k.cyl(0.13, 0.13, 0.1, C.metal, [0.62, 1.62, 0], [0, 0, PI / 2]); // ear bolts
      k.cyl(0.13, 0.13, 0.1, C.metal, [-0.62, 1.62, 0], [0, 0, PI / 2]);
      // torso: rust with a light chest plate (team) and vents
      k.box(0.78, 0.5, 0.52, C.rustDark, [0, 1.0, 0]);
      k.box(0.56, 0.32, 0.08, P, [0, 1.05, 0.28]);
      k.detailOnly(() => { for (const x of [-0.08, 0, 0.08]) k.box(0.03, 0.14, 0.02, C.dark, [x, 1.02, 0.33]); });
      k.box(0.86, 0.14, 0.58, C.brown, [0, 0.72, 0]); // tool belt
      k.cyl(0.09, 0.09, 0.05, C.metal, [0.15, 0.72, 0.3], [PI / 2, 0, 0], 8);
      k.box(0.3, 0.26, 0.22, C.metal, [0, 1.05, -0.32]); // back tank
      k.torus(0.12, 0.03, C.cable, [0, 1.3, -0.3], [0, 0, 0], false, PI);
      k.box(0.3, 0.14, 0.32, P, [0.5, 1.2, 0]); // shoulder pads
      k.box(0.3, 0.14, 0.32, P, [-0.5, 1.2, 0]);
    }),
    // robot's left (+x): the big wrench
    part(k, 'armL', [0.55, 1.15, 0], () => {
      k.cyl(0.07, 0.07, 0.4, C.metalDark, [0.6, 0.95, 0]);
      k.box(0.22, 0.22, 0.22, C.rustDark, [0.62, 0.72, 0.02]);
      k.box(0.1, 0.42, 0.08, C.metal, [0.66, 0.42, 0.08]);
      k.box(0.32, 0.12, 0.1, C.metal, [0.66, 0.18, 0.08]);
      k.box(0.08, 0.2, 0.1, C.metal, [0.79, 0.07, 0.08]);
      k.box(0.08, 0.2, 0.1, C.metal, [0.53, 0.07, 0.08]);
    }),
    // robot's right (-x): rusty forearm + claw
    part(k, 'armR', [-0.55, 1.15, 0], () => {
      k.cyl(0.07, 0.07, 0.35, C.metalDark, [-0.6, 0.97, 0]);
      k.box(0.26, 0.26, 0.26, C.rust, [-0.62, 0.68, 0.02]);
      k.box(0.08, 0.2, 0.08, C.metalDark, [-0.7, 0.45, 0.06]);
      k.box(0.08, 0.2, 0.08, C.metalDark, [-0.55, 0.45, 0.06]);
    }),
    part(k, 'legL', [0.22, 0.62, 0], () => {
      k.cyl(0.09, 0.09, 0.42, C.metalDark, [0.22, 0.4, 0]);
      k.box(0.3, 0.22, 0.36, C.rust, [0.22, 0.12, 0.04]);
      k.box(0.3, 0.12, 0.16, P, [0.22, 0.08, 0.22]);
    }),
    part(k, 'legR', [-0.22, 0.62, 0], () => {
      k.cyl(0.09, 0.09, 0.42, C.metalDark, [-0.22, 0.4, 0]);
      k.box(0.3, 0.22, 0.36, C.rust, [-0.22, 0.12, 0.04]);
      k.box(0.3, 0.12, 0.16, P, [-0.22, 0.08, 0.22]);
    }),
  ];
}

const scrapBot: ModelDef = {
  build: scrapBotParts, height: 2.5, scale: 1.25, debris: [C.rust, C.metal, C.rustDark, C.metalDark], death: 'shatter',
  anim(s, o) {
    bipedWalk(s, o, 0.7, 0.1);
    const a = ease.strike(s.attack, 0.4);
    o.armL = { rx: (o.armL?.rx ?? 0) - a * 1.6, rz: a * 0.3 }; // wrench swing
    o.body = { ...o.body, rx: a * 0.15, ry: sin(s.time * 1.3 + s.seed * 9) * 0.05 * (1 - s.move) };
  },
};

// ------------------------------------------------------------------ Laser Drone
function laserDroneParts(k: Kit): PartSpec[] {
  const parts = [
    part(k, 'body', [0, 0.5, 0], () => {
      k.blob(0.55, C.dark, [0, 0.5, 0], [1.2, 0.55, 1.05], 1);
      k.chunk(0.85, 0.16, 0.7, P, [0, 0.74, 0.02]); // light top armour
      k.box(0.5, 0.1, 0.36, P, [0, 0.82, -0.05]);
      k.detailOnly(() => { for (const x of [-0.1, 0, 0.1]) k.light(0.05, 0.03, 0.2, G, [x, 0.6, -0.55]); });
      k.cyl(0.2, 0.24, 0.16, C.darker, [0, 0.35, 0.42], [PI / 2 - 0.5, 0, 0]); // lens housing
      k.sphere(0.13, C.red, [0, 0.31, 0.52], undefined, true); // red lens (stays red)
      for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) k.box(0.62, 0.08, 0.1, C.metalDark, [x * 0.5, 0.58, z * 0.42], [0, x * z * 0.7, 0]);
    }),
  ];
  for (const [i, [x, z]] of ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as Array<[number, number]>).entries()) {
    const cx = x * 0.85, cz = z * 0.72;
    parts.push(part(k, `rotor${i}`, [cx, 0.62, cz], () => {
      k.cyl(0.36, 0.36, 0.1, C.dark, [cx, 0.62, cz], undefined, 16);
      k.torus(0.33, 0.035, G, [cx, 0.68, cz], [PI / 2, 0, 0], true);
      k.box(0.6, 0.02, 0.08, C.metal, [cx, 0.7, cz]);
      k.box(0.08, 0.02, 0.6, C.metal, [cx, 0.7, cz]);
    }));
  }
  return parts;
}

const laserDrone: ModelDef = {
  build: laserDroneParts, height: 1.0, scale: 1.35, hover: 1.6, debris: [C.dark, C.panel, C.metal], death: 'shatter',
  anim(s, o) {
    const a = ease.strike(s.attack, 0.3);
    o.body = { py: sin(s.time * 3 + s.seed * 7) * 0.08, rx: s.move * 0.18 - a * 0.25, rz: sin(s.time * 1.7 + s.seed) * 0.04 };
    for (let i = 0; i < 4; i++) o[`rotor${i}`] = { ry: s.time * 28 * (i % 2 ? 1 : -1), py: o.body.py, rx: o.body.rx };
  },
};

// ------------------------------------------------------------------ Street Brawler
function brawlerParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      k.box(0.62, 0.62, 0.36, C.cloth, [0, 1.32, 0.02]); // black tank top
      k.box(0.24, 0.66, 0.42, P, [0.33, 1.34, 0]); // hoodie vest sides
      k.box(0.24, 0.66, 0.42, P, [-0.33, 1.34, 0]);
      k.box(0.72, 0.5, 0.12, P, [0, 1.38, -0.22]);
      k.box(0.7, 0.16, 0.4, C.cloth, [0, 1.0, 0]); // belt line
      k.sphere(0.27, C.skin, [0, 1.86, 0.04], [0.95, 1.05, 0.95]); // head
      k.cone(0.13, 0.2, C.hair, [0.05, 2.12, 0.05], [0.2, 0, -0.3], 5); // spiky hair
      k.cone(0.13, 0.22, C.hair, [-0.08, 2.12, 0], [-0.1, 0, 0.3], 5);
      k.cone(0.12, 0.2, C.hair, [0, 2.12, -0.1], [-0.5, 0, 0], 5);
      k.sphere(0.34, P, [0, 1.82, -0.14], [1, 1.05, 0.8]); // hood behind the head
      k.detailOnly(() => { k.box(0.08, 0.05, 0.02, C.panel, [0.12, 1.83, 0.28]); }); // plaster on cheek
    }),
    // robot arm (+x) with glowing knuckles
    part(k, 'armL', [0.5, 1.55, 0], () => {
      k.sphere(0.22, C.metal, [0.55, 1.55, 0]);
      k.torus(0.13, 0.03, G, [0.68, 1.55, 0], [0, PI / 2, 0], true);
      k.cyl(0.12, 0.11, 0.4, C.metalDark, [0.6, 1.22, 0]);
      k.box(0.28, 0.26, 0.3, P, [0.62, 0.95, 0.02]);
      k.box(0.32, 0.28, 0.32, C.dark, [0.63, 0.7, 0.04]); // fist
      k.light(0.28, 0.1, 0.06, G, [0.63, 0.74, 0.21]); // knuckles
    }),
    // human arm (-x), wrapped wrist, fingerless glove with glowing knuckles
    part(k, 'armR', [-0.5, 1.55, 0], () => {
      k.sphere(0.2, C.skin, [-0.55, 1.52, 0]);
      k.cyl(0.13, 0.11, 0.5, C.skin, [-0.6, 1.2, 0]);
      k.cyl(0.12, 0.12, 0.12, C.panel, [-0.62, 0.94, 0]);
      k.box(0.3, 0.26, 0.3, C.cloth, [-0.63, 0.74, 0.04]);
      k.light(0.26, 0.09, 0.06, G, [-0.63, 0.77, 0.2]);
    }),
    part(k, 'legL', [0.18, 0.95, 0], () => {
      k.cyl(0.17, 0.15, 0.82, C.cloth, [0.18, 0.55, 0]); // baggy cargo pants
      k.box(0.12, 0.16, 0.06, C.dark, [0.28, 0.6, 0.12]);
      k.box(0.26, 0.18, 0.4, P, [0.18, 0.1, 0.06]); // chunky sneakers
      k.box(0.27, 0.05, 0.42, C.dark, [0.18, 0.02, 0.06]);
    }),
    part(k, 'legR', [-0.18, 0.95, 0], () => {
      k.cyl(0.17, 0.15, 0.82, C.cloth, [-0.18, 0.55, 0]);
      k.box(0.26, 0.18, 0.4, P, [-0.18, 0.1, 0.06]);
      k.box(0.27, 0.05, 0.42, C.dark, [-0.18, 0.02, 0.06]);
    }),
  ];
}

let punch = 0;
const streetBrawler: ModelDef = {
  build: brawlerParts, height: 2.2, scale: 1.55, debris: [C.cloth, C.panel, C.metal], death: 'poof',
  anim(s, o) {
    bipedWalk(s, o, 0.6, 0.07);
    const a = ease.strike(s.attack, 0.35);
    // alternate punches: seed + attack count picks the arm
    punch = Math.floor(s.time * 0.7 + s.seed * 4) % 2;
    if (punch) o.armL = { rx: -a * 1.5, pz: a * 0.25 }; else o.armR = { rx: -a * 1.5, pz: a * 0.25 };
    o.body = { ...o.body, ry: (punch ? -1 : 1) * a * 0.25 };
  },
};

// ------------------------------------------------------------------ Alien
function alienParts(k: Kit): PartSpec[] {
  const leg = (side: number, i: number) => {
    const z = [0.3, 0, -0.3][i];
    k.box(0.4, 0.08, 0.08, C.purple, [side * 0.55, 0.35, z], [0, 0, side * 0.6]);
    k.box(0.08, 0.36, 0.08, C.purpleDark, [side * 0.78, 0.2, z + 0.05]);
    k.cone(0.06, 0.24, C.bone, [side * 0.8, 0.0, z + 0.1], [PI, 0, 0], 5);
  };
  return [
    part(k, 'body', [0, 0.5, 0], () => {
      k.blob(0.55, C.purple, [0, 0.55, -0.05], [1.05, 0.72, 1.1]);
      k.cone(0.12, 0.3, C.purpleDark, [0, 0.98, -0.05], undefined, 5); // ridge
      k.sphere(0.09, G, [0, 1.14, -0.05], undefined, true); // team-coloured tip so you can tell sides apart
      k.blob(0.28, C.purpleDark, [0, 0.42, 0.45], [1, 0.8, 0.9], 1); // head
      k.sphere(0.1, C.eyeGreen, [0.13, 0.5, 0.65], undefined, true);
      k.sphere(0.1, C.eyeGreen, [-0.13, 0.5, 0.65], undefined, true);
      k.cone(0.05, 0.18, C.bone, [0.08, 0.28, 0.68], [PI * 0.9, 0, 0], 5); // fangs
      k.cone(0.05, 0.18, C.bone, [-0.08, 0.28, 0.68], [PI * 0.9, 0, 0], 5);
      for (const [x, y, z, r] of [[0.25, 0.85, 0.1, 0.1], [-0.3, 0.8, -0.15, 0.12], [0.1, 0.75, -0.4, 0.09], [-0.15, 0.9, 0.2, 0.08], [0.38, 0.65, -0.25, 0.08], [-0.42, 0.6, 0.15, 0.07]]) {
        k.sphere(r, C.lime, [x, y, z], [1, 0.6, 1], true); // glowing spots
      }
    }),
    part(k, 'legsA', [0, 0.35, 0], () => { leg(1, 0); leg(-1, 1); leg(1, 2); }),
    part(k, 'legsB', [0, 0.35, 0], () => { leg(-1, 0); leg(1, 1); leg(-1, 2); }),
  ];
}

const alienSwarm: ModelDef = {
  build: alienParts, height: 1.1, scale: 1.7, debris: [C.purple, C.lime], death: 'pop',
  anim(s, o) {
    const f = s.time * 18 + s.seed * 10;
    const m = Math.max(0.25, s.move);
    o.legsA = { rx: sin(f) * 0.35 * m, py: Math.max(0, sin(f)) * 0.06 * m };
    o.legsB = { rx: -sin(f) * 0.35 * m, py: Math.max(0, -sin(f)) * 0.06 * m };
    const a = ease.strike(s.attack, 0.25);
    o.body = { py: Math.abs(sin(f)) * 0.04 * m, pz: a * 0.25, rx: a * 0.3, rz: sin(f * 0.5) * 0.04 };
  },
};

// ------------------------------------------------------------------ Hacker
function hackerParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      k.box(0.6, 0.62, 0.36, C.black, [0, 1.3, 0]); // jacket
      k.box(0.08, 0.6, 0.38, P, [0.27, 1.3, 0]); // light trims
      k.box(0.08, 0.6, 0.38, P, [-0.27, 1.3, 0]);
      k.light(0.12, 0.1, 0.04, G, [0, 1.36, 0.19]); // chest light
      k.box(0.64, 0.1, 0.4, P, [0, 1.0, 0]);
      // hood with visor
      k.sphere(0.34, C.black, [0, 1.88, 0], [1, 1.1, 1.05]);
      k.sphere(0.36, P, [0, 1.92, -0.04], [1.02, 1.08, 1.0]);
      k.box(0.44, 0.3, 0.1, C.darker, [0, 1.84, 0.27]); // face shadow
      k.light(0.38, 0.12, 0.05, G, [0, 1.9, 0.33]); // visor
      k.light(0.16, 0.06, 0.04, G, [0, 1.74, 0.33]); // mask light
      k.box(0.18, 0.08, 0.2, C.panel, [0.08, 2.18, 0.1], [0.4, 0, -0.4]); // hair tuft
      // backpack with antenna and red cables
      k.box(0.48, 0.5, 0.26, C.dark, [0, 1.36, -0.32]);
      k.box(0.36, 0.14, 0.04, P, [0, 1.52, -0.46]);
      k.light(0.22, 0.1, 0.03, G, [0, 1.3, -0.46]);
      k.cyl(0.03, 0.03, 0.6, C.metalDark, [0.16, 1.85, -0.36]);
      k.light(0.06, 0.12, 0.06, G, [0.16, 2.1, -0.36]);
      k.torus(0.16, 0.025, C.cable, [0.24, 1.15, -0.28], [0, PI / 2, 0], false, PI * 1.3);
    }),
    // floating holo keyboard
    part(k, 'keyboard', [0, 1.15, 0.5], () => {
      k.light(0.95, 0.03, 0.34, G, [0, 1.15, 0.52], [0.25, 0, 0]);
      k.detailOnly(() => {
        k.light(0.26, 0.2, 0.02, G, [-0.62, 1.32, 0.44], [0, 0.5, 0]);
        k.light(0.26, 0.2, 0.02, G, [0.62, 1.32, 0.44], [0, -0.5, 0]);
      });
    }),
    part(k, 'armL', [0.36, 1.55, 0], () => {
      k.cyl(0.1, 0.09, 0.5, C.black, [0.38, 1.3, 0.08], [0.6, 0, 0]);
      k.box(0.14, 0.12, 0.16, P, [0.38, 1.4, 0]);
      k.box(0.13, 0.13, 0.13, C.skin, [0.38, 1.12, 0.3]);
    }),
    part(k, 'armR', [-0.36, 1.55, 0], () => {
      k.cyl(0.1, 0.09, 0.5, C.black, [-0.38, 1.3, 0.08], [0.6, 0, 0]);
      k.box(0.14, 0.12, 0.16, P, [-0.38, 1.4, 0]);
      k.box(0.13, 0.13, 0.13, C.skin, [-0.38, 1.12, 0.3]);
    }),
    part(k, 'legL', [0.16, 0.95, 0], () => {
      k.cyl(0.14, 0.13, 0.82, C.black, [0.16, 0.55, 0]);
      k.box(0.12, 0.12, 0.05, P, [0.16, 0.5, 0.13]);
      k.box(0.24, 0.2, 0.38, P, [0.16, 0.1, 0.06]);
      k.light(0.1, 0.04, 0.04, G, [0.16, 0.15, 0.26]);
    }),
    part(k, 'legR', [-0.16, 0.95, 0], () => {
      k.cyl(0.14, 0.13, 0.82, C.black, [-0.16, 0.55, 0]);
      k.box(0.24, 0.2, 0.38, P, [-0.16, 0.1, 0.06]);
      k.light(0.1, 0.04, 0.04, G, [-0.16, 0.15, 0.26]);
    }),
  ];
}

const hacker: ModelDef = {
  build: hackerParts, height: 2.3, scale: 1.55, debris: [C.black, C.panel], death: 'poof',
  anim(s, o) {
    bipedWalk(s, o, 0.5, 0.06);
    const a = ease.strike(s.attack, 0.45);
    // typing: hands tap the holo keyboard
    const type = sin(s.time * 16 + s.seed * 5) * 0.08 * (1 - s.move);
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.4 + type - a * 0.4 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.4 - type - a * 0.4 };
    o.keyboard = { py: sin(s.time * 2 + s.seed) * 0.03, s: 1 + a * 0.25 };
  },
};

// ------------------------------------------------------------------ Mech Titan
function titanParts(k: Kit): PartSpec[] {
  const cannon = (side: number) => {
    k.box(0.5, 0.42, 0.5, C.dark, [side * 0.78, 2.35, 0.05]);
    k.box(0.52, 0.12, 0.52, P, [side * 0.78, 2.6, 0.05]);
    for (const [dx, dy] of [[-0.11, -0.09], [0.11, -0.09], [-0.11, 0.09], [0.11, 0.09]]) {
      k.cyl(0.07, 0.07, 0.12, C.darker, [side * 0.78 + dx, 2.35 + dy, 0.33], [PI / 2, 0, 0], 8);
      k.cyl(0.05, 0.05, 0.04, C.red, [side * 0.78 + dx, 2.35 + dy, 0.4], [PI / 2, 0, 0], 8, true);
    }
  };
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      k.chunk(1.25, 0.95, 0.85, P, [0, 1.75, 0]); // torso armour
      k.box(0.7, 0.6, 0.12, C.dark, [0, 1.72, 0.42]);
      k.light(0.42, 0.18, 0.06, G, [0, 1.92, 0.48]); // cockpit visor
      k.detailOnly(() => { for (const x of [-0.1, 0, 0.1]) k.light(0.05, 0.12, 0.03, G, [x, 1.55, 0.49]); });
      k.box(0.2, 0.2, 0.1, C.orange, [0.45, 2.1, 0.4]);
      k.box(0.2, 0.2, 0.1, C.orange, [-0.45, 2.1, 0.4]);
      k.box(0.8, 0.35, 0.6, C.dark, [0, 1.2, 0]); // pelvis
      k.box(0.6, 0.5, 0.3, C.metalDark, [0, 1.8, -0.5]); // back pack
      k.light(0.4, 0.05, 0.03, G, [0, 1.9, -0.66]);
      cannon(1);
      cannon(-1);
    }),
    part(k, 'armL', [0.85, 2.0, 0], () => {
      k.box(0.42, 0.42, 0.42, C.metalDark, [0.92, 1.95, 0]);
      k.chunk(0.46, 0.55, 0.46, P, [0.98, 1.5, 0.02]);
      k.box(0.12, 0.2, 0.3, C.orange, [1.2, 1.5, 0.02]);
      k.chunk(0.62, 0.62, 0.6, C.dark, [1.0, 1.0, 0.08]); // huge fist
      k.box(0.5, 0.14, 0.1, C.metal, [1.0, 1.1, 0.4]);
    }),
    part(k, 'armR', [-0.85, 2.0, 0], () => {
      k.box(0.42, 0.42, 0.42, C.metalDark, [-0.92, 1.95, 0]);
      k.chunk(0.46, 0.55, 0.46, P, [-0.98, 1.5, 0.02]);
      k.box(0.12, 0.2, 0.3, C.orange, [-1.2, 1.5, 0.02]);
      k.chunk(0.62, 0.62, 0.6, C.dark, [-1.0, 1.0, 0.08]);
      k.box(0.5, 0.14, 0.1, C.metal, [-1.0, 1.1, 0.4]);
    }),
    part(k, 'legL', [0.32, 1.1, 0], () => {
      k.box(0.36, 0.5, 0.4, C.metalDark, [0.34, 0.8, 0]);
      k.chunk(0.46, 0.5, 0.5, P, [0.36, 0.38, 0.04]);
      k.box(0.12, 0.18, 0.06, C.orange, [0.36, 0.45, 0.31]);
      k.box(0.55, 0.16, 0.66, C.dark, [0.36, 0.08, 0.08]);
    }),
    part(k, 'legR', [-0.32, 1.1, 0], () => {
      k.box(0.36, 0.5, 0.4, C.metalDark, [-0.34, 0.8, 0]);
      k.chunk(0.46, 0.5, 0.5, P, [-0.36, 0.38, 0.04]);
      k.box(0.12, 0.18, 0.06, C.orange, [-0.36, 0.45, 0.31]);
      k.box(0.55, 0.16, 0.66, C.dark, [-0.36, 0.08, 0.08]);
    }),
  ];
}

const mechTitan: ModelDef = {
  build: titanParts, height: 2.8, scale: 1.25, debris: [C.panel, C.dark, C.orange, C.metalDark], death: 'shatter',
  anim(s, o) {
    // heavy stomp: slow swing, body drops on each step
    const w = sin(s.phase) * 0.45 * s.move;
    o.legL = { rx: w };
    o.legR = { rx: -w };
    o.body = { py: -Math.abs(cos(s.phase)) * 0.12 * s.move + sin(s.time * 1.5 + s.seed) * 0.02, rz: sin(s.phase) * 0.04 * s.move };
    const a = ease.strike(s.attack, 0.55);
    // double-fist slam
    o.armL = { rx: -w * 0.5 - a * 1.4 };
    o.armR = { rx: w * 0.5 - a * 1.4 };
    o.body.rx = a * 0.2;
  },
};

// ------------------------------------------------------------------ Raptor Rider
function raptorParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      // robo-raptor torso
      k.chunk(0.62, 0.55, 1.2, P, [0, 1.05, 0]);
      k.box(0.5, 0.25, 1.1, C.metalDark, [0, 0.82, 0]);
      for (const z of [-0.3, 0, 0.3]) k.box(0.64, 0.08, 0.1, C.orange, [0, 1.25, z]); // stripes
      k.box(0.1, 0.12, 0.3, C.dark, [0.15, 0.85, 0.55], [0.6, 0, 0]); // tiny arms
      k.box(0.1, 0.12, 0.3, C.dark, [-0.15, 0.85, 0.55], [0.6, 0, 0]);
      // goblin rider: green head, big ears, goggles, leather jacket, backpack
      k.box(0.36, 0.36, 0.3, C.leather, [0, 1.5, -0.1]);
      k.box(0.3, 0.32, 0.18, C.brown, [0, 1.52, -0.32]);
      k.sphere(0.2, C.goblin, [0, 1.85, 0.02]);
      k.cone(0.07, 0.3, C.goblin, [0.25, 1.92, -0.02], [0, 0, -1.2], 5);
      k.cone(0.07, 0.3, C.goblin, [-0.25, 1.92, -0.02], [0, 0, 1.2], 5);
      k.torus(0.07, 0.025, C.orange, [0.08, 1.92, 0.18], undefined, false);
      k.torus(0.07, 0.025, C.orange, [-0.08, 1.92, 0.18], undefined, false);
      k.box(0.3, 0.06, 0.2, C.leather, [0, 2.0, 0.0]); // helmet strap
      k.box(0.1, 0.25, 0.1, C.goblin, [0.2, 1.42, 0.12], [0.8, 0, 0]); // arms on reins
      k.box(0.1, 0.25, 0.1, C.goblin, [-0.2, 1.42, 0.12], [0.8, 0, 0]);
    }),
    part(k, 'head', [0, 1.2, 0.6], () => {
      k.box(0.34, 0.24, 0.3, P, [0, 1.3, 0.72], [-0.3, 0, 0]); // neck
      k.box(0.32, 0.26, 0.55, P, [0, 1.42, 1.0]); // head
      k.box(0.28, 0.1, 0.45, C.dark, [0, 1.24, 1.02]); // jaw
      k.detailOnly(() => { for (const x of [-0.1, 0, 0.1]) k.cone(0.03, 0.08, C.bone, [x, 1.31, 1.2], [PI, 0, 0], 4); });
      k.sphere(0.06, C.red, [0.15, 1.48, 1.12], undefined, true); // red eyes (stay red)
      k.sphere(0.06, C.red, [-0.15, 1.48, 1.12], undefined, true);
      k.box(0.34, 0.06, 0.2, C.orange, [0, 1.56, 0.9]);
    }),
    part(k, 'tail', [0, 1.0, -0.6], () => {
      k.cone(0.22, 1.2, P, [0, 1.0, -1.15], [-PI / 2 - 0.15, 0, 0]);
      k.box(0.2, 0.06, 0.25, C.orange, [0, 1.12, -0.95]);
    }),
    part(k, 'legL', [0.25, 0.85, 0], () => {
      k.box(0.18, 0.45, 0.32, P, [0.28, 0.65, 0.05], [0.3, 0, 0]);
      k.box(0.12, 0.42, 0.12, C.metalDark, [0.28, 0.28, -0.08], [-0.4, 0, 0]);
      k.box(0.22, 0.08, 0.32, C.dark, [0.28, 0.04, 0.05]);
      k.detailOnly(() => { k.cone(0.04, 0.12, C.bone, [0.28, 0.03, 0.25], [PI / 2, 0, 0], 4); });
    }),
    part(k, 'legR', [-0.25, 0.85, 0], () => {
      k.box(0.18, 0.45, 0.32, P, [-0.28, 0.65, 0.05], [0.3, 0, 0]);
      k.box(0.12, 0.42, 0.12, C.metalDark, [-0.28, 0.28, -0.08], [-0.4, 0, 0]);
      k.box(0.22, 0.08, 0.32, C.dark, [-0.28, 0.04, 0.05]);
    }),
  ];
}

const raptorRider: ModelDef = {
  build: raptorParts, height: 2.1, scale: 1.3, debris: [C.panel, C.orange, C.metalDark, C.goblin], death: 'shatter',
  anim(s, o) {
    const speed = s.special ? 1.6 : 1;
    const w = sin(s.phase * speed) * 0.8 * s.move;
    o.legL = { rx: w };
    o.legR = { rx: -w };
    const lean = s.move * 0.12 + (s.special ? 0.12 : 0);
    const bob = Math.abs(sin(s.phase * speed)) * 0.12 * s.move;
    o.body = { py: bob, rx: lean };
    o.tail = { ry: sin(s.phase * speed * 0.5 + s.time) * 0.25, rx: lean };
    const a = ease.strike(s.attack, 0.35);
    o.head = { rx: -a * 0.5 + sin(s.phase) * 0.06 * s.move + lean, pz: a * 0.25, py: bob };
  },
};

// ------------------------------------------------------------------ Goo Monster
function gooParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.blob(0.85, C.goo, [0, 0.85, 0], [1.1, 0.95, 0.95]);
      k.blob(0.6, C.goo, [0, 0.35, 0.05], [1.45, 0.6, 1.2]); // spread base
      k.detailOnly(() => {
        for (const [x, z] of [[0.6, 0.5], [-0.65, 0.4], [0.3, -0.7], [-0.4, -0.6]]) k.cone(0.12, 0.35, C.gooDark, [x, 0.12, z], [PI, 0, 0], 6); // drips
      });
      // glowing face (yellow, stays yellow)
      k.box(0.16, 0.1, 0.05, C.yellow, [0.22, 1.15, 0.82], [0, 0, -0.3], true);
      k.box(0.16, 0.1, 0.05, C.yellow, [-0.22, 1.15, 0.82], [0, 0, 0.3], true);
      k.box(0.5, 0.1, 0.05, C.yellow, [0, 0.88, 0.86], undefined, true);
      // junk stuck in the goo: metal plates (team) and gears
      k.box(0.4, 0.3, 0.08, P, [0.62, 1.25, 0.35], [0.3, 0.8, 0.4]);
      k.box(0.36, 0.28, 0.08, P, [-0.7, 1.1, 0.2], [0.2, -0.9, -0.3]);
      k.box(0.3, 0.2, 0.08, P, [0.2, 1.62, -0.2], [1.2, 0, 0.2]);
      k.torus(0.18, 0.06, C.brown, [-0.25, 0.6, 0.85], [0, 0.2, 0], false);
      k.torus(0.15, 0.05, C.brown, [0.3, 0.9, -0.82], [0, 0.3, 0], false);
    }),
    part(k, 'armL', [0.8, 1.0, 0], () => { k.blob(0.32, C.goo, [0.95, 0.65, 0.15], [0.9, 1.4, 0.9], 1); k.cone(0.1, 0.3, C.gooDark, [1.0, 0.2, 0.2], [PI, 0, 0], 6); }),
    part(k, 'armR', [-0.8, 1.0, 0], () => { k.blob(0.32, C.goo, [-0.95, 0.65, 0.15], [0.9, 1.4, 0.9], 1); k.cone(0.1, 0.3, C.gooDark, [-1.0, 0.2, 0.2], [PI, 0, 0], 6); }),
  ];
}

const gooMonster: ModelDef = {
  build: gooParts, height: 1.8, scale: 1.05, debris: [C.goo, C.panel], death: 'splat',
  anim(s, o) {
    const t = s.time * 4 + s.seed * 9;
    const sq = sin(t) * 0.06 + sin(s.phase * 2) * 0.05 * s.move;
    const a = ease.strike(s.attack, 0.45);
    o.body = { sx: 1 + sq, sy: 1 - sq + a * 0.1, sz: 1 + sq, rz: sin(s.phase) * 0.06 * s.move };
    o.armL = { rx: -a * 1.2 + sin(t * 1.3) * 0.1, sy: 1 + sq };
    o.armR = { rx: -a * 1.2 - sin(t * 1.2) * 0.1, sy: 1 + sq };
  },
};

// ------------------------------------------------------------------ Turret (building)
function turretParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0, 0], () => {
      k.cyl(0.95, 1.1, 0.35, C.dark, [0, 0.18, 0], undefined, 8);
      k.cyl(0.78, 0.92, 0.3, P, [0, 0.5, 0], undefined, 8);
      for (let i = 0; i < 4; i++) k.light(0.3, 0.08, 0.05, G, [sin(i * PI / 2 + PI / 4) * 0.82, 0.5, cos(i * PI / 2 + PI / 4) * 0.82], [0, i * PI / 2 + PI / 4, 0]);
      k.cyl(0.38, 0.45, 0.4, C.dark, [0, 0.85, 0], undefined, 8);
    }),
    part(k, 'head', [0, 1.3, 0], () => {
      k.chunk(1.0, 0.7, 0.85, P, [0, 1.35, 0]);
      k.box(1.04, 0.22, 0.6, C.dark, [0, 1.28, 0.05]);
      k.light(0.36, 0.06, 0.04, G, [0, 1.15, -0.45]);
      k.sphere(0.33, G, [0, 1.72, -0.05], [1, 0.8, 1], true); // glowing dome
      // twin barrels with red muzzles (stay red)
      for (const x of [-0.27, 0.27]) {
        k.cyl(0.16, 0.18, 0.7, C.darker, [x, 1.3, 0.62], [PI / 2, 0, 0]);
        k.cyl(0.12, 0.12, 0.05, C.red, [x, 1.3, 0.98], [PI / 2, 0, 0], 0, true);
      }
    }),
  ];
}

const turret: ModelDef = {
  build: turretParts, height: 2.0, scale: 0.95, debris: [C.panel, C.dark], death: 'shatter',
  anim(s, o) {
    const a = ease.strike(s.attack, 0.2);
    o.head = { pz: -a * 0.18, ry: 0 };
    o.base = { py: 0 };
  },
};

export const UNIT_MODELS = {
  scrapBot, miniBot: { ...scrapBot, scale: scrapBot.scale * 1.15 } as ModelDef,
  laserDrone, streetBrawler, alienSwarm, hacker, mechTitan, raptorRider,
  gooMonster, smallGoo: { ...gooMonster, scale: gooMonster.scale * 1.15 } as ModelDef,
  turret,
};
export type UnitModelKind = keyof typeof UNIT_MODELS;
