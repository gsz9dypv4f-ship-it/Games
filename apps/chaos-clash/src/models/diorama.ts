// Battle-tab diorama: a chunky "toy tile" of the Sunny Park arena, built with the
// same modelling kit as the units (bevelled shapes, baked colours, outlines).
// Original design: checkered grass with sandy lanes, a river with plank
// bridges, a banner gate with the Chaos lightning emblem, team flags, trees,
// crates, barrels, rocks, fences and lamps. Towers are added by the renderer.
import { buildParts, C, Kit, type BuiltPart, type PartSpec } from './kit';

type V3 = [number, number, number];
const PI = Math.PI;

export const DIO = {
  /** grass top size (x, z) and the height of its surface */
  W: 6.4, D: 8.8, top: 0,
  /** tower spots (x, z) per team: [main, left, right] */
  towers: [
    [[0, 3.35], [-1.95, 2.05], [1.95, 2.05]],
    [[0, -3.35], [-1.95, -2.05], [1.95, -2.05]],
  ] as Array<Array<[number, number]>>,
  bridges: [-1.95, 1.95],
};

/** per-arena palette for the toy tile (same shapes, different colours) */
export const DIO_PALETTES = {
  sunny: { grassA: '#86c95a', grassB: '#74b84c', rim: '#5fa847', sand: '#e3c78d', sandB: '#d6b779', wood: '#b77a45', woodDark: '#7d5131', soil: '#9a6a3e', soilDark: '#6e4a2b', stone: '#cfc6b4', stoneDark: '#9e9586', leaf: '#4fae45', leafDark: '#3b8f3a', leafLight: '#69c552', water: '#3fb8f0', foam: '#dff6ff', fence: '#f3ead6', banner: '#6d2c9e' },
  neon: { grassA: '#a5aec4', grassB: '#949db4', rim: '#5b6276', sand: '#ffd0f4', sandB: '#f0b8e8', wood: '#6c7690', woodDark: '#3a4256', soil: '#4f566e', soilDark: '#343a4e', stone: '#8c93a6', stoneDark: '#5b6276', leaf: '#c9cfe0', leafDark: '#8c93a6', leafLight: '#e0e4f0', water: '#ff4fd8', foam: '#ffd0f8', fence: '#8c93a6', banner: '#2a2060' },
  junkyard: { grassA: '#d6ba8a', grassB: '#c9ab78', rim: '#9a8a70', sand: '#b8946a', sandB: '#a8865e', wood: '#a8663e', woodDark: '#5a4030', soil: '#7a5a3a', soilDark: '#5a4028', stone: '#8a8070', stoneDark: '#6a6050', leaf: '#3a3a40', leafDark: '#2a2a30', leafLight: '#4a4a52', water: '#3e6b5e', foam: '#b8d0c0', fence: '#8a6a4a', banner: '#8a3a1a' },
  alien: { grassA: '#9776d4', grassB: '#8466c4', rim: '#5a3a90', sand: '#c8f8e8', sandB: '#a8ecd8', wood: '#e8dcc0', woodDark: '#8a7a60', soil: '#4a2a78', soilDark: '#341c58', stone: '#6a4aa0', stoneDark: '#4a2e80', leaf: '#2ff3ff', leafDark: '#ff6ae0', leafLight: '#7dff9a', water: '#9dff3d', foam: '#e0ffc0', fence: '#9a7ae0', banner: '#1f6a7a' },
  lab: { grassA: '#dfe5ee', grassB: '#cfd6e2', rim: '#9aa4b8', sand: '#ffe27a', sandB: '#f5d45a', wood: '#8a94a8', woodDark: '#3a4256', soil: '#5a6478', soilDark: '#3a4256', stone: '#9aa4b8', stoneDark: '#6a7488', leaf: '#7dff3a', leafDark: '#3df0ff', leafLight: '#cfe8ff', water: '#3df0ff', foam: '#e0f8ff', fence: '#ffd84a', banner: '#2a3046' },
} as const;
export type DioPaletteId = keyof typeof DIO_PALETTES;
let PAL: (typeof DIO_PALETTES)[DioPaletteId] = DIO_PALETTES.sunny;
const pal = () => PAL;

function island(k: Kit) {
  const { W, D } = DIO;
  // base: grass rim, two soil layers with stones poking out, dark foot
  k.box(W + 0.36, 0.36, D + 0.36, pal().rim, [0, -0.2, 0], undefined, false, 0.14);
  k.box(W + 0.24, 0.9, D + 0.24, pal().soil, [0, -0.78, 0], undefined, false, 0.16);
  k.box(W + 0.05, 0.5, D + 0.05, pal().soilDark, [0, -1.38, 0], undefined, false, 0.18);
  const stones: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 18; i++) {
    const side = i % 4, t = ((i * 0.618) % 1) - 0.5;
    const y = -0.55 - ((i * 0.37) % 0.9);
    const s = 0.16 + ((i * 0.29) % 0.14);
    if (side === 0) stones.push([t * W, y, D / 2 + 0.13, s]);
    else if (side === 1) stones.push([t * W, y, -D / 2 - 0.13, s]);
    else if (side === 2) stones.push([W / 2 + 0.13, y, t * D, s]);
    else stones.push([-W / 2 - 0.13, y, t * D, s]);
  }
  for (const [x, y, z, s] of stones) k.chunk(s * 1.4, s, s * 1.2, (x + z) % 2 > 0 ? pal().stone : pal().stoneDark, [x, y, z]);
  // roots hanging out of the soil at the front
  for (const x of [-2.2, -0.4, 1.6]) k.limb([x, -0.45, D / 2 + 0.12], [x + 0.15, -0.95, D / 2 + 0.16], 0.05, pal().woodDark, 0.02);

  // checkered grass tiles (lanes are sand), leaving the river strip
  const nx = 8, nz = 11, tw = W / nx, td = D / nz;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = -W / 2 + tw * (i + 0.5), z = -D / 2 + td * (j + 0.5);
    if (Math.abs(z) < 0.45) continue; // river
    const lane = (i === 1 || i === 6) && Math.abs(z) < 3.0;
    const front = j === 9 || j === 1; // paths in front of the main towers
    const sand = lane || (front && i >= 2 && i <= 5);
    k.box(tw * 0.99, 0.12, td * 0.99, sand ? ((i + j) % 2 ? pal().sand : pal().sandB) : (i + j) % 2 ? pal().grassA : pal().grassB, [x, 0.0, z], undefined, false, 0.03);
  }
  // river with foam edges and pebbles
  k.box(W + 0.3, 0.1, 0.86, pal().water, [0, -0.1, 0], undefined, false, 0.04);
  for (const z of [-0.4, 0.4]) k.box(W + 0.3, 0.05, 0.08, pal().foam, [0, -0.04, z], undefined, false, 0.02);
  for (let i = 0; i < 6; i++) k.sphere(0.06 + (i % 3) * 0.02, pal().stone, [-2.8 + i * 1.1, -0.04, (i % 2 ? 0.36 : -0.34)], [1.4, 0.6, 1]);
  // plank bridges with rails
  for (const bx of DIO.bridges) {
    for (let p = 0; p < 5; p++) k.box(0.92, 0.07, 0.24, p % 2 ? pal().wood : '#c58a4f', [bx, 0.1, -0.5 + p * 0.25], [0, 0, ((p * 7) % 3 - 1) * 0.03]);
    for (const sx of [-0.46, 0.46]) {
      k.box(0.08, 0.08, 1.34, pal().woodDark, [bx + sx, 0.3, 0]);
      for (const z of [-0.6, 0, 0.6]) k.box(0.09, 0.3, 0.09, pal().woodDark, [bx + sx, 0.17, z]);
    }
  }
}

function tree(k: Kit, at: V3, s: number) {
  const [x, y, z] = at;
  k.cyl(0.06 * s, 0.1 * s, 0.5 * s, pal().woodDark, [x, y + 0.25 * s, z]);
  k.blob(0.34 * s, pal().leafDark, [x, y + 0.62 * s, z], [1, 0.85, 1]);
  k.blob(0.27 * s, pal().leaf, [x + 0.12 * s, y + 0.82 * s, z + 0.06 * s], [1, 0.9, 1]);
  k.blob(0.2 * s, pal().leafLight, [x - 0.12 * s, y + 0.92 * s, z - 0.02 * s]);
}

function crate(k: Kit, at: V3, s: number, ry = 0) {
  const [x, y, z] = at;
  k.box(0.34 * s, 0.34 * s, 0.34 * s, '#c48a4e', [x, y + 0.17 * s, z], [0, ry, 0]);
  k.box(0.36 * s, 0.07 * s, 0.36 * s, pal().woodDark, [x, y + 0.3 * s, z], [0, ry, 0]);
  k.box(0.36 * s, 0.07 * s, 0.36 * s, pal().woodDark, [x, y + 0.05 * s, z], [0, ry, 0]);
}

function barrel(k: Kit, at: V3, s: number) {
  const [x, y, z] = at;
  k.cyl(0.15 * s, 0.13 * s, 0.4 * s, '#a86a39', [x, y + 0.2 * s, z], undefined, 12);
  for (const h of [0.08, 0.32]) k.torus(0.145 * s, 0.018 * s, C.metalDark, [x, y + h * s, z], [PI / 2, 0, 0]);
}

function props(k: Kit) {
  const { W, D } = DIO;
  // trees and bushes around the edges
  for (const [x, z, s] of [[-2.95, 4.05, 1.1], [2.95, 4.0, 0.95], [-2.95, -4.05, 1.0], [2.95, -4.05, 1.15], [-3.0, 0.95, 0.85], [3.0, -0.95, 0.9]] as Array<[number, number, number]>) tree(k, [x, 0.06, z], s);
  for (const [x, z] of [[-2.9, 2.9], [2.9, -2.9], [-0.95, 4.15], [1.05, -4.15], [2.95, 2.75]]) {
    k.blob(0.2, pal().leafDark, [x, 0.14, z], [1.3, 0.8, 1]);
    k.blob(0.14, pal().leaf, [x + 0.12, 0.2, z + 0.05]);
  }
  // rocks
  for (const [x, z, s] of [[-2.85, -2.7, 0.22], [2.9, 1.15, 0.18], [-1.0, -1.1, 0.12], [0.9, 1.25, 0.1]] as Array<[number, number, number]>) k.chunk(s * 1.5, s, s * 1.3, pal().stone, [x, 0.08 + s * 0.4, z]);
  // crates and barrels in two corners
  crate(k, [-2.55, 0.06, 3.6], 1, 0.3); crate(k, [-2.2, 0.06, 3.85], 0.8, -0.2); crate(k, [-2.4, 0.4, 3.7], 0.7, 0.6);
  barrel(k, [2.55, 0.06, -3.55], 1); barrel(k, [2.25, 0.06, -3.8], 0.85); crate(k, [2.75, 0.06, -3.15], 0.75, 0.4);
  barrel(k, [2.6, 0.06, 3.55], 0.9);
  // fence posts with rope along the long edges
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + 0.05);
    const zs = [-3.3, -2.2, -1.1, 1.1, 2.2, 3.3];
    for (const z of zs) k.box(0.09, 0.36, 0.09, pal().fence, [x, 0.2, z], undefined, false, 0.02);
    for (const [a, b] of [[-3.3, -1.1], [1.1, 3.3]]) k.tube([[x, 0.32, a], [x, 0.27, (a + b) / 2], [x, 0.32, b]], 0.022, '#e9d9b0');
  }
  // lamp posts by the bridges
  for (const [x, z] of [[-1.45, 0.62], [1.45, -0.62]]) {
    k.cyl(0.035, 0.05, 0.75, '#3a4256', [x, 0.42, z]);
    k.box(0.16, 0.16, 0.16, '#3a4256', [x, 0.84, z]);
    k.light(0.1, 0.1, 0.1, '#ffd36b', [x, 0.84, z]);
  }
  // chaos banner gate at the back: two posts, a crossbar, a cloth banner with a lightning bolt
  const gz = -D / 2 - 0.05;
  for (const x of [-1.1, 1.1]) { k.box(0.16, 1.5, 0.16, pal().woodDark, [x, 0.75, gz]); k.sphere(0.1, '#ffcf4a', [x, 1.55, gz]); }
  k.box(2.4, 0.12, 0.12, pal().wood, [0, 1.36, gz]);
}

const cache = new Map<string, BuiltPart[]>();
export function builtDiorama(palette: DioPaletteId = 'sunny'): BuiltPart[] {
  let built = cache.get(palette);
  if (!built) {
    PAL = DIO_PALETTES[palette];
    const k = new Kit('high');
    const specs: PartSpec[] = [];
    const { D } = DIO;
    const gz = -D / 2 - 0.05;
    island(k); props(k);
    specs.push({ name: 'island', pivot: [0, 0, 0], pieces: k.take() });
    // flag poles (static)
    const flags: Array<[number, number, 0 | 1]> = [[-2.0, 4.2, 0], [2.0, -4.2, 1]];
    for (const [x, z] of flags) { k.cyl(0.035, 0.045, 1.9, pal().fence, [x, 0.95, z]); k.sphere(0.07, '#ffcf4a', [x, 1.92, z]); }
    specs.push({ name: 'poles', pivot: [0, 0, 0], pieces: k.take() });
    // banner cloth (sways)
    k.flat([[-0.9, 0], [0.9, 0], [0.9, -0.62], [0, -0.82], [-0.9, -0.62]], 0.04, pal().banner, [0, 1.3, gz + 0.05]);
    k.flat([[-0.82, -0.04], [0.82, -0.04], [0.82, -0.12], [-0.82, -0.12]], 0.05, '#ffcf4a', [0, 1.3, gz + 0.075]);
    k.flat([[0.08, -0.16], [-0.16, -0.46], [0.0, -0.46], [-0.1, -0.7], [0.18, -0.36], [0.02, -0.36]], 0.06, '#ffe14d', [0, 1.3, gz + 0.09], undefined, true);
    specs.push({ name: 'banner', pivot: [0, 1.33, gz], pieces: k.take() });
    // team pennants (wave)
    for (const [x, z, team] of flags) {
      k.flat([[0, 0], [0.75, -0.14], [0, -0.42]], 0.035, team ? '#ff4a5a' : '#2f9bff', [x + 0.03, 1.82, z], [0, x > 0 ? PI : 0, 0]);
      specs.push({ name: `flag${team}`, pivot: [x, 1.8, z], pieces: k.take() });
    }
    built = buildParts(specs);
    cache.set(palette, built);
  }
  return built;
}
