// Which keyframed clip a Blender-rigged unit plays, and where in it (render only: never touches
// the simulation). The clips come from tools/blender (idle, walk, attack, attackL, hit, death,
// deploy); the game picks one per unit per frame and crossfades when it changes.

export interface ClipInfo { frames: number; loop: boolean; /** first row in the bone texture */ row: number }
export interface SkinAnim {
  fps: number;
  clips: Record<string, ClipInfo>;
  /** foot travel per step, in model heights (the walk cycle advances with distance: no sliding) */
  stride: number;
  /** seconds from the start of the attack clip to the moment the blow lands */
  impact: number;
}

export interface ClipInput {
  /** seconds since the unit was placed */
  age: number;
  /** 0..1 walking amount */
  move: number;
  /** walk cycle phase (radians; one step = pi) */
  phase: number;
  /** the unit's own animation clock (stops while frozen / stunned) */
  animT: number;
  /** seconds since the last blow landed (Infinity if none) */
  sinceAttack: number;
  /** seconds until the next blow lands while fighting (Infinity if not fighting) */
  untilAttack: number;
  /** blows landed so far (alternates the punching arm) */
  attacks: number;
  /** seconds since the last time it was hit (Infinity if none) */
  sinceHit: number;
}

export const clipSeconds = (a: SkinAnim, clip: string) => ((a.clips[clip]?.frames ?? 1) - 1) / a.fps;
const has = (a: SkinAnim, c: string) => !!a.clips[c];
/** the deploy clip lands at ~0.17 s; the spawn drop (models/kit ease.drop) touches down at 0.22 s */
export const DEPLOY_LEAD = 0.05;

/** pick the clip + time for this frame */
export function chooseClip(a: SkinAnim, s: ClipInput): { clip: string; t: number } {
  // 1. landing after the drop
  if (has(a, 'deploy') && s.age < clipSeconds(a, 'deploy') + DEPLOY_LEAD) return { clip: 'deploy', t: Math.max(0, s.age - DEPLOY_LEAD) };
  // 2. a blow: the wind-up starts before it lands (timed from the sim's cooldown), the follow-through after
  if (has(a, 'attack')) {
    const dur = clipSeconds(a, 'attack');
    const left = has(a, 'attackL');
    if (s.sinceAttack < dur - a.impact) return { clip: left && (s.attacks - 1) % 2 === 1 ? 'attackL' : 'attack', t: a.impact + s.sinceAttack };
    if (s.untilAttack <= a.impact) return { clip: left && s.attacks % 2 === 1 ? 'attackL' : 'attack', t: Math.max(0, a.impact - s.untilAttack) };
  }
  // 3. flinch
  if (has(a, 'hit') && s.sinceHit < clipSeconds(a, 'hit')) return { clip: 'hit', t: s.sinceHit };
  // 4. walk (cycle locked to distance) or idle
  if (s.move > 0.5 && has(a, 'walk')) {
    const cyc = (((s.phase / (2 * Math.PI)) % 1) + 1) % 1;
    return { clip: 'walk', t: cyc * clipSeconds(a, 'walk') };
  }
  const idle = clipSeconds(a, 'idle');
  return { clip: 'idle', t: idle > 0 ? s.animT % idle : 0 };
}

/** the (fractional) bone-texture row for a clip at time t (loops wrap, one-shots hold the last frame) */
export function clipRow(a: SkinAnim, clip: string, t: number): number {
  const c = a.clips[clip] ?? a.clips.idle;
  if (!c) return 0;
  const last = c.frames - 1;
  let f = t * a.fps;
  if (c.loop) f = last > 0 ? ((f % last) + last) % last : 0;
  else f = Math.min(Math.max(f, 0), last);
  return c.row + f;
}

/** per-unit crossfade between the previous clip and the current one */
export interface ClipBlend { clip: string; row: number; prevRow: number; since: number }
export const CROSSFADE = 0.14;

/** update a unit's blend state; returns the weight of the previous clip (0 = only the current one) */
export function stepBlend(b: ClipBlend, a: SkinAnim, pick: { clip: string; t: number }, time: number): number {
  const row = clipRow(a, pick.clip, pick.t);
  // a new clip (or a restarted one-shot) fades in from wherever the old one was
  const restarted = pick.clip === b.clip && !a.clips[pick.clip]?.loop && row + 0.5 < b.row;
  if (pick.clip !== b.clip || restarted) { b.prevRow = b.row; b.since = time; b.clip = pick.clip; }
  b.row = row;
  const k = (time - b.since) / CROSSFADE;
  return k >= 1 ? 0 : 1 - k * k * (3 - 2 * k);
}
