// Ultra graphics update: rebuilt models, group 2 (see README.md in this folder).
// alienSwarm, raptorRider, gooMonster (+ smallGoo), ratPack, cyberYeti, skateGoblins,
// graffitiKid, pogoBot, fireflyDrones.
import * as THREE from 'three';
import { C, type Kit, type ModelDef, type PartSpec } from '../kit';
import { cos, G, P, part, PI, punchBody, sin, strike, T, TD, TL, U, walk, type V3 } from './common';

// ------------------------------------------------------------------ local helpers
type AddFn = (geo: THREE.BufferGeometry, color: string, at: V3, rot?: V3, scale?: V3, glow?: boolean, boxy?: boolean) => Kit;
/** Kit.add with my own (cheaper) geometry */
const addGeo = (k: Kit, geo: THREE.BufferGeometry, color: string, at: V3, rot?: V3, scale?: V3, glow = false) =>
  (k as unknown as { add: AddFn }).add.call(k, geo, color, at, rot, scale, glow, false);
const hi = (k: Kit) => k.detail === 'high';
/** segment count: n on high, ~60% on low */
const sg = (k: Kit, n: number, min = 5) => (hi(k) ? n : Math.max(min, Math.round(n * 0.6)));
/** a sphere with a chosen segment count (small balls: eyes, glints, spots, beads) */
function ball(k: Kit, r: number, color: string, at: V3, scale?: V3, glow = false, seg = 8) {
  const w = sg(k, seg, 5);
  addGeo(k, new THREE.SphereGeometry(r, w, Math.max(3, Math.round(w * 0.65))), color, at, undefined, scale, glow);
}
/** organic mass with a chosen segment count */
function blobby(k: Kit, r: number, color: string, at: V3, o: { scale?: V3; taper?: number; bulge?: number; flat?: number; rot?: V3 } = {}, seg = 0) {
  const n = seg || (r < 0.1 ? 8 : r < 0.2 ? 10 : r < 0.32 ? 12 : 14);
  k.sculpt(r, color, at, { ...o, seg: sg(k, n, 6) });
}
/** tapered rod from a to b */
function rod(k: Kit, a: V3, b: V3, r0: number, r1: number, color: string, seg = 7, glow = false) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  const mid = va.add(vb).multiplyScalar(0.5);
  k.cyl(r1, r0, len, color, [mid.x, mid.y, mid.z], [e.x, e.y, e.z], sg(k, seg, 5), glow);
}
/** cone pointing from a to b (claws, spikes, horns, teeth) */
function spike(k: Kit, a: V3, b: V3, r: number, color: string, seg = 6) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  const mid = va.add(vb).multiplyScalar(0.5);
  k.cone(r, len, color, [mid.x, mid.y, mid.z], [e.x, e.y, e.z], sg(k, seg, 4));
}
/** a curved horn: tapering segments along a bend, a cone at the tip */
function horn(k: Kit, pts: V3[], r: number, color: string, seg = 6) {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) spike(k, pts[i], pts[i + 1], r * (1 - i / n) + 0.005, color, seg);
    else rod(k, pts[i], pts[i + 1], r * (1 - i / n), r * (1 - (i + 1) / n), color, seg);
  }
}
/** torus with fewer segments */
function ring(k: Kit, r: number, tube: number, color: string, at: V3, rot?: V3, glow = false) {
  addGeo(k, new THREE.TorusGeometry(r, tube, sg(k, 5, 4), sg(k, 14, 8)), color, at, rot, undefined, glow);
}
/** dome / cap (part of a sphere) with fewer segments */
function cap(k: Kit, r: number, color: string, at: V3, thetaLen: number, scale?: V3, rot?: V3) {
  addGeo(k, new THREE.SphereGeometry(r, sg(k, 14, 8), sg(k, 6, 4), 0, PI * 2, 0, thetaLen), color, at, rot, scale);
}
/** toothy grin: dark mouth, a row of teeth */
function grin(k: Kit, at: V3, w: number, rot?: V3) {
  k.box(w, w * 0.36, w * 0.14, '#3a1018', at, rot, false, hi(k) ? w * 0.1 : 0);
  k.box(w * 0.84, w * 0.13, w * 0.12, '#ffffff', [at[0], at[1] + w * 0.07, at[2] + w * 0.04], rot, false, 0);
}
/** bevelled box on high, sharp box on low */
const bx = (k: Kit, w: number, h: number, d: number, color: string, at: V3, rot?: V3, r = -1) => k.box(w, h, d, color, at, rot, false, hi(k) && Math.min(w, h, d) >= 0.06 ? r : 0);
/** chunky block: heavy bevel on high, sharp on low */
const cbox = (k: Kit, w: number, h: number, d: number, color: string, at: V3, rot?: V3) => bx(k, w, h, d, color, at, rot, Math.min(w, h, d) * 0.32);
/** armour plate with rivets on high, a plain block on low */
const pl = (k: Kit, w: number, h: number, d: number, color: string, at: V3, rot?: V3, rivet?: string) => (hi(k) ? k.plate(w, h, d, color, at, rot, rivet) : bx(k, w, h, d, color, at, rot, 0));
/** sharp-edged small block (12 triangles) */
const blk = (k: Kit, w: number, h: number, d: number, color: string, at: V3, rot?: V3) => k.box(w, h, d, color, at, rot, false, 0);
/** hanging goo drip: tapered neck and a round bead */
function drop(k: Kit, r: number, len: number, color: string, at: V3) {
  rod(k, at, [at[0], at[1] - len, at[2]], r * 0.75, r * 0.5, color, 6);
  ball(k, r, color, [at[0], at[1] - len - r * 0.3, at[2]], [1, 1.2, 1], false, 7);
}
/** cartoon eyes (cheaper than k.eyes): white, iris, pupil, glint, brows (angry > 0: low in the middle) */
function toonEyes(k: Kit, at: V3, spacing: number, r: number, o: { iris?: string; angry?: number; brow?: string; lid?: string } = {}) {
  for (const sx of [1, -1]) {
    const x = at[0] + sx * spacing, y = at[1], z = at[2];
    ball(k, r, '#fbfbf6', [x, y, z], [1, 1.15, 0.6], false, 10);
    ball(k, r * 0.62, o.iris ?? '#4a2e1e', [x - sx * r * 0.08, y - r * 0.05, z + r * 0.42], [1, 1.1, 0.5], false, 8);
    ball(k, r * 0.34, '#120d12', [x - sx * r * 0.08, y - r * 0.05, z + r * 0.6], [1, 1.1, 0.4], false, 6);
    ball(k, r * 0.17, '#ffffff', [x - sx * r * 0.08 + r * 0.22, y + r * 0.24, z + r * 0.68], [1, 1, 0.4], true, 5);
    if (o.lid) cap(k, r * 1.06, o.lid, [x, y, z], PI * 0.36, [1, 1.15, 0.66]);
    if (o.brow) {
      const a = (o.angry ?? 0) * 0.45;
      k.box(r * 2.3, r * 0.5, r * 0.6, o.brow, [x, y + r * 1.3 - Math.abs(a) * r * 0.2, z + r * 0.2], [0, 0, sx * a], false, hi(k) ? r * 0.15 : 0);
    }
  }
}
/** a glossy creature eye: big dark ball, glowing iris ring, pupil, white glints */
function bugEye(k: Kit, at: V3, r: number, rim: string, ballC = '#0d2a14', dir = 0) {
  ball(k, r, ballC, at, [1, 1.05, 0.8], false, 10);
  ball(k, r * 0.72, rim, [at[0] + dir * r * 0.05, at[1] - r * 0.06, at[2] + r * 0.46], [1, 1, 0.45], true, 9);
  ball(k, r * 0.34, '#06120a', [at[0] + dir * r * 0.05, at[1] - r * 0.06, at[2] + r * 0.68], [1, 1, 0.4], false, 7);
  ball(k, r * 0.2, '#ffffff', [at[0] + r * 0.3, at[1] + r * 0.36, at[2] + r * 0.6], [1, 1, 0.5], true, 5);
  k.detailOnly(() => ball(k, r * 0.1, '#ffffff', [at[0] - r * 0.22, at[1] - r * 0.3, at[2] + r * 0.66], [1, 1, 0.5], true, 4));
}

// ================================================================== Alien Swarm
// Concept: chubby purple bug-alien, huge glossy green eyes, a light armour crest running
// from the brow down the back (team), horns and back spikes, glowing lime spots, open fanged
// mouth, six legs with armoured (team) lower sleeves and dark claws. Spawns 6 at once: light.
const AP = '#8b3fd1', APD = '#5d2296', APL = '#b36cf0', LIME = '#a8ff3a', CLAW = '#3b3352', BELLY = '#e6dcf2';
function alienParts(k: Kit): PartSpec[] {
  const leg = (sx: number, i: number) => {
    const z = [0.3, 0.0, -0.3][i];
    const spread = [0.35, 0, -0.35][i];
    const hip: V3 = [sx * 0.4, 0.5, z];
    const knee: V3 = [sx * 0.78, 0.72, z + spread * 0.5];
    const ank: V3 = [sx * 0.94, 0.34, z + spread * 0.75];
    const foot: V3 = [sx * 0.98, 0.0, z + spread * 0.85];
    rod(k, hip, knee, 0.1, 0.085, AP, 6);
    ball(k, 0.1, APD, knee, undefined, false, 6);
    rod(k, knee, ank, 0.115, 0.1, T, 6); // armoured sleeve (team)
    k.cyl(0.12, 0.12, 0.05, TL, [ank[0], ank[1] + 0.02, ank[2]], undefined, sg(k, 7));
    k.detailOnly(() => ball(k, 0.04, LIME, [knee[0] * 0.5 + ank[0] * 0.5 + sx * 0.09, knee[1] * 0.5 + ank[1] * 0.5, knee[2] * 0.5 + ank[2] * 0.5 + 0.02], [0.7, 1.5, 0.7], true, 5));
    spike(k, [ank[0], ank[1] + 0.02, ank[2]], foot, 0.1, CLAW, 6); // big dark claw
  };
  return [
    part(k, 'body', [0, 0.5, 0], () => {
      // carapace: a big round shell, pale ribbed belly
      blobby(k, 0.56, AP, [0, 0.66, -0.12], { scale: [1.08, 0.82, 1.18], bulge: 0.05, taper: 0.8 }, 12);
      blobby(k, 0.42, BELLY, [0, 0.42, -0.1], { scale: [1.05, 0.5, 1.15] }, 9);
      k.detailOnly(() => { for (const z of [0.1, -0.16]) rod(k, [-0.42, 0.36, z], [0.42, 0.36, z], 0.04, 0.04, '#c9bbdc', 5); });
      // head: wide, slightly pear-shaped, hanging in front
      blobby(k, 0.38, AP, [0, 0.56, 0.36], { scale: [1.2, 0.95, 0.95], taper: 1.1, bulge: 0.15 }, 11);
      blobby(k, 0.2, APD, [0, 0.4, 0.58], { scale: [1.35, 0.6, 0.8] }, 8); // jaw
      for (const sx of [1, -1]) bugEye(k, [sx * 0.2, 0.62, 0.6], 0.18, LIME, '#1d6b2c', -sx);
      // open fanged mouth
      ball(k, 0.13, '#4a0b28', [0, 0.4, 0.7], [1.25, 0.6, 0.4], false, 8);
      k.detailOnly(() => ball(k, 0.07, '#e0507a', [0, 0.37, 0.73], [1.3, 0.5, 0.4], false, 6));
      for (const sx of [1, -1]) {
        spike(k, [sx * 0.1, 0.46, 0.73], [sx * 0.085, 0.29, 0.77], 0.036, '#fff1c8', 5);
        k.detailOnly(() => spike(k, [sx * 0.04, 0.33, 0.74], [sx * 0.04, 0.42, 0.76], 0.022, '#fff1c8', 4));
      }
      // team armour crest: brow plate + plates along the spine
      cbox(k, 0.28, 0.22, 0.12, T, [0, 0.84, 0.54], [-0.6, 0, 0]);
      k.flat([[-0.1, 0], [0.1, 0], [0, -0.13]], 0.05, TD, [0, 0.76, 0.62], [-0.55, 0, 0]);
      cbox(k, 0.42, 0.14, 0.34, T, [0, 1.02, 0.26], [-0.3, 0, 0]);
      cbox(k, 0.5, 0.14, 0.38, T, [0, 1.1, -0.08], [0.05, 0, 0]);
      cbox(k, 0.42, 0.14, 0.34, T, [0, 1.0, -0.44], [0.45, 0, 0]);
      spike(k, [0, 0.92, -0.58], [0, 0.66, -0.94], 0.14, TD, 5); // tail point of the crest
      // horns and back spikes
      for (const sx of [1, -1]) {
        horn(k, [[sx * 0.3, 0.82, 0.38], [sx * 0.42, 0.98, 0.34], [sx * 0.44, 1.12, 0.22]], 0.08, APL, 6);
        spike(k, [sx * 0.42, 0.98, 0.0], [sx * 0.62, 1.12, -0.2], 0.09, APL, 5);
        spike(k, [sx * 0.4, 0.92, -0.36], [sx * 0.56, 1.0, -0.62], 0.08, APL, 5);
        blobby(k, 0.12, AP, [sx * 0.42, 0.5, 0.4], { scale: [0.8, 0.9, 1] }, 7); // cheeks
      }
      // glowing lime spots on the shell
      for (const [x, y, z, r] of [[0.3, 0.95, 0.1, 0.09], [-0.3, 0.95, 0.1, 0.09], [0.44, 0.82, -0.26, 0.08], [-0.44, 0.82, -0.26, 0.08], [0.24, 0.92, -0.56, 0.065], [-0.24, 0.92, -0.56, 0.065], [0.5, 0.66, 0.08, 0.06], [-0.5, 0.66, 0.08, 0.06]] as Array<[number, number, number, number]>) {
        ball(k, r, LIME, [x, y, z], [1, 0.45, 1], true, 6);
      }
    }),
    part(k, 'legsA', [0, 0.45, 0], () => { leg(1, 0); leg(-1, 1); leg(1, 2); }),
    part(k, 'legsB', [0, 0.45, 0], () => { leg(-1, 0); leg(1, 1); leg(-1, 2); }),
  ];
}

const alienSwarm: ModelDef = {
  gait: { legLen: 0.5, swing: 0.4 }, build: alienParts, height: 1.2, scale: 1.7, debris: [AP, LIME, C.panel], death: 'pop',
  anim(s, o) {
    // skitter: leg sets alternate with distance walked (+ a little idle twitch)
    const f = s.phase * 1.0 + (1 - s.move) * s.time * 6 + s.seed * 10;
    const m = Math.max(0.2, s.move);
    o.legsA = { rx: sin(f) * 0.35 * m, py: Math.max(0, sin(f)) * 0.08 * m };
    o.legsB = { rx: -sin(f) * 0.35 * m, py: Math.max(0, -sin(f)) * 0.08 * m };
    const a = strike(s, 0.3);
    // lunge bite: crouch back, then snap forward and down
    o.body = {
      py: Math.abs(sin(f)) * 0.05 * m - Math.max(0, -a) * 0.1, pz: a * 0.3, rx: a * 0.35,
      rz: sin(f * 0.5) * 0.06, ry: sin(s.time * 1.3 + s.seed * 7) * 0.08 * (1 - s.move),
      sy: 1 + sin(f) * 0.04 * m - Math.max(0, -a) * 0.1, sz: 1 - a * 0.1,
    };
  },
};

// ================================================================== Raptor Rider
// Concept: a robo-raptor with light armour plates (team) over a dark frame, orange stripes,
// glowing red eyes, a big toothy open jaw, digitigrade legs and a long segmented tail; a grinning
// goblin rider with orange goggles, leather jacket and a big backpack, on a team saddle.
const FRAME = '#3a3d47', FRAMED = '#262830', ORANGE = '#ff8a1f', GOB = '#7fc23a', GOBD = '#4f8a1e', EYE_R = '#ff3a2a';
function raptorParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.0, 0], () => {
      // dark frame torso with team armour shells
      blobby(k, 0.5, FRAME, [0, 0.98, 0.05], { scale: [0.78, 0.74, 1.35], bulge: 0.1 }, 14);
      for (const sx of [1, -1]) {
        blobby(k, 0.42, T, [sx * 0.16, 1.08, 0.12], { scale: [0.6, 0.72, 1.3], flat: 0.2, rot: [0, 0, sx * 0.25] });
        pl(k, 0.12, 0.32, 0.44, T, [sx * 0.38, 0.94, -0.28], [0, 0, sx * 0.2]); // haunch plates
        k.cyl(0.14, 0.14, 0.06, FRAMED, [sx * 0.42, 0.92, -0.16], [0, 0, PI / 2], 12);
        k.cyl(0.08, 0.08, 0.07, G, [sx * 0.44, 0.92, -0.16], [0, 0, PI / 2], 12, true); // hip light
        // little T-rex arms with claws
        rod(k, [sx * 0.2, 0.92, 0.6], [sx * 0.24, 0.74, 0.78], 0.06, 0.06, FRAME, 8);
        ball(k, 0.07, U.steel, [sx * 0.2, 0.92, 0.6]);
        for (const dx of [-0.04, 0.04]) spike(k, [sx * 0.24 + dx, 0.74, 0.8], [sx * 0.24 + dx, 0.62, 0.9], 0.03, U.white, 5);
      }
      // orange stripes over the back
      for (const z of [0.38, 0.12, -0.14]) bx(k, 0.56, 0.06, 0.1, ORANGE, [0, 1.32 - Math.abs(z - 0.1) * 0.12, z], [0.1, 0, 0], 0.03);
      k.detailOnly(() => { for (const sx of [1, -1]) k.bolts([sx * 0.36, 1.12, 0.45], [sx * 0.36, 1.12, -0.1], 3, U.steelL); });
      // saddle: team blanket, leather seat, stirrups
      cbox(k, 0.66, 0.08, 0.62, T, [0, 1.36, -0.1], [0.06, 0, 0]);
      bx(k, 0.7, 0.04, 0.66, TL, [0, 1.33, -0.1], [0.06, 0, 0], 0.015);
      blobby(k, 0.26, U.leather, [0, 1.44, -0.12], { scale: [1.0, 0.4, 1.15], flat: 0.2 });
      bx(k, 0.14, 0.14, 0.08, U.leatherD, [0, 1.52, 0.14], [0.3, 0, 0], 0.03); // pommel
      for (const sx of [1, -1]) { bx(k, 0.03, 0.3, 0.04, U.leatherD, [sx * 0.33, 1.2, -0.06], [0, 0, sx * 0.15], 0.01); k.detailOnly(() => ring(k, 0.05, 0.016, U.steel, [sx * 0.36, 1.04, -0.04], [0, PI / 2, 0])); }
      // goblin rider: legs astride, leather jacket, team scarf, backpack
      for (const sx of [1, -1]) {
        blobby(k, 0.11, '#4a3a2e', [sx * 0.26, 1.42, 0.0], { scale: [0.9, 0.8, 1.5] });
        blobby(k, 0.1, U.leatherD, [sx * 0.34, 1.08, 0.08], { scale: [0.8, 0.7, 1.4], bulge: 0.2 }, 8);
      }
      blobby(k, 0.24, U.leather, [0, 1.7, -0.08], { scale: [1.0, 1.05, 0.85], taper: 0.85, bulge: 0.1 });
      bx(k, 0.2, 0.05, 0.03, U.leatherD, [0, 1.58, 0.13], undefined, 0.01);
      bx(k, 0.05, 0.34, 0.03, U.leatherD, [0.08, 1.72, 0.12], [0, 0, 0.5], 0.01); // strap
      ring(k, 0.15, 0.06, T, [0, 1.88, -0.06], [PI / 2 + 0.1, 0, 0]); // team scarf
      blobby(k, 0.07, T, [-0.1, 1.82, -0.24], { scale: [0.8, 1.6, 0.5] }); // scarf tail
      // big backpack (team flap)
      cbox(k, 0.36, 0.38, 0.22, '#6e4428', [0, 1.74, -0.34]);
      pl(k, 0.32, 0.16, 0.06, T, [0, 1.86, -0.45]);
      k.detailOnly(() => { for (const sx of [1, -1]) { bx(k, 0.04, 0.12, 0.03, TL, [sx * 0.1, 1.76, -0.47], undefined, 0.01); k.cyl(0.06, 0.06, 0.28, '#8a5a34', [sx * 0.22, 1.66, -0.34]); } });
      k.cyl(0.08, 0.08, 0.4, '#c8b48a', [0, 1.98, -0.36], [0, 0, PI / 2], 8); // bedroll
      // goblin head: big ears, goggles, grin
      blobby(k, 0.25, GOB, [0, 2.08, 0.04], { scale: [1.12, 1.0, 1.0], taper: 1.15, bulge: 0.1 });
      blobby(k, 0.075, GOBD, [0, 2.04, 0.3], { scale: [0.9, 0.9, 1.4] }); // nose
      toonEyes(k, [0, 2.1, 0.28], 0.1, 0.062, { iris: '#c8281e', angry: 0.8, brow: GOBD });
      grin(k, [0, 1.97, 0.28], 0.2, [0.1, 0, 0]);
      for (const sx of [1, -1]) {
        blobby(k, 0.11, GOB, [sx * 0.34, 2.12, 0.0], { scale: [1.6, 0.5, 0.8], rot: [0, 0, sx * 0.35] });
        spike(k, [sx * 0.44, 2.16, 0.0], [sx * 0.58, 2.25, -0.03], 0.06, GOB, 6);
        blobby(k, 0.06, '#e5a0a0', [sx * 0.34, 2.13, 0.04], { scale: [1.5, 0.4, 0.4], rot: [0, 0, sx * 0.35] });
      }
      // leather cap with team badge + goggles pushed up
      cap(k, 0.27, T, [0, 2.12, 0.02], PI * 0.44, [1.08, 1, 1.05]);
      spike(k, [0, 2.36, -0.02], [0, 2.47, -0.1], 0.06, TD, 5); // helmet spike
      ring(k, 0.272, 0.028, U.leatherD, [0, 2.2, 0.02], [PI / 2, 0, 0], false);
      for (const sx of [1, -1]) {
        k.cyl(0.075, 0.075, 0.07, U.goldD, [sx * 0.1, 2.27, 0.24], [PI / 2 - 0.4, 0, 0], sg(k, 12));
        k.cyl(0.058, 0.058, 0.03, ORANGE, [sx * 0.1, 2.28, 0.28], [PI / 2 - 0.4, 0, 0], sg(k, 12), true);
      }
      // hands on the reins
      for (const sx of [1, -1]) {
        rod(k, [sx * 0.2, 1.78, 0.0], [sx * 0.16, 1.56, 0.26], 0.055, 0.055, U.leather, 8);
        ball(k, 0.065, GOB, [sx * 0.15, 1.53, 0.32]);
      }
      k.detailOnly(() => { for (const sx of [1, -1]) { rod(k, [sx * 0.15, 1.53, 0.34], [sx * 0.12, 1.42, 0.62], 0.014, 0.014, U.leatherD, 4); rod(k, [sx * 0.12, 1.42, 0.62], [sx * 0.16, 1.42, 0.86], 0.014, 0.014, U.leatherD, 4); } });
    }),
    part(k, 'head', [0, 1.2, 0.6], () => {
      // neck: dark core with team armour collar plates
      rod(k, [0, 1.06, 0.48], [0, 1.4, 0.88], 0.17, 0.15, FRAME, 10);
      pl(k, 0.32, 0.12, 0.24, T, [0, 1.3, 0.62], [-0.8, 0, 0]);
      pl(k, 0.3, 0.12, 0.22, T, [0, 1.42, 0.78], [-0.6, 0, 0]);
      bx(k, 0.34, 0.05, 0.07, ORANGE, [0, 1.36, 0.7], [-0.7, 0, 0], 0.02);
      // armoured T-rex skull (team): cranium, long boxy snout, dark nose ridge
      blobby(k, 0.29, T, [0, 1.6, 0.98], { scale: [0.98, 0.78, 1.1], flat: 0.15 }, 13);
      cbox(k, 0.38, 0.2, 0.52, T, [0, 1.56, 1.32], [0.1, 0, 0]);
      cbox(k, 0.3, 0.12, 0.3, T, [0, 1.52, 1.56], [0.1, 0, 0]);
      bx(k, 0.12, 0.06, 0.46, TD, [0, 1.67, 1.3], [0.12, 0, 0], 0.025);
      bx(k, 0.26, 0.06, 0.1, ORANGE, [0, 1.75, 0.92], [0.3, 0, 0], 0.02);
      k.detailOnly(() => { for (const sx of [1, -1]) ball(k, 0.025, FRAMED, [sx * 0.07, 1.58, 1.71], [1, 0.6, 0.5], false, 5); });
      for (const sx of [1, -1]) {
        // angry brow plate over a big glowing red eye
        cbox(k, 0.14, 0.08, 0.26, FRAME, [sx * 0.17, 1.72, 1.1], [0.1, 0, sx * -0.45]);
        ball(k, 0.09, FRAMED, [sx * 0.2, 1.62, 1.13], [0.6, 0.85, 1.1], false, 8);
        ball(k, 0.07, EYE_R, [sx * 0.225, 1.62, 1.15], [0.6, 0.8, 1.05], true, 8);
        k.detailOnly(() => ball(k, 0.022, '#ffe0d0', [sx * 0.255, 1.64, 1.19], undefined, true, 4));
        cbox(k, 0.08, 0.12, 0.2, FRAME, [sx * 0.2, 1.44, 0.9]); // jaw hinge
        k.cyl(0.055, 0.055, 0.04, U.steel, [sx * 0.24, 1.44, 0.9], [0, 0, PI / 2], sg(k, 10));
        // top teeth along the snout
        for (const z of hi(k) ? [1.12, 1.25, 1.38, 1.5, 1.62] : [1.2, 1.45]) spike(k, [sx * 0.14, 1.47, z], [sx * 0.135, 1.36, z + 0.01], 0.032, '#fff3d0', 4);
      }
      // gaping lower jaw: dark frame, team side plates, red mouth, teeth pointing up
      cbox(k, 0.32, 0.1, 0.56, FRAME, [0, 1.25, 1.22], [-0.42, 0, 0]);
      for (const sx of [1, -1]) pl(k, 0.04, 0.12, 0.36, TD, [sx * 0.165, 1.26, 1.18], [-0.42, 0, 0]);
      bx(k, 0.26, 0.05, 0.46, '#a01e2a', [0, 1.33, 1.14], [-0.3, 0, 0], 0.02);
      k.detailOnly(() => ball(k, 0.08, '#e05060', [0, 1.33, 1.2], [1, 0.4, 1.8], false, 6)); // tongue
      for (const sx of [1, -1]) for (const z of hi(k) ? [1.1, 1.24, 1.38] : [1.2]) {
        const y = 1.3 - (z - 1.0) * 0.42;
        spike(k, [sx * 0.12, y, z], [sx * 0.12, y + 0.09, z + 0.01], 0.026, '#fff3d0', 4);
      }
    }),
    part(k, 'tail', [0, 1.0, -0.6], () => {
      const pts: V3[] = [[0, 1.0, -0.5], [0, 1.08, -0.9], [0, 1.16, -1.3], [0, 1.22, -1.65], [0, 1.28, -1.95]];
      const rs = [0.22, 0.17, 0.12, 0.08];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        const mid: V3 = [0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        blobby(k, rs[i], i % 2 === 0 ? T : FRAME, mid, { scale: [0.95, 0.9, 1.4], rot: [-0.15, 0, 0] });
        ring(k, rs[i] * 0.85, 0.03, ORANGE, [0, b[1], b[2]], [0, 0, 0]);
      }
      spike(k, [0, 1.28, -1.95], [0, 1.4, -2.3], 0.07, U.steelL, 6); // blade tip
      k.detailOnly(() => { for (const z of [-0.7, -1.1, -1.48]) spike(k, [0, 1.2 + (-z - 0.7) * 0.06, z], [0, 1.32 + (-z - 0.7) * 0.06, z - 0.08], 0.04, FRAMED, 4); });
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.26, 0.86, 0], () => {
      blobby(k, 0.26, T, [sx * 0.32, 0.74, -0.02], { scale: [0.7, 1.15, 1.05], bulge: 0.1 }); // big armoured thigh
      bx(k, 0.06, 0.3, 0.06, ORANGE, [sx * 0.5, 0.74, 0.08], [0.2, 0, 0], 0.02);
      ball(k, 0.1, U.steel, [sx * 0.33, 0.48, -0.12]); // knee joint
      rod(k, [sx * 0.33, 0.48, -0.12], [sx * 0.32, 0.16, -0.18], 0.08, 0.08, FRAME, 8); // shin, bent back
      pl(k, 0.14, 0.22, 0.08, TD, [sx * 0.33, 0.34, -0.06], [0.2, 0, 0]);
      cbox(k, 0.22, 0.09, 0.3, FRAMED, [sx * 0.32, 0.07, 0.02]); // foot
      for (const dx of [-0.08, 0, 0.08]) spike(k, [sx * 0.32 + dx, 0.08, 0.14], [sx * 0.32 + dx * 1.3, 0.0, 0.32], 0.04, U.white, 5);
      spike(k, [sx * 0.32, 0.12, -0.1], [sx * 0.32, 0.02, -0.24], 0.03, U.white, 4); // dew claw
    })),
  ];
}

const raptorRider: ModelDef = {
  gait: { legLen: 0.86, swing: 0.8 }, build: raptorParts, height: 2.15, scale: 1.3, debris: [C.panel, ORANGE, FRAME, GOB], death: 'shatter',
  anim(s, o) {
    // bounding run: legs nearly together (a hop), the body rises and pitches each bound,
    // the tail swings to balance
    const ph = s.phase;
    o.legL = { rx: sin(ph) * 0.8 * s.move, py: Math.max(0, -cos(ph)) * 0.12 * s.move };
    o.legR = { rx: sin(ph - 0.6) * 0.8 * s.move, py: Math.max(0, -cos(ph - 0.6)) * 0.12 * s.move };
    const lean = s.move * 0.12 + (s.special ? 0.14 : 0);
    const air = Math.max(0, -cos(ph - 0.3));
    const bob = air * 0.22 * s.move;
    const idle = 1 - s.move;
    const breathe = sin(s.time * 2.2 + s.seed * 6) * idle;
    o.body = { py: bob + breathe * 0.02, rx: lean - sin(ph) * 0.06 * s.move, sy: 1 + (air - 0.5) * 0.06 * s.move + breathe * 0.015 };
    o.tail = { ry: sin(ph * 0.5 + s.time) * 0.22, rx: lean + sin(ph) * 0.12 * s.move + breathe * 0.04, py: bob };
    const a = strike(s, 0.4);
    // snap bite: rear the head back (wind-up) then lunge forward and down
    o.head = {
      rx: -a * 0.55 + sin(s.phase) * 0.06 * s.move + lean + breathe * 0.03,
      ry: sin(s.time * 0.8 + s.seed * 9) * 0.18 * idle, pz: a * 0.28, py: bob,
    };
    o.body.rx = (o.body.rx ?? 0) + a * 0.08;
  },
};

// ================================================================== Goo Monster
// Concept: a hulking lime slime, bell-shaped and melting into a puddle, drips everywhere,
// a glowing yellow jack-o-lantern face, team armour plates stuck on its shoulders, a rusty
// gear and bolted scrap in the goo, long droopy arms that drip off the fingers.
const GOO = '#8fe62c', GOOD = '#5fb81a', GOOL = '#c8ff6a', GOOX = '#2f6a10', FACE = '#ffe14d';
function gooParts(k: Kit): PartSpec[] {
  const Z = 0.88;
  const profile: Array<[number, number]> = [[0, 0], [1.14, 0.0], [1.32, 0.08], [1.22, 0.26], [1.02, 0.56], [0.92, 0.9], [0.84, 1.25], [0.68, 1.55], [0.42, 1.76], [0, 1.82]];
  const R = (y: number) => {
    for (let i = 1; i < profile.length; i++) {
      const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
      if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
    }
    return 0;
  };
  const onSkin = (a: number, y: number, out = 0): V3 => { const r = R(y) + out; return [sin(a) * r, y, cos(a) * r * Z]; };
  return [
    part(k, 'body', [0, 0.6, 0], () => {
      k.lathe(profile, GOO, [0, 0, 0], [1, 1, Z]);
      blobby(k, 0.46, GOO, [0, 1.74, 0.04], { scale: [1.05, 0.78, 0.95], taper: 1.1 }); // head lump
      blobby(k, 0.16, GOO, [0.04, 2.08, 0.06], { scale: [1, 1.2, 1] }); // goo top knot
      drop(k, 0.07, 0.2, GOO, [0.04, 2.24, 0.06]);
      for (const sx of [1, -1]) blobby(k, 0.42, GOO, [sx * 0.74, 1.42, 0.0], { scale: [1.12, 0.82, 0.92] }); // shoulders
      // puddle with lumpy rim
      blobby(k, 0.5, GOOD, [0, 0.1, 0], { scale: [2.45, 0.24, 2.1] }, 18);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2 + 0.3; blobby(k, 0.2, GOO, [sin(a) * 1.18, 0.1, cos(a) * 1.0], { scale: [1.2, 0.5, 1.2] }, 8); }
      // glossy highlight lumps
      k.detailOnly(() => {
        for (const [a, y, r] of [[0.7, 1.0, 0.16], [-0.9, 0.75, 0.14], [2.6, 1.0, 0.15], [-2.4, 1.2, 0.13], [1.9, 0.5, 0.12]] as Array<[number, number, number]>) blobby(k, r, GOOL, onSkin(a, y, -r * 0.4), { scale: [1, 1.3, 0.7] }, 8);
      });
      // drips sliding down all round
      const drips: Array<[number, number, number, number]> = [[0.55, 0.64, 0.09, 0.3], [-0.6, 0.72, 0.08, 0.26], [1.4, 0.55, 0.1, 0.25], [-1.35, 0.5, 0.09, 0.3], [2.4, 0.6, 0.09, 0.28], [-2.5, 0.55, 0.09, 0.26], [PI, 0.62, 0.1, 0.3], [0.2, 0.96, 0.07, 0.2], [-0.35, 1.3, 0.06, 0.3], [2.0, 1.1, 0.07, 0.3], [-2.0, 1.2, 0.065, 0.3], [PI + 0.3, 1.4, 0.07, 0.34]];
      for (const [a, y, r, len] of drips) drop(k, r, len, GOO, onSkin(a, y, r * 0.35));
      // face: dark sunken sockets and mouth cavity, glowing yellow eyes and jagged grin
      for (const sx of [1, -1]) {
        blobby(k, 0.2, GOOX, [sx * 0.21, 1.5, 0.64], { scale: [1.25, 0.72, 0.55], rot: [0, 0, sx * 0.3] });
        k.flat([[sx * -0.02, 0.0], [sx * 0.3, 0.12], [sx * 0.26, -0.1], [sx * 0.06, -0.11]], 0.05, FACE, [sx * 0.07, 1.5, 0.74], [-0.3, sx * 0.32, 0], true);
      }
      const mouth: Array<[number, number]> = [[-0.4, 0.1], [-0.3, -0.02], [-0.2, 0.08], [-0.1, -0.03], [0, 0.07], [0.1, -0.03], [0.2, 0.08], [0.3, -0.02], [0.4, 0.1], [0.32, -0.14], [0.18, -0.24], [0.1, -0.16], [0, -0.26], [-0.1, -0.16], [-0.18, -0.24], [-0.32, -0.14]];
      blobby(k, 0.36, GOOX, [0, 1.14, 0.62], { scale: [1.35, 0.6, 0.5] });
      k.flat(mouth, 0.06, FACE, [0, 1.16, 0.76], [-0.25, 0, 0], true);
      // team armour plates stuck in the shoulders and back
      for (const sx of [1, -1]) {
        pl(k, 0.75, 0.54, 0.16, T, [sx * 0.9, 1.72, 0.08], [0.2, sx * 0.7, sx * 0.55], U.steelL);
        pl(k, 0.63, 0.45, 0.14, T, [sx * 0.72, 1.78, -0.4], [-0.4, sx * 2.4, sx * 0.5], U.steelL);
        bx(k, 0.45, 0.07, 0.1, TD, [sx * 0.92, 1.42, 0.16], [0.2, sx * 0.7, sx * 0.55], 0.02);
      }
      pl(k, 0.75, 0.6, 0.14, T, [0.1, 1.36, -0.84], [0.1, PI - 0.2, -0.15], U.steelL);
      // a team helmet plate jammed on top of the head, with a rim and a crest
      cap(k, 0.5, T, [0, 1.8, 0.02], PI * 0.34, [1.02, 0.78, 0.96], [-0.08, 0, 0.1]);
      ring(k, 0.43, 0.035, TD, [0.02, 1.98, 0.0], [PI / 2 - 0.08, 0, 0.1]);
      bx(k, 0.1, 0.1, 0.62, TD, [0.02, 2.17, -0.02], [-0.08, 0, 0.1], 0.03);
      k.detailOnly(() => k.bolts([-0.36, 1.98, 0.22], [0.38, 2.02, 0.22], 4, U.steelL));
      pl(k, 0.48, 0.34, 0.1, TD, [-0.38, 0.84, -0.88], [0, PI + 0.3, 0.35], U.steelL);
      // rusty gears and bolted scrap
      k.gear(0.22, 0.08, 9, '#8a5a34', onSkin(-0.25, 0.62, 0.02), [-0.12, -0.25, 0.2]);
      k.gear(0.24, 0.08, 9, '#8a5a34', onSkin(PI - 0.2, 1.05, 0.02), [0.1, PI - 0.2, 0.3]);
      pl(k, 0.3, 0.16, 0.08, U.steel, onSkin(0.55, 0.85, 0.02), [0, 0.55, 0.45], U.steelD);
      cbox(k, 0.22, 0.14, 0.12, U.steelD, onSkin(-1.0, 1.08, 0.02), [0.4, -0.9, 0.3]);
      k.detailOnly(() => { k.cyl(0.03, 0.03, 0.24, U.steelD, onSkin(1.9, 1.3, 0.05), [0.4, 0, 1.1], 6); ball(k, 0.05, U.steel, onSkin(-1.9, 0.4, 0.02)); });
    }),
    // droopy arms hanging from the shoulders, team bracer, drips off the fingers
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.8, 1.4, 0], () => {
      rod(k, [sx * 0.82, 1.42, 0.05], [sx * 1.2, 0.78, 0.18], 0.25, 0.22, GOO, 10);
      blobby(k, 0.3, GOO, [sx * 1.26, 0.62, 0.22], { scale: [1.05, 1.1, 1.05], taper: 1.2 });
      for (const [dx, dz, len] of [[-0.14, 0.14, 0.26], [0.05, 0.24, 0.2], [0.16, 0.04, 0.32], [-0.02, -0.1, 0.22]]) drop(k, 0.08, len, GOO, [sx * 1.26 + sx * dx, 0.44, 0.22 + dz]);
      k.cyl(0.25, 0.27, 0.16, T, [sx * 1.08, 0.98, 0.14], [0, 0, sx * 0.5], 12); // team bracer (a cuff stuck in the goo)
      k.cyl(0.26, 0.26, 0.04, TL, [sx * 1.05, 1.04, 0.14], [0, 0, sx * 0.5], 12);
      k.detailOnly(() => k.bolts([sx * 1.02, 1.02, 0.39], [sx * 1.14, 0.92, 0.39], 2, U.steelL));
    })),
  ];
}

const gooMonster: ModelDef = {
  gait: { legLen: 0.7, swing: 0.5 }, build: gooParts, height: 1.95, scale: 0.98, debris: [GOO, C.panel], death: 'splat',
  anim(s, o) {
    const t = s.time * 4 + s.seed * 9;
    const sq = sin(t) * 0.06 + sin(s.phase * 2) * 0.06 * s.move;
    const a = strike(s, 0.5);
    // double-arm slam: arms rise on the wind-up then smash down, the body stretches up and squashes
    o.body = { sx: 1 + sq - a * 0.05, sy: 1 - sq + a * 0.12, sz: 1 + sq, rz: sin(s.phase) * 0.07 * s.move, rx: a * 0.12, ry: sin(s.time * 0.7 + s.seed * 9) * 0.06 * (1 - s.move) };
    o.armL = { rx: -a * 1.3 + sin(t * 1.3) * 0.12 + sin(s.phase) * 0.2 * s.move, sy: 1 + sq, rz: sin(t * 0.9) * 0.06 };
    o.armR = { rx: -a * 1.3 - sin(t * 1.2) * 0.12 - sin(s.phase) * 0.2 * s.move, sy: 1 + sq, rz: -sin(t * 0.8) * 0.06 };
  },
};

// ================================================================== Sewer Rats
// Chunky sewer rat: big head, huge pink ears, buck teeth, mean red eyes, a team bandana
// tied on the head, a spiked team collar and a team stripe painted down its back.
const RAT = '#a89cae', RATD = '#6e6280', RATL = '#d8ccd8', PINK = '#ff9fb0', PINKD = '#e0707f';
function ratParts(k: Kit): PartSpec[] {
  const leg = (sx: number, z: number, front: boolean) => {
    const hip: V3 = [sx * 0.2, 0.32, z];
    const paw: V3 = [sx * 0.27, 0.05, z + (front ? 0.08 : 0.02)];
    blobby(k, front ? 0.09 : 0.12, RAT, [sx * 0.21, 0.27, z], { scale: [0.9, 1.2, 1.1] }, 8);
    rod(k, hip, paw, 0.055, 0.04, RATD, 6);
    blobby(k, 0.06, PINK, [paw[0], 0.04, paw[2] + 0.04], { scale: [1.1, 0.55, 1.5] }, 7);
    k.detailOnly(() => { for (const dx of [-0.03, 0.03]) ball(k, 0.018, '#fff3e0', [paw[0] + dx, 0.03, paw[2] + 0.12], undefined, false, 4); });
  };
  return [
    part(k, 'body', [0, 0.35, 0], () => {
      // pear body: grey fur, darker back, pale belly
      blobby(k, 0.34, RAT, [0, 0.42, -0.1], { scale: [1.0, 0.86, 1.35], taper: 1.15 }, 13);
      blobby(k, 0.26, RATL, [0, 0.32, 0.02], { scale: [0.95, 0.6, 1.2] }, 9);
      k.tufts([0, 0.66, -0.3], 4, 0.05, 0.14, RATD, [0, 0.6, -1], 0.6, 3);
      // team war-paint stripe down the back + a little team saddle patch
      // team vest/blanket draped over most of the back, light trim, stripe and a strap
      cap(k, 0.37, T, [0, 0.42, -0.12], PI * 0.36, [1.06, 0.88, 1.38], [0.08, 0, 0]);
      ring(k, 0.34, 0.03, TL, [0, 0.57, -0.13], [PI / 2 + 0.08, 0, 0]);
      bx(k, 0.12, 0.04, 0.7, TD, [0, 0.74, -0.14], [0.12, 0, 0], 0.02);
      k.detailOnly(() => { for (const sx of [1, -1]) k.bolts([sx * 0.16, 0.72, 0.02], [sx * 0.16, 0.7, -0.32], 3, U.steelL, 0.025); });
      // head: big and wedge-shaped with a long snout
      blobby(k, 0.25, RAT, [0, 0.54, 0.36], { scale: [1.05, 0.95, 1.05], taper: 1.12 }, 12);
      blobby(k, 0.14, RAT, [0, 0.47, 0.6], { scale: [0.95, 0.8, 1.35], bulge: 0.1 }, 9);
      blobby(k, 0.1, RATL, [0, 0.4, 0.58], { scale: [1.1, 0.6, 1.2] }, 8); // chin
      ball(k, 0.05, PINKD, [0, 0.5, 0.79], [1.2, 0.9, 0.9], false, 7); // nose
      for (const sx of [1, -1]) bx(k, 0.045, 0.07, 0.02, '#fffbe8', [sx * 0.026, 0.38, 0.71], [0.1, 0, 0], 0.01); // buck teeth
      toonEyes(k, [0, 0.6, 0.57], 0.105, 0.064, { iris: '#ff2a2a', angry: 0.7, brow: RATD });
      for (const sx of [1, -1]) {
        // big round ears
        blobby(k, 0.15, RAT, [sx * 0.2, 0.78, 0.28], { scale: [1, 1, 0.32], rot: [0, sx * 0.4, sx * -0.3] }, 10);
        blobby(k, 0.11, PINK, [sx * 0.21, 0.78, 0.31], { scale: [1, 1, 0.3], rot: [0, sx * 0.4, sx * -0.3] }, 8);
        k.detailOnly(() => { for (const dy of [0.02, -0.02]) rod(k, [sx * 0.07, 0.48 + dy, 0.7], [sx * 0.26, 0.5 + dy * 3, 0.68], 0.006, 0.004, '#f4f1ea', 3); }); // whiskers
      }
      // team bandana tied over the head, knot and tails behind
      cap(k, 0.265, T, [0, 0.55, 0.34], PI * 0.42, [1.1, 1, 1.1], [-0.25, 0, 0]);
      ball(k, 0.075, TD, [0, 0.68, 0.1], undefined, false, 7);
      for (const sx of [1, -1]) blobby(k, 0.08, T, [sx * 0.09, 0.66, -0.02], { scale: [0.6, 0.4, 1.7], rot: [0.5, sx * 0.4, 0] }, 7);
      k.detailOnly(() => { ball(k, 0.025, U.white, [0.1, 0.74, 0.44]); ball(k, 0.025, U.white, [-0.12, 0.76, 0.38]); });
      // spiked team collar
      ring(k, 0.2, 0.045, TD, [0, 0.46, 0.2], [PI / 2 - 0.5, 0, 0]);
      for (const a of hi(k) ? [-1.2, -0.6, 0, 0.6, 1.2] : [-0.8, 0, 0.8]) spike(k, [sin(a) * 0.22, 0.46 + cos(a) * 0.1, 0.2 + cos(a) * 0.1], [sin(a) * 0.3, 0.48 + cos(a) * 0.14, 0.24 + cos(a) * 0.14], 0.025, U.steelL, 4);
      // long pink tail with rings
      const tp: V3[] = [[0, 0.4, -0.5], [0.06, 0.33, -0.78], [-0.08, 0.38, -1.02], [0, 0.55, -1.18], [0.06, 0.68, -1.12]];
      for (let i = 0; i < tp.length - 1; i++) rod(k, tp[i], tp[i + 1], 0.05 - i * 0.01, 0.04 - i * 0.008, PINK, 6);
      k.detailOnly(() => { for (let i = 1; i < 3; i++) ring(k, 0.045 - i * 0.008, 0.008, PINKD, tp[i], [PI / 2, 0, 0]); });
    }),
    part(k, 'legsA', [0, 0.32, 0], () => { leg(1, 0.22, true); leg(-1, -0.24, false); }),
    part(k, 'legsB', [0, 0.32, 0], () => { leg(-1, 0.22, true); leg(1, -0.24, false); }),
  ];
}
const ratPack: ModelDef = {
  gait: { legLen: 0.3, swing: 0.5 }, build: ratParts, height: 0.8, scale: 1.55, debris: [RAT, PINK, C.panel], death: 'pop',
  anim(s, o) {
    const f = s.phase + (1 - s.move) * s.time * 3, m = Math.max(0.15, s.move);
    o.legsA = { rx: sin(f) * 0.55 * m, py: Math.max(0, sin(f)) * 0.04 * m };
    o.legsB = { rx: -sin(f) * 0.55 * m, py: Math.max(0, -sin(f)) * 0.04 * m };
    const a = strike(s, 0.3);
    const idle = 1 - s.move;
    // sniff-sniff idle, scurrying bob, and a lunging bite
    o.body = {
      py: Math.abs(sin(f)) * 0.05 * m, rx: a * 0.3 - Math.max(0, -a) * 0.2 + sin(s.time * 9 + s.seed * 5) * 0.03 * idle,
      pz: a * 0.2, rz: sin(f * 0.5) * 0.06 * m, ry: sin(s.time * 1.1 + s.seed * 8) * 0.15 * idle,
    };
  },
};

// ================================================================== Cyber Yeti
// A hulking snow-yeti with a cybernetic arm: shaggy pale fur, blue-grey face with a glowing team
// visor and fangs, curled horns, a team armour harness and power pack on the back, a team
// pauldron and a giant team gauntlet with ice-crystal knuckles, and a huge furry fist.
const FUR = '#eef3fa', FURD = '#bccbe2', FURS = '#93a6c6', FACEY = '#6f82a8', ICE = '#8ff0ff', HORN = '#4e5668';
function yetiParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 1.1, 0], () => {
      // huge furry torso (wide shoulders, belly), shaggy tufts
      blobby(k, 0.74, FUR, [0, 1.52, -0.02], { scale: [1.2, 0.98, 0.9], taper: 0.78, bulge: 0.12 }, 16);
      blobby(k, 0.48, FURD, [0, 1.22, 0.3], { scale: [1.0, 0.95, 0.6], bulge: 0.1 }, 12); // belly
      blobby(k, 0.5, FUR, [0, 0.98, 0], { scale: [1.1, 0.6, 0.95] }, 12); // hips
      k.tufts([0, 2.12, -0.2], 6, 0.09, 0.3, FUR, [0, 0.8, -0.6], 0.8, 2);
      k.tufts([0, 1.3, 0.52], 4, 0.07, 0.2, FURD, [0, -0.6, 1], 0.7, 5);
      for (const sx of [1, -1]) k.tufts([sx * 0.78, 1.5, -0.05], 3, 0.08, 0.22, FUR, [sx, -0.3, -0.3], 0.6, 4 + sx);
      // team harness: crossed straps with a glowing core plate on the chest
      for (const sx of [1, -1]) bx(k, 0.16, 1.08, 0.06, TD, [sx * 0.18, 1.6, 0.56], [0.3, 0, sx * 0.55], 0.03);
      pl(k, 0.34, 0.3, 0.1, T, [0, 1.62, 0.64], [0.25, 0, 0]);
      k.cyl(0.08, 0.08, 0.05, G, [0, 1.62, 0.7], [PI / 2 - 0.25, 0, 0], sg(k, 12), true);
      // team belt with a big buckle and a team loincloth
      ring(k, 0.56, 0.08, TD, [0, 0.98, 0], [PI / 2, 0, 0]);
      bx(k, 0.26, 0.2, 0.08, U.steel, [0, 0.98, 0.56], undefined, 0.03);
      bx(k, 0.12, 0.08, 0.06, G, [0, 0.98, 0.6], undefined, 0.02);
      blobby(k, 0.26, T, [0, 0.72, 0.42], { scale: [1.1, 1.2, 0.3] }, 10);
      blobby(k, 0.3, T, [0, 0.74, -0.42], { scale: [1.3, 1.2, 0.3] }, 10);
      // cyber power pack on the back: team armour shell, glowing vents, cooling tubes
      cbox(k, 0.82, 0.66, 0.34, U.steelD, [0, 1.72, -0.66]);
      pl(k, 0.74, 0.5, 0.1, T, [0, 1.76, -0.84], undefined, U.steelL);
      for (const x of [-0.2, 0, 0.2]) k.light(0.1, 0.3, 0.04, G, [x, 1.74, -0.9]);
      for (const sx of [1, -1]) {
        k.cyl(0.11, 0.13, 0.36, U.iron, [sx * 0.32, 2.14, -0.66], undefined, sg(k, 10)); // exhaust stacks
        k.cyl(0.08, 0.08, 0.04, G, [sx * 0.32, 2.33, -0.66], undefined, sg(k, 10), true);
        k.detailOnly(() => k.tube([[sx * 0.4, 1.5, -0.7], [sx * 0.62, 1.4, -0.45], [sx * 0.7, 1.62, -0.1]], 0.035, ICE, true));
      }
    }),
    part(k, 'head', [0, 2.05, 0.15], () => {
      // big furry head (hunched forward), blue-grey face, visor, fanged muzzle, curled horns
      blobby(k, 0.42, FUR, [0, 2.24, 0.18], { scale: [1.1, 0.95, 1.0], taper: 1.12 }, 14);
      k.tufts([0, 2.56, 0.12], 5, 0.07, 0.2, FUR, [0, 1, 0.3], 0.7, 9);
      blobby(k, 0.3, FACEY, [0, 2.18, 0.42], { scale: [1.05, 0.9, 0.6], bulge: 0.1 }, 12);
      bx(k, 0.56, 0.16, 0.14, U.iron, [0, 2.3, 0.56], undefined, 0.05); // visor frame
      k.light(0.48, 0.09, 0.06, G, [0, 2.3, 0.63]);
      k.detailOnly(() => { for (const sx of [1, -1]) ball(k, 0.035, U.steelL, [sx * 0.27, 2.3, 0.58], undefined, false, 6); });
      blobby(k, 0.2, FURD, [0, 2.06, 0.6], { scale: [1.3, 0.65, 0.8] }, 10); // muzzle
      ball(k, 0.06, '#2a2f3e', [0, 2.12, 0.74], [1.3, 0.8, 0.8]); // nose
      bx(k, 0.26, 0.06, 0.06, '#3a1018', [0, 1.96, 0.7], undefined, 0.02); // mouth line
      for (const sx of [1, -1]) {
        spike(k, [sx * 0.09, 1.99, 0.72], [sx * 0.085, 1.87, 0.74], 0.04, '#fffbe8', 5); // fangs
        horn(k, [[sx * 0.3, 2.44, 0.1], [sx * 0.5, 2.56, 0.02], [sx * 0.62, 2.5, 0.16], [sx * 0.6, 2.62, 0.3]], 0.1, HORN, 7);
        k.detailOnly(() => ring(k, 0.07, 0.02, U.steel, [sx * 0.42, 2.53, 0.05], [0, PI / 2, sx * 0.4]));
      }
    }),
    // cyber arm (+x): team pauldron, steel arm, giant team gauntlet with ice knuckles
    part(k, 'armL', [0.82, 1.85, 0], () => {
      ball(k, 0.28, U.steelD, [0.9, 1.84, 0], undefined, false, 12);
      cbox(k, 0.6, 0.22, 0.62, T, [0.95, 2.08, 0], [0, 0, -0.35]);
      pl(k, 0.5, 0.14, 0.5, TL, [0.98, 2.2, 0], [0, 0, -0.35], U.steelD);
      k.light(0.06, 0.06, 0.4, G, [1.22, 2.0, 0], [0, 0, -0.35]);
      rod(k, [0.98, 1.7, 0.02], [1.04, 1.24, 0.06], 0.15, 0.14, U.steel, 10);
      k.detailOnly(() => { k.tube([[0.9, 1.72, -0.12], [1.1, 1.45, -0.14], [1.06, 1.2, -0.1]], 0.03, U.iron); });
      ball(k, 0.14, U.iron, [1.05, 1.2, 0.06], undefined, false, 9);
      // the gauntlet: forearm guard + huge fist
      blobby(k, 0.26, T, [1.08, 0.98, 0.08], { scale: [1, 1.2, 1], taper: 1.25 }, 12);
      bx(k, 0.36, 0.06, 0.4, TD, [1.08, 1.12, 0.08], undefined, 0.02);
      k.fist([1.1, 0.66, 0.12], 0.56, U.steel, 1);
      pl(k, 0.5, 0.18, 0.08, T, [1.1, 0.78, 0.4], undefined, U.steelD);
      for (const x of [0.94, 1.1, 1.26]) spike(k, [x, 0.66, 0.4], [x, 0.7, 0.66], 0.07, ICE, 5);
      k.light(0.42, 0.06, 0.04, G, [1.1, 0.5, 0.42]);
    }),
    // furry arm (-x): shaggy shoulder, thick forearm, huge fur fist with dark knuckles
    part(k, 'armR', [-0.82, 1.85, 0], () => {
      blobby(k, 0.34, FUR, [-0.9, 1.8, 0], { scale: [1.05, 1, 1] }, 12);
      k.tufts([-1.08, 1.9, 0], 3, 0.07, 0.2, FUR, [-1, 0.4, 0], 0.6, 11);
      blobby(k, 0.26, FUR, [-1.0, 1.36, 0.04], { scale: [1, 1.5, 1], taper: 0.85 }, 12);
      blobby(k, 0.28, FURD, [-1.06, 0.98, 0.08], { scale: [1, 1.3, 1], taper: 1.2 }, 12);
      ring(k, 0.22, 0.05, T, [-1.04, 1.12, 0.06], [PI / 2, 0, 0]); // team arm band
      k.fist([-1.1, 0.66, 0.12], 0.58, FUR, -1, FURS);
      for (const x of [-1.22, -1.08, -0.94]) blobby(k, 0.06, FACEY, [x, 0.74, 0.4], { scale: [1, 0.8, 0.6] }, 6); // knuckle pads
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.34, 0.88, 0], () => {
      blobby(k, 0.3, FUR, [sx * 0.36, 0.6, 0], { scale: [1, 1.3, 1.05], taper: 0.85 }, 12);
      pl(k, 0.24, 0.22, 0.08, T, [sx * 0.37, 0.48, 0.3], [-0.2, 0, 0], U.steelL); // team knee guard
      blobby(k, 0.3, FURD, [sx * 0.38, 0.14, 0.12], { scale: [1, 0.5, 1.4], bulge: 0.2 }, 12); // big feet
      for (const dx of [-0.13, 0, 0.13]) spike(k, [sx * 0.38 + dx, 0.08, 0.48], [sx * 0.38 + dx * 1.2, 0.04, 0.6], 0.045, HORN, 5);
      k.tufts([sx * 0.36, 0.3, 0.0], 4, 0.07, 0.16, FUR, [0, -1, 0], 0.9, 13 + sx);
    })),
  ];
}
const cyberYeti: ModelDef = {
  gait: { legLen: 0.85, swing: 0.4 }, build: yetiParts, height: 2.7, scale: 1.2, debris: [FUR, ICE, C.panel], death: 'shatter',
  anim(s, o) {
    walk(s, o, 0.4, 0.14, 0.12, 0.14);
    const idle = 1 - s.move;
    // heavy gorilla arms hanging wide; chest-heave idle
    o.armL = { rx: (o.armL?.rx ?? 0) * 0.8, rz: 0.12 + sin(s.time * 2.4 + s.seed * 6) * 0.03 * idle };
    o.armR = { rx: (o.armR?.rx ?? 0) * 0.8, rz: -0.12 - sin(s.time * 2.4 + s.seed * 6) * 0.03 * idle };
    // overhead cyber-fist smash: wind up high, slam down with the whole body
    const a = strike(s, 0.55);
    o.armL.rx = (o.armL.rx ?? 0) - a * 1.6 - Math.max(0, -a) * 2.2;
    o.armL.rz = (o.armL.rz ?? 0) * (1 - Math.abs(a));
    punchBody(o, a, 0.18, -0.25);
    o.head!.rx = (o.head!.rx ?? 0) + a * 0.15;
  },
};

// ================================================================== Skate Goblins
// A grinning goblin crouched on a skateboard: team hoodie with the hood down, team backwards
// cap, baggy shorts, big sneakers, arms out for balance; team stripes on the deck and wheels.
const DECK = '#ff8a1f';
function skateGoblinParts(k: Kit): PartSpec[] {
  return [
    part(k, 'board', [0, 0.1, 0], () => {
      bx(k, 0.36, 0.05, 0.9, DECK, [0, 0.13, 0], undefined, 0.025);
      for (const z of [0.47, -0.47]) bx(k, 0.34, 0.05, 0.16, DECK, [0, 0.16, z], [z > 0 ? -0.35 : 0.35, 0, 0], 0.02); // kicktails
      bx(k, 0.34, 0.02, 0.86, '#2b2a36', [0, 0.16, 0], undefined, 0);
      for (const sx of [1, -1]) bx(k, 0.05, 0.022, 0.86, T, [sx * 0.1, 0.17, 0], undefined, 0); // team stripes
      bx(k, 0.37, 0.02, 0.92, TD, [0, 0.11, 0], undefined, 0); // team underside
      for (const z of [-0.3, 0.3]) {
        bx(k, 0.26, 0.04, 0.06, U.steel, [0, 0.08, z], undefined, 0); // trucks
        for (const sx of [1, -1]) {
          k.cyl(0.055, 0.055, 0.05, U.white, [sx * 0.15, 0.055, z], [0, 0, PI / 2], sg(k, 10));
          k.cyl(0.03, 0.03, 0.055, TL, [sx * 0.15, 0.055, z], [0, 0, PI / 2], sg(k, 8));
        }
      }
      k.light(0.26, 0.02, 0.6, G, [0, 0.085, 0]); // team underglow
    }),
    part(k, 'body', [0, 0.5, 0], () => {
      // crouched legs: baggy shorts, skinny green shins, big sneakers on the board
      for (const [sx, z] of [[1, 0.16], [-1, -0.16]] as Array<[number, number]>) {
        blobby(k, 0.11, '#34425e', [sx * 0.1, 0.4, z * 0.7], { scale: [1, 1.1, 1.1] }, 9);
        rod(k, [sx * 0.11, 0.34, z * 0.8], [sx * 0.11, 0.22, z], 0.04, 0.035, GOB, 6);
        blobby(k, 0.09, U.white, [sx * 0.11, 0.21, z + 0.04], { scale: [0.85, 0.65, 1.4] }, 8);
        bx(k, 0.09, 0.03, 0.12, T, [sx * 0.11, 0.25, z + 0.06], undefined, 0); // laces
      }
      // team hoodie torso, hood down on the back, pocket
      blobby(k, 0.19, T, [0, 0.62, 0], { scale: [1.05, 1.1, 0.9], taper: 1.1, bulge: 0.1 }, 10);
      blobby(k, 0.13, TD, [0, 0.74, -0.14], { scale: [1.2, 0.8, 0.8] }, 8); // hood
      bx(k, 0.18, 0.08, 0.04, TD, [0, 0.55, 0.16], undefined, 0.015);
      k.detailOnly(() => { bx(k, 0.1, 0.1, 0.02, TL, [0, 0.66, -0.17], undefined, 0); });
      // big goblin head: long ears, big nose, grin, yellow eyes
      blobby(k, 0.2, GOB, [0, 0.95, 0.05], { scale: [1.12, 0.95, 1.0], taper: 1.15, bulge: 0.08 }, 11);
      blobby(k, 0.055, GOBD, [0, 0.93, 0.29], { scale: [0.9, 0.9, 1.4] }, 7);
      toonEyes(k, [0, 0.99, 0.235], 0.078, 0.05, { iris: '#e8c020', angry: 0.6, brow: GOBD });
      grin(k, [0, 0.865, 0.255], 0.15, [0.2, 0, 0]);
      for (const sx of [1, -1]) {
        spike(k, [sx * 0.18, 0.98, 0.02], [sx * 0.46, 1.06, -0.04], 0.07, GOB, 6);
        blobby(k, 0.035, '#e5a0a0', [sx * 0.26, 1.0, 0.01], { scale: [2, 0.6, 0.5] }, 6);
        k.detailOnly(() => ring(k, 0.025, 0.007, U.gold, [sx * 0.33, 1.01, 0.0], [0, PI / 2, 0]));
      }
      // team backwards cap
      cap(k, 0.215, T, [0, 1.02, 0.0], PI * 0.4, [1.08, 0.9, 1.06], [-0.45, 0, 0]);
      bx(k, 0.22, 0.03, 0.18, TD, [0, 1.06, -0.22], [-0.35, 0, 0], 0); // brim (backwards)
      ball(k, 0.03, TL, [0, 1.21, -0.04], undefined, false, 6);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.16, 0.7, 0], () => {
      // rest pose hangs down-out; the balance animation lifts it level
      rod(k, [sx * 0.16, 0.7, 0], [sx * 0.27, 0.62, -0.02], 0.055, 0.05, T, 7); // hoodie sleeve
      rod(k, [sx * 0.27, 0.62, -0.02], [sx * 0.37, 0.54, 0.02], 0.035, 0.03, GOB, 6);
      blobby(k, 0.05, GOB, [sx * 0.395, 0.52, 0.03], { scale: [1.1, 0.9, 1] }, 7);
      k.detailOnly(() => k.cyl(0.04, 0.04, 0.04, TL, [sx * 0.31, 0.585, 0.0], [0, 0, sx * 0.93], 8)); // wristband
    })),
  ];
}
const skateGoblins: ModelDef = {
  build: skateGoblinParts, height: 1.15, scale: 1.7, debris: [GOB, DECK, C.panel], death: 'pop',
  anim(s, o) {
    const m = s.move, push = sin(s.phase * 0.5);
    o.body = { py: Math.max(0, push) * 0.05 * m + sin(s.time * 2.6 + s.seed * 4) * 0.01, rz: sin(s.time * 2 + s.seed) * 0.08, rx: 0.15 * m, ry: sin(s.time * 0.8 + s.seed * 7) * 0.1 * (1 - m) };
    o.armL = { rz: 0.6 + sin(s.time * 3 + s.seed) * 0.15 }; o.armR = { rz: -0.6 - sin(s.time * 3 + s.seed) * 0.15 };
    const a = strike(s, 0.35);
    o.board = { rx: a * 0.5 };
    o.body.rx = (o.body.rx ?? 0) + a * 0.25;
    o.armL.rx = -a * 0.8;
    if (s.special) o.board = { rz: (s.time * 12) % (PI * 2) }; // kickflip over the river
  },
};

// ================================================================== Graffiti Kid
// A street artist in a huge team hoodie (hood up), bandana mask, paint splatters everywhere,
// baggy jeans, chunky sneakers, a backpack of spray cans and a can in the right hand.
const PINKP = '#ff4fd8', CYANP = '#3df0e0', YELP = '#ffd23d', JEANS = '#2c3a5e';
function graffitiParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.75, 0], () => {
      // big hoodie: team colour, pouch, drawstrings, paint splats
      blobby(k, 0.3, T, [0, 0.76, 0], { scale: [1.05, 1.05, 0.85], taper: 1.12, bulge: 0.1 }, 13);
      ring(k, 0.27, 0.05, TD, [0, 0.52, 0], [PI / 2, 0, 0]); // hem
      bx(k, 0.3, 0.12, 0.06, TD, [0, 0.62, 0.24], [0.1, 0, 0], 0.03); // pouch
      for (const [x, y, z, c, r] of [[0.14, 0.9, 0.22, PINKP, 0.06], [-0.13, 0.72, 0.24, CYANP, 0.05], [0.07, 0.62, 0.27, YELP, 0.04], [-0.18, 0.86, -0.2, PINKP, 0.07], [0.16, 0.66, -0.22, YELP, 0.05]] as Array<[number, number, number, string, number]>) {
        ball(k, r, c, [x, y, z], [1, 1, 0.35], false, 7);
        k.detailOnly(() => ball(k, r * 0.4, c, [x + r * 1.3, y - r, z + (z > 0 ? 0.01 : -0.01)], [1, 1, 0.35], false, 5));
      }
      k.detailOnly(() => { for (const sx of [1, -1]) rod(k, [sx * 0.06, 1.0, 0.24], [sx * 0.07, 0.86, 0.27], 0.012, 0.012, U.white, 4); });
      // backpack stuffed with spray cans
      cbox(k, 0.36, 0.36, 0.18, '#3a3f60', [0, 0.82, -0.28]);
      bx(k, 0.3, 0.1, 0.04, T, [0, 0.74, -0.38], undefined, 0.02);
      for (const [x, c, tilt] of [[-0.11, PINKP, 0.2], [0, CYANP, -0.05], [0.11, YELP, -0.25]] as Array<[number, string, number]>) {
        k.cyl(0.045, 0.045, 0.24, c, [x, 1.06, -0.28], [0.1, 0, tilt], sg(k, 9));
        k.cyl(0.028, 0.035, 0.04, U.white, [x - tilt * 0.13, 1.19, -0.27], [0.1, 0, tilt], sg(k, 7));
      }
    }),
    part(k, 'head', [0, 1.02, 0], () => {
      // big head: skin, bandana mask, cocky eyes, hood up (team) with a TL rim
      blobby(k, 0.23, U.skin, [0, 1.22, 0.04], { scale: [1, 1.0, 0.95], taper: 1.08 }, 12);
      toonEyes(k, [0, 1.25, 0.24], 0.085, 0.055, { iris: '#3a2418', angry: 0.5, brow: U.hair, lid: U.skin });
      blobby(k, 0.19, '#2a2440', [0, 1.11, 0.12], { scale: [1.2, 0.55, 0.95] }, 10); // bandana mask
      k.detailOnly(() => { for (const [x, y] of [[0.08, 1.12], [-0.06, 1.08], [0.0, 1.15]]) ball(k, 0.018, U.white, [x, y, 0.29], [1, 1, 0.4], false, 4); });
      blobby(k, 0.07, '#2a2440', [0.08, 1.07, -0.17], { scale: [0.7, 1.3, 0.4] }, 6); // knot tail
      cap(k, 0.28, T, [0, 1.22, -0.06], PI * 0.56, [1.02, 1.05, 1.0], [-0.6, 0, 0]);
      blobby(k, 0.2, T, [0, 1.12, -0.18], { scale: [1.3, 0.9, 0.9] }, 10); // hood bunched at the neck
      k.detailOnly(() => ring(k, 0.235, 0.025, TD, [0, 1.28, 0.08], [0.95, 0, 0]));
      k.detailOnly(() => { for (const sx of [1, -1]) ball(k, 0.035, U.hair, [sx * 0.15, 1.36, 0.22], [1.3, 0.6, 0.6], false, 5); }); // hair poking out
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.26, 0.98, 0], () => {
      rod(k, [sx * 0.26, 0.98, 0], [sx * 0.32, 0.7, 0.06], 0.09, 0.08, T, 8);
      ring(k, 0.075, 0.025, TD, [sx * 0.32, 0.7, 0.06], [PI / 2, 0, 0]);
      blobby(k, 0.075, U.skin, [sx * 0.33, 0.62, 0.08], { scale: [1, 1.1, 1] }, 8);
      if (sx < 0) {
        // spray can held forward, nozzle and a bit of paint mist
        // (held tipped down: it points forward when the arm comes up to spray)
        k.cyl(0.055, 0.055, 0.22, PINKP, [-0.33, 0.55, 0.15], [PI / 2 + 0.9, 0, 0], sg(k, 10));
        k.cyl(0.035, 0.045, 0.05, U.white, [-0.33, 0.46, 0.22], [PI / 2 + 0.9, 0, 0], sg(k, 8));
        k.detailOnly(() => ball(k, 0.05, PINKP, [-0.33, 0.4, 0.27], [1, 1, 1], true, 6));
      }
    })),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.12, 0.48, 0], () => {
      blobby(k, 0.12, JEANS, [sx * 0.12, 0.3, 0], { scale: [1, 1.6, 1.05], taper: 1.1 }, 9); // baggy jeans
      k.boot([sx * 0.12, 0, 0.04], 0.3, U.white, '#ece6da', T); // chunky sneakers with team cuffs
      bx(k, 0.12, 0.03, 0.1, T, [sx * 0.12, 0.17, 0.14], [0.4, 0, 0], 0);
    })),
  ];
}
const graffitiKid: ModelDef = {
  gait: { legLen: 0.48, swing: 0.55 }, build: graffitiParts, height: 1.45, scale: 1.85, debris: [C.panel, PINKP, CYANP], death: 'poof',
  anim(s, o) {
    walk(s, o, 0.55, 0.08, 0.1, 0.12);
    // spray: raise the can, shake it, aim forward
    const a = strike(s, 0.6);
    const shake = s.attack < 0.6 ? sin(s.time * 40) * 0.08 * Math.max(0, a) : 0;
    o.armR = { rx: (o.armR?.rx ?? 0) * (1 - Math.abs(a)) - 1.2 * Math.max(0, a) + shake, rz: -0.1 };
    o.armL = { rx: o.armL?.rx ?? 0, rz: 0.1 };
    punchBody(o, a, 0.06, 0.2);
  },
};

// ================================================================== Pogo Bot
// A round little robot bouncing on a pogo stick: team egg shell, white face plate with one big
// glowing eye and an LED smile, antenna with a red bulb, little hands on the handlebar.
function pogoParts(k: Kit): PartSpec[] {
  return [
    part(k, 'stick', [0, 0.4, 0], () => {
      k.cyl(0.04, 0.04, 0.84, U.steel, [0, 0.5, 0], undefined, sg(k, 8));
      for (let i = 0; i < 6; i++) ring(k, 0.08, 0.018, YELP, [0, 0.14 + i * 0.05, 0], [PI / 2, 0, 0]); // spring
      k.cyl(0.1, 0.08, 0.06, U.black, [0, 0.03, 0], undefined, sg(k, 10)); // rubber foot
      k.cyl(0.06, 0.06, 0.06, U.steelD, [0, 0.43, 0], undefined, sg(k, 8));
      for (const sx of [1, -1]) bx(k, 0.2, 0.04, 0.12, U.steelD, [sx * 0.13, 0.43, 0], undefined, 0.015); // foot pegs
      k.cyl(0.025, 0.025, 0.6, U.steelD, [0, 0.95, 0.18], [0, 0, PI / 2], sg(k, 6)); // handlebar
      rod(k, [0, 0.9, 0], [0, 0.95, 0.18], 0.03, 0.03, U.steelD, 6);
      for (const sx of [1, -1]) k.cyl(0.04, 0.04, 0.12, T, [sx * 0.26, 0.95, 0.18], [0, 0, PI / 2], sg(k, 8)); // grips
    }),
    part(k, 'body', [0, 0.85, 0], () => {
      // egg-shaped team shell, white face plate, big glowing eye
      blobby(k, 0.3, T, [0, 1.0, -0.02], { scale: [1, 1.05, 0.95], taper: 1.12 }, 14);
      blobby(k, 0.24, P, [0, 1.02, 0.12], { scale: [1.0, 0.95, 0.7], bulge: 0.1 }, 12);
      ring(k, 0.3, 0.035, TD, [0, 0.84, -0.02], [PI / 2, 0, 0]);
      k.cyl(0.13, 0.13, 0.06, U.iron, [0, 1.07, 0.27], [PI / 2 - 0.1, 0, 0], sg(k, 14));
      ball(k, 0.1, G, [0, 1.07, 0.3], [1, 1, 0.45], true, 12);
      ball(k, 0.035, U.white, [0.035, 1.11, 0.34], [1, 1, 0.5], true, 5);
      for (let i = 0; i < 3; i++) k.light(0.04, 0.025, 0.02, G, [(i - 1) * 0.05, 0.9 - Math.abs(i - 1) * -0.015, 0.29]); // LED smile
      k.detailOnly(() => { k.bolts([-0.2, 1.2, 0.2], [0.2, 1.2, 0.2], 3, U.steelL); });
      // ears, antenna, back hatch
      for (const sx of [1, -1]) { k.cyl(0.07, 0.07, 0.06, U.steelD, [sx * 0.3, 1.04, 0], [0, 0, PI / 2], sg(k, 10)); k.cyl(0.04, 0.04, 0.07, G, [sx * 0.32, 1.04, 0], [0, 0, PI / 2], sg(k, 8), true); }
      rod(k, [0.08, 1.28, -0.02], [0.14, 1.52, -0.06], 0.014, 0.012, U.steelD, 5);
      ball(k, 0.05, '#ff3a3a', [0.14, 1.55, -0.06], undefined, true, 8);
      pl(k, 0.24, 0.22, 0.06, TD, [0, 1.02, -0.29], undefined, U.steelL);
      // little hands on the handlebar, legs to the foot pegs
      for (const sx of [1, -1]) {
        rod(k, [sx * 0.24, 0.96, 0.05], [sx * 0.26, 0.82, 0.2], 0.035, 0.03, U.steelD, 6);
        ball(k, 0.06, P, [sx * 0.26, 0.8, 0.18], undefined, false, 7);
        rod(k, [sx * 0.1, 0.78, 0], [sx * 0.13, 0.5, 0], 0.035, 0.03, U.steelD, 6);
        blobby(k, 0.06, T, [sx * 0.13, 0.47, 0.03], { scale: [1, 0.6, 1.4] }, 7);
      }
    }),
  ];
}
const pogoBot: ModelDef = {
  build: pogoParts, height: 1.5, scale: 1.65, debris: [C.panel, YELP, U.steel], death: 'shatter',
  anim(s, o) {
    // it bounces all the time (harder when moving); the spring squashes on each landing
    const b = Math.abs(sin(s.time * 6 + s.seed * 5));
    const h = b * (0.12 + 0.12 * s.move);
    const land = 1 - b;
    o.body = { py: h, rx: 0.12 * s.move, sy: 1 - land * 0.06, sx: 1 + land * 0.04, ry: sin(s.time * 0.9 + s.seed * 7) * 0.12 * (1 - s.move) };
    o.stick = { py: h, sy: 0.85 + b * 0.15 };
    const a = strike(s, 0.4);
    o.body.rx = (o.body.rx ?? 0) + a * 0.35; // head-butt
    if (s.special) o.body = { py: 0.8, rx: -0.3 };
  },
};

// ================================================================== Firefly Drones
// A chubby robot firefly: team wing-case shell, big glowing eyes, antennae with glowing tips,
// a fat glowing lantern abdomen with dark bands, and fast see-through wings.
const LANTERN = '#d7ff4a', WING = '#cfe8ff';
function fireflyParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.3, 0], () => {
      blobby(k, 0.13, U.iron, [0, 0.34, 0.04], { scale: [1, 0.9, 1.25] }, 10); // thorax
      blobby(k, 0.1, U.iron, [0, 0.36, 0.17], { scale: [1.1, 1, 0.9] }, 9); // head
      for (const sx of [1, -1]) {
        ball(k, 0.045, G, [sx * 0.055, 0.38, 0.24], [1, 1.1, 0.8], true, 7);
        ball(k, 0.015, U.white, [sx * 0.055 + 0.012, 0.395, 0.275], undefined, true, 4);
        rod(k, [sx * 0.03, 0.44, 0.2], [sx * 0.09, 0.56, 0.26], 0.008, 0.008, U.steelD, 4);
        ball(k, 0.022, LANTERN, [sx * 0.09, 0.57, 0.26], undefined, true, 5);
        k.detailOnly(() => { for (const z of [0.1, 0.0]) rod(k, [sx * 0.08, 0.28, z], [sx * 0.13, 0.2, z + 0.02], 0.008, 0.006, U.steelD, 3); });
      }
      // team wing cases split down the middle
      for (const sx of [1, -1]) blobby(k, 0.15, T, [sx * 0.09, 0.44, -0.06], { scale: [0.75, 0.45, 1.4], rot: [0.2, sx * 0.25, sx * -0.35] }, 10);
      k.detailOnly(() => { for (const sx of [1, -1]) bx(k, 0.03, 0.02, 0.3, TD, [sx * 0.03, 0.5, -0.04], [0.2, 0, 0], 0); });
      k.detailOnly(() => { for (const sx of [1, -1]) ball(k, 0.025, TL, [sx * 0.07, 0.46, 0.06], [1, 0.5, 1], false, 5); });
      // glowing lantern abdomen with dark bands
      ball(k, 0.14, LANTERN, [0, 0.28, -0.16], [1, 0.9, 1.2], true, 10);
      for (const z of [-0.1, -0.2]) ring(k, 0.13 - Math.abs(z + 0.1) * 0.4, 0.018, U.iron, [0, 0.28, z], [0, 0, 0]);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'armL' : 'armR', [sx * 0.05, 0.42, 0], () => {
      blobby(k, 0.1, WING, [sx * 0.24, 0.42, 0.0], { scale: [1.7, 0.1, 0.8], rot: [0, sx * 0.3, 0] }, 9);
      blobby(k, 0.07, WING, [sx * 0.21, 0.41, -0.12], { scale: [1.5, 0.1, 0.8], rot: [0, sx * -0.3, 0] }, 7);
      k.detailOnly(() => rod(k, [sx * 0.06, 0.455, 0], [sx * 0.3, 0.46, -0.04], 0.006, 0.004, T, 3));
    })),
  ];
}
const fireflyDrones: ModelDef = {
  build: fireflyParts, height: 0.55, scale: 1.9, hover: 0.9, debris: [LANTERN, U.iron, C.panel], death: 'pop',
  anim(s, o) {
    const f = sin(s.time * 30 + s.seed * 9);
    o.armL = { rz: f * 0.6 }; o.armR = { rz: -f * 0.6 };
    const a = strike(s, 0.35);
    o.body = { py: sin(s.time * 3 + s.seed * 7) * 0.08, rz: sin(s.time * 2 + s.seed) * 0.15, rx: s.move * 0.35 + a * 0.5, pz: a * 0.1, s: 1 + Math.max(0, a) * 0.08 };
  },
};

export const UNIT_MODELS_G2: Record<string, ModelDef> = {
  alienSwarm, raptorRider, gooMonster,
  smallGoo: { ...gooMonster, scale: gooMonster.scale * 1.15 },
  ratPack, cyberYeti, skateGoblins, graffitiKid, pogoBot, fireflyDrones,
};
void blk;
