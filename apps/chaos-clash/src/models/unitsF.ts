// Update F unit models, built in code: Mushroom Mob, Sky Harpoon, Mirror Knight, Snowball
// Roller, Lantern Ghost, Beehive (+ its bees). Same conventions as units.ts: faces +Z,
// stands on y = 0, +x is the character's LEFT, 'panel' / 'glow' = team colours.
// Chunky shapes, a strong silhouette per card and one team-coloured feature each.
import { C, ease, type AnimFn, type Kit, type ModelDef, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
type V3 = [number, number, number];

function part(k: Kit, name: string, pivot: V3, fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

function bipedWalk(s: Parameters<AnimFn>[0], o: Parameters<AnimFn>[1], swing = 0.6, bob = 0.08, lift = 0.08) {
  const m = s.move;
  const sw = sin(s.phase), cw = cos(s.phase);
  const w = sw * swing * m;
  o.legL = { rx: w, py: Math.max(0, -cw) * lift * m };
  o.legR = { rx: -w, py: Math.max(0, cw) * lift * m };
  o.armL = { rx: -w * 0.8, rz: 0.05 };
  o.armR = { rx: w * 0.8, rz: -0.05 };
  const breathe = sin(s.time * 2.2 + s.seed * 6) * (1 - m);
  const passing = Math.abs(cw);
  o.body = { py: (passing - 0.5) * bob * m + breathe * 0.02, sy: 1 + breathe * 0.015 - (1 - passing) * 0.03 * m, rz: sw * 0.05 * m, rx: 0.08 * m };
}

// ------------------------------------------------------------------ Mushroom Mob (Common swarm)
// Six grumpy little toadstools: cream stems, big red spotted caps with a team band,
// stubby legs. They waddle fast and headbutt.
const CAP = '#e0392f', CAP_D = '#a8241e', STEM = '#f3e6c8', STEM_D = '#d4c19a';
function mushroomParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      k.blob(0.2, STEM, [0, 0.32, 0], [1, 1.15, 0.95]); // stem body
      k.blob(0.12, STEM_D, [0, 0.2, 0.08], [1.2, 0.6, 0.8]); // belly shade
      for (const sx of [1, -1]) {
        k.sphere(0.045, C.black, [sx * 0.08, 0.4, 0.18]); // angry eyes
        k.box(0.09, 0.025, 0.03, C.black, [sx * 0.08, 0.46, 0.18], [0, 0, sx * 0.4], false, 0.01); // brows
      }
    }),
    part(k, 'cap', [0, 0.5, 0], () => {
      k.shell(0.36, CAP, [0, 0.48, 0], 0, PI * 2, PI * 0.5, [1, 0.72, 1]); // dome cap
      k.cyl(0.34, 0.36, 0.05, CAP_D, [0, 0.48, 0], undefined, 16); // rim
      k.torus(0.3, 0.03, P, [0, 0.52, 0], [PI / 2, 0, 0]); // team band
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + 0.3, r = i % 2 ? 0.22 : 0.15;
        k.sphere(0.05 + (i % 3) * 0.01, '#fff6e8', [cos(a) * r, 0.68 - r * 0.35, sin(a) * r], [1, 0.45, 1]);
      }
      k.sphere(0.055, '#fff6e8', [0, 0.74, 0], [1, 0.4, 1]);
    }),
    part(k, 'legL', [0.08, 0.14, 0], () => { k.limb([0.08, 0.16, 0], [0.09, 0.03, 0.02], 0.05, STEM_D); k.blob(0.06, CAP_D, [0.09, 0.03, 0.05], [1, 0.6, 1.3]); }),
    part(k, 'legR', [-0.08, 0.14, 0], () => { k.limb([-0.08, 0.16, 0], [-0.09, 0.03, 0.02], 0.05, STEM_D); k.blob(0.06, CAP_D, [-0.09, 0.03, 0.05], [1, 0.6, 1.3]); }),
  ];
}
const mushroomMob: ModelDef = {
  gait: { legLen: 0.16, swing: 0.7 },
  build: mushroomParts, height: 0.8, scale: 1.9, debris: [CAP, STEM, '#fff6e8'], death: 'pop',
  anim(s, o) {
    bipedWalk(s, o, 0.8, 0.12, 0.08);
    delete o.armL; delete o.armR; // toadstools have no arms
    const a = ease.strike(s.attack, 0.35);
    // headbutt: the whole mushroom tips forward, the cap wobbles after
    o.body = { ...o.body, rx: (o.body?.rx ?? 0) + a * 0.5 };
    o.cap = { rx: a * 0.6 + sin(s.time * 9 + s.seed * 5) * 0.05 * s.move, py: (o.body?.py ?? 0), rz: sin(s.phase) * 0.08 * s.move };
  },
};

// ------------------------------------------------------------------ Sky Harpoon (Rare building, anti-air)
// A whaler's harpoon gun on a timber deck: swivelling mount, a long barbed harpoon,
// coiled rope and a team pennant. Only shoots flyers - and reels them in.
const WOOD = '#9a6236', WOOD_D = '#6b3f1f', ROPE = '#d8bf86', IRON = '#5b6370';
function harpoonParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0.2, 0], () => {
      k.cyl(0.78, 0.86, 0.28, WOOD, [0, 0.14, 0], undefined, 10); // timber deck
      for (let i = 0; i < 8; i++) k.box(0.05, 0.3, 0.05, WOOD_D, [cos(i * 0.785) * 0.8, 0.15, sin(i * 0.785) * 0.8], undefined, false, 0.01); // posts
      k.torus(0.72, 0.035, P, [0, 0.3, 0], [PI / 2, 0, 0]); // team rim
      k.torus(0.22, 0.07, ROPE, [0.48, 0.34, -0.3], [PI / 2, 0, 0]); // rope coil
      k.torus(0.16, 0.06, ROPE, [0.48, 0.42, -0.3], [PI / 2, 0, 0]);
      k.cyl(0.16, 0.2, 0.5, IRON, [0, 0.5, 0], undefined, 12); // swivel post
      // pennant on a pole
      k.cyl(0.025, 0.025, 1.3, WOOD_D, [-0.6, 0.9, -0.35]);
      k.flat([[0, 0], [0.45, -0.1], [0, -0.28]], 0.02, P, [-0.6, 1.5, -0.35]);
    }),
    part(k, 'gun', [0, 0.8, 0], () => {
      k.box(0.36, 0.3, 0.5, IRON, [0, 0.82, -0.05], undefined, false, 0.06); // breech
      k.cyl(0.09, 0.11, 1.3, C.metalDark, [0, 0.86, 0.55], [PI / 2, 0, 0], 12); // barrel
      k.torus(0.12, 0.03, C.metal, [0, 0.86, 1.1], undefined); // muzzle ring
      for (const sx of [1, -1]) k.box(0.05, 0.22, 0.4, WOOD, [sx * 0.2, 0.7, -0.25], [0.3, 0, 0], false, 0.02); // handles
      k.light(0.2, 0.06, 0.04, G, [0, 1.0, -0.05]); // team sight light
    }),
    part(k, 'harpoon', [0, 0.86, 1.2], () => {
      k.cyl(0.03, 0.03, 0.6, ROPE, [0, 0.86, 1.15], [PI / 2, 0, 0], 6);
      k.cone(0.08, 0.26, C.metal, [0, 0.86, 1.55], [PI / 2, 0, 0], 8); // head
      for (const sx of [1, -1]) k.cone(0.03, 0.16, C.metal, [sx * 0.06, 0.86, 1.4], [-PI / 2 + 0.3, 0, sx * 0.6], 5); // barbs
    }),
  ];
}
const skyHarpoon: ModelDef = {
  build: harpoonParts, height: 1.6, scale: 1.25, debris: [WOOD, IRON, ROPE], death: 'shatter',
  anim(s, o) {
    const a = ease.strike(s.attack, 0.5);
    // recoil then the harpoon flies (hidden while out) and is reeled back in
    o.gun = { rx: -0.35 + sin(s.time * 0.8 + s.seed * 3) * 0.04 - Math.max(0, a) * 0.12, pz: -Math.max(0, a) * 0.12 };
    const out = s.attack < 0.9 && s.attack > 0.05;
    o.harpoon = { rx: -0.35, sz: out ? 0.01 : 1, sx: out ? 0.01 : 1, sy: out ? 0.01 : 1 };
  },
};

// ------------------------------------------------------------------ Mirror Knight (Legendary)
// A tall knight in polished mirror armour (pale blue chrome with bright highlights), a
// kite shield with a mirror face, a long sword and a team-coloured plume and tabard.
const MIRROR = '#cfe9ff', MIRROR_D = '#7fa6c8', MIRROR_L = '#ffffff', GOLD = '#f0c24a';
function knightParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      k.blob(0.36, MIRROR, [0, 1.2, 0], [1.05, 1.1, 0.8]); // breastplate
      k.box(0.46, 0.5, 0.06, P, [0, 0.95, 0.24], undefined, false, 0.03); // tabard
      k.flat([[-0.08, 0], [0.08, 0], [0, -0.14]], 0.02, GOLD, [0, 1.05, 0.28]); // crest
      k.box(0.56, 0.1, 0.42, MIRROR_D, [0, 0.82, 0], undefined, false, 0.04); // belt
      for (const sx of [1, -1]) k.blob(0.18, MIRROR_L, [sx * 0.36, 1.42, 0], [1.2, 0.75, 1.1]); // pauldrons
      k.sphere(0.06, MIRROR_L, [0.1, 1.38, 0.28], undefined, true); // glint
    }),
    part(k, 'head', [0, 1.55, 0], () => {
      k.blob(0.24, MIRROR, [0, 1.72, 0], [0.95, 1.1, 1]); // great helm
      k.box(0.32, 0.04, 0.05, C.black, [0, 1.74, 0.22], undefined, false, 0.01); // visor slit
      k.box(0.04, 0.2, 0.05, MIRROR_D, [0, 1.66, 0.23], undefined, false, 0.01);
      for (let i = 0; i < 5; i++) k.cone(0.06, 0.4 - i * 0.04, P, [0, 2.0 - i * 0.02, -0.05 - i * 0.07], [-0.6 - i * 0.25, 0, 0], 6); // plume
      k.torus(0.2, 0.025, GOLD, [0, 1.62, 0], [PI / 2, 0, 0]);
    }),
    part(k, 'armL', [0.42, 1.35, 0], () => {
      // the mirror shield
      k.limb([0.42, 1.35, 0], [0.5, 1.0, 0.2], 0.08, MIRROR_D);
      k.flat([[-0.3, 0.32], [0.3, 0.32], [0.26, -0.15], [0, -0.48], [-0.26, -0.15]], 0.08, MIRROR_D, [0.55, 1.05, 0.38]);
      k.flat([[-0.24, 0.27], [0.24, 0.27], [0.2, -0.13], [0, -0.4], [-0.2, -0.13]], 0.04, MIRROR_L, [0.55, 1.05, 0.44], undefined, true);
      k.torus(0.1, 0.025, P, [0.55, 1.1, 0.47]);
    }),
    part(k, 'armR', [-0.42, 1.35, 0], () => {
      k.limb([-0.42, 1.35, 0], [-0.5, 1.0, 0.18], 0.08, MIRROR_D);
      k.sphere(0.1, MIRROR, [-0.5, 0.98, 0.2]); // gauntlet
      k.box(0.3, 0.05, 0.06, GOLD, [-0.5, 0.98, 0.28], undefined, false, 0.01); // crossguard
      k.box(0.07, 0.05, 1.0, MIRROR_L, [-0.5, 0.98, 0.8], undefined, false, 0.01); // blade
    }),
    part(k, 'legL', [0.15, 0.8, 0], () => { k.limb([0.15, 0.8, 0], [0.17, 0.1, 0.02], 0.11, MIRROR_D); k.blob(0.12, MIRROR, [0.17, 0.07, 0.07], [1, 0.6, 1.4]); }),
    part(k, 'legR', [-0.15, 0.8, 0], () => { k.limb([-0.15, 0.8, 0], [-0.17, 0.1, 0.02], 0.11, MIRROR_D); k.blob(0.12, MIRROR, [-0.17, 0.07, 0.07], [1, 0.6, 1.4]); }),
  ];
}
const mirrorKnight: ModelDef = {
  gait: { legLen: 0.8, swing: 0.45 },
  build: knightParts, height: 2.3, scale: 1.45, debris: [MIRROR, MIRROR_L, MIRROR_D], death: 'shatter',
  anim(s, o) {
    bipedWalk(s, o, 0.45, 0.06, 0.08);
    const a = ease.strike(s.attack, 0.5);
    // overhead sword chop with a big wind-up; shield stays up, catching the light
    o.armR = { rx: -1.3 * Math.max(0, -a) / 0.35 + a * 1.4 - 0.2, rz: -0.1 };
    o.armL = { rx: -0.25 + sin(s.time * 1.5 + s.seed) * 0.03, ry: 0.15 };
    o.head = { rx: a * 0.1, ry: sin(s.time * 0.7 + s.seed * 4) * 0.12 * (1 - s.move) };
  },
};

// ------------------------------------------------------------------ Snowball Roller (Epic)
// A little snow goblin in a team-coloured scarf and bobble hat running on top of a huge
// snowball, which grows as it rolls (the sim scales the whole unit).
const SNOW = '#f4f8ff', SNOW_D = '#c6d6ee', GOB = '#7fc4d9', GOB_D = '#4f93ad';
function snowballParts(k: Kit): PartSpec[] {
  return [
    part(k, 'ball', [0, 0.62, 0], () => {
      k.sphere(0.62, SNOW, [0, 0.62, 0]);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, b = i * 1.7;
        k.blob(0.1 + (i % 3) * 0.04, i % 2 ? SNOW_D : '#ffffff', [cos(a) * sin(b) * 0.6, 0.62 + cos(b) * 0.6, sin(a) * sin(b) * 0.6], [1, 0.6, 1]); // lumps
      }
      k.cone(0.05, 0.25, C.brown, [0.3, 0.9, 0.45], [1.1, 0, 0.4], 5); // a stick caught in it
      k.box(0.08, 0.08, 0.05, C.rust, [-0.35, 0.4, 0.45], [0.4, 0.3, 0], false, 0.02); // a stray can
    }),
    part(k, 'rider', [0, 1.3, -0.05], () => {
      k.blob(0.16, GOB, [0, 1.42, -0.05], [1, 1.1, 0.9]); // body
      k.torus(0.13, 0.05, P, [0, 1.55, -0.05], [PI / 2, 0, 0]); // scarf
      k.tube([[0.1, 1.55, -0.15], [0.2, 1.5, -0.35], [0.25, 1.45, -0.5]], 0.04, P); // scarf tail
      k.blob(0.15, GOB, [0, 1.72, 0], [1.1, 1, 1]); // head
      for (const sx of [1, -1]) {
        k.cone(0.05, 0.18, GOB_D, [sx * 0.17, 1.76, 0], [0, 0, sx * -1.2], 5); // pointy ears
        k.sphere(0.035, C.black, [sx * 0.06, 1.74, 0.14]);
      }
      k.cone(0.13, 0.2, P, [0, 1.88, -0.02], undefined, 10); // bobble hat
      k.sphere(0.05, SNOW, [0, 2.0, -0.03]);
      for (const sx of [1, -1]) {
        k.limb([sx * 0.12, 1.45, 0], [sx * 0.2, 1.3, 0.18], 0.04, GOB_D); // arms pushing forward
        k.limb([sx * 0.07, 1.3, -0.05], [sx * 0.1, 1.18, 0.05], 0.045, GOB_D); // legs
      }
    }),
  ];
}
const snowballRoller: ModelDef = {
  build: snowballParts, height: 2.0, scale: 1.2, debris: [SNOW, SNOW_D, GOB], death: 'poof',
  anim(s, o) {
    // the ball rolls with distance travelled; the rider scrambles on top
    o.ball = { rx: s.phase * 0.5 };
    const a = ease.strike(s.attack, 0.4);
    o.rider = { py: Math.abs(sin(s.phase * 2)) * 0.06 * s.move + Math.max(0, a) * 0.1, rx: -0.15 * s.move + a * 0.2, rz: sin(s.phase * 2) * 0.08 * s.move };
  },
};

// ------------------------------------------------------------------ Lantern Ghost (Rare flyer)
// A friendly-spooky sheet ghost with a wavy hem, big hollow eyes and a swinging lantern
// that glows in the team colour. Fades from view while hidden.
const SHEET = '#eef0ff', SHEET_D = '#b9bfe6', LAMP = '#3a2c22';
function ghostParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.blob(0.34, SHEET, [0, 0.86, 0], [1, 1.1, 1]); // head
      k.cyl(0.32, 0.42, 0.55, SHEET, [0, 0.5, 0], undefined, 14); // sheet
      for (let i = 0; i < 7; i++) k.blob(0.1, i % 2 ? SHEET_D : SHEET, [cos(i * 0.9) * 0.38, 0.22, sin(i * 0.9) * 0.38], [1, 1.2, 1]); // wavy hem
      for (const sx of [1, -1]) k.blob(0.07, C.black, [sx * 0.12, 0.92, 0.28], [0.8, 1.3, 0.5]); // hollow eyes
      k.blob(0.05, C.black, [0, 0.76, 0.31], [1.2, 0.8, 0.5]); // "ooo" mouth
      k.blob(0.04, '#ff9ab3', [0.2, 0.82, 0.26], [1.2, 0.6, 0.5]);
      k.blob(0.04, '#ff9ab3', [-0.2, 0.82, 0.26], [1.2, 0.6, 0.5]);
    }),
    part(k, 'armL', [0.32, 0.65, 0.05], () => { k.blob(0.1, SHEET, [0.42, 0.6, 0.14], [0.8, 1.4, 0.8]); }),
    part(k, 'armR', [-0.32, 0.65, 0.05], () => {
      k.blob(0.1, SHEET, [-0.42, 0.6, 0.14], [0.8, 1.4, 0.8]);
      k.cyl(0.015, 0.015, 0.18, LAMP, [-0.45, 0.44, 0.2]); // handle
      k.box(0.16, 0.04, 0.16, LAMP, [-0.45, 0.34, 0.2], undefined, false, 0.02); // lantern top
      k.box(0.13, 0.18, 0.13, G, [-0.45, 0.22, 0.2], undefined, true, 0.02); // glowing glass
      k.box(0.16, 0.04, 0.16, LAMP, [-0.45, 0.1, 0.2], undefined, false, 0.02);
    }),
  ];
}
const lanternGhost: ModelDef = {
  build: ghostParts, height: 1.2, scale: 1.6, hover: 1.2, debris: [SHEET, SHEET_D], death: 'poof',
  anim(s, o) {
    const f = sin(s.time * 2.6 + s.seed * 5);
    const a = ease.strike(s.attack, 0.45);
    o.body = { py: f * 0.08, rx: 0.15 * s.move - a * 0.2, sx: 1 - Math.max(0, a) * 0.08, sy: 1 + Math.max(0, a) * 0.12 };
    o.armL = { rz: 0.3 + f * 0.15, py: f * 0.08 };
    o.armR = { rz: -0.2 - f * 0.1, rx: -a * 0.9, py: f * 0.08 };
  },
};

// ------------------------------------------------------------------ Beehive (Epic building)
// A plump straw skep on a wooden stand: ringed bands, a dark doorway, honey dripping, a
// team-coloured roof cap. Pulses as bees pour out.
const STRAW = '#e2a93a', STRAW_D = '#b47a1e', HONEY = '#ffb51f';
function hiveParts(k: Kit): PartSpec[] {
  return [
    part(k, 'base', [0, 0.2, 0], () => {
      k.box(1.2, 0.12, 1.0, WOOD, [0, 0.42, 0], undefined, false, 0.04); // tabletop
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(0.1, 0.42, 0.1, WOOD_D, [sx * 0.5, 0.21, sz * 0.4], undefined, false, 0.02);
      k.torus(0.62, 0.03, P, [0, 0.49, 0], [PI / 2, 0, 0]);
      for (let i = 0; i < 4; i++) k.sphere(0.07, i % 2 ? '#ff6fa8' : '#ffffff', [cos(i * 1.6) * 0.62, 0.52, sin(i * 1.6) * 0.5]); // flowers
    }),
    part(k, 'hive', [0, 0.5, 0], () => {
      for (let i = 0; i < 5; i++) {
        const t = i / 4, r = 0.58 - t * t * 0.42;
        k.torus(r, 0.09, i % 2 ? STRAW_D : STRAW, [0, 0.6 + i * 0.19, 0], [PI / 2, 0, 0]); // straw coils
        k.cyl(r, r, 0.19, STRAW, [0, 0.6 + i * 0.19, 0], undefined, 14);
      }
      k.cone(0.2, 0.16, P, [0, 1.52, 0], undefined, 10); // team cap
      k.blob(0.13, '#3a2210', [0, 0.72, 0.52], [1.2, 0.8, 0.4]); // doorway
      k.drip(0.06, 0.2, HONEY, [0.25, 0.9, 0.45]);
      k.drip(0.05, 0.16, HONEY, [-0.32, 1.05, 0.36]);
      k.light(0.16, 0.05, 0.04, G, [0, 0.9, 0.54]);
    }),
  ];
}
const beehive: ModelDef = {
  build: hiveParts, height: 1.7, scale: 1.15, debris: [STRAW, STRAW_D, HONEY], death: 'shatter',
  anim(s, o) {
    const hum = sin(s.time * 14 + s.seed * 3) * 0.012;
    const a = ease.strike(s.attack, 0.6);
    o.hive = { sx: 1 + hum + Math.max(0, a) * 0.08, sz: 1 + hum + Math.max(0, a) * 0.08, sy: 1 - Math.max(0, a) * 0.05 };
  },
};

// a bee from the hive: fat striped body, clear wings, stinger
function beeParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.4, 0], () => {
      k.blob(0.16, '#ffd23d', [0, 0.4, -0.02], [1, 0.95, 1.35]);
      for (let i = 0; i < 2; i++) k.torus(0.145 - i * 0.02, 0.035, C.black, [0, 0.4, -0.06 - i * 0.12], undefined); // stripes
      k.blob(0.1, C.black, [0, 0.43, 0.18]); // head
      for (const sx of [1, -1]) k.sphere(0.03, '#ffffff', [sx * 0.05, 0.47, 0.25]);
      k.cone(0.03, 0.12, C.black, [0, 0.38, -0.3], [-PI / 2, 0, 0], 5); // stinger
      k.torus(0.05, 0.015, P, [0, 0.52, 0.18], [PI / 2, 0, 0]); // team halo dot
    }),
    part(k, 'armL', [0.06, 0.52, 0], () => { k.blob(0.12, '#d8f4ff', [0.16, 0.6, -0.02], [1.2, 0.15, 0.7]); }),
    part(k, 'armR', [-0.06, 0.52, 0], () => { k.blob(0.12, '#d8f4ff', [-0.16, 0.6, -0.02], [1.2, 0.15, 0.7]); }),
  ];
}
const bee: ModelDef = {
  build: beeParts, height: 0.6, scale: 1.9, hover: 1.1, debris: ['#ffd23d', C.black], death: 'pop',
  anim(s, o) {
    const f = sin(s.time * 40 + s.seed * 9);
    o.armL = { rz: 0.2 + f * 0.6 }; o.armR = { rz: -0.2 - f * 0.6 };
    const a = ease.strike(s.attack, 0.3);
    // leans into its flight when moving
    o.body = { py: sin(s.time * 5 + s.seed * 4) * 0.05, rx: a * 0.6 + s.move * 0.25 };
  },
};

export const UNIT_MODELS_F = { mushroomMob, skyHarpoon, mirrorKnight, snowballRoller, lanternGhost, beehive, bee };
