// Low-poly modelling kit. Models are built from simple primitives with baked
// vertex colours. "Team" panels/lights are swapped for blue or red when the
// model is built. Parts are grouped into rigid pieces (body, arms, legs...)
// that can be animated; each piece is merged into ONE geometry.
// Only core three.js here (no renderer), so it also runs in unit tests.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
} as const;

const TEAM_PANEL = ['#9fd0ff', '#ffadad'];
const TEAM_GLOW = ['#2fb6ff', '#ff3b45'];

export interface Piece {
  geo: THREE.BufferGeometry;
  /** colour key: a palette colour, or the special 'panel' / 'glow' team slots */
  color: string;
  glow?: boolean;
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
}

/** Model-building context: shapes with colours and detail level. */
export class Kit {
  readonly pieces: Piece[] = [];
  constructor(readonly detail: Detail) {}

  private seg(high: number, low: number) {
    return this.detail === 'high' ? high : low;
  }

  private add(geo: THREE.BufferGeometry, color: string, at: [number, number, number], rot?: [number, number, number], scale?: [number, number, number], glow = false): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    if (scale) g.scale(...scale);
    if (rot) { g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); }
    g.translate(...at);
    g = g.attributes.normal ? g : (g.computeVertexNormals(), g);
    this.pieces.push({ geo: g, color, glow });
    return this;
  }

  box(w: number, h: number, d: number, color: string, at: [number, number, number], rot?: [number, number, number], glow = false) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, at, rot, undefined, glow);
  }
  /** chamfered-looking box (octagonal prism) for chunkier panels */
  chunk(w: number, h: number, d: number, color: string, at: [number, number, number], rot?: [number, number, number]) {
    return this.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1).rotateY(Math.PI / 8), color, at, rot, [w * 1.08, h, d * 1.08]);
  }
  cyl(rTop: number, rBottom: number, h: number, color: string, at: [number, number, number], rot?: [number, number, number], seg = 0, glow = false) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg || this.seg(14, 8)), color, at, rot, undefined, glow);
  }
  sphere(r: number, color: string, at: [number, number, number], scale?: [number, number, number], glow = false) {
    return this.add(new THREE.SphereGeometry(r, this.seg(16, 9), this.seg(12, 6)), color, at, undefined, scale, glow);
  }
  blob(r: number, color: string, at: [number, number, number], scale?: [number, number, number], detail = -1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail >= 0 ? detail : this.seg(2, 1)), color, at, undefined, scale);
  }
  cone(r: number, h: number, color: string, at: [number, number, number], rot?: [number, number, number], seg = 0) {
    return this.add(new THREE.ConeGeometry(r, h, seg || this.seg(10, 6)), color, at, rot);
  }
  torus(r: number, tube: number, color: string, at: [number, number, number], rot?: [number, number, number], glow = false, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(r, tube, this.seg(8, 5), this.seg(24, 12), arc), color, at, rot, undefined, glow);
  }
  /** glowing flat strip/plate */
  light(w: number, h: number, d: number, color: string, at: [number, number, number], rot?: [number, number, number]) {
    return this.box(w, h, d, color, at, rot, true);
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

function colourize(p: Piece, team: Team): THREE.BufferGeometry {
  const hex = p.color === 'panel' ? TEAM_PANEL[team] : p.color === 'glow' ? TEAM_GLOW[team] : p.color;
  const c = new THREE.Color(hex);
  const g = p.geo.clone();
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function buildParts(specs: PartSpec[]): BuiltPart[] {
  return specs.map((s) => {
    const out: BuiltPart = { name: s.name, pivot: new THREE.Vector3(...s.pivot), lit: [null, null], glow: [null, null] };
    for (const team of [0, 1] as Team[]) {
      const lit = s.pieces.filter((p) => !p.glow).map((p) => colourize(p, team));
      const glow = s.pieces.filter((p) => p.glow).map((p) => colourize(p, team));
      out.lit[team] = lit.length ? mergeGeometries(lit) : null;
      out.glow[team] = glow.length ? mergeGeometries(glow) : null;
    }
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
}

// small easing helpers for animations
export const ease = {
  /** quick out-and-back curve for attacks: 0 -> 1 -> 0 over `dur` seconds */
  strike(t: number, dur = 0.35): number {
    if (t < 0 || t > dur) return 0;
    const x = t / dur;
    return x < 0.3 ? x / 0.3 : 1 - (x - 0.3) / 0.7;
  },
  /** spawn drop: returns height offset and squash for the first 0.45 s */
  drop(age: number): { y: number; squash: number } {
    if (age >= 0.45) return { y: 0, squash: 1 };
    if (age < 0.25) { const t = age / 0.25; return { y: 3 * (1 - t * t), squash: 1 + 0.15 * t }; }
    const t = (age - 0.25) / 0.2;
    return { y: 0, squash: 1 - 0.25 * Math.sin(t * Math.PI) };
  },
};
