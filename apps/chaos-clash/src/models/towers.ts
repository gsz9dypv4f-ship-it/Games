// Tower models (Main Tower from the master sheet, Side Tower from side-tower.png).
import { C, type Kit, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const PI = Math.PI, sin = Math.sin, cos = Math.cos;

const STONE = ['#c9c2b2', '#b7af9d', '#d6cfbf'], STONE_D = '#8f8878', CRACK = '#1d1a20';
const TEAM = 'team', TEAM_D = 'teamD';

/** a zig-zag crack hugging a (tapered) round surface: radius rad(y) at height y */
function crack(k: Kit, ang: number, y: number, len: number, rad: (y: number) => number, seed: number) {
  const pts: Array<[number, number, number]> = [];
  let a = ang, yy = y;
  for (let i = 0; i < 5; i++) {
    const r = rad(yy) + 0.035;
    pts.push([sin(a) * r, yy, cos(a) * r]);
    const f = sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    const j = f - Math.floor(f);
    a += (j - 0.5) * 0.35;
    yy -= len / 4 * (0.6 + j * 0.8);
  }
  k.tube(pts, 0.055, CRACK);
}
/** a scorched, blackened patch on the surface (faces outward at angle ang) */
function scorch(k: Kit, ang: number, y: number, size: number, rad: (y: number) => number) {
  const r = rad(y) + 0.01;
  k.blob(size, '#2b2529', [sin(ang) * r, y, cos(ang) * r], [1, 0.75, 0.22], -1, [0, ang, 0]);
  k.blob(size * 0.55, '#4a3a34', [sin(ang) * (r + 0.03), y + size * 0.1, cos(ang) * (r + 0.03)], [1, 0.7, 0.2], -1, [0, ang, 0]);
}
/** pieces too thin for outlines (cracks) */
const thin = (pieces: ReturnType<Kit['take']>) => { for (const p of pieces) p.thin = true; return pieces; };

/** a team flag on a pole; its own part so it can flutter (pivot = pole foot) */
function flagPart(k: Kit, name: string, at: [number, number, number], h: number, dir: 1 | -1): PartSpec {
  const [x, y, z] = at;
  k.cyl(0.045, 0.06, h, C.metalDark, [x, y + h / 2, z]);
  k.sphere(0.08, C.orange, [x, y + h + 0.04, z]);
  // two-tone pennant: team body with a darker swallow-tail edge
  k.flat([[0, 0], [0.7, -0.06], [0.58, -0.24], [0.7, -0.42], [0, -0.48]], 0.03, TEAM, [x + 0.03 * dir, y + h - 0.04, z], [0, dir > 0 ? 0 : PI, 0]);
  k.box(0.06, 0.48, 0.05, TEAM_D, [x + 0.04 * dir, y + h - 0.28, z], undefined, false, 0.01);
  return { name, pivot: [x, y, z], pieces: k.take() };
}

export function mainTowerParts(k: Kit): PartSpec[] {
  // octagons turned so a flat face points at +z (the front)
  const R8: [number, number, number] = [0, PI / 8, 0];
  const body = () => {
    // stone footing: chunky dark feet splayed round a ring of cut stone blocks
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8;
      k.chunk(1.05, 0.46, 0.62, C.dark, [sin(a) * 1.5, 0.23, cos(a) * 1.5], [0, a, 0]);
      const b = a + PI / 8;
      k.chunk(0.66, 0.62, 0.5, STONE[i % 3], [sin(b) * 1.36, 0.6, cos(b) * 1.36], [0, b, 0]);
      k.box(0.3, 0.2, 0.24, C.orange, [sin(a) * 1.42, 0.98, cos(a) * 1.42], [0, a, 0]);
    }
    k.cyl(1.38, 1.5, 0.5, STONE_D, [0, 0.62, 0], R8, 8);
    // lower body: team armour between dark bands
    k.cyl(1.22, 1.3, 0.14, C.dark, [0, 0.98, 0], R8, 8);
    k.cyl(0.98, 1.18, 1.3, P, [0, 1.68, 0], R8, 8);
    k.cyl(1.06, 1.06, 0.18, C.dark, [0, 2.36, 0], R8, 8);
    // stone merlons round the walkway
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      k.chunk(0.36, 0.3, 0.26, STONE[(i + 1) % 3], [sin(a) * 0.98, 2.58, cos(a) * 0.98], [0, a, 0]);
    }
    // upper body + team roof with a dark rim and an orange crest
    k.cyl(0.62, 0.86, 1.0, P, [0, 2.94, 0], R8, 8);
    k.cyl(0.74, 0.74, 0.14, C.dark, [0, 3.48, 0], R8, 8);
    k.cyl(0.36, 0.84, 0.42, TEAM, [0, 3.76, 0], R8, 8);
    k.cyl(0.3, 0.3, 0.1, TEAM_D, [0, 4.0, 0], R8, 8);
    k.box(0.56, 0.72, 0.2, C.dark, [0, 1.36, 1.02], [-0.14, 0, 0]); // doorway
    k.box(0.72, 0.12, 0.24, STONE[0], [0, 1.76, 1.02], [-0.14, 0, 0]); // lintel
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2;
      k.bolts([sin(a) * 1.52, 0.86, cos(a) * 1.52], [sin(a) * 1.52, 0.86, cos(a) * 1.52], 1, C.metal, 0.05);
    }
    k.detailOnly(() => {
      for (const sx of [1, -1]) for (const y of [1.45, 1.6, 1.75]) k.box(0.04, 0.06, 0.5, C.dark, [sx * 1.04, y, 0], [0, 0, sx * 0.14], false, 0.015);
    });
    k.light(0.2, 0.5, 0.06, G, [0, 1.36, 1.13], [-0.14, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      k.box(0.16, 1.32, 0.16, C.dark, [sin(a) * 1.0, 1.68, cos(a) * 1.0], [0, a, 0]);
      k.box(0.13, 1.0, 0.13, C.dark, [sin(a) * 0.7, 2.94, cos(a) * 0.7], [0, a, 0]);
    }
    for (const s of [1, -1]) {
      k.box(0.2, 0.7, 0.2, C.orange, [s * 0.5, 4.05, 0], [0, 0, -s * 0.4]);
      k.box(0.24, 0.24, 0.24, C.dark, [s * 0.4, 3.82, 0]);
    }
    k.cyl(0.05, 0.05, 0.3, C.metalDark, [0, 4.1, 0]); // mast for the ring
  };
  const core = () => {
    for (const z of [1, -1]) {
      k.light(0.3, 0.55, 0.08, G, [0, 1.98, z * 1.02], [-z * 0.14, 0, 0]);
      k.light(0.26, 0.78, 0.08, G, [0, 2.94, z * 0.7], [-z * 0.22, 0, 0]);
    }
  };
  const rad = (y: number) => (y < 2.3 ? 1.18 - (y - 1.03) * 0.16 : 0.86 - (y - 2.44) * 0.24) * 0.93;
  return [
    { name: 'body', pivot: [0, 0, 0], pieces: (body(), k.take()) },
    { name: 'core', pivot: [0, 2.1, 0], pieces: (core(), k.take()) },
    { name: 'dish', pivot: [0.8, 2.9, 0], pieces: (() => {
      k.cyl(0.07, 0.07, 0.45, C.metalDark, [0.9, 2.85, 0], [0, 0, PI / 2]);
      k.cyl(0.42, 0.08, 0.18, C.panel, [1.25, 3.1, 0], [0, 0, -0.9]);
      k.cyl(0.03, 0.03, 0.3, C.metalDark, [1.25, 3.25, 0], [0, 0, -0.9]);
      return k.take();
    })() },
    { name: 'ring', pivot: [0, 4.45, 0], pieces: (() => { k.torus(0.55, 0.07, G, [0, 4.45, 0], [PI / 2, 0, 0], true); k.torus(0.3, 0.04, G, [0, 4.45, 0], [PI / 2, 0, 0], true); return k.take(); })() },
    flagPart(k, 'flagL', [-1.3, 0.9, -0.75], 2.9, -1),
    flagPart(k, 'flagR', [1.3, 0.9, -0.75], 2.9, 1),
    // damage stages: cracks shown below 2/3 and 1/3 health
    { name: 'crack1', pivot: [0, 0, 0], pieces: (() => { for (const [a, y, s] of [[0.5, 2.1, 1], [PI + 0.4, 2.0, 2], [-1.3, 3.2, 3], [2.1, 1.7, 4]]) crack(k, a, y, 0.7, rad, s); for (const [a, y] of [[0.3, 1.9], [PI + 0.2, 2.1], [-1.6, 1.5]]) scorch(k, a, y, 0.44, rad); return thin(k.take()); })() },
    { name: 'crack2', pivot: [0, 0, 0], pieces: (() => { for (const [a, y, s] of [[-0.4, 2.2, 5], [PI - 0.5, 2.25, 6], [1.2, 3.3, 7], [PI + 1.4, 3.25, 8], [-2.2, 1.9, 9], [0.1, 3.3, 10]]) crack(k, a, y, 0.9, rad, s); for (const [a, y] of [[-0.6, 2.9], [PI - 0.4, 3.0], [1.5, 2.2], [PI + 1.2, 1.6], [2.4, 3.0]]) scorch(k, a, y, 0.5, rad); return thin(k.take()); })() },
  ];
}

export function sideTowerParts(k: Kit): PartSpec[] {
  const base = () => {
    // stone footing: six dark feet and cut stone blocks with orange caps
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      k.chunk(0.92, 0.42, 0.52, C.dark, [sin(a) * 1.12, 0.21, cos(a) * 1.12], [0, a, 0]);
      const b = a + PI / 6;
      k.chunk(0.62, 0.56, 0.42, STONE[i % 3], [sin(b) * 1.0, 0.5, cos(b) * 1.0], [0, b, 0]);
      k.box(0.22, 0.16, 0.2, C.orange, [sin(b) * 1.12, 0.82, cos(b) * 1.12], [0, b, 0]);
    }
    k.cyl(1.0, 1.15, 0.5, STONE_D, [0, 0.5, 0], undefined, 6);
    k.cyl(0.75, 1.02, 1.1, C.dark, [0, 1.15, 0], undefined, 6);
    k.light(0.28, 0.7, 0.08, G, [0, 1.1, 0.88]); // tall glow slot
    k.light(0.28, 0.7, 0.08, G, [0, 1.1, -0.88]);
    k.detailOnly(() => { for (const s of [1, -1]) k.light(0.1, 0.45, 0.06, G, [s * 0.62, 1.1, 0.58], [0, s * 0.9, 0]); });
    // team armour collar with screws, then a team-coloured roof band
    k.cyl(0.95, 1.0, 0.36, P, [0, 1.76, 0], undefined, 6);
    k.cyl(0.84, 0.97, 0.14, TEAM, [0, 2.0, 0], undefined, 6);
    k.light(0.3, 0.07, 0.05, G, [0, 1.8, 0.95]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + PI / 6;
      k.bolts([sin(a) * 0.98, 1.78, cos(a) * 0.98], [sin(a) * 0.98, 1.78, cos(a) * 0.98], 1, C.metal, 0.045);
    }
    k.cyl(0.35, 0.45, 0.3, C.dark, [0, 2.12, 0], undefined, 8);
    k.box(0.22, 0.16, 0.22, C.orange, [0.5, 2.12, 0.3]);
    k.box(0.22, 0.16, 0.22, C.orange, [-0.5, 2.12, 0.3]);
  };
  const head = () => {
    k.chunk(0.95, 0.75, 0.9, P, [0, 2.6, 0]);
    k.chunk(1.0, 0.16, 0.95, TEAM, [0, 3.02, -0.02]); // team roof plate
    k.bolts([-0.36, 2.86, 0.46], [0.36, 2.86, 0.46], 3, C.metalDark);
    k.detailOnly(() => { for (const y of [2.47, 2.57, 2.67]) k.box(0.04, 0.05, 0.45, C.dark, [0.49, y, -0.05], undefined, false, 0.01); });
    k.box(0.4, 0.14, 0.3, C.orange, [0, 3.16, -0.05]);
    k.cyl(0.25, 0.25, 0.22, C.dark, [0.52, 2.55, -0.05], [0, 0, PI / 2]); // side hubs
    k.cyl(0.25, 0.25, 0.22, C.dark, [-0.52, 2.55, -0.05], [0, 0, PI / 2]);
    k.cyl(0.12, 0.12, 0.24, C.orange, [0.55, 2.55, -0.05], [0, 0, PI / 2]);
    k.cyl(0.12, 0.12, 0.24, C.orange, [-0.55, 2.55, -0.05], [0, 0, PI / 2]);
    k.light(0.22, 0.08, 0.05, G, [0.3, 2.73, 0.36], [0, 0.6, 0]);
    k.light(0.3, 0.08, 0.05, G, [0, 2.5, -0.46]);
    // cannon with a cyan ring and a red muzzle (stays red)
    k.cyl(0.2, 0.22, 0.8, C.darker, [0, 2.53, 0.75], [PI / 2, 0, 0]);
    k.torus(0.2, 0.05, G, [0, 2.53, 0.72], undefined, true);
    k.cyl(0.25, 0.25, 0.12, C.dark, [0, 2.53, 1.12], [PI / 2, 0, 0]);
    k.cyl(0.15, 0.15, 0.04, C.red, [0, 2.53, 1.19], [PI / 2, 0, 0], 0, true);
  };
  const rad = (y: number) => (1.02 - (y - 0.6) * 0.245) * 0.9;
  return [
    { name: 'base', pivot: [0, 0, 0], pieces: (base(), k.take()) },
    { name: 'head', pivot: [0, 2.4, 0], pieces: (head(), k.take()) },
    flagPart(k, 'flagL', [-0.95, 0.75, -0.6], 2.3, -1),
    { name: 'crack1', pivot: [0, 0, 0], pieces: (() => { for (const [a, y, s] of [[0.6, 1.55, 1], [PI + 0.5, 1.5, 2], [-1.5, 1.45, 3]]) crack(k, a, y, 0.6, rad, s); for (const [a, y] of [[0.4, 1.2], [PI + 0.3, 1.3]]) scorch(k, a, y, 0.4, rad); return thin(k.take()); })() },
    { name: 'crack2', pivot: [0, 0, 0], pieces: (() => { for (const [a, y, s] of [[-0.5, 1.6, 4], [PI - 0.6, 1.6, 5], [1.6, 1.5, 6], [2.6, 1.55, 7]]) crack(k, a, y, 0.7, rad, s); for (const [a, y] of [[-0.7, 1.0], [PI - 0.5, 1.05], [1.7, 1.3], [-2.3, 1.2]]) scorch(k, a, y, 0.44, rad); return thin(k.take()); })() },
  ];
}

export const TOWER_HEIGHT = { main: 4.4, side: 3.1 };
/** world scale so the model footprint matches the tower's collision radius */
/** towers are drawn this much bigger than their footprint for readability */
export const TOWER_VISUAL = 1.45;
export const TOWER_SCALE = { main: 1.6 / 1.7, side: 1.2 / 1.35 };
