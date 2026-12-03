// Ultra graphics update: rebuilt models, group 4 (see README.md in this folder): the animals
// and beasts. Sabre-tooth, Ninja Frog, Jetpack Chimp, Woolly Mammoth, Thunder Rhino, Mecha Shark.
// Every beast wears team gear (blankets, howdah, barding, bandanas, banners, war paint) so blue
// and red read apart from behind. Quadrupeds have two-part legs (upper + shin) with a real gait:
// diagonal trot, four-beat walk or gallop, with the shin folding back while the foot swings.
import type { Kit, ModelDef, PartPose, PartSpec } from '../kit';
import { cos, G, part, PI, punchBody, sin, strike, T, TD, TL, U, type Poses, type V3 } from './common';

// ------------------------------------------------------------------ shared helpers
/** rotate a vector by a part pose (same Euler order as the renderer: YXZ) */
function rotV(v: V3, p: PartPose): V3 {
  let [x, y, z] = v;
  let c = cos(p.rz ?? 0), s = sin(p.rz ?? 0);
  [x, y] = [x * c - y * s, x * s + y * c];
  c = cos(p.rx ?? 0); s = sin(p.rx ?? 0);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = cos(p.ry ?? 0); s = sin(p.ry ?? 0);
  [x, z] = [x * c + z * s, -x * s + z * c];
  return [x, y, z];
}
/** make part `child` ride on part `parent` (its own pose is applied on top) */
function follow(o: Poses, child: string, cp: V3, parent: string, pp: V3) {
  const P = o[parent] ?? {};
  const Cp = o[child] ?? (o[child] = {});
  const d = rotV([cp[0] - pp[0], cp[1] - pp[1], cp[2] - pp[2]], P);
  Cp.px = (Cp.px ?? 0) + (P.px ?? 0) + pp[0] + d[0] - cp[0];
  Cp.py = (Cp.py ?? 0) + (P.py ?? 0) + pp[1] + d[1] - cp[1];
  Cp.pz = (Cp.pz ?? 0) + (P.pz ?? 0) + pp[2] + d[2] - cp[2];
  Cp.rx = (Cp.rx ?? 0) + (P.rx ?? 0);
  Cp.ry = (Cp.ry ?? 0) + (P.ry ?? 0);
  Cp.rz = (Cp.rz ?? 0) + (P.rz ?? 0);
}

/** sculpt segment count by tier (explicit counts are for the high tier) */
const S = (k: Kit, n: number) => (k.detail === 'high' ? n : Math.max(6, Math.round(n * 0.55)));
/** fewer repeats on the low tier */
const N = (k: Kit, n: number) => (k.detail === 'high' ? n : Math.ceil(n / 2));
/** small cheap ball (few segments): dots, joints, studs */
function dot(k: Kit, r: number, color: string, at: V3, scale?: V3) {
  return k.sculpt(r, color, at, { scale, seg: S(k, 7) });
}
/** a box that is bevelled on the high tier and plain (12 triangles) on the low tier */
function pbox(k: Kit, w: number, h: number, d: number, color: string, at: V3, rot?: V3, r = -1) {
  return k.box(w, h, d, color, at, rot, false, k.detail === 'high' ? r : 0);
}
/** a tapering horn / tusk / tail through points (radius r0 at the start to r1 at the end) */
function taper(k: Kit, pts: V3[], r0: number, r1: number, color: string, tipCone = true) {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = r0 + (r1 - r0) * (i / n), rb = r0 + (r1 - r0) * ((i + 1) / n);
    if (i === n - 1 && tipCone) {
      const a = pts[i], b = pts[i + 1];
      k.limb(a, b, ra, color, Math.max(0.004, rb * 0.25));
    } else k.limb(pts[i], pts[i + 1], ra, color, rb);
    if (i > 0) dot(k, ra, color, pts[i]);
  }
}

type LegName = 'FL' | 'FR' | 'BL' | 'BR';
interface LegRig { hip: V3; knee: V3; foot: V3 }
/** a quadruped leg in two parts: 'leg<X>' (hip to knee, pivot at the hip) and 'shin<X>'
 *  (knee to paw, pivot at the knee). The builders draw each half. */
function quadLeg(k: Kit, n: LegName, rig: LegRig, upper: (r: LegRig) => void, lower: (r: LegRig) => void): PartSpec[] {
  return [part(k, 'leg' + n, rig.hip, () => upper(rig)), part(k, 'shin' + n, rig.knee, () => lower(rig))];
}
/** four-legged gait. offs: phase offset per leg (trot: diagonal pairs; walk: four beats).
 *  The shin follows the upper leg's rotation and folds back (bend) while the foot swings
 *  forward (lifted), so stance feet stay planted and swinging feet tuck up. */
function quadGait(s: { phase: number; move: number }, o: Poses, rigs: Record<LegName, LegRig>, offs: Record<LegName, number>, swing: number, lift: number, bend: number) {
  const m = s.move;
  for (const n of ['FL', 'FR', 'BL', 'BR'] as LegName[]) {
    const ph = s.phase + offs[n];
    const th = sin(ph) * swing * m;
    const up = Math.max(0, -cos(ph)) * m;
    const r = rigs[n];
    o['leg' + n] = { rx: th + up * bend * -0.25, py: up * lift };
    o['shin' + n] = { rx: up * bend };
    follow(o, 'shin' + n, r.knee, 'leg' + n, r.hip);
  }
}
const TROT: Record<LegName, number> = { FL: 0, BR: 0, FR: PI, BL: PI };
const WALK4: Record<LegName, number> = { BL: 0, FL: PI / 2, BR: PI, FR: PI * 1.5 };
const GALLOP: Record<LegName, number> = { BL: 0, BR: 0.5, FL: PI - 0.3, FR: PI + 0.2 };

/** claws: n little pointed cones fanning out of the front of a paw */
function claws(k: Kit, at: V3, n: number, w: number, len: number, color: string, down = 0.6) {
  k.detailOnly(() => {
    for (let i = 0; i < n; i++) {
      const x = at[0] + (n === 1 ? 0 : (i / (n - 1) - 0.5) * w);
      k.cone(len * 0.32, len, color, [x, at[1], at[2]], [PI / 2 + down, 0, 0], 6);
    }
  });
}

// ------------------------------------------------------------------ Sabre-tooth (Rare)
// A powerful ice-age cat: huge front shoulders and paws, a big head with yellow eyes, a mean
// brow and two enormous sabre fangs. Team blanket over the back with gold trim, a spiked team
// collar, team shoulder guards and team war paint on the head and haunches.
const FUR = '#e8a44c', FUR_D = '#b96a26', FUR_L = '#fde6be', STRIPE = '#5a2c14', BONE = '#fff4d8', NOSE = '#4a2228', PINK = '#ff9e9a';
const SABRE_RIG: Record<LegName, LegRig> = {
  FL: { hip: [0.27, 0.86, 0.36], knee: [0.29, 0.42, 0.4], foot: [0.3, 0, 0.44] },
  FR: { hip: [-0.27, 0.86, 0.36], knee: [-0.29, 0.42, 0.4], foot: [-0.3, 0, 0.44] },
  BL: { hip: [0.24, 0.84, -0.56], knee: [0.26, 0.4, -0.7], foot: [0.26, 0, -0.58] },
  BR: { hip: [-0.24, 0.84, -0.56], knee: [-0.26, 0.4, -0.7], foot: [-0.26, 0, -0.58] },
};
function sabreLeg(k: Kit, n: LegName): PartSpec[] {
  const front = n[0] === 'F';
  const sx = n[1] === 'L' ? 1 : -1;
  return quadLeg(k, n, SABRE_RIG[n], (r) => {
    // muscular upper leg (forearm / thigh)
    if (front) {
      k.sculpt(0.2, FUR, [r.hip[0], (r.hip[1] + r.knee[1]) / 2 + 0.06, (r.hip[2] + r.knee[2]) / 2], { scale: [0.85, 1.45, 0.95], taper: 0.75 });
      k.tufts([r.knee[0], r.knee[1] + 0.1, r.knee[2] - 0.12], N(k, 3), 0.05, 0.14, FUR_L, [0, -0.4, -1], 0.5, 5);
      k.detailOnly(() => k.box(0.05, 0.2, 0.05, STRIPE, [r.hip[0] + sx * 0.15, r.hip[1] - 0.12, r.hip[2] - 0.02], [0, 0, sx * 0.2], false, 0));
    } else {
      k.sculpt(0.24, FUR, [r.hip[0], r.hip[1] - 0.12, r.hip[2] - 0.04], { scale: [0.8, 1.25, 1.05], taper: 0.7 });
      k.limb([r.hip[0], r.hip[1] - 0.25, r.hip[2] - 0.08], r.knee, 0.11, FUR, 0.08);
    }
  }, (r) => {
    dot(k, front ? 0.12 : 0.1, front ? FUR : FUR_D, r.knee);
    k.limb(r.knee, [r.foot[0], 0.14, r.foot[2] - 0.02], front ? 0.11 : 0.085, front ? FUR : FUR_D, front ? 0.12 : 0.09);
    if (front) k.tufts([r.knee[0], r.knee[1] + 0.02, r.knee[2] - 0.1], 3, 0.04, 0.12, FUR_L, [0, -0.3, -1], 0.4, 3);
    // big paw: pad + three toes + claws
    k.sculpt(front ? 0.16 : 0.13, FUR_L, [r.foot[0], 0.09, r.foot[2] + 0.04], { scale: [1.05, 0.62, 1.25], flat: 0.2 });
    k.detailOnly(() => { for (const dx of [-1, 0, 1]) dot(k, 0.06, FUR_L, [r.foot[0] + dx * 0.075, 0.07, r.foot[2] + (front ? 0.2 : 0.16) - Math.abs(dx) * 0.02], [1, 0.85, 1.1]); });
    claws(k, [r.foot[0], 0.07, r.foot[2] + (front ? 0.27 : 0.22)], 3, 0.15, front ? 0.09 : 0.06, BONE);
  });
}
function sabreParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.82, 0], () => {
      // heroic chest and shoulders, lean waist, round haunches
      k.sculpt(0.44, FUR, [0, 0.96, 0.3], { scale: [1.02, 0.98, 1.0], taper: 0.85, bulge: 0.12 });
      k.sculpt(0.36, FUR, [0, 0.9, -0.18], { scale: [0.86, 0.85, 1.45], seg: S(k, 12) });
      k.sculpt(0.33, FUR, [0, 0.9, -0.55], { scale: [1.05, 0.98, 0.95], seg: S(k, 12) });
      k.sculpt(0.3, FUR_L, [0, 0.7, 0.08], { scale: [0.8, 0.5, 1.6], seg: S(k, 10) }); // pale belly
      k.sculpt(0.22, FUR_L, [0, 0.86, 0.6], { scale: [1.2, 1.15, 0.7], seg: S(k, 10) });
      k.detailOnly(() => {
        k.tufts([0, 0.74, 0.66], 5, 0.06, 0.2, FUR_L, [0, -0.7, 0.6], 0.55, 2); // chest ruff
        // dark tiger stripes on the flanks
        for (const sx of [1, -1]) for (let i = 0; i < 3; i++) k.sculpt(0.13 - i * 0.015, STRIPE, [sx * 0.29, 1.0 - i * 0.01, -0.1 - i * 0.18], { scale: [0.35, 1.3, 0.28], rot: [0.25, 0, sx * 0.35], seg: S(k, 7) });
      });
      // team war paint on the haunches (seen from behind): two chevrons
      for (const sx of [1, -1]) {
        pbox(k, 0.06, 0.34, 0.14, T, [sx * 0.31, 0.92, -0.74], [0.15, sx * -0.6, sx * 0.3], 0.025);
        pbox(k, 0.05, 0.22, 0.1, TL, [sx * 0.21, 0.84, -0.86], [0.15, sx * -0.9, sx * 0.3], 0.02);
      }
      // team blanket draped over the back: dark trim under it, gold tassels and a gold boss
      k.shell(0.4, TD, [0, 0.92, -0.2], 0, PI * 2, PI * 0.43, [1.0, 1.0, 1.55]);
      k.shell(0.405, T, [0, 0.94, -0.2], 0, PI * 2, PI * 0.37, [1.02, 1.0, 1.57]);
      k.plate(0.3, 0.06, 0.4, TL, [0, 1.34, -0.2], [0, 0, 0], U.gold);
      dot(k, 0.08, U.gold, [0, 1.38, -0.2], [1, 0.45, 1]);
      for (const sx of [1, -1]) for (const z of [-0.6, 0.18]) dot(k, 0.045, U.gold, [sx * 0.34, 1.0, z], [1, 1.4, 1]);
      // shoulder guards (team plates)
      for (const sx of [1, -1]) {
        k.sculpt(0.22, T, [sx * 0.37, 1.1, 0.36], { scale: [0.42, 0.85, 1.15], rot: [0, 0, sx * -0.55], seg: S(k, 12) });
        k.detailOnly(() => k.bolts([sx * 0.46, 1.16, 0.22], [sx * 0.46, 1.16, 0.5], 3, U.gold, 0.028));
      }
      // spiked team collar
      k.torus(0.27, 0.065, TD, [0, 1.12, 0.6], [1.15, 0, 0]);
      for (const sx of [1, -1]) k.cone(0.05, 0.12, U.steelL, [sx * 0.24, 1.28, 0.52], [-0.4, 0, sx * -0.7], 6);
      dot(k, 0.07, U.gold, [0, 0.93, 0.84], [1, 1, 0.5]); // collar tag
    }),
    part(k, 'head', [0, 1.05, 0.62], () => {
      // big wide head (wide cheeks), darker crown, cheek fluff
      k.sculpt(0.33, FUR, [0, 1.14, 0.86], { scale: [1.22, 0.95, 1.0], taper: 1.15 });
      k.sculpt(0.27, FUR_D, [0, 1.29, 0.74], { scale: [1.15, 0.7, 0.95], flat: 0.2, seg: S(k, 12) });
      for (const sx of [1, -1]) {
        k.tufts([sx * 0.34, 1.02, 0.84], 4, 0.055, 0.18, FUR_L, [sx, -0.5, 0.1], 0.5, 4 + sx);
        k.sculpt(0.11, FUR_D, [sx * 0.23, 1.43, 0.77], { scale: [1, 1.15, 0.5], rot: [0, 0, sx * -0.35] }); // ears
        k.sculpt(0.065, PINK, [sx * 0.23, 1.42, 0.8], { scale: [1, 1.15, 0.4], rot: [0, 0, sx * -0.35] });
        k.box(0.04, 0.14, 0.04, STRIPE, [sx * 0.37, 1.16, 0.82], [0, 0, sx * 0.4], false, 0);
      }
      // muzzle lobes, nose, whisker dots
      for (const sx of [1, -1]) k.sculpt(0.11, FUR_L, [sx * 0.085, 1.03, 1.12], { scale: [1, 0.85, 0.9] });
      k.sculpt(0.065, NOSE, [0, 1.1, 1.21], { scale: [1.3, 0.75, 0.8], taper: 0.6 });
      k.detailOnly(() => { for (const sx of [1, -1]) for (const [dx, dy] of [[0.07, 0.02], [0.11, -0.01], [0.09, -0.04]]) k.cone(0.014, 0.02, STRIPE, [sx * dx, 1.04 + dy, 1.2], [PI / 2, 0, 0], 4); });
      // fierce yellow eyes with a heavy brow
      k.eyes([0, 1.21, 1.13], 0.14, 0.1, { iris: '#ffbe1a', angry: -0.85, brow: STRIPE, browW: 0.18 });
      // team war paint on the forehead (seen from above and behind)
      pbox(k, 0.08, 0.04, 0.4, T, [0, 1.43, 0.84], [-0.18, 0, 0], 0.02);
      for (const sx of [1, -1]) pbox(k, 0.06, 0.04, 0.26, T, [sx * 0.14, 1.4, 0.8], [-0.1, sx * 0.3, sx * -0.35], 0.02);
      // the sabre fangs: long curved ivory blades from pink gums
      for (const sx of [1, -1]) {
        dot(k, 0.055, '#d65c64', [sx * 0.08, 0.97, 1.14], [1, 0.6, 1]);
        taper(k, [[sx * 0.08, 0.97, 1.15], [sx * 0.086, 0.8, 1.18], [sx * 0.072, 0.63, 1.14], [sx * 0.05, 0.52, 1.07]], 0.052, 0.012, BONE);
      }
    }),
    part(k, 'jaw', [0, 1.0, 0.98], () => {
      k.sculpt(0.12, '#7a2430', [0, 0.97, 1.07], { scale: [1.0, 0.45, 0.8], seg: S(k, 8) }); // mouth
      k.sculpt(0.12, FUR_L, [0, 0.92, 1.05], { scale: [1.05, 0.55, 0.95] }); // chin
      k.detailOnly(() => { for (const sx of [1, -1]) k.cone(0.018, 0.05, BONE, [sx * 0.05, 0.98, 1.12], undefined, 5); });
    }),
    part(k, 'tail', [0, 1.0, -0.8], () => {
      taper(k, [[0, 1.0, -0.8], [0, 1.08, -0.98], [0, 1.24, -1.08], [0, 1.4, -1.06]], 0.075, 0.06, FUR, false);
      k.torus(0.075, 0.03, T, [0, 1.08, -0.98], [0.6, 0, 0]);
      k.detailOnly(() => { for (const y of [1.18, 1.32]) k.cyl(0.072, 0.072, 0.04, STRIPE, [0, y, -1.06], [-0.25, 0, 0], 8); });
      k.sculpt(0.1, STRIPE, [0, 1.46, -1.04], { scale: [0.9, 1.3, 0.9] });
      k.tufts([0, 1.52, -1.04], 3, 0.045, 0.12, STRIPE, [0, 1, -0.2], 0.5, 6);
    }),
    ...sabreLeg(k, 'FL'), ...sabreLeg(k, 'FR'), ...sabreLeg(k, 'BL'), ...sabreLeg(k, 'BR'),
  ];
}
const sabreTooth: ModelDef = {
  gait: { legLen: 0.85, swing: 0.5 }, build: sabreParts, height: 1.75, scale: 1.4, debris: [FUR, FUR_D, BONE], death: 'poof',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    const breathe = sin(s.time * 2.2 + s.seed * 6);
    const a = strike(s, 0.4);
    if (s.special) {
      // the pounce: stretched out in the air, front paws reaching, back legs kicked out
      o.body = { py: 0.5, rx: -0.22, sz: 1.08 };
      o.legFL = { rx: -1.1 }; o.legFR = { rx: -1.0 }; o.legBL = { rx: 1.0 }; o.legBR = { rx: 0.95 };
      for (const n of ['FL', 'FR', 'BL', 'BR'] as LegName[]) { o['shin' + n] = { rx: n[0] === 'F' ? -0.3 : 0.5 }; follow(o, 'shin' + n, SABRE_RIG[n].knee, 'leg' + n, SABRE_RIG[n].hip); }
      o.legFL.py = o.legFR.py = o.legBL.py = o.legBR.py = 0.5;
      for (const n of ['FL', 'FR', 'BL', 'BR'] as LegName[]) o['shin' + n].py = (o['shin' + n].py ?? 0) + 0.5;
      o.head = { rx: -0.2 };
      o.jaw = { rx: 0.5 };
    } else {
      quadGait(s, o, SABRE_RIG, TROT, 0.5, 0.14, 0.9);
      o.body = {
        py: (Math.abs(cos(s.phase)) - 0.6) * 0.07 * m + breathe * 0.015 * idle,
        rz: sin(s.phase) * 0.03 * m, rx: sin(s.phase * 2) * 0.02 * m - a * 0.06, sy: 1 + breathe * 0.015 * idle,
      };
      // the bite: rear back, then lunge forward with the jaw wide open
      o.head = { rx: a * 0.22 - 0.05 * m + sin(s.phase * 2) * 0.04 * m, ry: sin(s.time * 0.6 + s.seed * 9) * 0.2 * idle, pz: Math.max(0, a) * 0.2, py: Math.max(0, a) * -0.04 };
      o.jaw = { rx: Math.max(0, a) * 0.8 + Math.max(0, -a) * 1.6 };
      if (a < 0) o.head.rx = (o.head.rx ?? 0) + a * 0.4;
    }
    follow(o, 'head', [0, 1.05, 0.62], 'body', [0, 0.82, 0]);
    follow(o, 'jaw', [0, 1.0, 0.98], 'head', [0, 1.05, 0.62]);
    o.tail = { ry: sin(s.time * 2.6 + s.seed * 4) * 0.35, rx: -0.1 + sin(s.time * 1.3) * 0.08 - m * 0.2 };
    follow(o, 'tail', [0, 1.0, -0.8], 'body', [0, 0.82, 0]);
  },
};

// ------------------------------------------------------------------ Ninja Frog (Rare)
// A squat, cocky frog ninja: team hood and gi vest, a dark mask band across the big eyes with
// long tails flying behind, a katana with a team-wrapped grip on its back, huge webbed feet.
// Hops forward; its long pink tongue lashes out (the tongue stretches, the sticky tip flies).
const FROG = '#5cc83c', FROG_D = '#2f8f2c', FROG_L = '#d6f59e', NINJA = '#22202e', TONGUE = '#ff6f9a';
const FROG_TONGUE: V3 = [0, 0.7, 0.34], TONGUE_LEN = 0.22;
function frogParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.4, 0], () => {
      // pear-shaped body, pale belly, dark spots
      k.sculpt(0.4, FROG, [0, 0.44, 0.02], { scale: [1.1, 0.85, 1.0], taper: 1.25, bulge: 0.1 });
      k.sculpt(0.3, FROG_L, [0, 0.4, 0.16], { scale: [1.05, 0.9, 0.85], taper: 1.2, seg: S(k, 12) });
      // team gi vest over the back and sides, dark lapels crossing on the chest
      k.sculpt(0.41, T, [0, 0.48, -0.09], { scale: [1.12, 0.84, 0.94], taper: 1.2, seg: S(k, 14) });
      for (const sx of [1, -1]) pbox(k, 0.07, 0.4, 0.05, TD, [sx * 0.12, 0.5, 0.36], [-0.25, 0, sx * 0.5], 0.02);
      // sash with a knot and two tails
      k.torus(0.42, 0.055, NINJA, [0, 0.3, 0.02], [PI / 2, 0, 0]);
      dot(k, 0.07, NINJA, [0.18, 0.3, 0.4], [1.2, 1, 0.7]);
      for (const dx of [0.14, 0.22]) pbox(k, 0.06, 0.18, 0.03, NINJA, [dx, 0.2, 0.42], [0.1, 0, (dx - 0.18) * 3], 0.01);
      // a shuriken tucked in the sash
      k.detailOnly(() => { for (let i = 0; i < 4; i++) k.cone(0.03, 0.12, U.steelL, [-0.22 + cos(i * PI / 2) * 0.05, 0.3 + sin(i * PI / 2) * 0.05, 0.4], [0, 0, i * PI / 2 - PI / 2], 4); dot(k, 0.025, U.steelD, [-0.22, 0.3, 0.42]); });
      // the katana across the back: dark scabbard, gold guard, team-wrapped grip, pommel
      k.limb([-0.3, 0.2, -0.4], [0.22, 0.88, -0.4], 0.05, NINJA);
      k.cyl(0.08, 0.08, 0.025, U.gold, [0.25, 0.92, -0.4], [0, 0, -0.66], 10);
      k.limb([0.27, 0.94, -0.4], [0.4, 1.11, -0.4], 0.04, TL);
      k.detailOnly(() => { for (let i = 0; i < 3; i++) pbox(k, 0.09, 0.02, 0.09, NINJA, [0.3 + i * 0.04, 0.99 + i * 0.05, -0.4], [0, 0, -0.66], 0.005); });
      dot(k, 0.045, U.gold, [0.41, 1.13, -0.4]);
      // dark spots on the back of the hips
      k.detailOnly(() => { for (const [x, y, z] of [[0.3, 0.25, -0.2], [-0.32, 0.3, -0.12], [0.15, 0.18, -0.34]] as V3[]) dot(k, 0.05, FROG_D, [x, y, z], [1, 1, 0.4]); });
    }),
    part(k, 'head', [0, 0.7, 0.1], () => {
      // wide flat frog head with two big eye domes on top
      k.sculpt(0.36, FROG, [0, 0.84, 0.1], { scale: [1.25, 0.72, 1.0], taper: 1.1, bulge: 0.1 });
      for (const sx of [1, -1]) k.sculpt(0.16, FROG, [sx * 0.2, 1.0, 0.16], { scale: [1, 1, 0.95], seg: S(k, 12) });
      k.sculpt(0.26, FROG_L, [0, 0.72, 0.18], { scale: [1.35, 0.55, 1.0], seg: S(k, 12) }); // pale chin
      // team ninja hood over the top and back of the head
      k.sculpt(0.36, T, [0, 0.88, 0.0], { scale: [1.3, 0.72, 0.95], flat: 0.1 });
      k.tufts([0, 1.0, -0.2], 3, 0.05, 0.14, TD, [0, 0.4, -1], 0.4, 5); // hood knot
      // dark mask band across the eyes, with long tails flying behind
      for (const sx of [1, -1]) k.sculpt(0.16, NINJA, [sx * 0.2, 1.02, 0.22], { scale: [1.2, 0.95, 0.75], seg: S(k, 10) });
      pbox(k, 0.16, 0.08, 0.08, NINJA, [0, 1.0, 0.33], undefined, 0.03);
      dot(k, 0.08, TD, [0, 1.0, -0.22], [1.2, 1, 0.8]); // the mask knot at the back
      for (const sx of [1, -1]) {
        k.tube([[sx * 0.05, 0.98, -0.24], [sx * 0.16, 0.92, -0.42], [sx * 0.24, 0.96, -0.6], [sx * 0.3, 0.88, -0.72]], 0.035, NINJA);
        dot(k, 0.05, NINJA, [sx * 0.3, 0.87, -0.73], [0.7, 0.4, 1.4]);
      }
      // big determined eyes
      k.eyes([0, 1.02, 0.3], 0.2, 0.11, { iris: '#ffb21a', angry: -0.7, brow: NINJA, browW: 0.2 });
      // cocky smirk, nostrils, blush
      k.tube([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((x): V3 => {
        const y = 0.745 + (x * x) * 0.5 + x * 0.06; // a lopsided smirk
        return [x, y, 0.1 + 0.37 * Math.sqrt(Math.max(0, 1 - (x / 0.45) ** 2 - ((y - 0.84) / 0.26) ** 2)) + 0.04];
      }), 0.016, '#1d3a1a');
      k.detailOnly(() => { for (const sx of [1, -1]) { dot(k, 0.018, FROG_D, [sx * 0.06, 0.88, 0.46]); dot(k, 0.06, '#ff9a8a', [sx * 0.3, 0.8, 0.36], [1, 0.6, 0.4]); } });
    }),
    part(k, 'tongue', FROG_TONGUE, () => {
      k.capsule(0.055, TONGUE_LEN - 0.06, TONGUE, [0, FROG_TONGUE[1], FROG_TONGUE[2] + TONGUE_LEN / 2], [PI / 2, 0, 0]);
    }),
    part(k, 'tongueTip', [0, FROG_TONGUE[1], FROG_TONGUE[2] + TONGUE_LEN], () => {
      k.sculpt(0.085, '#ff4f86', [0, FROG_TONGUE[1], FROG_TONGUE[2] + TONGUE_LEN + 0.03], { scale: [1.2, 0.8, 1], seg: S(k, 8) });
    }),
    // folded back legs with huge webbed feet (they kick out on each hop)
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.28, 0.32, -0.12], () => {
      k.sculpt(0.2, FROG, [sx * 0.36, 0.26, -0.1], { scale: [0.85, 0.85, 1.35], rot: [0.3, 0, 0] }); // thigh
      k.sculpt(0.11, FROG_D, [sx * 0.42, 0.13, 0.08], { scale: [0.9, 0.8, 1.5], rot: [-0.3, 0, 0], seg: S(k, 9) }); // shin
      // webbed foot: a fan of three long toes with round pads
      k.sculpt(0.12, FROG_D, [sx * 0.42, 0.04, 0.24], { scale: [1.4, 0.3, 1.2], seg: S(k, 9) });
      for (const a of [-0.5, 0, 0.5]) {
        const x = sx * 0.42 + sin(a) * 0.16, z = 0.26 + cos(a) * 0.15;
        k.sculpt(0.09, FROG_D, [(sx * 0.42 + x) / 2, 0.04, (0.24 + z) / 2], { scale: [0.35, 0.3, 1.0], rot: [0, a * sx, 0], seg: S(k, 7) });
        dot(k, 0.045, FROG, [x, 0.045, z], [1.1, 0.6, 1]);
      }
      k.cyl(0.1, 0.11, 0.08, TD, [sx * 0.42, 0.17, 0.05], [-0.3, 0, 0], 10); // team ankle wrap
    })),
    // short arms with big three-fingered hands, team wrist wraps
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.32, 0.5, 0.14], () => {
      k.limb([sx * 0.32, 0.5, 0.14], [sx * 0.4, 0.22, 0.3], 0.065, FROG);
      k.cyl(0.075, 0.075, 0.07, T, [sx * 0.39, 0.26, 0.28], [0.5, 0, 0], 10);
      k.sculpt(0.08, FROG, [sx * 0.4, 0.12, 0.34], { scale: [1.2, 0.5, 1.1], seg: S(k, 8) });
      for (const a of [-0.5, 0, 0.5]) k.sculpt(0.045, FROG, [sx * 0.4 + sin(a) * 0.09, 0.09, 0.34 + cos(a) * 0.09], { scale: [1, 0.7, 1.2], rot: [0, a, 0], seg: S(k, 7) });
    })),
  ];
}
const ninjaFrog: ModelDef = {
  build: frogParts, height: 1.2, scale: 1.75, debris: [FROG, NINJA, FROG_L], death: 'splat',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    // hops: crouch, spring up (legs kick back), land; crouched and bobbing when still
    const ph = sin(s.phase);
    const hop = Math.max(0, ph) * m;
    const crouch = Math.max(0, -ph) * m;
    const breathe = sin(s.time * 2.6 + s.seed * 6);
    const a = strike(s, 0.45);
    o.body = { py: hop * 0.24 - crouch * 0.03, rx: -hop * 0.18 + crouch * 0.06, sy: 1 + hop * 0.06 - crouch * 0.07 + breathe * 0.02 * idle, sx: 1 + crouch * 0.05 - breathe * 0.01 * idle };
    o.head = { rx: -hop * 0.08 - Math.max(0, a) * 0.1, ry: sin(s.time * 0.8 + s.seed * 9) * 0.18 * idle, py: hop * 0.24 + breathe * 0.012 * idle };
    o.legL = { rx: hop * 0.9 - crouch * 0.15, py: hop * 0.12 };
    o.legR = { rx: hop * 0.9 - crouch * 0.15, py: hop * 0.12 };
    o.armL = { rx: -hop * 0.7 - idle * 0.25, py: hop * 0.24, rz: hop * 0.2 };
    o.armR = { rx: -hop * 0.7 - idle * 0.1 - Math.max(0, a) * 0.6, py: hop * 0.24, rz: -hop * 0.2 };
    follow(o, 'head', [0, 0.7, 0.1], 'body', [0, 0.4, 0]);
    // the tongue: shoots out (stretched along its length), the tip flies with it, snaps back
    const ext = 0.15 + Math.max(0, a) * 7;
    o.tongue = { sz: ext };
    o.tongueTip = { pz: TONGUE_LEN * (ext - 1), s: 0.5 + Math.min(1, Math.max(0, a) * 2) * 0.6 };
    follow(o, 'tongue', FROG_TONGUE, 'head', [0, 0.7, 0.1]);
    follow(o, 'tongueTip', [0, FROG_TONGUE[1], FROG_TONGUE[2] + TONGUE_LEN], 'head', [0, 0.7, 0.1]);
  },
};

// ------------------------------------------------------------------ Jetpack Chimp (Rare flyer)
// A cheeky chimp pilot: leather flying cap with goggles pushed up, a team bomber jacket with a
// fleece collar, a big team-painted jetpack with twin steel tanks, a team scarf streaming
// behind, and a fizzing banana bomb in hand. Long arms, hand-like feet dangling.
const CHIMP = '#7a4a26', CHIMP_D = '#55321a', CHIMP_L = '#f0c49a', FLEECE = '#fff1d8', LENS = '#8fe3ff', BANANA = '#ffd83a';
function chimpParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      // V-ish chimp torso, pale chest
      k.sculpt(0.27, CHIMP, [0, 0.62, 0], { scale: [1.1, 1.1, 0.88], taper: 0.75, bulge: 0.1 });
      k.sculpt(0.18, CHIMP_L, [0, 0.56, 0.13], { scale: [1.0, 1.1, 0.7], seg: S(k, 10) });
      // team bomber jacket (open front), fleece collar, belt with a gold buckle
      k.sculpt(0.28, T, [0, 0.66, -0.05], { scale: [1.14, 1.08, 0.86], taper: 0.78, seg: S(k, 14) });
      for (const sx of [1, -1]) k.sculpt(0.14, T, [sx * 0.17, 0.62, 0.12], { scale: [0.7, 1.6, 0.8], seg: S(k, 10) });
      k.torus(0.2, 0.065, FLEECE, [0, 0.88, -0.01], [PI / 2 + 0.2, 0, 0]);
      k.torus(0.25, 0.04, U.leatherD, [0, 0.42, 0], [PI / 2, 0, 0]);
      pbox(k, 0.09, 0.07, 0.04, U.gold, [0, 0.42, 0.25], undefined, 0.015);
      // shoulder straps
      for (const sx of [1, -1]) k.tube([[sx * 0.14, 0.42, 0.18], [sx * 0.16, 0.7, 0.2], [sx * 0.17, 0.88, 0.05], [sx * 0.15, 0.85, -0.2]], 0.028, U.leatherD);
      // the jetpack: team-painted body, twin steel tanks with team bands, nozzles, rivets, fin
      k.chunk(0.3, 0.42, 0.2, U.steelD, [0, 0.68, -0.32]);
      k.plate(0.24, 0.2, 0.04, TL, [0, 0.74, -0.43], [0, PI, 0], U.gold);
      for (const sx of [1, -1]) {
        k.cyl(0.11, 0.11, 0.48, T, [sx * 0.2, 0.66, -0.34], undefined, 12);
        k.sculpt(0.11, U.steelL, [sx * 0.2, 0.9, -0.34], { scale: [1, 0.7, 1], seg: S(k, 10) });
        k.cyl(0.115, 0.115, 0.05, U.steel, [sx * 0.2, 0.74, -0.34], undefined, 12);
        k.cyl(0.115, 0.115, 0.03, TL, [sx * 0.2, 0.56, -0.34], undefined, 12);
        k.cyl(0.07, 0.1, 0.1, U.iron, [sx * 0.2, 0.38, -0.34], undefined, 10);
        k.torus(0.075, 0.02, G, [sx * 0.2, 0.33, -0.34], [PI / 2, 0, 0], true);
      }
      k.flat([[0, 0], [0.18, 0], [0, 0.22]], 0.03, TD, [0, 0.88, -0.42], [0, PI / 2, 0]);
      k.detailOnly(() => k.bolts([-0.12, 0.5, -0.43], [0.12, 0.5, -0.43], 3, U.gold, 0.02));
      // team scarf knotted at the neck
      dot(k, 0.07, T, [0.08, 0.86, 0.16], [1.2, 1, 0.9]);
    }),
    part(k, 'scarf', [0, 0.88, -0.2], () => {
      k.tube([[0.04, 0.88, -0.18], [0.1, 0.9, -0.4], [0.06, 0.84, -0.6], [0.14, 0.86, -0.8]], 0.05, T);
      k.sculpt(0.07, TL, [0.15, 0.86, -0.83], { scale: [0.9, 0.35, 1.2], seg: S(k, 8) });
    }),
    part(k, 'head', [0, 0.92, 0.02], () => {
      // round head, heart-shaped pale face, big muzzle, huge ears
      k.sculpt(0.26, CHIMP, [0, 1.12, 0.0], { scale: [1.1, 1.0, 1.0] });
      k.sculpt(0.2, CHIMP_L, [0, 1.1, 0.12], { scale: [1.15, 0.95, 0.75], taper: 0.8, seg: S(k, 12) });
      k.sculpt(0.15, CHIMP_L, [0, 0.99, 0.18], { scale: [1.3, 0.8, 0.9], bulge: 0.2, seg: S(k, 12) }); // muzzle
      for (const sx of [1, -1]) {
        k.sculpt(0.11, CHIMP, [sx * 0.29, 1.1, -0.02], { scale: [0.45, 1, 0.9], seg: S(k, 9) });
        k.sculpt(0.07, CHIMP_L, [sx * 0.31, 1.1, 0.0], { scale: [0.4, 1, 0.8], seg: S(k, 7) });
      }
      k.eyes([0, 1.14, 0.25], 0.085, 0.075, { iris: '#6a3a1a', angry: -0.4, brow: CHIMP_D, browW: 0.11 });
      k.detailOnly(() => { for (const sx of [1, -1]) dot(k, 0.016, CHIMP_D, [sx * 0.035, 1.03, 0.32]); });
      k.mouth([0.02, 0.95, 0.3], 0.2, 'grin', [0, 0, -0.12]);
      // leather flying cap with ear flaps, goggles pushed up on the forehead, a hair tuft
      k.sculpt(0.27, T, [0, 1.17, -0.04], { scale: [1.1, 0.9, 1.02], flat: 0.05, seg: S(k, 14) });
      k.detailOnly(() => k.tube([[0, 1.43, 0.08], [0, 1.4, -0.14], [0, 1.27, -0.27]], 0.022, TD)); // cap seam
      for (const sx of [1, -1]) k.sculpt(0.09, TD, [sx * 0.24, 1.0, -0.06], { scale: [0.4, 1.2, 0.9], seg: S(k, 8) });
      k.tube([[-0.28, 1.24, 0.0], [-0.16, 1.32, 0.14], [0, 1.34, 0.18], [0.16, 1.32, 0.14], [0.28, 1.24, 0.0]], 0.025, U.leatherD);
      for (const sx of [1, -1]) {
        k.cyl(0.075, 0.075, 0.06, U.steel, [sx * 0.08, 1.32, 0.17], [PI / 2 - 0.5, 0, 0], 12);
        k.cyl(0.06, 0.06, 0.03, LENS, [sx * 0.08, 1.335, 0.2], [PI / 2 - 0.5, 0, 0], 12, true);
      }
      k.tufts([0, 1.4, -0.04], 4, 0.035, 0.12, CHIMP_D, [0, 1, -0.3], 0.5, 8);
    }),
    // long arms with big hands; the right one holds a fizzing banana bomb
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.26, 0.8, 0], () => {
      k.sculpt(0.1, T, [sx * 0.29, 0.78, 0], { scale: [1, 1.1, 1], seg: S(k, 10) });
      k.limb([sx * 0.3, 0.74, 0.02], [sx * 0.36, 0.5, 0.12], 0.07, T);
      k.cyl(0.075, 0.07, 0.06, FLEECE, [sx * 0.36, 0.48, 0.13], [0.4, 0, 0], 10);
      k.limb([sx * 0.36, 0.48, 0.13], [sx * 0.38, 0.32, 0.24], 0.055, CHIMP);
      k.sculpt(0.085, CHIMP_L, [sx * 0.38, 0.26, 0.27], { scale: [1, 1.1, 0.9], seg: S(k, 9) });
      k.capsule(0.025, 0.05, CHIMP_L, [sx * 0.33, 0.27, 0.33], [0.4, 0, sx * 0.6]);
      if (sx < 0) {
        // the banana bomb: curved banana, black fuse, spark
        k.tube([[-0.3, 0.2, 0.36], [-0.38, 0.24, 0.42], [-0.46, 0.32, 0.42], [-0.5, 0.42, 0.38]], 0.05, BANANA);
        dot(k, 0.03, CHIMP_D, [-0.3, 0.2, 0.36]);
        k.tube([[-0.5, 0.44, 0.38], [-0.52, 0.5, 0.4], [-0.49, 0.55, 0.42]], 0.012, U.black);
        k.sphere(0.04, '#ffb43a', [-0.49, 0.57, 0.42], undefined, true);
        k.detailOnly(() => { for (let i = 0; i < 4; i++) k.cone(0.012, 0.07, '#ffe27a', [-0.49 + cos(i * 1.6) * 0.04, 0.58 + sin(i * 1.6) * 0.04, 0.42], [0, 0, i * 1.6 - PI / 2], 4); });
      }
    })),
    // dangling legs with hand-like feet
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.12, 0.42, 0], () => {
      k.limb([sx * 0.12, 0.42, 0], [sx * 0.15, 0.22, 0.06], 0.07, CHIMP);
      k.sculpt(0.08, CHIMP_L, [sx * 0.15, 0.15, 0.1], { scale: [1, 0.7, 1.5], seg: S(k, 9) });
      k.capsule(0.022, 0.04, CHIMP_L, [sx * 0.21, 0.16, 0.12], [0.5, 0, sx * 0.9]);
    })),
    part(k, 'flame', [0, 0.32, -0.34], () => {
      for (const sx of [1, -1]) {
        k.sphere(0.085, '#ff8a2a', [sx * 0.2, 0.18, -0.34], [1, 2.4, 1], true);
        k.sphere(0.06, '#fff0a0', [sx * 0.2, 0.22, -0.34], [1, 1.9, 1], true);
      }
    }),
  ];
}
const jetpackChimp: ModelDef = {
  build: chimpParts, height: 1.4, scale: 1.7, hover: 1.5, debris: [CHIMP, T, BANANA], death: 'poof',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    const bob = sin(s.time * 4 + s.seed * 5) * 0.06;
    const a = strike(s, 0.45);
    o.body = { py: bob, rx: 0.28 * m - a * 0.12, rz: sin(s.time * 1.7 + s.seed) * 0.07 };
    o.head = { rx: -0.2 * m + a * 0.12, ry: sin(s.time * 0.9 + s.seed * 7) * 0.3 * idle, rz: sin(s.time * 1.3) * 0.06 };
    o.scarf = { ry: sin(s.time * 7 + s.seed * 3) * 0.25, rx: -0.1 * m + sin(s.time * 9) * 0.08 };
    const flick = 0.8 + Math.abs(sin(s.time * 25 + s.seed * 9)) * 0.45 + m * 0.25;
    o.flame = { sy: flick, sx: 1 - (flick - 1) * 0.3, sz: 1 - (flick - 1) * 0.3 };
    // the lob: wind the bomb back over the shoulder, then throw it forward
    o.armR = { rx: -0.3 - 2.0 * Math.max(0, a) + Math.max(0, -a) * 2.2 + sin(s.time * 3) * 0.1 * idle, rz: -0.15 };
    o.armL = { rx: -0.2 + sin(s.time * 3 + 1) * 0.25, rz: 0.2 + sin(s.time * 2.2) * 0.1 };
    // legs dangle and paddle as it flies
    o.legL = { rx: sin(s.time * 3.4 + s.seed) * 0.3 + 0.3 * m };
    o.legR = { rx: -sin(s.time * 3.4 + s.seed) * 0.3 + 0.3 * m };
    const B: V3 = [0, 0.6, 0];
    follow(o, 'head', [0, 0.92, 0.02], 'body', B);
    follow(o, 'scarf', [0, 0.88, -0.2], 'body', B);
    follow(o, 'flame', [0, 0.32, -0.34], 'body', B);
    follow(o, 'armL', [0.26, 0.8, 0], 'body', B);
    follow(o, 'armR', [-0.26, 0.8, 0], 'body', B);
    follow(o, 'legL', [0.12, 0.42, 0], 'body', B);
    follow(o, 'legR', [-0.12, 0.42, 0], 'body', B);
  },
};

// ------------------------------------------------------------------ Woolly Mammoth (Epic)
// A towering, shaggy war mammoth: layered fur skirts, a domed head with a bushy brow and huge
// curling tusks with gold-and-team rings. On its back: a team blanket with gold fringe and a
// howdah with a team canopy and a team banner (easy to see from behind and above).
const WOOL = '#8a5430', WOOL_D = '#5e3519', WOOL_L = '#b47a48', TUSK = '#fff1d2', WOOD = '#9a6232', NAIL = '#efe0bd';
const MAM_RIG: Record<LegName, LegRig> = {
  FL: { hip: [0.44, 1.12, 0.42], knee: [0.46, 0.58, 0.46], foot: [0.46, 0, 0.48] },
  FR: { hip: [-0.44, 1.12, 0.42], knee: [-0.46, 0.58, 0.46], foot: [-0.46, 0, 0.48] },
  BL: { hip: [0.44, 1.12, -0.7], knee: [0.46, 0.56, -0.72], foot: [0.46, 0, -0.7] },
  BR: { hip: [-0.44, 1.12, -0.7], knee: [-0.46, 0.56, -0.72], foot: [-0.46, 0, -0.7] },
};
function mammothLeg(k: Kit, n: LegName): PartSpec[] {
  const sx = n[1] === 'L' ? 1 : -1;
  return quadLeg(k, n, MAM_RIG[n], (r) => {
    k.sculpt(0.3, WOOL, [r.hip[0], r.hip[1] - 0.24, r.hip[2]], { scale: [0.95, 1.35, 1.0], taper: 0.85, seg: S(k, 12) });
    k.tufts([r.hip[0] + sx * 0.12, r.hip[1] - 0.42, r.hip[2]], N(k, 4), 0.11, 0.22, WOOL_D, [sx * 0.3, -1, 0], 0.6, 3 + sx);
  }, (r) => {
    k.limb([r.knee[0], r.knee[1] + 0.04, r.knee[2]], [r.foot[0], 0.2, r.foot[2]], 0.24, WOOL, 0.25);
    k.tufts([r.knee[0], r.knee[1] - 0.02, r.knee[2]], N(k, 7), 0.11, 0.22, WOOL_L, [0, -1, 0], 0.85, 2);
    // team leg wrap and a big round foot with toenails
    k.cyl(0.27, 0.27, 0.1, T, [r.foot[0], 0.36, r.foot[2]], undefined, 12);
    k.cyl(0.275, 0.275, 0.03, U.gold, [r.foot[0], 0.31, r.foot[2]], undefined, 12);
    k.cyl(0.27, 0.3, 0.2, WOOL_D, [r.foot[0], 0.1, r.foot[2]], undefined, 12);
    for (const a of [-0.55, 0, 0.55]) dot(k, 0.07, NAIL, [r.foot[0] + sin(a) * 0.24, 0.07, r.foot[2] + cos(a) * 0.24], [1, 0.8, 0.6]);
  });
}
function mammothParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.3, 0], () => {
      // huge woolly body and a high shoulder hump
      k.sculpt(0.75, WOOL, [0, 1.45, -0.2], { scale: [1.0, 0.92, 1.25] });
      k.sculpt(0.6, WOOL, [0, 1.75, 0.3], { scale: [1.02, 0.95, 0.9], taper: 0.9 });
      // shaggy fur skirts hanging off the sides and belly
      for (const sx of [1, -1]) for (let i = 0; i < 4; i++) k.tufts([sx * 0.62, 1.12 - (i % 2) * 0.06, -0.85 + i * 0.4], N(k, 4), 0.14, 0.32, i % 2 ? WOOL_D : WOOL_L, [sx * 0.25, -1, 0], 0.55, i + (sx > 0 ? 0 : 7));
      k.tufts([0, 0.92, -0.2], 5, 0.1, 0.28, WOOL_D, [0, -1, 0], 0.9, 11);
      k.tufts([0, 1.5, -1.1], 4, 0.08, 0.24, WOOL_D, [0, -0.6, -1], 0.6, 13); // rump fur
      // team blanket draped over the back with a dark trim and gold fringe
      k.shell(0.78, TD, [0, 1.47, -0.12], 0, PI * 2, PI * 0.36, [0.98, 0.92, 1.2]);
      k.shell(0.79, T, [0, 1.5, -0.12], 0, PI * 2, PI * 0.31, [0.99, 0.92, 1.21]);
      k.detailOnly(() => { for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; k.cone(0.035, 0.12, U.gold, [sin(a) * 0.73, 1.68, -0.12 + cos(a) * 0.9], [PI, 0, 0], 5); } });
      for (const sx of [1, -1]) {
        k.plate(0.42, 0.34, 0.06, TL, [sx * 0.56, 1.7, -0.12], [0, sx * PI / 2, sx * 0.55], U.gold);
        dot(k, 0.09, U.gold, [sx * 0.6, 1.68, -0.12], [0.5, 1, 1]);
      }
      // the howdah: wooden deck, low rail, four posts, team canopy with a gold finial
      k.chunk(0.9, 0.14, 0.9, WOOD, [0, 2.2, -0.12]);
      k.chunk(0.96, 0.06, 0.96, U.leatherD, [0, 2.13, -0.12]);
      for (const sx of [1, -1]) {
        pbox(k, 0.06, 0.16, 0.86, WOOD, [sx * 0.42, 2.34, -0.12], undefined, 0.02);
        pbox(k, 0.86, 0.16, 0.06, WOOD, [0, 2.34, -0.12 + sx * 0.42], undefined, 0.02);
      }
      for (const [x, z] of [[0.4, 0.3], [-0.4, 0.3], [0.4, -0.54], [-0.4, -0.54]]) k.cyl(0.035, 0.035, 0.62, WOOD, [x, 2.55, z], undefined, 6);
      k.shell(0.62, T, [0, 2.78, -0.12], 0, PI * 2, PI * 0.5, [1.0, 0.55, 1.0]);
      k.cyl(0.62, 0.64, 0.08, TD, [0, 2.8, -0.12], undefined, 16);
      k.detailOnly(() => { for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + 0.4; k.cone(0.05, 0.12, TL, [sin(a) * 0.63, 2.71, -0.12 + cos(a) * 0.63], [PI, 0, 0], 5); } });
      k.cyl(0.03, 0.03, 0.14, U.goldD, [0, 3.18, -0.12], undefined, 6);
      dot(k, 0.07, U.gold, [0, 3.28, -0.12]);
      // a short tail with a tuft
      taper(k, [[0, 1.55, -1.12], [0, 1.4, -1.24], [0, 1.2, -1.26]], 0.07, 0.05, WOOL_D, false);
      k.tufts([0, 1.18, -1.26], 4, 0.05, 0.16, WOOL_D, [0, -1, -0.2], 0.5, 9);
    }),
    // a team banner flying from the back of the howdah
    part(k, 'banner', [-0.42, 2.3, -0.56], () => {
      k.cyl(0.03, 0.03, 1.3, WOOD, [-0.42, 2.95, -0.56], undefined, 6);
      dot(k, 0.05, U.gold, [-0.42, 3.62, -0.56]);
      k.flat([[0, 0], [0, -0.5], [-0.5, -0.42], [-0.34, -0.25], [-0.52, -0.06]], 0.03, T, [-0.42, 3.56, -0.56]);
      k.detailOnly(() => k.flat([[0, 0], [0, -0.06], [-0.46, -0.06], [-0.5, 0]], 0.035, TD, [-0.42, 3.56, -0.56]));
      k.sculpt(0.08, U.gold, [-0.62, 3.32, -0.56], { scale: [1, 1, 0.5], seg: S(k, 8) }); // emblem
    }),
    part(k, 'head', [0, 1.75, 0.75], () => {
      // domed head, wild hair tuft, bushy brow, ear flaps
      k.sculpt(0.46, WOOL, [0, 1.92, 0.95], { scale: [0.95, 1.05, 0.85], taper: 1.12, bulge: 0.08 });
      k.tufts([0, 2.32, 0.9], 6, 0.07, 0.26, WOOL_L, [0, 1, 0.3], 0.6, 4);
      for (const sx of [1, -1]) k.sculpt(0.24, WOOL_D, [sx * 0.42, 1.82, 0.82], { scale: [0.35, 1.0, 0.8], rot: [0, 0, sx * -0.2], seg: S(k, 12) });
      // team frontlet with a gold boss
      k.plate(0.34, 0.24, 0.06, T, [0, 2.12, 1.3], [-0.45, 0, 0], U.gold);
      dot(k, 0.06, U.gold, [0, 2.13, 1.34], [1, 1, 0.5]);
      k.eyes([0, 1.92, 1.3], 0.2, 0.09, { iris: '#5a3218', angry: -0.6, brow: WOOL_D, browW: 0.2 });
      k.detailOnly(() => { for (const sx of [1, -1]) k.tufts([sx * 0.2, 2.06, 1.24], 3, 0.04, 0.12, WOOL_D, [sx * 0.6, 0.6, 0.5], 0.4, 5 + sx); });
      // huge curling tusks with gold and team rings
      for (const sx of [1, -1]) {
        taper(k, [[sx * 0.22, 1.62, 1.12], [sx * 0.36, 1.3, 1.4], [sx * 0.38, 1.08, 1.72], [sx * 0.28, 1.1, 2.0], [sx * 0.12, 1.32, 2.08]], 0.1, 0.03, TUSK);
        k.cyl(0.105, 0.105, 0.06, U.gold, [sx * 0.29, 1.47, 1.26], [0.7, 0, sx * -0.35], 10);
        k.cyl(0.098, 0.098, 0.08, T, [sx * 0.32, 1.38, 1.33], [0.7, 0, sx * -0.35], 10);
        dot(k, 0.11, WOOL_D, [sx * 0.21, 1.64, 1.1], [1, 1, 0.8]);
      }
    }),
    part(k, 'trunk', [0, 1.7, 1.25], () => {
      taper(k, [[0, 1.78, 1.24], [0, 1.45, 1.42], [0, 1.1, 1.5], [0, 0.8, 1.52], [0, 0.6, 1.62], [0, 0.56, 1.76]], 0.15, 0.075, WOOL_L, false);
      k.detailOnly(() => { for (const [y, z, r] of [[1.36, 1.45, 0.13], [1.18, 1.49, 0.12], [1.0, 1.51, 0.11], [0.84, 1.52, 0.1]] as V3[]) k.cyl(r + 0.012, r + 0.012, 0.03, WOOL_D, [0, y, z], [-0.15, 0, 0], 10); });
      k.sculpt(0.085, WOOL_D, [0, 0.58, 1.8], { scale: [1, 0.8, 0.8], seg: S(k, 8) });
    }),
    ...mammothLeg(k, 'FL'), ...mammothLeg(k, 'FR'), ...mammothLeg(k, 'BL'), ...mammothLeg(k, 'BR'),
  ];
}
const woollyMammoth: ModelDef = {
  gait: { legLen: 1.12, swing: 0.3 }, build: mammothParts, height: 3.0, scale: 1.15, debris: [WOOL, WOOL_D, TUSK], death: 'poof',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    const breathe = sin(s.time * 1.6 + s.seed * 6);
    quadGait(s, o, MAM_RIG, WALK4, 0.3, 0.13, 0.55);
    const a = strike(s, 0.55);
    // heavy four-beat walk: the body rolls side to side and dips with each footfall
    o.body = { rz: sin(s.phase) * 0.035 * m, py: (Math.abs(sin(s.phase * 2)) - 0.5) * 0.05 * m + breathe * 0.02 * idle, rx: -a * 0.06, sy: 1 + breathe * 0.012 * idle };
    // the tusk swipe: rear the head back, then hook down and through
    o.head = { rx: a * 0.4 + sin(s.phase * 2) * 0.03 * m + breathe * 0.03 * idle, ry: sin(s.time * 0.5 + s.seed * 9) * 0.12 * idle, rz: sin(s.phase) * 0.04 * m };
    o.trunk = { rx: -Math.max(0, -a) * 2.0 - Math.max(0, a) * 0.5 + sin(s.time * 1.5 + s.seed) * 0.12 + sin(s.phase) * 0.15 * m, rz: sin(s.time * 1.1 + s.seed) * 0.12 };
    o.banner = { ry: sin(s.time * 3.1 + s.seed * 4) * 0.3 + 0.35 * m, rz: sin(s.phase) * 0.04 * m };
    const B: V3 = [0, 1.3, 0];
    follow(o, 'head', [0, 1.75, 0.75], 'body', B);
    follow(o, 'trunk', [0, 1.7, 1.25], 'head', [0, 1.75, 0.75]);
    follow(o, 'banner', [-0.42, 2.3, -0.56], 'body', B);
  },
};

// ------------------------------------------------------------------ Thunder Rhino (Legendary)
// An armoured storm rhino: slate-blue hide, team barding plates down the back like an
// armadillo's, a team chamfron, a huge steel horn with gold bands and a crackling team-glow
// lightning line, tesla rods on its back and lightning zig-zags along its flanks.
const HIDE = '#8c76ad', HIDE_D = '#5c4a7e', HIDE_L = '#d2c2e0', HORN = '#e6e8ef', NAILR = '#e9dfc8';
const RHINO_RIG: Record<LegName, LegRig> = {
  FL: { hip: [0.32, 0.9, 0.42], knee: [0.34, 0.46, 0.46], foot: [0.35, 0, 0.48] },
  FR: { hip: [-0.32, 0.9, 0.42], knee: [-0.34, 0.46, 0.46], foot: [-0.35, 0, 0.48] },
  BL: { hip: [0.3, 0.9, -0.58], knee: [0.32, 0.44, -0.66], foot: [0.33, 0, -0.6] },
  BR: { hip: [-0.3, 0.9, -0.58], knee: [-0.32, 0.44, -0.66], foot: [-0.33, 0, -0.6] },
};
function rhinoLeg(k: Kit, n: LegName): PartSpec[] {
  const sx = n[1] === 'L' ? 1 : -1;
  return quadLeg(k, n, RHINO_RIG[n], (r) => {
    k.sculpt(0.23, HIDE, [r.hip[0], r.hip[1] - 0.2, r.hip[2]], { scale: [0.95, 1.4, 1.05], taper: 0.8, seg: S(k, 12) });
    // team knee guard
    k.plate(0.2, 0.2, 0.06, T, [r.knee[0] + sx * 0.06, r.knee[1] + 0.06, r.knee[2] + 0.14], [-0.2, sx * 0.35, 0], U.gold);
  }, (r) => {
    k.limb([r.knee[0], r.knee[1] + 0.04, r.knee[2]], [r.foot[0], 0.16, r.foot[2]], 0.17, HIDE, 0.18);
    k.cyl(0.19, 0.21, 0.16, HIDE_D, [r.foot[0], 0.08, r.foot[2]], undefined, 12);
    for (const a of [-0.5, 0, 0.5]) dot(k, 0.055, NAILR, [r.foot[0] + sin(a) * 0.18, 0.06, r.foot[2] + cos(a) * 0.18], [1, 0.8, 0.7]);
    k.detailOnly(() => { for (const y of [0.28, 0.34]) k.cyl(0.18, 0.18, 0.015, HIDE_D, [r.foot[0], y, r.foot[2]], undefined, 10); });
  });
}
function rhinoParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      // barrel body, big shoulder hump, pale belly
      k.sculpt(0.58, HIDE, [0, 1.0, -0.16], { scale: [0.95, 0.85, 1.35] });
      k.sculpt(0.5, HIDE, [0, 1.1, 0.3], { scale: [1.02, 0.95, 0.9], taper: 0.85, bulge: 0.1 });
      k.sculpt(0.42, HIDE_L, [0, 0.8, -0.05], { scale: [1.0, 0.55, 1.5], seg: S(k, 12) });
      // team barding: a team caparison over the back with raised dark armour ridges and gold rivets
      k.shell(0.6, TD, [0, 1.0, -0.06], 0, PI * 2, PI * 0.4, [0.99, 0.9, 1.5]);
      k.shell(0.605, T, [0, 1.02, -0.06], 0, PI * 2, PI * 0.34, [1.0, 0.9, 1.51]);
      for (const [z, y, w] of [[0.36, 1.53, 0.4], [0.02, 1.56, 0.44], [-0.34, 1.53, 0.42]] as V3[]) {
        k.sculpt(0.5, TD, [0, y - 0.2, z], { scale: [w * 2.0, 0.45, 0.24], seg: S(k, 12) });
        k.detailOnly(() => k.bolts([w * 0.7, y - 0.04, z + 0.08], [-w * 0.7, y - 0.04, z + 0.08], 3, U.gold, 0.03));
      }
      // side skirts with a gold trim
      for (const sx of [1, -1]) {
        k.plate(0.62, 0.3, 0.06, TD, [sx * 0.53, 1.06, -0.1], [0, sx * PI / 2, sx * 0.25], U.gold);
        pbox(k, 0.64, 0.04, 0.07, U.gold, [sx * 0.51, 0.92, -0.1], [0, sx * PI / 2, sx * 0.25], 0.015);
      }
      // a glowing lightning bolt on each flank skirt (team glow)
      for (const sx of [1, -1]) k.flat(([[-0.02, 0.14], [0.1, 0.14], [0.03, 0.03], [0.09, 0.03], [-0.08, -0.16], [-0.01, -0.02], [-0.07, -0.02]] as Array<[number, number]>).map(([x, y]): [number, number] => [x * sx * 1.4, y * 1.4]), 0.02, G, [sx * 0.585, 1.06, -0.1], [0, sx * PI / 2, sx * 0.25], true);
      // tesla rods on the back with glowing orbs
      for (const sx of [1, -1]) {
        k.cyl(0.035, 0.05, 0.34, U.steelD, [sx * 0.18, 1.6, -0.3], [0, 0, sx * -0.2], 8);
        k.detailOnly(() => { for (const y of [1.55, 1.65]) k.cyl(0.06, 0.06, 0.03, U.gold, [sx * 0.18 + sx * (y - 1.6) * 0.2, y, -0.3], [0, 0, sx * -0.2], 8); });
        k.sphere(0.075, G, [sx * 0.22, 1.79, -0.3], undefined, true);
      }
      // tail with a dark tuft
      taper(k, [[0, 1.1, -0.92], [0, 1.02, -1.04], [0, 0.86, -1.08]], 0.05, 0.035, HIDE_D, false);
      k.tufts([0, 0.84, -1.08], 3, 0.04, 0.12, HIDE_D, [0, -1, -0.2], 0.5, 3);
    }),
    part(k, 'head', [0, 1.05, 0.68], () => {
      // big wedge head, pale snout, nostrils, little ears, a grumpy mouth
      k.sculpt(0.36, HIDE, [0, 1.02, 0.94], { scale: [0.92, 0.88, 1.25], taper: 1.12 });
      k.sculpt(0.24, HIDE_L, [0, 0.9, 1.26], { scale: [1.05, 0.8, 0.9], seg: S(k, 12) });
      for (const sx of [1, -1]) {
        dot(k, 0.035, HIDE_D, [sx * 0.08, 0.94, 1.46], [1, 0.7, 0.5]);
        k.sculpt(0.09, HIDE, [sx * 0.24, 1.32, 0.76], { scale: [0.6, 1.2, 0.6], rot: [0, 0, sx * -0.4], seg: S(k, 8) });
        k.sculpt(0.055, '#e69aa8', [sx * 0.245, 1.32, 0.79], { scale: [0.5, 1.1, 0.4], rot: [0, 0, sx * -0.4], seg: S(k, 7) });
      }
      k.mouth([0, 0.8, 1.38], 0.2, 'frown', [0.2, 0, 0]);
      k.eyes([0, 1.1, 1.25], 0.2, 0.09, { iris: '#ffd24a', angry: -0.9, brow: HIDE_D, browW: 0.17 });
      // team chamfron down the face with a gold crest
      k.plate(0.24, 0.36, 0.06, T, [0, 1.3, 1.0], [-1.0, 0, 0], U.gold);
      k.sculpt(0.06, U.gold, [0, 1.38, 0.86], { scale: [0.6, 1, 1.4], seg: S(k, 8) });
      // the great horn: steel, gold bands, a crackling glow line; a little second horn
      taper(k, [[0, 1.12, 1.3], [0, 1.36, 1.44], [0, 1.6, 1.46], [0, 1.8, 1.36]], 0.14, 0.025, HORN);
      k.cyl(0.13, 0.135, 0.05, U.gold, [0, 1.22, 1.37], [-0.55, 0, 0], 12);
      k.cyl(0.11, 0.115, 0.04, U.gold, [0, 1.42, 1.45], [-0.2, 0, 0], 12);
      k.light(0.03, 0.3, 0.03, G, [0, 1.57, 1.53], [0.1, 0, 0]);
      taper(k, [[0, 1.3, 1.12], [0, 1.42, 1.2], [0, 1.5, 1.18]], 0.06, 0.015, HORN);
    }),
    ...rhinoLeg(k, 'FL'), ...rhinoLeg(k, 'FR'), ...rhinoLeg(k, 'BL'), ...rhinoLeg(k, 'BR'),
  ];
}
const thunderRhino: ModelDef = {
  gait: { legLen: 0.9, swing: 0.5 }, build: rhinoParts, height: 1.9, scale: 1.3, debris: [HIDE, T, HORN], death: 'shatter',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    const breathe = sin(s.time * 2 + s.seed * 6);
    const a = strike(s, 0.45);
    if (s.special) {
      // the charge: a pounding gallop, head down with the horn levelled
      quadGait(s, o, RHINO_RIG, GALLOP, 0.65, 0.18, 0.7);
      o.body = { rx: 0.08 + sin(s.phase) * 0.07, py: Math.abs(sin(s.phase)) * 0.1 };
      o.head = { rx: 0.35 + sin(s.phase) * -0.06 };
    } else {
      quadGait(s, o, RHINO_RIG, TROT, 0.5, 0.12, 0.8);
      o.body = { py: (Math.abs(cos(s.phase)) - 0.6) * 0.06 * m + breathe * 0.015 * idle, rz: sin(s.phase) * 0.03 * m, sy: 1 + breathe * 0.012 * idle };
      // the gore: dip the head low, then hook the horn up and through
      o.head = { rx: Math.max(0, -a) * 1.0 - Math.max(0, a) * 0.5 + sin(s.phase * 2) * 0.04 * m, ry: sin(s.time * 0.6 + s.seed * 9) * 0.15 * idle, pz: Math.max(0, a) * 0.15 };
      punchBody(o, a, -0.06);
    }
    follow(o, 'head', [0, 1.05, 0.68], 'body', [0, 1.0, 0]);
  },
};

// ------------------------------------------------------------------ Mecha Shark (Epic)
// A robot shark on tank treads: a riveted steel torpedo hull with the team colour painted over
// its back and a big team dorsal fin, a white belly, a steel drill snout, angry eyes under
// visor brows, a huge toothy grin (the jaw chomps), glowing team gill vents and a wagging tail.
// It bursts up out of the ground when deployed.
const HULL = '#8197b3', HULL_D = '#4c5d78', BELLY = '#f1f3f6', TREAD = '#2a2b33', MOUTH = '#5a1424';
const SHARK_B: V3 = [0, 0.55, 0];
const hullZ = (x: number, y: number) => 0.855 * Math.sqrt(Math.max(0, 1 - (x / 0.38) ** 2 - ((y - 0.68) / 0.36) ** 2));
function sharkParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', SHARK_B, () => {
      // torpedo hull, white belly, team paint over the back
      k.sculpt(0.45, HULL, [0, 0.68, 0], { scale: [0.85, 0.8, 1.9], bulge: 0.05 });
      k.sculpt(0.4, BELLY, [0, 0.56, 0.08], { scale: [0.86, 0.55, 1.95], seg: S(k, 14) });
      k.shell(0.455, T, [0, 0.7, -0.02], 0, PI * 2, PI * 0.3, [0.86, 0.8, 1.9]);
      for (const sx of [1, -1]) k.sculpt(0.1, TL, [sx * 0.14, 0.98, 0.2], { scale: [0.6, 0.35, 2.4], seg: S(k, 8) }); // racing stripes
      // dorsal fin (team) with a light stripe
      k.flat([[0.3, 0], [-0.32, 0], [-0.38, 0.06], [-0.2, 0.62], [-0.1, 0.6], [0.05, 0.25]], 0.08, T, [0, 1.0, -0.12], [0, -PI / 2, 0]);
      k.flat([[0.05, 0.25], [-0.1, 0.6], [-0.2, 0.62], [-0.14, 0.42]], 0.09, TL, [0, 1.0, -0.12], [0, -PI / 2, 0]);
      // pectoral fins
      for (const sx of [1, -1]) {
        k.flat([[0, 0.05], [sx * 0.42, -0.3], [sx * 0.34, -0.38], [0, -0.3]], 0.05, HULL_D, [sx * 0.3, 0.5, 0.3], [PI / 2, 0, sx * -0.3]);
        // glowing gill vents
        for (let i = 0; i < 3; i++) k.light(0.025, 0.16, 0.04, G, [sx * 0.32, 0.68, 0.36 - i * 0.08], [0, sx * 0.55, sx * 0.1]);
      }
      // drill snout: steel cone with gold rings
      k.cyl(0.09, 0.11, 0.05, U.gold, [0, 0.68, 0.83], [PI / 2, 0, 0], 12);
      k.cone(0.09, 0.26, U.steelL, [0, 0.68, 0.98], [PI / 2, 0, 0], 10);
      k.detailOnly(() => { for (const [z, r] of [[0.92, 0.07], [0.99, 0.05]] as Array<[number, number]>) k.cyl(r, r, 0.02, U.steelD, [0, 0.68, z], [PI / 2, 0, 0], 10); });
      // the grin: dark mouth band with a row of steel teeth along the top
      k.tube([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((x): V3 => [x, 0.54 + x * x * 0.6, hullZ(x, 0.56) + 0.02]), 0.05, MOUTH);
      for (const x of [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24]) k.cone(0.03, 0.08, U.white, [x, 0.53 + x * x * 0.6, hullZ(x, 0.56) + 0.04], [PI, 0, 0], 4);
      // angry eyes with heavy steel visor brows
      k.eyes([0, 0.86, hullZ(0.22, 0.86) + 0.02], 0.22, 0.09, { iris: '#ffcf2a', angry: -0.7, brow: HULL_D, browW: 0.17 });
      // rivets, hatch and twin exhausts on the back
      k.detailOnly(() => { for (const sx of [1, -1]) k.bolts([sx * 0.3, 0.8, 0.5], [sx * 0.34, 0.8, -0.5], 5, U.steelL, 0.025); });
      k.cyl(0.13, 0.13, 0.04, HULL_D, [0, 1.0, 0.36], [-0.12, 0, 0], 12);
      dot(k, 0.05, U.gold, [0, 1.02, 0.36], [1, 0.5, 1]);
      for (const sx of [1, -1]) {
        k.cyl(0.05, 0.06, 0.22, U.iron, [sx * 0.14, 0.96, -0.55], [-0.5, 0, 0], 8);
        k.torus(0.05, 0.015, G, [sx * 0.14, 1.06, -0.61], [PI / 2 - 0.5, 0, 0], true);
      }
      // tank treads with team fenders
      for (const sx of [1, -1]) {
        k.chunk(0.2, 0.26, 1.1, TREAD, [sx * 0.3, 0.14, 0.02]);
        for (const z of [-0.38, 0, 0.38]) k.cyl(0.1, 0.1, 0.22, U.steel, [sx * 0.3, 0.14, z], [0, 0, PI / 2], 10);
        k.detailOnly(() => { for (let i = 0; i < 7; i++) pbox(k, 0.22, 0.03, 0.05, '#45464f', [sx * 0.3, 0.28, -0.45 + i * 0.15], undefined, 0.01); });
        k.plate(0.26, 0.06, 0.9, T, [sx * 0.31, 0.33, 0.02], undefined, U.gold);
      }
    }),
    part(k, 'head', [0, 0.52, 0.5], () => {
      // the lower jaw: white chin, dark inside, a row of upward teeth
      k.sculpt(0.3, BELLY, [0, 0.42, 0.52], { scale: [0.95, 0.38, 1.0], seg: S(k, 12) });
      k.sculpt(0.24, MOUTH, [0, 0.47, 0.56], { scale: [0.95, 0.2, 0.9], seg: S(k, 10) });
      for (const x of [-0.2, -0.1, 0, 0.1, 0.2]) k.cone(0.03, 0.08, U.white, [x, 0.5, 0.56 + Math.sqrt(Math.max(0, 0.06 - x * x)) * 0.8], undefined, 4);
    }),
    part(k, 'tail', [0, 0.68, -0.78], () => {
      taper(k, [[0, 0.68, -0.72], [0, 0.7, -0.95], [0, 0.74, -1.12]], 0.16, 0.08, HULL, false);
      k.cyl(0.13, 0.13, 0.05, T, [0, 0.69, -0.86], [PI / 2, 0, 0], 12);
      // caudal fin: big upper lobe, small lower lobe
      k.flat([[0, 0], [-0.32, 0.5], [-0.22, 0.52], [0.08, 0.08], [-0.05, -0.32], [-0.12, -0.3]], 0.06, HULL_D, [0, 0.74, -1.1], [0, -PI / 2, 0]);
      k.flat([[-0.05, 0.12], [-0.3, 0.48], [-0.24, 0.5]], 0.07, T, [0, 0.74, -1.1], [0, -PI / 2, 0]);
    }),
  ];
}
const mechaShark: ModelDef = {
  gait: { legLen: 0.3, swing: 0.5 }, build: sharkParts, height: 1.5, scale: 1.3, debris: [HULL, T, U.steel], death: 'shatter',
  anim(s, o) {
    const m = s.move, idle = 1 - m;
    const a = strike(s, 0.45);
    const rumble = sin(s.phase * 4) * 0.012 * m + sin(s.time * 30) * 0.004;
    o.body = {
      ry: sin(s.time * 3 + s.seed) * 0.06 * m, rx: -a * 0.15 + 0.03 * m + sin(s.time * 1.8) * 0.02 * idle,
      py: (1 - s.deploy) * -1.2 + rumble + Math.abs(sin(s.time * 1.8 + s.seed)) * 0.02 * idle, pz: Math.max(0, a) * 0.1,
    };
    // the chomp: gape wide on the wind-up, snap shut on the hit
    o.head = { rx: Math.max(0, -a) * 1.4 + Math.max(0, a) * 0.1 + sin(s.time * 2.2) * 0.05 * idle };
    o.tail = { ry: sin(s.time * (4 + m * 4) + s.seed * 3) * 0.35 };
    follow(o, 'head', [0, 0.52, 0.5], 'body', SHARK_B);
    follow(o, 'tail', [0, 0.68, -0.78], 'body', SHARK_B);
  },
};

export const UNIT_MODELS_G4: Record<string, ModelDef> = { sabreTooth, ninjaFrog, jetpackChimp, woollyMammoth, thunderRhino, mechaShark };
