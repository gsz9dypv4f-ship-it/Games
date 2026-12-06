// Update A unit models, built in code (the Void Colossus and Raven Queen also have
// Tripo scans: scripts/build-models.mjs; these are their fallbacks and card shapes).
// Same conventions as units.ts: faces +Z, stands on y = 0, +x is the character's LEFT,
// 'panel' / 'glow' = team colours.
import { C, ease, type Kit, type ModelDef, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
type V3 = [number, number, number];

function part(k: Kit, name: string, pivot: V3, fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

// ------------------------------------------------------------------ Void Colossus (Mythic)
// A huge cosmic stone giant: stacked rock plates with violet energy glowing in the gaps.
const ROCK = '#4a4458', ROCK_D = '#2f2a3c', ROCK_L = '#6a6280', VOID = '#b56cff';
function colossusParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.4, 0], () => {
      k.blob(0.42, VOID, [0, 1.55, 0], [1.2, 1.3, 0.9]); // the glowing core (seen through the gaps)
      k.chunk(1.3, 0.75, 0.9, ROCK, [0, 1.9, 0], [0.05, 0, 0.04]); // chest plate
      k.chunk(1.0, 0.55, 0.75, ROCK_D, [0, 1.25, 0.02], [-0.06, 0.1, 0]); // belly
      k.chunk(0.8, 0.4, 0.6, ROCK, [0, 0.82, 0], [0, -0.1, 0]); // hips
      for (const sx of [1, -1]) k.chunk(0.55, 0.45, 0.6, ROCK_L, [sx * 0.68, 2.25, 0], [0, 0, sx * -0.25]); // shoulder boulders
      // energy cracks
      for (const [a, b] of [[[0.3, 2.15, 0.46], [0.05, 1.7, 0.47]], [[-0.35, 2.0, 0.46], [-0.1, 1.55, 0.44]], [[0.15, 1.35, 0.4], [-0.2, 1.1, 0.38]]] as Array<[V3, V3]>) k.tube([a, b], 0.035, VOID, true);
      k.light(0.36, 0.12, 0.05, VOID, [0, 1.6, 0.47]);
      // floating rock shards over the back
      for (let i = 0; i < 4; i++) k.chunk(0.22, 0.32, 0.18, ROCK_D, [(i - 1.5) * 0.3, 2.55 + (i % 2) * 0.12, -0.35], [0.4, i, 0.3]);
    }),
    part(k, 'head', [0, 2.3, 0.1], () => {
      k.chunk(0.5, 0.42, 0.45, ROCK_L, [0, 2.45, 0.22], [0.1, 0, 0]);
      for (const sx of [1, -1]) k.light(0.11, 0.06, 0.04, G, [sx * 0.12, 2.48, 0.46]); // team-coloured eyes
      k.cone(0.1, 0.3, ROCK_D, [0.16, 2.72, 0.15], [-0.3, 0, -0.3], 5);
      k.cone(0.1, 0.3, ROCK_D, [-0.16, 2.72, 0.15], [-0.3, 0, 0.3], 5);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.8, 2.15, 0], () => {
      k.chunk(0.42, 0.7, 0.42, ROCK, [sx * 0.95, 1.7, 0.02], [0, 0, sx * 0.08]);
      k.blob(0.12, VOID, [sx * 0.95, 1.3, 0.02], [1, 0.6, 1]);
      k.chunk(0.6, 0.6, 0.6, ROCK_L, [sx * 1.0, 0.95, 0.08], [0.2, sx * 0.3, 0]); // huge fist
      k.tube([[sx * 0.85, 1.05, 0.35], [sx * 1.15, 0.85, 0.35]], 0.03, VOID, true);
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.35, 0.8, 0], () => {
      k.chunk(0.45, 0.55, 0.5, ROCK_D, [sx * 0.38, 0.5, 0], [0, 0, 0]);
      k.chunk(0.55, 0.25, 0.7, ROCK, [sx * 0.4, 0.12, 0.08]);
    })),
  ];
}
const voidColossus: ModelDef = {
  gait: { legLen: 0.8, swing: 0.28 }, build: colossusParts, height: 3.0, scale: 1.25, debris: [ROCK, ROCK_D, VOID], death: 'shatter',
  anim(s, o) {
    const m = s.move, sw = sin(s.phase), cw = cos(s.phase);
    o.legL = { rx: sw * 0.28 * m, py: Math.max(0, -cw) * 0.06 * m };
    o.legR = { rx: -sw * 0.28 * m, py: Math.max(0, cw) * 0.06 * m };
    const a = ease.strike(s.attack, 0.8);
    o.armL = { rx: -sw * 0.25 * m - a * 1.4, rz: 0.05 };
    o.armR = { rx: sw * 0.25 * m - a * 1.4, rz: -0.05 };
    o.body = { py: Math.abs(cw) * 0.05 * m + sin(s.time * 1.2 + s.seed) * 0.015, rz: sw * 0.04 * m, rx: 0.06 * m + a * 0.15 };
    o.head = { ry: sin(s.time * 0.5 + s.seed * 4) * 0.15 };
  },
};
function shardParts(k: Kit): PartSpec[] {
  return [part(k, 'body', [0, 0.5, 0], () => {
    k.chunk(0.55, 0.7, 0.5, ROCK, [0, 0.55, 0], [0.2, 0.4, 0.1]);
    k.blob(0.14, VOID, [0, 0.6, 0.22], [1, 1, 0.5]);
    k.light(0.12, 0.05, 0.04, G, [0, 0.85, 0.2]);
    k.chunk(0.3, 0.3, 0.3, ROCK_D, [0.2, 0.95, -0.05], [0.5, 0, 0.4]);
  })];
}
const voidShard: ModelDef = {
  build: shardParts, height: 1.1, scale: 1.3, debris: [ROCK, VOID], death: 'shatter',
  anim(s, o) { const a = ease.strike(s.attack, 0.4); o.body = { py: Math.abs(sin(s.phase)) * 0.08 * s.move, rz: sin(s.phase) * 0.15 * s.move, rx: a * 0.4 }; },
};

// ------------------------------------------------------------------ Raven Queen (Legendary)
// A flying sorceress in a black feather cape, raven wings and a violet glowing staff.
const FEATH = '#26232e', FEATH_L = '#3b3650', SKIN_Q = '#d9c3e8', GOLD = '#e8c25a';
function ravenQueenParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      k.lathe([[0.02, 0.2], [0.34, 0.25], [0.42, 0.55], [0.3, 0.95], [0.24, 1.2], [0.02, 1.25]], FEATH, [0, 0, 0]); // gown
      for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; k.cone(0.07, 0.3, FEATH_L, [sin(a) * 0.36, 0.32, cos(a) * 0.36], [PI, 0, 0], 4); } // feather hem
      k.blob(0.2, FEATH_L, [0, 1.12, 0], [1.2, 0.9, 0.9]); // bodice
      k.torus(0.16, 0.025, GOLD, [0, 1.0, 0], [PI / 2, 0, 0]);
      k.light(0.12, 0.05, 0.03, P, [0, 1.05, 0.18]); // team jewel
    }),
    part(k, 'head', [0, 1.3, 0], () => {
      k.blob(0.16, SKIN_Q, [0, 1.45, 0.02]);
      k.shell(0.18, FEATH, [0, 1.48, -0.02], 0, PI * 2, PI * 0.55, [1, 1.05, 1.05]); // hair
      for (const sx of [1, -1]) k.sphere(0.03, G, [sx * 0.06, 1.46, 0.15], undefined, true);
      // crown of black feathers
      for (let i = 0; i < 5; i++) k.cone(0.03, 0.22, i === 2 ? GOLD : FEATH_L, [(i - 2) * 0.06, 1.68, -0.02], [-0.2, 0, (i - 2) * 0.25], 4);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.2, 1.18, -0.05], () => {
      // raven wings: three rows of long feathers
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
        const len = 0.5 + i * 0.12 - r * 0.08;
        k.blob(0.12, r === 1 ? FEATH_L : FEATH, [sx * (0.35 + i * 0.22), 1.3 - r * 0.16 + i * 0.05, -0.15 - r * 0.04], [len * 2.2, 0.35, 0.12], -1, [0, 0, sx * (-0.35 - i * 0.08)]);
      }
    })),
    part(k, 'staff', [-0.32, 1.0, 0.15], () => {
      k.cyl(0.025, 0.025, 1.3, '#4a3a2a', [-0.32, 0.9, 0.18]);
      k.torus(0.08, 0.02, GOLD, [-0.32, 1.6, 0.18]);
      k.sphere(0.07, '#b56cff', [-0.32, 1.6, 0.18], undefined, true);
    }),
  ];
}
const ravenQueen: ModelDef = {
  build: ravenQueenParts, height: 1.8, scale: 1.45, hover: 1.2, debris: [FEATH, FEATH_L, '#b56cff'], death: 'poof',
  anim(s, o) {
    const flap = sin(s.time * 6 + s.seed * 5);
    o.armL = { rz: 0.25 + flap * 0.45, rx: -0.1 };
    o.armR = { rz: -0.25 - flap * 0.45, rx: -0.1 };
    const a = ease.strike(s.attack, 0.5);
    o.body = { py: -flap * 0.05 + sin(s.time * 1.4 + s.seed) * 0.06, rx: s.move * 0.15, rz: -(s.turn ?? 0) * 0.2 };
    o.staff = { rx: -a * 0.9, pz: a * 0.1 };
    o.head = { rx: -a * 0.2, ry: sin(s.time * 0.8 + s.seed * 3) * 0.2 };
  },
};
function ravenParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      k.blob(0.14, FEATH, [0, 0.3, 0], [0.8, 0.7, 1.5]);
      k.blob(0.09, FEATH, [0, 0.36, 0.2]);
      k.cone(0.035, 0.12, GOLD, [0, 0.35, 0.32], [PI / 2, 0, 0], 5);
      for (const sx of [1, -1]) k.sphere(0.02, G, [sx * 0.05, 0.39, 0.25], undefined, true);
      k.cone(0.07, 0.2, FEATH_L, [0, 0.3, -0.25], [-PI / 2, 0, 0], 4);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.08, 0.34, 0], () => {
      k.blob(0.1, FEATH_L, [sx * 0.22, 0.34, -0.02], [2.4, 0.25, 0.9]);
    })),
  ];
}
const raven: ModelDef = {
  build: ravenParts, height: 0.5, scale: 1.8, hover: 1.0, debris: [FEATH, '#b56cff'], death: 'poof',
  anim(s, o) { const f = sin(s.time * 18 + s.seed * 9); o.armL = { rz: f * 0.7 }; o.armR = { rz: -f * 0.7 }; o.body = { rx: 0.3 + s.move * 0.2 }; },
};

// ------------------------------------------------------------------ Mecha Shark (Epic)
const HULL = '#5d7a99', HULL_D = '#3c5470', BELLY_S = '#d8e2ea';
function sharkParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.55, 0], () => {
      k.blob(0.42, HULL, [0, 0.62, 0], [0.9, 0.8, 1.8]); // torpedo body
      k.blob(0.3, BELLY_S, [0, 0.48, 0.15], [0.85, 0.5, 1.6]);
      k.cone(0.2, 0.8, HULL, [0, 1.15, -0.1], [-0.2, 0, 0], 4); // dorsal fin
      k.light(0.04, 0.3, 0.2, P, [0, 1.05, -0.05], [-0.2, 0, 0]);
      for (const sx of [1, -1]) {
        k.box(0.5, 0.05, 0.25, HULL_D, [sx * 0.45, 0.42, 0.15], [0, sx * 0.3, sx * -0.35], false, 0.03); // side fins
        k.light(0.09, 0.05, 0.03, C.red, [sx * 0.24, 0.74, 0.62], [0, sx * 0.6, 0]); // robot eyes
        for (let i = 0; i < 3; i++) k.box(0.02, 0.18, 0.04, HULL_D, [sx * 0.33, 0.62, 0.3 - i * 0.09], [0, 0, 0], false, 0.005); // gills
      }
      k.bolts([-0.3, 0.85, 0.2], [0.3, 0.85, 0.2], 4, C.metal, 0.03);
      // drill-tipped nose
      k.cone(0.16, 0.32, C.metal, [0, 0.62, 0.95], [PI / 2, 0, 0], 8);
      k.tube([[0, 0.62, -0.65], [0, 0.66, -0.95]], 0.12, HULL_D); // tail stem
      k.cone(0.06, 0.4, HULL, [0, 0.95, -1.05], [-0.6, 0, 0], 4); // tail fin up
      k.cone(0.06, 0.3, HULL, [0, 0.4, -1.0], [-2.4, 0, 0], 4); // tail fin down
      // tank treads under the belly (it drives on land)
      for (const sx of [1, -1]) k.box(0.16, 0.16, 0.9, C.dark, [sx * 0.24, 0.12, 0.05], undefined, false, 0.06);
    }),
    part(k, 'head', [0, 0.55, 0.55], () => {
      // the jaw: an opening lower plate with steel teeth
      k.box(0.46, 0.08, 0.4, HULL_D, [0, 0.42, 0.62], [0.2, 0, 0], false, 0.04);
      for (let i = 0; i < 6; i++) k.cone(0.03, 0.08, '#f4f4f4', [-0.18 + i * 0.07, 0.5, 0.75], [0, 0, 0], 4);
    }),
  ];
}
const mechaShark: ModelDef = {
  build: sharkParts, height: 1.3, scale: 1.3, debris: [HULL, HULL_D, C.metal], death: 'shatter',
  anim(s, o) {
    const a = ease.strike(s.attack, 0.45);
    o.head = { rx: a * 0.6 };
    o.body = { ry: sin(s.time * 3 + s.seed) * 0.08 * s.move, rx: -a * 0.12, py: (1 - s.deploy) * -1.2 + Math.abs(sin(s.phase)) * 0.03 * s.move };
  },
};

// ------------------------------------------------------------------ Graffiti Kid (Epic)
function graffitiParts(k: Kit): PartSpec[] {
  const HOOD = '#e0e0e8', HOOD_D = '#a8a8b8';
  return [
    part(k, 'body', [0, 0.75, 0], () => {
      k.blob(0.27, HOOD, [0, 0.8, 0], [1, 1.15, 0.8]); // hoodie
      // paint splatters on the hoodie
      for (const [x, y, c] of [[0.12, 0.9, '#ff4fd8'], [-0.1, 0.7, '#3df0e0'], [0.05, 0.62, '#ffd23d']] as Array<[number, number, string]>) k.sphere(0.06, c, [x, y, 0.21], [1, 1, 0.3]);
      k.box(0.3, 0.05, 0.04, P, [0, 0.98, 0.2], undefined, false, 0.02);
      for (const sx of [1, -1]) { k.capsule(0.08, 0.34, '#2c2d50', [sx * 0.12, 0.38, 0]); k.box(0.17, 0.1, 0.28, '#f4f4f4', [sx * 0.12, 0.1, 0.05], undefined, false, 0.04); }
      k.blob(0.2, C.skin, [0, 1.2, 0.03]); // head
      k.shell(0.23, HOOD_D, [0, 1.22, -0.02], 0, PI * 2, PI * 0.55, [1, 1.05, 1.1]); // hood up
      k.box(0.3, 0.08, 0.04, '#2c2d50', [0, 1.1, 0.19], undefined, false, 0.02); // bandana mask
      for (const sx of [1, -1]) k.sphere(0.03, C.black, [sx * 0.07, 1.22, 0.2]);
      // backpack full of cans
      k.box(0.34, 0.36, 0.18, '#3a3f60', [0, 0.85, -0.25], undefined, false, 0.06);
      for (const [x, c] of [[-0.11, '#ff4fd8'], [0, '#3df0e0'], [0.11, '#ffd23d']] as Array<[number, string]>) k.cyl(0.045, 0.045, 0.22, c, [x, 1.1, -0.26]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.24, 0.95, 0], () => {
      k.limb([sx * 0.24, 0.95, 0], [sx * 0.28, 0.72, 0.2], 0.065, HOOD);
      k.sphere(0.06, C.skin, [sx * 0.29, 0.68, 0.24]);
      if (sx < 0) { k.cyl(0.05, 0.05, 0.2, '#ff4fd8', [sx * 0.29, 0.72, 0.32], [PI / 2, 0, 0]); k.cyl(0.02, 0.02, 0.05, C.black, [sx * 0.29, 0.72, 0.44], [PI / 2, 0, 0]); }
    })),
  ];
}
const graffitiKid: ModelDef = {
  gait: { legLen: 0.4, swing: 0.55 }, build: graffitiParts, height: 1.45, scale: 1.85, debris: ['#e0e0e8', '#ff4fd8', '#3df0e0'], death: 'poof',
  anim(s, o) {
    const m = s.move, sw = sin(s.phase);
    o.body = { py: Math.abs(cos(s.phase)) * 0.05 * m, rz: sw * 0.06 * m };
    const a = ease.strike(s.attack, 0.6);
    o.armR = { rx: -1.2 * Math.max(0, a) - sw * 0.5 * m, rz: -0.1 };
    o.armL = { rx: sw * 0.5 * m, rz: 0.08 };
  },
};

// ------------------------------------------------------------------ Skate Goblins (Rare)
function skateGoblinParts(k: Kit): PartSpec[] {
  return [
    part(k, 'board', [0, 0.1, 0], () => {
      k.box(0.32, 0.05, 0.85, '#ff8a1f', [0, 0.12, 0], [0, 0, 0], false, 0.025);
      k.box(0.3, 0.02, 0.8, C.black, [0, 0.15, 0], undefined, false, 0.01); // grip tape
      for (const z of [-0.3, 0.3]) for (const sx of [1, -1]) k.cyl(0.05, 0.05, 0.05, '#f4f4f4', [sx * 0.13, 0.05, z], [0, 0, PI / 2], 10);
      k.light(0.26, 0.02, 0.6, P, [0, 0.09, 0]); // team underglow
    }),
    part(k, 'body', [0, 0.5, 0], () => {
      k.blob(0.2, C.goblin, [0, 0.6, 0], [1, 1.1, 0.9]); // body
      k.box(0.3, 0.16, 0.22, P, [0, 0.55, 0.02], undefined, false, 0.05); // team shirt
      for (const sx of [1, -1]) k.limb([sx * 0.09, 0.45, 0], [sx * 0.13, 0.17, sx * 0.08], 0.05, C.goblin);
      k.blob(0.2, C.goblin, [0, 0.95, 0.04], [1.1, 0.95, 1]); // big head
      for (const sx of [1, -1]) { k.cone(0.07, 0.28, C.goblin, [sx * 0.22, 1.0, 0], [0, 0, sx * -1.4], 6); k.sphere(0.035, C.yellow, [sx * 0.07, 0.98, 0.2], undefined, true); }
      k.blob(0.06, '#5f9a2a', [0, 0.92, 0.24]); // nose
      k.shell(0.2, '#2c2d50', [0, 1.04, 0.0], 0, PI * 2, PI * 0.4, [1.05, 0.9, 1.05]); // backwards cap
      k.box(0.2, 0.03, 0.14, '#2c2d50', [0, 1.06, -0.2], undefined, false, 0.01);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.16, 0.7, 0], () => {
      k.limb([sx * 0.16, 0.7, 0], [sx * 0.38, 0.75, -0.05], 0.045, C.goblin);
    })),
  ];
}
const skateGoblins: ModelDef = {
  build: skateGoblinParts, height: 1.15, scale: 1.7, debris: [C.goblin, '#ff8a1f'], death: 'pop',
  anim(s, o) {
    const m = s.move, push = sin(s.phase * 0.5);
    o.body = { py: Math.max(0, push) * 0.05 * m, rz: sin(s.time * 2 + s.seed) * 0.08, rx: 0.15 * m };
    o.armL = { rz: 0.6 + sin(s.time * 3 + s.seed) * 0.15 }; o.armR = { rz: -0.6 - sin(s.time * 3 + s.seed) * 0.15 };
    const a = ease.strike(s.attack, 0.35);
    o.board = { rx: a * 0.5 };
    if (s.special) o.board = { rz: (s.time * 12) % (PI * 2) }; // kickflip over the river
  },
};

// ------------------------------------------------------------------ Bubble Cannon (Rare building)
function bubbleCannonParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0.3, 0], () => {
      k.cyl(0.62, 0.72, 0.36, C.metalDark, [0, 0.18, 0], undefined, 16);
      k.torus(0.62, 0.05, P, [0, 0.36, 0], [PI / 2, 0, 0]);
      k.bolts([-0.5, 0.2, 0.45], [0.5, 0.2, 0.45], 5, C.metal, 0.03);
      // a glass soap tank on the side
      k.cyl(0.18, 0.18, 0.5, '#9ae6ff', [-0.48, 0.6, -0.2], undefined, 14);
      for (let i = 0; i < 3; i++) k.sphere(0.05, '#ffffff', [-0.48 + (i - 1) * 0.06, 0.5 + i * 0.12, -0.05]);
    }),
    part(k, 'head', [0, 0.8, 0], () => {
      k.blob(0.36, '#5ac8e8', [0, 0.85, 0], [1, 0.85, 1]); // round turret
      k.cyl(0.14, 0.2, 0.7, '#3da0c8', [0, 0.92, 0.45], [PI / 2 - 0.2, 0, 0], 14); // fat barrel
      k.torus(0.16, 0.04, '#f4f4f4', [0, 1.0, 0.8], [PI / 2 - 0.2, 0, 0]);
      k.sphere(0.12, '#c8f4ff', [0, 1.05, 0.88], [1, 1, 0.6], true); // a bubble at the muzzle
      k.light(0.2, 0.06, 0.05, G, [0, 1.12, 0.22]);
    }),
  ];
}
const bubbleCannon: ModelDef = {
  build: bubbleCannonParts, height: 1.3, scale: 1.45, debris: ['#5ac8e8', C.metalDark, '#ffffff'], death: 'shatter',
  anim(s, o) { const a = ease.strike(s.attack, 0.4); o.head = { rx: -a * 0.15, pz: -a * 0.08, sy: 1 + a * 0.06 }; o.base = { sy: 1 + sin(s.time * 2 + s.seed) * 0.01 }; },
};

// ------------------------------------------------------------------ Firefly Drones (Common)
function fireflyParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      k.blob(0.11, C.dark, [0, 0.34, 0.05], [1, 0.9, 1.3]);
      k.sphere(0.13, '#d7ff4a', [0, 0.3, -0.13], [1, 0.9, 1.2], true); // glowing abdomen
      for (const sx of [1, -1]) k.sphere(0.035, G, [sx * 0.05, 0.38, 0.16], undefined, true);
      k.cyl(0.01, 0.01, 0.15, C.metal, [0.04, 0.46, 0.12], [0.6, 0, 0.3]);
      k.cyl(0.01, 0.01, 0.15, C.metal, [-0.04, 0.46, 0.12], [0.6, 0, -0.3]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.05, 0.42, 0], () => {
      k.blob(0.09, '#cfe8ff', [sx * 0.15, 0.44, -0.02], [1.6, 0.15, 0.8]);
    })),
  ];
}
const fireflyDrones: ModelDef = {
  build: fireflyParts, height: 0.55, scale: 1.9, hover: 0.9, debris: ['#d7ff4a', C.dark], death: 'pop',
  anim(s, o) {
    const f = sin(s.time * 30 + s.seed * 9);
    o.armL = { rz: f * 0.6 }; o.armR = { rz: -f * 0.6 };
    o.body = { py: sin(s.time * 3 + s.seed * 7) * 0.08, rz: sin(s.time * 2 + s.seed) * 0.15, rx: s.move * 0.35 };
  },
};

// ------------------------------------------------------------------ Pogo Bot (Common)
function pogoParts(k: Kit): PartSpec[] {
  return [
    part(k, 'stick', [0, 0.4, 0], () => {
      k.cyl(0.04, 0.04, 0.8, C.metal, [0, 0.45, 0]);
      for (let i = 0; i < 6; i++) k.torus(0.07, 0.015, '#ffd23d', [0, 0.12 + i * 0.05, 0], [PI / 2, 0, 0]); // spring
      k.cyl(0.08, 0.06, 0.06, C.black, [0, 0.03, 0], undefined, 10);
      for (const sx of [1, -1]) k.box(0.18, 0.04, 0.1, C.metalDark, [sx * 0.12, 0.42, 0], undefined, false, 0.01); // foot pegs
    }),
    part(k, 'body', [0, 0.85, 0], () => {
      k.blob(0.28, '#f2f2f6', [0, 0.95, 0], [1, 1, 0.9]); // round robot body
      k.box(0.4, 0.14, 0.05, P, [0, 0.95, 0.24], undefined, false, 0.03);
      k.cyl(0.13, 0.13, 0.05, C.dark, [0, 1.12, 0.22], [PI / 2, 0, 0], 14);
      k.light(0.16, 0.05, 0.03, G, [0, 1.12, 0.25]); // visor
      k.cyl(0.015, 0.015, 0.25, C.metal, [0.12, 1.32, 0]);
      k.sphere(0.04, C.red, [0.12, 1.45, 0], undefined, true);
      for (const sx of [1, -1]) k.limb([sx * 0.25, 0.95, 0], [sx * 0.14, 0.62, 0.05], 0.04, C.metal);
    }),
  ];
}
const pogoBot: ModelDef = {
  build: pogoParts, height: 1.5, scale: 1.65, debris: ['#f2f2f6', '#ffd23d', C.metal], death: 'shatter',
  anim(s, o) {
    // it bounces all the time (harder when moving); the spring squashes on each landing
    const b = Math.abs(sin(s.time * 6 + s.seed * 5));
    const h = b * (0.12 + 0.12 * s.move);
    o.body = { py: h, rx: 0.12 * s.move };
    o.stick = { py: h, sy: 0.85 + b * 0.15 };
    if (s.special) o.body = { py: 0.8, rx: -0.3 };
  },
};

// ------------------------------------------------------------------ Reactor Rex (GOD)
// The code-built stand-in for the Blender model (tools/blender/make_reactor_rex.py): an upright
// charcoal kaiju with a blunt wedge head, thick clawed forearms, a long heavy tail and rows of
// angular crystal plates down its back whose edges glow reactor blue; cracked glow seams on the chest.
const REX = '#25272c', REX_D = '#17181c', REX_L = '#3a3d44', REX_GLOW = '#3fb8ff', CLAW = '#d8d2c4';
function reactorRexParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.2, 0], () => {
      k.blob(0.62, REX, [0, 1.45, 0], [1.05, 1.25, 0.95]); // barrel chest
      k.blob(0.55, REX_D, [0, 0.95, -0.05], [1.1, 0.85, 1.0]); // hips
      k.blob(0.36, REX_L, [0, 1.35, 0.34], [1.1, 1.3, 0.5]); // belly plate
      // cracked seams on the chest
      for (const [a, b] of [[[0.18, 1.85, 0.5], [0.02, 1.55, 0.55]], [[-0.22, 1.78, 0.48], [-0.04, 1.5, 0.55]], [[0.02, 1.55, 0.55], [0.12, 1.25, 0.5]]] as Array<[V3, V3]>) k.tube([a, b], 0.028, REX_GLOW, true);
      // the tail: a heavy taper trailing back and down
      k.tube([[0, 1.0, -0.45], [0, 0.75, -1.05], [0, 0.45, -1.6], [0, 0.22, -2.1]], 0.2, REX_D);
      k.cone(0.12, 0.45, REX_D, [0, 0.18, -2.35], [-PI / 2 - 0.25, 0, 0], 6);
      // three offset rows of crystal plates, edges lit (team-free reactor blue)
      for (let i = 0; i < 7; i++) {
        const t = i / 6, y = 2.0 - t * 1.3, z = -0.42 - t * 0.9, s = 1 - t * 0.55;
        k.cone(0.13 * s, 0.5 * s, REX_D, [0, y + 0.2 * s, z], [-0.35, 0, 0], 4);
        k.light(0.04, 0.42 * s, 0.04, REX_GLOW, [0, y + 0.2 * s, z - 0.02], [-0.35, 0, 0]);
        if (i < 6) for (const sx of [1, -1]) {
          k.cone(0.09 * s, 0.32 * s, REX_D, [sx * 0.2, y + 0.04, z + 0.06], [-0.3, 0, sx * -0.35], 4);
          k.light(0.03, 0.26 * s, 0.03, REX_GLOW, [sx * 0.21, y + 0.04, z + 0.05], [-0.3, 0, sx * -0.35]);
        }
      }
    }),
    part(k, 'head', [0, 2.15, 0.25], () => {
      k.chunk(0.5, 0.36, 0.7, REX, [0, 2.3, 0.55], [0.08, 0, 0]); // blunt armoured wedge
      k.chunk(0.56, 0.12, 0.34, REX_L, [0, 2.48, 0.62], [0.2, 0, 0]); // heavy brow
      k.chunk(0.42, 0.14, 0.55, REX_D, [0, 2.1, 0.58], [-0.1, 0, 0]); // jaw
      for (const sx of [1, -1]) k.light(0.08, 0.04, 0.04, G, [sx * 0.16, 2.38, 0.88]); // team-coloured eyes under the brow
      for (let i = 0; i < 4; i++) for (const sx of [1, -1]) k.cone(0.025, 0.07, CLAW, [sx * (0.08 + i * 0.04), 2.18, 0.86 - i * 0.08], [PI, 0, 0], 4);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.55, 1.85, 0.1], () => {
      k.limb([sx * 0.55, 1.85, 0.1], [sx * 0.68, 1.45, 0.3], 0.17, REX);
      k.limb([sx * 0.68, 1.45, 0.3], [sx * 0.66, 1.25, 0.62], 0.19, REX, 0.15); // thick forearm
      for (let c = -1; c <= 1; c++) k.cone(0.035, 0.16, CLAW, [sx * 0.66 + c * 0.07, 1.2, 0.8], [PI / 2 + 0.4, 0, 0], 5);
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.38, 0.95, 0], () => {
      k.limb([sx * 0.38, 0.95, 0], [sx * 0.42, 0.45, 0.12], 0.27, REX);
      k.limb([sx * 0.42, 0.45, 0.12], [sx * 0.42, 0.12, 0.0], 0.2, REX_D);
      k.chunk(0.42, 0.18, 0.6, REX_D, [sx * 0.42, 0.09, 0.14]);
      for (let c = -1; c <= 1; c++) k.cone(0.04, 0.12, CLAW, [sx * 0.42 + c * 0.12, 0.06, 0.46], [PI / 2, 0, 0], 5);
    })),
  ];
}
const reactorRex: ModelDef = {
  gait: { legLen: 0.95, swing: 0.24 }, build: reactorRexParts, height: 3.0, scale: 1.3, debris: [REX, REX_D, REX_GLOW], death: 'shatter',
  anim(s, o) {
    const m = s.move, sw = sin(s.phase), cw = cos(s.phase);
    // lumbering: long slow steps, the body rolls over the planted foot
    o.legL = { rx: sw * 0.24 * m, py: Math.max(0, -cw) * 0.05 * m };
    o.legR = { rx: -sw * 0.24 * m, py: Math.max(0, cw) * 0.05 * m };
    // the attack is a stomp: the body rears, then drops on the slam
    const a = ease.strike(s.attack, 0.8);
    o.armL = { rx: -sw * 0.15 * m - a * 0.6, rz: 0.08 };
    o.armR = { rx: sw * 0.15 * m - a * 0.6, rz: -0.08 };
    const breathe = sin(s.time * 2.1 + s.seed * 3);
    o.body = { py: Math.abs(cw) * 0.04 * m + breathe * 0.012 - a * 0.08, rz: sw * 0.05 * m, rx: 0.05 * m + a * 0.12, sy: 1 + breathe * 0.01 };
    o.head = { ry: sin(s.time * 0.45 + s.seed * 4) * 0.18, rx: s.special ? -0.4 : -a * 0.2 };
  },
};

export const UNIT_MODELS_A = {
  reactorRex, voidColossus, voidShard, ravenQueen, raven, mechaShark, graffitiKid, skateGoblins, bubbleCannon, fireflyDrones, pogoBot,
};
