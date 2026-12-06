import { describe, expect, it } from 'vitest';
import { CROSSFADE, chooseClip, clipRow, clipSeconds, stepBlend, type ClipBlend, type ClipInput, type SkinAnim } from './skinClips';

const A: SkinAnim = {
  fps: 30, stride: 0.22, impact: 0.3, impactAlt: 0.4, altUse: 'alternate',
  clips: {
    idle: { frames: 61, loop: true, row: 0 }, walk: { frames: 33, loop: true, row: 61 }, attack: { frames: 31, loop: false, row: 94 },
    attack_alt: { frames: 31, loop: false, row: 125 }, hit: { frames: 13, loop: false, row: 156 }, death: { frames: 41, loop: false, row: 169 },
    deploy: { frames: 21, loop: false, row: 210 },
  },
};
const calm: ClipInput = { age: 5, move: 0, phase: 0, animT: 1, sinceAttack: Infinity, untilAttack: Infinity, attacks: 0, sinceHit: Infinity };

describe('skinned clip choice', () => {
  it('lands first, then idles', () => {
    expect(chooseClip(A, { ...calm, age: 0.1 }).clip).toBe('deploy');
    expect(chooseClip(A, calm).clip).toBe('idle');
  });
  it('walks with the distance phase (half a cycle per step)', () => {
    const p = chooseClip(A, { ...calm, move: 1, phase: Math.PI });
    expect(p.clip).toBe('walk');
    expect(p.t).toBeCloseTo(clipSeconds(A, 'walk') / 2);
  });
  it('a walk that is not a footstep cycle (flyers, buildings, hops) plays in time', () => {
    const p = chooseClip({ ...A, stride: 0 }, { ...calm, move: 1, phase: 2, animT: 0.5 });
    expect(p).toEqual({ clip: 'walk', t: 0.5 });
  });
  it('winds up before the blow so the impact frame lines up with the hit', () => {
    const w = chooseClip(A, { ...calm, untilAttack: 0.1 });
    expect(w.clip).toBe('attack');
    expect(w.t).toBeCloseTo(0.2);
    const f = chooseClip(A, { ...calm, sinceAttack: 0.05, attacks: 1 });
    expect(f).toEqual({ clip: 'attack', t: 0.35 });
    // the next blow uses the alternate clip, with its own contact moment
    const alt = chooseClip(A, { ...calm, untilAttack: 0.1, attacks: 1 });
    expect(alt.clip).toBe('attack_alt');
    expect(alt.t).toBeCloseTo(0.3);
    // without an alternate use, every blow is the main attack
    expect(chooseClip({ ...A, altUse: undefined }, { ...calm, untilAttack: 0.1, attacks: 1 }).clip).toBe('attack');
  });
  it('the Thunder Rhino uses its charge clip only for the blow that ends a charge', () => {
    const R: SkinAnim = { ...A, altUse: 'charge' };
    expect(chooseClip(R, { ...calm, untilAttack: 0.1, attacks: 1 }).clip).toBe('attack');
    expect(chooseClip(R, { ...calm, sinceAttack: 0.05, attacks: 1, charged: true }).clip).toBe('attack_alt');
  });
  it('flinches when hit, but a blow wins', () => {
    expect(chooseClip(A, { ...calm, sinceHit: 0.1 }).clip).toBe('hit');
    expect(chooseClip(A, { ...calm, sinceHit: 0.1, untilAttack: 0.05 }).clip).toBe('attack');
  });
  it('loops wrap and one-shots hold their last frame', () => {
    expect(clipRow(A, 'idle', 2 + 1 / 30)).toBeCloseTo(1);
    expect(clipRow(A, 'death', 99)).toBe(169 + 40);
  });
  it('crossfades from the old clip over a short moment', () => {
    const b: ClipBlend = { clip: 'idle', row: 10, prevRow: 10, since: 0 };
    expect(stepBlend(b, A, { clip: 'attack', t: 0 }, 1)).toBe(1);
    expect(b.prevRow).toBe(10);
    const mid = stepBlend(b, A, { clip: 'attack', t: 0.05 }, 1 + CROSSFADE / 2);
    expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);
    expect(stepBlend(b, A, { clip: 'attack', t: 0.2 }, 1 + CROSSFADE)).toBe(0);
  });
});
