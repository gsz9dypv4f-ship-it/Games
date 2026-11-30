// Tower models (Main Tower from the master sheet, Side Tower from side-tower.png).
import { C, type Kit, type PartSpec } from './kit';

const P = 'panel', G = 'glow';
const PI = Math.PI, sin = Math.sin, cos = Math.cos;

export function mainTowerParts(k: Kit): PartSpec[] {
  // octagons turned so a flat face points at +z (the front)
  const R8: [number, number, number] = [0, PI / 8, 0];
  const body = () => {
    // wide stepped base (octagonal), dark with light panels and orange caps
    k.cyl(1.55, 1.75, 0.45, C.dark, [0, 0.22, 0], R8, 8);
    k.cyl(1.38, 1.52, 0.5, P, [0, 0.68, 0], R8, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8;
      k.box(0.28, 0.22, 0.22, C.orange, [sin(a) * 1.45, 0.98, cos(a) * 1.45], [0, a, 0]);
    }
    // lower body: light panels between dark bands
    k.cyl(1.22, 1.3, 0.14, C.dark, [0, 0.98, 0], R8, 8);
    k.cyl(0.98, 1.18, 1.3, P, [0, 1.68, 0], R8, 8);
    k.cyl(1.04, 1.04, 0.16, C.dark, [0, 2.36, 0], R8, 8);
    // upper body
    k.cyl(0.62, 0.86, 1.0, P, [0, 2.94, 0], R8, 8);
    k.cyl(0.7, 0.7, 0.14, C.dark, [0, 3.48, 0], R8, 8);
    k.box(0.56, 0.72, 0.2, C.dark, [0, 1.36, 1.02], [-0.14, 0, 0]); // doorway
    // rivets around the base tier and vents on the sides
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2;
      k.bolts([sin(a) * 1.6, 0.36, cos(a) * 1.6], [sin(a) * 1.6, 0.36, cos(a) * 1.6], 1, C.metal, 0.05);
    }
    k.detailOnly(() => {
      for (const sx of [1, -1]) for (const y of [1.45, 1.6, 1.75]) k.box(0.04, 0.06, 0.5, C.dark, [sx * 1.04, y, 0], [0, 0, sx * 0.14], false, 0.015);
    });
    k.light(0.2, 0.5, 0.06, G, [0, 1.36, 1.13], [-0.14, 0, 0]);
    // dark frame posts at the four diagonals
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      k.box(0.16, 1.32, 0.16, C.dark, [sin(a) * 1.0, 1.68, cos(a) * 1.0], [0, a, 0]);
      k.box(0.13, 1.0, 0.13, C.dark, [sin(a) * 0.7, 2.94, cos(a) * 0.7], [0, a, 0]);
    }
    // orange horns on top
    for (const s of [1, -1]) {
      k.box(0.2, 0.75, 0.2, C.orange, [s * 0.58, 3.85, 0], [0, 0, -s * 0.4]);
      k.box(0.24, 0.24, 0.24, C.dark, [s * 0.48, 3.58, 0]);
    }
    k.cyl(0.4, 0.5, 0.22, C.dark, [0, 3.62, 0], undefined, 8);
    k.cyl(0.05, 0.05, 0.5, C.metalDark, [0, 3.95, 0]); // mast for the ring
  };
  const core = () => {
    // glowing core strips (front and back) on both tiers
    for (const z of [1, -1]) {
      k.light(0.3, 0.55, 0.08, G, [0, 1.98, z * 1.02], [-z * 0.14, 0, 0]);
      k.light(0.26, 0.78, 0.08, G, [0, 2.94, z * 0.7], [-z * 0.22, 0, 0]);
    }
  };
  return [
    { name: 'body', pivot: [0, 0, 0], pieces: (body(), k.take()) },
    { name: 'core', pivot: [0, 2.1, 0], pieces: (core(), k.take()) },
    { name: 'dish', pivot: [0.8, 2.9, 0], pieces: (() => {
      k.cyl(0.07, 0.07, 0.45, C.metalDark, [0.9, 2.85, 0], [0, 0, PI / 2]);
      k.cyl(0.42, 0.08, 0.18, C.panel, [1.25, 3.1, 0], [0, 0, -0.9]);
      k.cyl(0.03, 0.03, 0.3, C.metalDark, [1.25, 3.25, 0], [0, 0, -0.9]);
      return k.take();
    })() },
    { name: 'ring', pivot: [0, 4.1, 0], pieces: (() => { k.torus(0.55, 0.07, G, [0, 4.1, 0], [PI / 2, 0, 0], true); k.torus(0.3, 0.04, G, [0, 4.1, 0], [PI / 2, 0, 0], true); return k.take(); })() },
  ];
}

export function sideTowerParts(k: Kit): PartSpec[] {
  const base = () => {
    k.cyl(1.25, 1.45, 0.4, C.dark, [0, 0.2, 0], undefined, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      k.box(0.7, 0.45, 0.3, P, [sin(a) * 1.05, 0.55, cos(a) * 1.05], [0, a, 0]);
      k.box(0.2, 0.16, 0.2, C.orange, [sin(a + PI / 6) * 1.1, 0.72, cos(a + PI / 6) * 1.1], [0, a, 0]);
    }
    k.cyl(0.75, 1.05, 1.1, C.dark, [0, 1.05, 0], undefined, 6);
    k.light(0.28, 0.7, 0.08, G, [0, 1.0, 0.92]); // tall glow slot
    k.light(0.28, 0.7, 0.08, G, [0, 1.0, -0.92]);
    k.detailOnly(() => { for (const s of [1, -1]) k.light(0.1, 0.45, 0.06, G, [s * 0.62, 1.0, 0.6], [0, s * 0.9, 0]); });
    k.cyl(0.95, 1.0, 0.35, P, [0, 1.7, 0], undefined, 6); // collar
    k.light(0.3, 0.07, 0.05, G, [0, 1.75, 0.95]);
    k.box(0.22, 0.16, 0.22, C.orange, [0.55, 1.95, 0.35]);
    k.box(0.22, 0.16, 0.22, C.orange, [-0.55, 1.95, 0.35]);
    k.cyl(0.35, 0.45, 0.3, C.dark, [0, 2.0, 0], undefined, 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + PI / 6;
      k.bolts([sin(a) * 1.3, 0.3, cos(a) * 1.3], [sin(a) * 1.3, 0.3, cos(a) * 1.3], 1, C.metal, 0.05);
    }
  };
  const head = () => {
    k.chunk(0.95, 0.75, 0.9, P, [0, 2.55, 0]);
    k.bolts([-0.36, 2.82, 0.46], [0.36, 2.82, 0.46], 3, C.metalDark);
    k.detailOnly(() => { for (const y of [2.42, 2.52, 2.62]) k.box(0.04, 0.05, 0.45, C.dark, [0.49, y, -0.05], undefined, false, 0.01); });
    k.box(0.4, 0.14, 0.3, C.orange, [0, 2.98, -0.05]);
    k.cyl(0.24, 0.24, 0.22, C.dark, [0.5, 2.5, -0.05], [0, 0, PI / 2]); // side hubs
    k.cyl(0.24, 0.24, 0.22, C.dark, [-0.5, 2.5, -0.05], [0, 0, PI / 2]);
    k.light(0.22, 0.08, 0.05, G, [0.3, 2.68, 0.36], [0, 0.6, 0]);
    k.light(0.3, 0.08, 0.05, G, [0, 2.45, -0.46]);
    // cannon with cyan ring and red muzzle (stays red)
    k.cyl(0.2, 0.22, 0.8, C.darker, [0, 2.48, 0.75], [PI / 2, 0, 0]);
    k.torus(0.2, 0.05, G, [0, 2.48, 0.72], undefined, true);
    k.cyl(0.24, 0.24, 0.12, C.dark, [0, 2.48, 1.12], [PI / 2, 0, 0]);
    k.cyl(0.15, 0.15, 0.04, C.red, [0, 2.48, 1.19], [PI / 2, 0, 0], 0, true);
  };
  return [
    { name: 'base', pivot: [0, 0, 0], pieces: (base(), k.take()) },
    { name: 'head', pivot: [0, 2.4, 0], pieces: (head(), k.take()) },
  ];
}

export const TOWER_HEIGHT = { main: 4.4, side: 3.1 };
/** world scale so the model footprint matches the tower's collision radius */
/** towers are drawn this much bigger than their footprint for readability */
export const TOWER_VISUAL = 1.45;
export const TOWER_SCALE = { main: 1.6 / 1.7, side: 1.2 / 1.35 };
