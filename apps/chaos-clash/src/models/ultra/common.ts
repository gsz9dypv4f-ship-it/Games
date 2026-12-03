// Ultra graphics update: shared helpers for the rebuilt troop models (one file per group of
// models in this folder). Models face +z, stand on y = 0; +x is the character's LEFT.
// Team colour slots (see kit.ts TEAM_SLOTS): 'team' (big saturated areas), 'teamD' (darker
// trim), 'teamL' (light trim), 'panel' (light panels), 'glow' (team lights).
import { ease, type AnimFn, type AnimState, type Kit, type PartPose, type PartSpec } from '../kit';

export const T = 'team', TD = 'teamD', TL = 'teamL', P = 'panel', G = 'glow';
export const sin = Math.sin, cos = Math.cos, PI = Math.PI;
export type V3 = [number, number, number];
export type Poses = Record<string, PartPose>;
export { ease };

/** shared palette for the rebuilt characters (warm, saturated, a little hue-shifted) */
export const U = {
  skin: '#f0a878', skinD: '#c9764e', skinL: '#ffc9a0',
  hair: '#4a2a1a', hairL: '#7a4a2a',
  denim: '#34425e', cloth: '#2b2a36', clothL: '#4a4a5c',
  leather: '#7a4a28', leatherD: '#4e2c16', gold: '#ffc83a', goldD: '#c98a1a',
  steel: '#a9b0bd', steelD: '#5d6472', steelL: '#e3e7ee', iron: '#3a3d47',
  white: '#f4f1ea', black: '#1d1b22', rust: '#c8661c', rustD: '#8a451a',
} as const;

export function part(k: Kit, name: string, pivot: V3, fn: () => void): PartSpec {
  fn();
  return { name, pivot, pieces: k.take() };
}

/** Biped walk: phase advances with distance (no foot sliding). Heavier stride than before:
 *  the hips sway, the body dips on each heel strike and springs up when the legs pass, the arms
 *  counter-swing and the shoulders twist against the hips. Idle: a soft breathing bounce. */
export function walk(s: AnimState, o: Poses, swing = 0.55, bob = 0.1, lift = 0.12, twist = 0.12, head = true) {
  const m = s.move;
  const sw = sin(s.phase), cw = cos(s.phase);
  const w = sw * swing * m;
  o.legL = { rx: w, py: Math.max(0, -cw) * lift * m };
  o.legR = { rx: -w, py: Math.max(0, cw) * lift * m };
  o.armL = { rx: -w * 0.9, rz: 0.06 };
  o.armR = { rx: w * 0.9, rz: -0.06 };
  const breathe = sin(s.time * 2.4 + s.seed * 6);
  const passing = Math.abs(cw);
  const idle = 1 - m;
  o.body = {
    py: (passing - 0.55) * bob * m + breathe * 0.025 * idle,
    sy: 1 + breathe * 0.02 * idle - (1 - passing) * 0.04 * m,
    sx: 1 - breathe * 0.008 * idle,
    rz: sw * 0.06 * m, rx: 0.1 * m, ry: sw * twist * m,
  };
  if (head) o.head = { rx: -0.08 * m + breathe * 0.03 * idle, ry: -sw * twist * 0.6 * m + sin(s.time * 0.7 + s.seed * 9) * 0.12 * idle };
}

/** Attack with anticipation: wind-up (0..-0.35), snap (to 1), hold, recover. */
export const strike = (s: AnimState, dur: number) => ease.strike(s.attack, dur);

/** squash & stretch helper on the body for impacts (0..1 strike value) */
export function punchBody(o: Poses, a: number, lean = 0.2, twist = 0) {
  const b = o.body ?? (o.body = {});
  b.rx = (b.rx ?? 0) + a * lean;
  b.ry = (b.ry ?? 0) + a * twist;
  b.sy = (b.sy ?? 1) * (1 - Math.max(0, a) * 0.06);
  b.sx = (b.sx ?? 1) * (1 + Math.max(0, a) * 0.04);
}

export type AnimOf = AnimFn;
