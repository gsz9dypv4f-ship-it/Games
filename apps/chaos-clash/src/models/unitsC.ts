// Update C unit models, built in code: Sabre-tooth, Ninja Frog, Boom Box, Jetpack Chimp,
// Woolly Mammoth, Thunder Rhino, Phoenix (+ its egg). A Tripo scan dropped in
// assets-src/models/<card-id>.glb replaces any of them (scripts/build-models.mjs);
// these stay as the fallback and the Classic look. Same conventions as units.ts:
// faces +Z, stands on y = 0, +x is the character's LEFT, 'panel' / 'glow' = team colours.
import { C, ease, type Kit, type ModelDef, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
type V3 = [number, number, number];

function part(k: Kit, name: string, pivot: V3, fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

/** four-legged walk: diagonal pairs swing together; phase advances with distance */
function quadWalk(s: { phase: number; move: number }, o: Record<string, { rx?: number; py?: number }>, swing: number, lift: number) {
  const m = s.move, a = sin(s.phase), c = cos(s.phase);
  o.legFL = { rx: a * swing * m, py: Math.max(0, -c) * lift * m };
  o.legBR = { rx: a * swing * m, py: Math.max(0, -c) * lift * m };
  o.legFR = { rx: -a * swing * m, py: Math.max(0, c) * lift * m };
  o.legBL = { rx: -a * swing * m, py: Math.max(0, c) * lift * m };
}

/** a leg as its own part (pivot at the hip / shoulder) */
function leg(k: Kit, name: string, hip: V3, foot: V3, r: number, color: string, paw: string, pawR = r * 1.25) {
  return part(k, name, hip, () => {
    k.limb(hip, foot, r, color, r * 0.85);
    k.blob(pawR, paw, [foot[0], Math.max(pawR * 0.6, foot[1]), foot[2] + 0.04], [1, 0.6, 1.25]);
  });
}

// ------------------------------------------------------------------ Sabre-tooth (Rare)
// A lean ice-age cat: tawny fur with dark stripes, two long fangs, short bob tail.
const FUR = '#d89a4a', FUR_D = '#a86a2a', FUR_L = '#f2d3a0', STRIPE = '#5a3218';
function sabreParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.75, 0], () => {
      k.blob(0.42, FUR, [0, 0.82, -0.05], [0.95, 0.85, 1.75]); // long body
      k.blob(0.3, FUR_L, [0, 0.66, 0.05], [0.85, 0.55, 1.4]); // pale belly
      k.blob(0.36, FUR, [0, 0.92, 0.45], [1.05, 0.95, 0.9]); // shoulders
      for (let i = 0; i < 4; i++) k.box(0.06, 0.05, 0.42, STRIPE, [0, 1.17 - Math.abs(i - 1.5) * 0.01, -0.45 + i * 0.22], [0, 0, 0], false, 0.02); // back stripes
      for (const sx of [1, -1]) for (let i = 0; i < 3; i++) k.box(0.04, 0.22, 0.06, STRIPE, [sx * 0.36, 0.86, -0.3 + i * 0.25], [0, 0, sx * 0.25], false, 0.015);
      k.light(0.3, 0.05, 0.05, P, [0, 1.12, 0.58]); // team collar
    }),
    part(k, 'head', [0, 1.0, 0.65], () => {
      k.blob(0.27, FUR, [0, 1.08, 0.82], [1, 0.9, 1.05]);
      k.blob(0.16, FUR_L, [0, 0.98, 1.0], [1.15, 0.75, 0.9]); // muzzle
      k.blob(0.05, C.black, [0, 1.06, 1.12]); // nose
      for (const sx of [1, -1]) {
        k.cone(0.09, 0.14, FUR_D, [sx * 0.17, 1.3, 0.75], [0, 0, sx * -0.4], 6); // ears
        k.sphere(0.045, C.yellow, [sx * 0.11, 1.16, 1.0], undefined, true); // eyes
        k.sphere(0.02, C.black, [sx * 0.11, 1.16, 1.04]);
        k.cone(0.035, 0.36, C.bone, [sx * 0.07, 0.8, 1.04], [PI, 0, sx * 0.05], 8); // the sabre fangs
      }
      k.box(0.3, 0.04, 0.04, STRIPE, [0, 1.25, 0.88], undefined, false, 0.01);
    }),
    part(k, 'tail', [0, 0.95, -0.7], () => { k.tube([[0, 0.95, -0.7], [0, 1.05, -0.88], [0, 1.15, -0.95]], 0.07, FUR_D); }),
    leg(k, 'legFL', [0.22, 0.72, 0.45], [0.24, 0.1, 0.52], 0.1, FUR, FUR_L),
    leg(k, 'legFR', [-0.22, 0.72, 0.45], [-0.24, 0.1, 0.52], 0.1, FUR, FUR_L),
    leg(k, 'legBL', [0.22, 0.72, -0.45], [0.24, 0.1, -0.5], 0.11, FUR, FUR_L),
    leg(k, 'legBR', [-0.22, 0.72, -0.45], [-0.24, 0.1, -0.5], 0.11, FUR, FUR_L),
  ];
}
const sabreTooth: ModelDef = {
  build: sabreParts, height: 1.45, scale: 1.45, debris: [FUR, FUR_D, C.bone], death: 'poof',
  anim(s, o) {
    quadWalk(s, o, 0.6, 0.1);
    const a = ease.strike(s.attack, 0.4);
    o.head = { rx: a * 0.35 - 0.05 * s.move };
    o.tail = { ry: sin(s.time * 3 + s.seed) * 0.4 };
    // the pounce: stretched out in the air
    if (s.special) { o.body = { py: 0.55, rx: -0.25, sz: 1.12 }; o.legFL = { rx: -1.0 }; o.legFR = { rx: -1.0 }; o.legBL = { rx: 1.0 }; o.legBR = { rx: 1.0 }; }
    else o.body = { py: Math.abs(sin(s.phase)) * 0.05 * s.move, rx: a * 0.1 };
  },
};

// ------------------------------------------------------------------ Ninja Frog (Rare)
// A squat green frog in a black ninja hood with a team-coloured headband; a katana on
// its back; its long pink tongue lashes out to yank enemies in.
const FROG = '#4fbf3a', FROG_D = '#2f8a2a', FROG_L = '#c9f09a', NINJA = '#1f2030';
function frogParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.4, 0], () => {
      k.blob(0.36, FROG, [0, 0.45, 0], [1.15, 0.8, 1.05]); // squat body
      k.blob(0.26, FROG_L, [0, 0.4, 0.14], [1.1, 0.75, 0.8]); // pale belly
      k.box(0.6, 0.1, 0.5, NINJA, [0, 0.45, 0], undefined, false, 0.05); // belt wrap
      k.box(0.14, 0.12, 0.06, P, [0, 0.45, 0.27], undefined, false, 0.02); // belt knot
      // katana on the back
      k.box(0.05, 0.05, 0.8, NINJA, [0.12, 0.65, -0.25], [0.5, 0, 0.6], false, 0.02);
      k.box(0.03, 0.04, 0.5, C.metal, [0.25, 0.85, -0.05], [0.5, 0, 0.6], false, 0.01);
      for (const sx of [1, -1]) {
        // big folded back legs
        k.blob(0.18, FROG_D, [sx * 0.3, 0.22, -0.12], [0.9, 0.8, 1.4]);
        k.blob(0.1, FROG, [sx * 0.34, 0.06, 0.12], [1.3, 0.4, 1.6]); // webbed feet
      }
    }),
    part(k, 'head', [0, 0.7, 0.1], () => {
      k.blob(0.3, FROG, [0, 0.8, 0.12], [1.2, 0.75, 1]); // wide head
      k.shell(0.31, NINJA, [0, 0.82, 0.08], 0, PI * 2, PI * 0.42, [1.22, 0.8, 1.05]); // hood
      k.box(0.6, 0.07, 0.45, P, [0, 0.86, 0.1], undefined, false, 0.03); // headband
      k.tube([[0, 0.86, -0.15], [0.12, 0.8, -0.3], [0.22, 0.7, -0.35]], 0.03, P); // headband tails
      for (const sx of [1, -1]) {
        k.sphere(0.12, '#f4f4f4', [sx * 0.17, 1.0, 0.18]); // bulging eyes
        k.sphere(0.06, C.black, [sx * 0.18, 1.02, 0.28]);
        k.sphere(0.02, '#ffffff', [sx * 0.2, 1.05, 0.33], undefined, true);
      }
      k.box(0.36, 0.08, 0.05, NINJA, [0, 0.68, 0.38], undefined, false, 0.02); // face mask
    }),
    part(k, 'tongue', [0, 0.66, 0.38], () => {
      k.capsule(0.05, 0.3, '#ff6f9a', [0, 0.66, 0.55], [PI / 2, 0, 0]);
      k.sphere(0.08, '#ff4f86', [0, 0.66, 0.74]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.3, 0.5, 0.12], () => {
      k.limb([sx * 0.3, 0.5, 0.12], [sx * 0.36, 0.2, 0.28], 0.06, FROG);
      k.blob(0.07, FROG_D, [sx * 0.37, 0.14, 0.32], [1.2, 0.5, 1.2]);
    })),
  ];
}
const ninjaFrog: ModelDef = {
  build: frogParts, height: 1.1, scale: 1.75, debris: [FROG, NINJA, FROG_L], death: 'splat',
  anim(s, o) {
    // hops: up on each half cycle when moving, crouched when still
    const hop = Math.max(0, sin(s.phase)) * s.move;
    o.body = { py: hop * 0.22, rx: -hop * 0.15, sy: 1 - (1 - hop) * 0.04 * s.move };
    o.head = { py: hop * 0.22, rx: -hop * 0.1 };
    const a = ease.strike(s.attack, 0.45);
    // the tongue shoots out (scaled along its length) and snaps back
    o.tongue = { py: hop * 0.22, sz: 0.2 + Math.max(0, a) * 7, sx: 1, sy: 1 };
    o.armL = { rx: -hop * 0.6 }; o.armR = { rx: -hop * 0.6 };
  },
};

// ------------------------------------------------------------------ Boom Box (Rare building)
// A huge retro boombox on a little stage: two big speaker cones that thump with every wave.
const BOX = '#2e3140', BOX_L = '#4a4f66', CHROME = '#c9ced8';
function boomBoxParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0.15, 0], () => {
      k.box(1.5, 0.22, 0.9, C.metalDark, [0, 0.11, 0], undefined, false, 0.06); // stage
      k.torus(0.5, 0.03, P, [0, 0.23, 0], [PI / 2, 0, 0]);
      k.bolts([-0.65, 0.12, 0.46], [0.65, 0.12, 0.46], 6, C.metal, 0.025);
    }),
    part(k, 'box', [0, 0.75, 0], () => {
      k.box(1.4, 0.8, 0.55, BOX, [0, 0.72, 0], undefined, false, 0.08); // the case
      k.box(1.3, 0.08, 0.5, BOX_L, [0, 1.13, 0], undefined, false, 0.03); // top
      k.tube([[-0.5, 1.15, 0], [-0.45, 1.4, 0], [0.45, 1.4, 0], [0.5, 1.15, 0]], 0.04, CHROME); // handle
      k.box(0.38, 0.22, 0.04, C.black, [0, 0.82, 0.28], undefined, false, 0.02); // cassette window
      k.box(0.28, 0.12, 0.02, P, [0, 0.82, 0.3], undefined, false, 0.01); // the tape (team colour)
      for (let i = 0; i < 5; i++) k.light(0.04, 0.05 + ((i * 7) % 5) * 0.03, 0.02, G, [-0.12 + i * 0.06, 0.6, 0.29]); // equaliser
      for (let i = 0; i < 4; i++) k.box(0.06, 0.04, 0.04, CHROME, [-0.12 + i * 0.08, 1.02, 0.27], undefined, false, 0.01); // buttons
      k.cyl(0.015, 0.015, 0.45, CHROME, [0.55, 1.35, -0.1], [0, 0, -0.3]); // antenna
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'speakerL' : 'speakerR', [sx * 0.42, 0.72, 0.28], () => {
      k.cyl(0.27, 0.27, 0.06, CHROME, [sx * 0.42, 0.72, 0.28], [PI / 2, 0, 0], 20); // rim
      k.cone(0.24, 0.12, C.black, [sx * 0.42, 0.72, 0.3], [-PI / 2, 0, 0], 18); // cone
      k.sphere(0.07, P, [sx * 0.42, 0.72, 0.3], [1, 1, 0.5]); // dust cap
    })),
  ];
}
const boomBox: ModelDef = {
  build: boomBoxParts, height: 1.5, scale: 1.3, debris: [BOX, CHROME, C.black], death: 'shatter',
  anim(s, o) {
    const beat = Math.max(0, sin(s.time * 8 + s.seed * 3)) * 0.04;
    const a = ease.strike(s.attack, 0.35);
    const thump = 1 + Math.max(0, a) * 0.35 + beat;
    o.speakerL = { sx: thump, sy: thump, pz: Math.max(0, a) * 0.08 };
    o.speakerR = { sx: thump, sy: thump, pz: Math.max(0, a) * 0.08 };
    o.box = { sy: 1 + Math.max(0, a) * 0.04 + beat * 0.3, rz: sin(s.time * 4 + s.seed) * 0.01 };
  },
};

// ------------------------------------------------------------------ Jetpack Chimp (Rare flyer)
const CHIMP = '#6b4a2b', CHIMP_L = '#d7b08a', PACK = '#c94a2e';
function chimpParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.blob(0.26, CHIMP, [0, 0.62, 0], [1, 1.15, 0.85]); // body
      k.blob(0.18, CHIMP_L, [0, 0.58, 0.12], [1, 1.1, 0.6]); // chest
      k.blob(0.22, CHIMP, [0, 0.98, 0.03], [1.05, 0.95, 0.95]); // head
      k.blob(0.15, CHIMP_L, [0, 0.93, 0.17], [1.15, 0.85, 0.7]); // face
      for (const sx of [1, -1]) {
        k.blob(0.07, CHIMP_L, [sx * 0.22, 1.0, 0.02], [0.5, 1, 1]); // ears
        k.sphere(0.04, C.black, [sx * 0.06, 0.99, 0.27]);
      }
      k.torus(0.13, 0.03, C.leather, [0, 1.05, 0.12], [0.2, 0, 0]); // goggle strap
      for (const sx of [1, -1]) k.cyl(0.06, 0.06, 0.05, '#7fd6ff', [sx * 0.07, 1.06, 0.24], [PI / 2, 0, 0], 12);
      // the jetpack: two red tanks with team stripes and nozzles
      for (const sx of [1, -1]) {
        k.cyl(0.1, 0.1, 0.42, PACK, [sx * 0.12, 0.7, -0.25], undefined, 12);
        k.cone(0.1, 0.12, PACK, [sx * 0.12, 0.97, -0.25], undefined, 12);
        k.torus(0.1, 0.02, P, [sx * 0.12, 0.72, -0.25], [PI / 2, 0, 0]);
        k.cyl(0.06, 0.08, 0.08, C.metalDark, [sx * 0.12, 0.45, -0.25], undefined, 10);
      }
      for (const sx of [1, -1]) k.limb([sx * 0.1, 0.42, 0], [sx * 0.14, 0.18, 0.08], 0.06, CHIMP); // dangling legs
    }),
    part(k, 'flame', [0, 0.4, -0.25], () => {
      for (const sx of [1, -1]) {
        k.cone(0.07, 0.35, '#ffb02e', [sx * 0.12, 0.24, -0.25], [PI, 0, 0], 8);
        k.cone(0.04, 0.22, '#fff2a8', [sx * 0.12, 0.3, -0.25], [PI, 0, 0], 8);
      }
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.22, 0.75, 0], () => {
      k.limb([sx * 0.22, 0.75, 0], [sx * 0.3, 0.5, 0.22], 0.06, CHIMP);
      if (sx < 0) {
        // a banana bomb with a fizzing fuse
        k.capsule(0.05, 0.2, C.yellow, [sx * 0.3, 0.5, 0.3], [0.3, 0, 1.2]);
        k.sphere(0.025, '#ff5a2a', [sx * 0.22, 0.56, 0.34], undefined, true);
      }
    })),
  ];
}
const jetpackChimp: ModelDef = {
  build: chimpParts, height: 1.2, scale: 1.7, hover: 1.5, debris: [CHIMP, PACK, C.yellow], death: 'poof',
  anim(s, o) {
    const bob = sin(s.time * 4 + s.seed * 5) * 0.06;
    o.body = { py: bob, rx: 0.25 * s.move, rz: sin(s.time * 1.7 + s.seed) * 0.06 };
    const flick = 0.8 + Math.abs(sin(s.time * 25 + s.seed * 9)) * 0.4;
    o.flame = { py: bob, sy: flick, sx: 1, sz: 1 };
    const a = ease.strike(s.attack, 0.45);
    o.armR = { py: bob, rx: -1.6 * Math.max(0, a) }; // lob
    o.armL = { py: bob, rx: sin(s.time * 3) * 0.2 };
  },
};

// ------------------------------------------------------------------ Woolly Mammoth (Epic)
// A towering shaggy mammoth: layered fur clumps, a domed head, curling tusks and a trunk.
const WOOL = '#7a4f2e', WOOL_D = '#5a3820', WOOL_L = '#9c6a40', TUSK = '#f1e6cc';
function mammothParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.3, 0], () => {
      k.blob(0.72, WOOL, [0, 1.45, -0.1], [1.0, 0.95, 1.35]); // huge body
      k.blob(0.6, WOOL_D, [0, 1.75, 0.25], [1.0, 0.9, 0.9]); // shoulder hump
      // shaggy fur hanging off the sides and belly
      for (let i = 0; i < 4; i++) for (const sx of [1, -1]) k.blob(0.24, i % 2 ? WOOL_D : WOOL_L, [sx * 0.62, 1.05 - (i % 2) * 0.05, -0.7 + i * 0.42], [0.5, 1.4, 0.8]);
      k.blob(0.3, WOOL_D, [0, 0.85, -0.1], [1.4, 0.6, 2.6]); // belly fur
      // a team-coloured saddle blanket with a little drum
      k.box(0.9, 0.08, 0.7, P, [0, 2.15, -0.05], [0.05, 0, 0], false, 0.04);
      k.cyl(0.18, 0.18, 0.2, C.leather, [0, 2.3, -0.1], undefined, 12);
      k.tube([[0, 1.6, -1.05], [0, 1.4, -1.2], [0, 1.15, -1.25]], 0.06, WOOL_D); // tail
    }),
    part(k, 'head', [0, 1.75, 0.75], () => {
      k.blob(0.45, WOOL, [0, 1.85, 0.95], [0.95, 1.05, 0.85]); // domed head
      for (const sx of [1, -1]) {
        k.blob(0.2, WOOL_D, [sx * 0.42, 1.75, 0.85], [0.35, 1, 0.8]); // small ears
        k.sphere(0.045, C.black, [sx * 0.2, 1.9, 1.3]);
        // curling tusks
        k.tube([[sx * 0.2, 1.45, 1.2], [sx * 0.32, 1.05, 1.5], [sx * 0.28, 0.95, 1.85], [sx * 0.12, 1.15, 2.05]], 0.075, TUSK);
      }
    }),
    part(k, 'trunk', [0, 1.55, 1.25], () => {
      k.tube([[0, 1.55, 1.25], [0, 1.15, 1.45], [0, 0.75, 1.5], [0, 0.55, 1.62]], 0.13, WOOL_L);
      k.blob(0.1, WOOL_D, [0, 0.5, 1.66]);
    }),
    leg(k, 'legFL', [0.4, 1.05, 0.45], [0.42, 0.12, 0.5], 0.26, WOOL, WOOL_D, 0.3),
    leg(k, 'legFR', [-0.4, 1.05, 0.45], [-0.42, 0.12, 0.5], 0.26, WOOL, WOOL_D, 0.3),
    leg(k, 'legBL', [0.4, 1.05, -0.65], [0.42, 0.12, -0.65], 0.27, WOOL, WOOL_D, 0.3),
    leg(k, 'legBR', [-0.4, 1.05, -0.65], [-0.42, 0.12, -0.65], 0.27, WOOL, WOOL_D, 0.3),
  ];
}
const woollyMammoth: ModelDef = {
  build: mammothParts, height: 2.6, scale: 1.15, debris: [WOOL, WOOL_D, TUSK], death: 'poof',
  anim(s, o) {
    quadWalk(s, o, 0.35, 0.12);
    const sway = sin(s.phase) * 0.04 * s.move;
    o.body = { rz: sway, py: Math.abs(cos(s.phase)) * 0.04 * s.move };
    const a = ease.strike(s.attack, 0.55);
    o.head = { rx: a * 0.25, rz: sway };
    o.trunk = { rx: -a * 0.9 + sin(s.time * 1.5 + s.seed) * 0.12, rz: sin(s.time * 1.1 + s.seed) * 0.1 };
  },
};

// ------------------------------------------------------------------ Thunder Rhino (Legendary)
// An armoured storm rhino: slate hide with riveted plates, a steel horn, crackling blue
// lightning lines along its flanks (team-coloured glow).
const HIDE = '#7d8794', HIDE_D = '#565f6b', PLATE = '#a7b0bd';
function rhinoParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      k.blob(0.6, HIDE, [0, 1.05, -0.1], [0.95, 0.85, 1.45]); // barrel body
      k.blob(0.42, HIDE_D, [0, 0.82, -0.05], [1.05, 0.6, 1.4]); // belly
      // armour plates down the back
      for (let i = 0; i < 4; i++) k.box(0.7 - i * 0.06, 0.08, 0.3, PLATE, [0, 1.5 - i * 0.04, 0.4 - i * 0.32], [0.08, 0, 0], false, 0.04);
      k.bolts([-0.32, 1.47, 0.42], [0.32, 1.47, 0.42], 4, C.metalDark, 0.03);
      // lightning streaks along the flanks
      for (const sx of [1, -1]) {
        k.light(0.04, 0.05, 0.5, G, [sx * 0.55, 1.05, 0.1], [0, sx * 0.1, 0.4]);
        k.light(0.04, 0.05, 0.35, G, [sx * 0.56, 0.95, -0.4], [0, sx * -0.1, -0.5]);
      }
      k.tube([[0, 1.15, -0.95], [0, 1.05, -1.12], [0, 0.9, -1.15]], 0.04, HIDE_D); // tail
    }),
    part(k, 'head', [0, 1.05, 0.7], () => {
      k.blob(0.38, HIDE, [0, 1.0, 0.95], [0.85, 0.8, 1.15]); // head
      k.box(0.5, 0.12, 0.45, PLATE, [0, 1.25, 0.95], [0.15, 0, 0], false, 0.05); // brow plate
      k.cone(0.13, 0.55, C.metal, [0, 1.25, 1.35], [0.7, 0, 0], 10); // big steel horn
      k.cone(0.07, 0.22, C.metal, [0, 1.3, 1.12], [0.4, 0, 0], 8); // small horn
      k.light(0.05, 0.04, 0.3, G, [0, 1.36, 1.3], [0.7, 0, 0]); // horn charge
      for (const sx of [1, -1]) {
        k.sphere(0.04, '#8ae4ff', [sx * 0.22, 1.12, 1.15], undefined, true);
        k.cone(0.08, 0.16, HIDE_D, [sx * 0.22, 1.35, 0.75], [0, 0, sx * -0.3], 6); // ears
      }
    }),
    leg(k, 'legFL', [0.3, 0.8, 0.45], [0.32, 0.1, 0.5], 0.17, HIDE, HIDE_D, 0.2),
    leg(k, 'legFR', [-0.3, 0.8, 0.45], [-0.32, 0.1, 0.5], 0.17, HIDE, HIDE_D, 0.2),
    leg(k, 'legBL', [0.3, 0.8, -0.55], [0.32, 0.1, -0.55], 0.18, HIDE, HIDE_D, 0.2),
    leg(k, 'legBR', [-0.3, 0.8, -0.55], [-0.32, 0.1, -0.55], 0.18, HIDE, HIDE_D, 0.2),
  ];
}
const thunderRhino: ModelDef = {
  build: rhinoParts, height: 1.75, scale: 1.3, debris: [HIDE, PLATE, C.metal], death: 'shatter',
  anim(s, o) {
    // charging: faster legs, head down
    quadWalk(s, o, s.special ? 0.85 : 0.5, s.special ? 0.16 : 0.1);
    const a = ease.strike(s.attack, 0.45);
    o.head = { rx: (s.special ? 0.3 : 0) + a * 0.45 };
    o.body = { rx: s.special ? 0.08 : 0, py: Math.abs(sin(s.phase)) * (s.special ? 0.08 : 0.04) * s.move };
  },
};

// ------------------------------------------------------------------ Phoenix (Mythic flyer)
// A blazing firebird: glowing gold-orange body, flame-feather wings and long tail plumes.
const FLAME = '#ff7a1a', FLAME_L = '#ffd23d', FLAME_D = '#d8361a';
function phoenixParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.7, 0], () => {
      k.sphere(0.28, FLAME, [0, 0.72, 0], [0.9, 0.95, 1.3], true); // glowing body
      k.blob(0.2, FLAME_L, [0, 0.66, 0.15], [0.9, 0.9, 0.9]); // breast
      k.sphere(0.18, FLAME, [0, 1.02, 0.32], [1, 1, 1.05], true); // head
      k.cone(0.06, 0.18, C.yellow, [0, 0.98, 0.52], [PI / 2, 0, 0], 8); // beak
      for (const sx of [1, -1]) k.sphere(0.03, C.black, [sx * 0.08, 1.06, 0.45]);
      // crest of flame feathers
      for (let i = 0; i < 4; i++) k.cone(0.04, 0.26 - i * 0.03, i % 2 ? FLAME_L : FLAME_D, [0, 1.2 + i * 0.02, 0.28 - i * 0.07], [-0.5 - i * 0.2, 0, 0], 6);
      // long tail plumes
      for (const [sx, l] of [[0, 0.95], [0.1, 0.8], [-0.1, 0.8]] as Array<[number, number]>) k.tube([[sx, 0.68, -0.3], [sx * 1.6, 0.55, -0.3 - l * 0.5], [sx * 2.4, 0.5, -0.3 - l]], 0.04, FLAME_L, true);
      k.light(0.18, 0.04, 0.04, P, [0, 0.82, 0.32]); // team neck band
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.2, 0.82, 0.05], () => {
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        k.cone(0.07, 0.45 + t * 0.25, i % 2 ? FLAME_D : FLAME, [sx * (0.35 + t * 0.4), 0.86 - t * 0.05, 0.1 - t * 0.25], [PI / 2 - 0.2, 0, sx * (1.1 + t * 0.5)], 5);
      }
      k.cone(0.06, 0.5, FLAME_L, [sx * 0.75, 0.9, -0.05], [PI / 2, 0, sx * 1.3], 5);
    })),
  ];
}
const phoenix: ModelDef = {
  build: phoenixParts, height: 1.3, scale: 1.75, hover: 1.8, debris: [FLAME, FLAME_L, FLAME_D], death: 'poof',
  anim(s, o) {
    const f = sin(s.time * 7 + s.seed * 4);
    o.armL = { rz: f * 0.55 + 0.1, rx: 0 }; o.armR = { rz: -f * 0.55 - 0.1 };
    const a = ease.strike(s.attack, 0.45);
    o.body = { py: f * 0.06, rx: 0.2 * s.move - a * 0.25 };
  },
};

// the egg the Phoenix leaves when it falls: glowing cracks, wobbling before it hatches
function eggParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.1, 0], () => {
      k.blob(0.3, '#f2e2c4', [0, 0.42, 0], [0.85, 1.15, 0.85]);
      for (let i = 0; i < 4; i++) k.light(0.03, 0.18, 0.02, FLAME, [cos(i * 1.6) * 0.24, 0.45 + (i % 2) * 0.1, sin(i * 1.6) * 0.24], [0, i * 1.6, 0.4 * (i % 2 ? 1 : -1)]);
      k.cyl(0.32, 0.36, 0.08, FLAME_D, [0, 0.04, 0], undefined, 14); // a nest of embers
      k.torus(0.36, 0.03, P, [0, 0.09, 0], [PI / 2, 0, 0]); // team ring
      for (let i = 0; i < 6; i++) k.sphere(0.06, i % 2 ? FLAME : FLAME_L, [cos(i) * 0.32, 0.08, sin(i) * 0.32], undefined, true);
    }),
  ];
}
const phoenixEgg: ModelDef = {
  build: eggParts, height: 0.8, scale: 1.4, debris: ['#f2e2c4', FLAME], death: 'pop',
  anim(s, o) { o.body = { rz: sin(s.time * 9 + s.seed) * 0.12 * Math.min(1, s.age / 2), sy: 1 + sin(s.time * 4) * 0.03 }; },
};

export const UNIT_MODELS_C = { sabreTooth, ninjaFrog, boomBox, jetpackChimp, woollyMammoth, thunderRhino, phoenix, phoenixEgg };
