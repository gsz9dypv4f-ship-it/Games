// Which keyframed clip a rigged unit plays, and where in it (render only: never touches the
// simulation). The clips come with the artist's models (Astra: idle, walk, attack, attack_alt,
// hit, death, deploy, optional extras); the game picks one per unit per frame and crossfades
// when it changes. See scripts/pack-astra-units.mjs for where the timings come from.

export interface ClipInfo { frames: number; loop: boolean; /** first row in the bone texture */ row: number }
export interface SkinAnim {
  fps: number;
  clips: Record<string, ClipInfo>;
  /** foot travel per step, in model heights (the walk cycle advances with distance: no sliding).
   *  0 = the walk clip is not a footstep cycle (flyers, buildings, treads, hops): it plays in time */
  stride: number;
  /** seconds from the start of the attack clip to the moment the blow lands */
  impact: number;
  /** the same for attack_alt */
  impactAlt?: number;
  /** how attack_alt is used: 'alternate' = every other blow, 'charge' = the blow at the end of a
   *  charge (Thunder Rhino), absent = never */
  altUse?: 'alternate' | 'charge';
}

export interface ClipInput {
  /** seconds since the unit was placed */
  age: number;
  /** 0..1 walking amount (buildings: 1 while tracking a target) */
  move: number;
  /** walk cycle phase (radians; one step = pi) */
  phase: number;
  /** the unit's own animation clock (stops while frozen / stunned) */
  animT: number;
  /** seconds since the last blow landed (Infinity if none) */
  sinceAttack: number;
  /** seconds until the next blow lands while fighting (Infinity if not fighting) */
  untilAttack: number;
  /** blows landed so far (alternates the arm) */
  attacks: number;
  /** seconds since the last time it was hit (Infinity if none) */
  sinceHit: number;
  /** the last blow (or the coming one) ends a charge */
  charged?: boolean;
}

export const clipSeconds = (a: SkinAnim, clip: string) => ((a.clips[clip]?.frames ?? 1) - 1) / a.fps;
const has = (a: SkinAnim, c: string) => !!a.clips[c];
/** the deploy clip lands at ~0.17 s; the spawn drop (models/kit ease.drop) touches down at 0.22 s */
export const DEPLOY_LEAD = 0.05;

/** which attack clip a blow uses (n = the blow's number, counting from 0) */
function attackClip(a: SkinAnim, n: number, charged: boolean): 'attack' | 'attack_alt' {
  if (!has(a, 'attack_alt') || !a.altUse) return 'attack';
  if (a.altUse === 'charge') return charged ? 'attack_alt' : 'attack';
  return n % 2 === 1 ? 'attack_alt' : 'attack';
}

/** pick the clip + time for this frame */
export function chooseClip(a: SkinAnim, s: ClipInput): { clip: string; t: number } {
  // 1. landing after the drop
  if (has(a, 'deploy') && s.age < clipSeconds(a, 'deploy') + DEPLOY_LEAD) return { clip: 'deploy', t: Math.max(0, s.age - DEPLOY_LEAD) };
  // 2. a blow: the wind-up starts before it lands (timed from the sim's cooldown), the follow-through after
  if (has(a, 'attack')) {
    const last = attackClip(a, s.attacks - 1, !!s.charged);
    const imp = (c: string) => (c === 'attack_alt' ? a.impactAlt ?? a.impact : a.impact);
    if (s.sinceAttack < clipSeconds(a, last) - imp(last)) return { clip: last, t: imp(last) + s.sinceAttack };
    const next = attackClip(a, s.attacks, !!s.charged);
    if (s.untilAttack <= imp(next)) return { clip: next, t: Math.max(0, imp(next) - s.untilAttack) };
  }
  // 3. flinch
  if (has(a, 'hit') && s.sinceHit < clipSeconds(a, 'hit')) return { clip: 'hit', t: s.sinceHit };
  // 4. walk (cycle locked to distance, or in time) or idle
  if (s.move > 0.5 && has(a, 'walk')) {
    const dur = clipSeconds(a, 'walk');
    if (a.stride <= 0) return { clip: 'walk', t: dur > 0 ? s.animT % dur : 0 };
    const cyc = (((s.phase / (2 * Math.PI)) % 1) + 1) % 1;
    return { clip: 'walk', t: cyc * dur };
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
