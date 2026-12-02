// Stylised modelling kit. Models are built from rounded primitives (bevelled
// boxes, capsules, spheres, tubes, gears...) with baked vertex colours.
// "Team" panels/lights are swapped for blue or red when the model is built.
// Parts are grouped into rigid pieces (body, arms, legs...) that can be
// animated; each piece is merged into ONE geometry, plus a smooth-normal copy
// used for the dark outline.
// Only core three.js here (no renderer), so it also runs in unit tests.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Team = 0 | 1;
export type Detail = 'low' | 'high';

/** Concept-art palette. */
export const C = {
  rust: '#c8661c', rustDark: '#8a451a', rustLight: '#e08a3a', metal: '#8f939c', metalDark: '#55585f', dark: '#33353d', darker: '#24252b',
  panel: '#dfe2e8', // light-grey panel -> team tint
  glow: '#2ff3ff',  // cyan light -> team glow
  orange: '#ff8a1f', red: '#ff2a2a', black: '#1c1c22', skin: '#e0a170', hair: '#6b3d22', cloth: '#2c2d36', leather: '#6a4426',
  purple: '#6d2c9e', purpleDark: '#47186e', lime: '#9dff2f', bone: '#e8dcc0', eyeGreen: '#2bd35c', goo: '#8fe62c', gooDark: '#5fb81a', yellow: '#ffe14d',
  goblin: '#7fb83a', cable: '#d42a2a', brown: '#6b4a2b',
  hoodie: '#b5392c', hoodieDark: '#7e2420', hoodieTrim: '#ff8a3d', coat: '#5d2e95', coatDark: '#3d1c66', teal: '#22d3c5',
} as const;

const TEAM_PANEL = ['#86c4ff', '#ff9a9a']; // Update D: richer team colours
const TEAM_GLOW = ['#2fb6ff', '#ff3b45'];

export interface Piece {
  geo: THREE.BufferGeometry;
  /** colour key: a palette colour, or the special 'panel' / 'glow' team slots */
  color: string;
  glow?: boolean;
  /** too small/thin to outline (bolts etc.) */
  thin?: boolean;
  /** bevelled box: gets light worn edges */
  boxy?: boolean;
}

export interface PartSpec {
  name: string;
  /** rotation/scale pivot (model space) */
  pivot: [number, number, number];
  pieces: Piece[];
}

/** One rigid part ready for rendering: lit + glowing geometry, both team variants. */
export interface BuiltPart {
  name: string;
  pivot: THREE.Vector3;
  lit: [THREE.BufferGeometry | null, THREE.BufferGeometry | null];
  glow: [THREE.BufferGeometry | null, THREE.BufferGeometry | null];
  /** smooth-normal hull for the outline (positions + normals only) */
  outline: THREE.BufferGeometry | null;
}

type V3 = [number, number, number];

/** Model-building context: shapes with colours and detail level. */
export class Kit {
  readonly pieces: Piece[] = [];
  constructor(readonly detail: Detail) {}

  private seg(high: number, low: number) {
    return this.detail === 'high' ? high : low;
  }

  private add(geo: THREE.BufferGeometry, color: string, at: [number, number, number], rot?: [number, number, number], scale?: [number, number, number], glow = false, boxy = false): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    if (!g.attributes.normal) g.computeVertexNormals();
    // "edge" (before rotating): 0 on flat faces, 1 on bevels - used for worn, lighter edges
    const nrm = g.attributes.normal, edge = new Float32Array(nrm.count);
    if (boxy) for (let i = 0; i < nrm.count; i++) edge[i] = Math.min(1, (1 - Math.max(Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i)))) * 3.2);
    g.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    if (scale) g.scale(...scale);
    if (rot) { g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); }
    g.translate(...at);
    this.pieces.push({ geo: g, color, glow, boxy });
    return this;
  }

  /** bevelled box (rounded edges; radius defaults to ~20% of the smallest side) */
  box(w: number, h: number, d: number, color: string, at: V3, rot?: V3, glow = false, r = -1) {
    const rad = r >= 0 ? r : Math.min(w, h, d) * 0.22;
    if (rad < 0.004) return this.add(new THREE.BoxGeometry(w, h, d), color, at, rot, undefined, glow);
    return this.add(new RoundedBoxGeometry(w, h, d, 1, Math.min(rad, Math.min(w, h, d) / 2 - 0.001)), color, at, rot, undefined, glow, !glow);
  }
  /** chunky armour block: a box with heavily rounded edges */
  chunk(w: number, h: number, d: number, color: string, at: V3, rot?: V3) {
    return this.box(w, h, d, color, at, rot, false, Math.min(w, h, d) * 0.32);
  }
  cyl(rTop: number, rBottom: number, h: number, color: string, at: V3, rot?: V3, seg = 0, glow = false) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg || this.seg(14, 8)), color, at, rot, undefined, glow);
  }
  sphere(r: number, color: string, at: V3, scale?: V3, glow = false) {
    return this.add(new THREE.SphereGeometry(r, this.seg(14, 8), this.seg(10, 6)), color, at, undefined, scale, glow);
  }
  /** smooth rounded mass (scaled sphere) */
  blob(r: number, color: string, at: V3, scale?: V3, _detail = -1, rot?: V3) {
    return this.add(new THREE.SphereGeometry(r, this.seg(20, 10), this.seg(14, 7)), color, at, rot, scale);
  }
  /** part of a sphere (hoods, helmets, domes). phi = around Y, theta = from the top */
  shell(r: number, color: string, at: V3, phiStart: number, phiLen: number, thetaLen: number, scale?: V3, rot?: V3) {
    return this.add(new THREE.SphereGeometry(r, this.seg(20, 10), this.seg(12, 7), phiStart, phiLen, 0, thetaLen), color, at, rot, scale);
  }
  cone(r: number, h: number, color: string, at: V3, rot?: V3, seg = 0) {
    return this.add(new THREE.ConeGeometry(r, h, seg || this.seg(12, 6)), color, at, rot);
  }
  /** rounded limb segment (length = straight part, along Y) */
  capsule(r: number, len: number, color: string, at: V3, rot?: V3, scale?: V3, glow = false) {
    return this.add(new THREE.CapsuleGeometry(r, len, this.seg(3, 2), this.seg(10, 6)), color, at, rot, scale, glow);
  }
  torus(r: number, tube: number, color: string, at: V3, rot?: V3, glow = false, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(r, tube, this.seg(6, 4), this.seg(18, 10), arc), color, at, rot, undefined, glow);
  }
  /** cable / hose through points */
  tube(points: V3[], r: number, color: string, glow = false) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, this.seg(12, 6), r, this.seg(6, 4), false), color, [0, 0, 0], undefined, undefined, glow);
  }
  /** cog wheel lying in the XY plane (rotate to place) */
  gear(r: number, thick: number, teeth: number, color: string, at: V3, rot?: V3) {
    const sh = new THREE.Shape();
    const inner = r * 0.78;
    for (let i = 0; i < teeth * 4; i++) {
      const a = (i / (teeth * 4)) * Math.PI * 2;
      const rr = i % 4 < 2 ? r : inner;
      if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, r * 0.32, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.25, bevelSize: r * 0.06, bevelSegments: 1, curveSegments: this.seg(10, 5) });
    g.translate(0, 0, -thick / 2);
    return this.add(g, color, at, rot);
  }
  /** flat extruded outline shape (eyes, mouths, emblems) in the XY plane */
  flat(points: Array<[number, number]>, depth: number, color: string, at: V3, rot?: V3, glow = false) {
    const sh = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    return this.add(g, color, at, rot, undefined, glow);
  }
  /** row of rivets/bolts along a line */
  bolts(from: V3, to: V3, n: number, color: string, r = 0.035) {
    if (this.detail === 'low') return this;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.add(new THREE.SphereGeometry(r, 6, 4), color, [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t], undefined, [1, 1, 0.6]);
    }
    return this;
  }
  /** rounded limb from point a to point b */
  limb(a: V3, b: V3, r: number, color: string, rEnd = -1) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const g = rEnd > 0
      ? new THREE.CylinderGeometry(rEnd, r, len, this.seg(12, 7))
      : new THREE.CapsuleGeometry(r, len, this.seg(4, 2), this.seg(12, 7));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = va.add(vb).multiplyScalar(0.5);
    return this.add(g, color, [mid.x, mid.y, mid.z]);
  }
  /** surface of revolution around Y from a (radius, height) profile */
  lathe(profile: Array<[number, number]>, color: string, at: V3, scale?: V3) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), this.seg(28, 14)), color, at, undefined, scale);
  }
  /** hanging goo drip: thin neck, round bead at the bottom */
  drip(r: number, len: number, color: string, at: V3) {
    this.add(new THREE.CapsuleGeometry(r * 0.6, len, 2, this.seg(8, 5)), color, [at[0], at[1] - len / 2, at[2]]);
    return this.add(new THREE.SphereGeometry(r, this.seg(10, 6), this.seg(8, 5)), color, [at[0], at[1] - len - r * 0.4, at[2]], undefined, [1, 1.2, 1]);
  }
  /** glowing flat strip/plate */
  light(w: number, h: number, d: number, color: string, at: V3, rot?: V3) {
    return this.box(w, h, d, color, at, rot, true, Math.min(w, h, d) * 0.3);
  }
  /** small detail - skipped on the low tier */
  detailOnly(fn: () => void) {
    if (this.detail === 'high') fn();
    return this;
  }
  take(): Piece[] {
    return this.pieces.splice(0, this.pieces.length);
  }
}

/** Surface type of a colour, used by the painted-texture shader (attribute 'mat'):
 *  0 painted plastic, 1 metal, 2 fabric, 3 skin, 4 slime / chitin, 5 rusty metal */
export const MAT = { paint: 0, metal: 1, fabric: 2, skin: 3, slime: 4, rust: 5 } as const;
const MAT_OF: Record<string, number> = {
  [C.metal]: 1, [C.metalDark]: 1, [C.dark]: 1, [C.darker]: 1, [C.black]: 2,
  [C.rust]: 5, [C.rustDark]: 5, [C.rustLight]: 5, [C.brown]: 5,
  [C.cloth]: 2, [C.hoodie]: 2, [C.hoodieDark]: 2, [C.hoodieTrim]: 2, [C.coat]: 2, [C.coatDark]: 2, [C.teal]: 2, [C.leather]: 2, [C.hair]: 2,
  [C.skin]: 3, [C.goblin]: 3,
  [C.goo]: 4, [C.gooDark]: 4, [C.purple]: 4, [C.purpleDark]: 4, [C.lime]: 4,
};
/** Update D painted shading: brightness at the bottom / top of each piece, and how dark the
 *  crevices where pieces meet get */
export const PAINT_LOW = 0.86, PAINT_HIGH = 1.08, CREVICE_AO = 0.55;
/** how strongly worn edges lighten, per surface type */
const EDGE_LIGHT = [0.2, 0.32, 0.08, 0.05, 0.1, 0.22];

interface Box3Info { min: THREE.Vector3; max: THREE.Vector3 }

/** Bake colour into vertices: per-piece paint variation, ambient occlusion where
 *  pieces meet (crevices), darker towards the feet, and light worn edges. */
function colourize(p: Piece, team: Team, others: Box3Info[], self: number, yMin: number, yMax: number): THREE.BufferGeometry {
  const hex = p.color === 'panel' ? TEAM_PANEL[team] : p.color === 'glow' ? TEAM_GLOW[team] : p.color;
  const base = new THREE.Color(hex);
  const mat = p.color === 'panel' ? MAT.paint : (MAT_OF[p.color] ?? MAT.paint);
  const g = p.geo.clone();
  const pos = g.attributes.position, edge = g.attributes.edge;
  const n = pos.count;
  const col = new Float32Array(n * 3), mats = new Float32Array(n);
  // stable per-piece jitter (hand-painted pieces never match exactly)
  let h = 0;
  for (let i = 0; i < Math.min(n, 9); i++) h = (h * 31 + Math.round(pos.getX(i) * 997 + pos.getY(i) * 131 + pos.getZ(i) * 17)) | 0;
  const jitter = ((h >>> 0) % 1000) / 1000 - 0.5;
  const v = new THREE.Vector3();
  const tint = base.clone().offsetHSL(jitter * 0.012, jitter * 0.04, jitter * 0.05);
  // Update D: hand-painted, top-lit look: every piece is a little lighter and warmer at its top
  // and cooler and darker underneath (the way painted cartoon models are shaded)
  g.computeBoundingBox();
  const pMin = g.boundingBox!.min.y, pRange = Math.max(0.02, g.boundingBox!.max.y - pMin);
  for (let i = 0; i < n; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const up = p.glow ? 1 : (v.y - pMin) / pRange;
    const paint = p.glow ? 1 : PAINT_LOW + (PAINT_HIGH - PAINT_LOW) * up;
    const coolR = p.glow ? 1 : 1 - 0.05 * (1 - up), coolB = p.glow ? 1 : 1 + 0.05 * (1 - up);
    let occ = 0;
    if (!p.glow) for (let j = 0; j < others.length; j++) {
      if (j === self) continue;
      const b = others[j];
      const dx = Math.max(b.min.x - v.x, 0, v.x - b.max.x), dy = Math.max(b.min.y - v.y, 0, v.y - b.max.y), dz = Math.max(b.min.z - v.z, 0, v.z - b.max.z);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      occ += Math.max(0, 1 - d / 0.09) * 0.3;
      if (occ > 0.7) break;
    }
    occ = Math.min(0.7, occ);
    const ground = Math.min(1, Math.max(0, (v.y - yMin) / Math.max(0.01, (yMax - yMin) * 0.3)));
    const ao = p.glow ? 1 : (1 - occ * CREVICE_AO) * (0.8 + 0.2 * ground) * paint;
    const e = p.glow ? 0 : (edge ? edge.getX(i) : 0) * EDGE_LIGHT[mat];
    col[i * 3] = Math.min(1, tint.r * ao * coolR + (1 - tint.r) * e);
    col[i * 3 + 1] = Math.min(1, tint.g * ao + (1 - tint.g) * e);
    col[i * 3 + 2] = Math.min(1, tint.b * ao * coolB + (1 - tint.b) * e);
    mats[i] = mat;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('mat', new THREE.BufferAttribute(mats, 1));
  g.deleteAttribute('edge');
  return g;
}

/** Positions merged by location with averaged normals, so pushing vertices
 *  out along the normal gives a closed, even outline shell. */
function outlineHull(pieces: Piece[]): THREE.BufferGeometry | null {
  const solid = pieces.filter((p) => {
    if (p.glow || p.thin) return false;
    p.geo.computeBoundingSphere();
    return p.geo.boundingSphere!.radius > 0.07; // bolts and specks get no outline
  });
  if (!solid.length) return null;
  const geos = solid.map((p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', p.geo.attributes.position.clone());
    return g;
  });
  const merged = mergeVertices(mergeGeometries(geos), 1e-3);
  merged.computeVertexNormals();
  return merged;
}

export function buildParts(specs: PartSpec[]): BuiltPart[] {
  // every piece of the whole model, for crevice occlusion between parts too
  const all = specs.flatMap((s) => s.pieces);
  const boxes: Box3Info[] = all.map((p) => { p.geo.computeBoundingBox(); return { min: p.geo.boundingBox!.min, max: p.geo.boundingBox!.max }; });
  const solid = all.map((p, i) => ({ p, i })).filter(({ p }) => !p.glow);
  const occluders = solid.map(({ i }) => boxes[i]);
  const yMin = Math.min(...boxes.map((b) => b.min.y)), yMax = Math.max(...boxes.map((b) => b.max.y));
  const selfIndex = (p: Piece) => solid.findIndex((x) => x.p === p);
  return specs.map((s) => {
    const out: BuiltPart = { name: s.name, pivot: new THREE.Vector3(...s.pivot), lit: [null, null], glow: [null, null], outline: null };
    for (const team of [0, 1] as Team[]) {
      const lit = s.pieces.filter((p) => !p.glow).map((p) => colourize(p, team, occluders, selfIndex(p), yMin, yMax));
      const glow = s.pieces.filter((p) => p.glow).map((p) => colourize(p, team, occluders, -1, yMin, yMax));
      out.lit[team] = lit.length ? mergeGeometries(lit) : null;
      out.glow[team] = glow.length ? mergeGeometries(glow) : null;
    }
    out.outline = outlineHull(s.pieces);
    return out;
  });
}

/** Animation output for one part (relative to its pivot). */
export interface PartPose {
  rx?: number; ry?: number; rz?: number;
  px?: number; py?: number; pz?: number;
  s?: number; sx?: number; sy?: number; sz?: number;
}

/** What an animation function knows about a unit this frame. */
export interface AnimState {
  /** seconds since the unit appeared */
  age: number;
  /** walk cycle phase (radians), advances with distance moved */
  phase: number;
  /** 0..1 how much it's moving */
  move: number;
  /** seconds since last attack started (large = not attacking) */
  attack: number;
  /** global time (s) */
  time: number;
  /** stable per-unit random 0..1 */
  seed: number;
  /** 0..1 deploy progress (1 = done) */
  deploy: number;
  /** charging / special state */
  special: boolean;
  /** how fast it's turning (radians per second, + = left): flyers bank into turns */
  turn?: number;
  /** Tempest Dive progress 0..1 while in the air (0 = not diving) */
  dive?: number;
}

export type AnimFn = (s: AnimState, out: Record<string, PartPose>) => void;

export interface ModelDef {
  /** parts, in draw order */
  build(k: Kit): PartSpec[];
  /** model height in its own units (for card art framing / bars) */
  height: number;
  /** world scale relative to the unit's collision radius */
  scale: number;
  /** flying height in tiles (0 = ground) */
  hover?: number;
  anim: AnimFn;
  /** colours used for death debris */
  debris: string[];
  death: 'shatter' | 'splat' | 'pop' | 'poof';
  /** walking: hip height (model units) and leg swing (radians) — the walk
   *  cycle advances with distance travelled so planted feet don't slide */
  gait?: { legLen: number; swing: number };
}

const dropOut = { y: 0, squash: 1 };

// small easing helpers for animations
export const ease = {
  /** quick out-and-back curve for attacks: 0 -> 1 -> 0 over `dur` seconds */
  /** attack curve with anticipation and an impact hold, over `dur` seconds:
   *  wind-up (goes to -0.35), fast snap to 1, short hold (impact frame), ease back to 0 */
  strike(t: number, dur = 0.35): number {
    if (t < 0 || t > dur) return 0;
    const x = t / dur;
    if (x < 0.3) return -0.35 * Math.sin((x / 0.3) * (Math.PI / 2));
    if (x < 0.42) { const u = (x - 0.3) / 0.12; return -0.35 + 1.35 * (1 - (1 - u) * (1 - u)); }
    if (x < 0.56) return 1;
    const u = (x - 0.56) / 0.44;
    return 1 - u * u * (3 - 2 * u);
  },
  /** spawn drop: height offset and vertical stretch (<1 squash, >1 stretch) for the first 0.6 s:
   *  falls stretched, squashes on landing, overshoots, settles */
  drop(age: number): { y: number; squash: number } {
    // returns a shared object (no allocation per call): read it straight away
    const o = dropOut;
    if (age >= 0.6) { o.y = 0; o.squash = 1; return o; }
    if (age < 0.22) { const t = age / 0.22; o.y = 3.2 * (1 - t * t); o.squash = 1 + 0.25 * t; return o; }
    const u = (age - 0.22) / 0.38;
    o.y = 0; o.squash = 1 - 0.32 * Math.cos(u * Math.PI * 1.5) * (1 - u);
    return o;
  },
};
