// Update D: smoother animations (pose blending, death fall)
import { describe, expect, it } from 'vitest';
import type { PartPose } from '../models/kit';
import { blendPose, DEATH_SECONDS, POSE_BLEND } from './units';

describe('animation blending', () => {
  it('the drawn pose eases towards the new pose instead of jumping', () => {
    const cur: Record<string, PartPose> = { armR: { rx: 0 } };
    blendPose(cur, { armR: { rx: 1 } }, 0.5);
    expect(cur.armR.rx).toBeCloseTo(0.5, 6);
    blendPose(cur, { armR: { rx: 1 } }, 0.5);
    expect(cur.armR.rx).toBeCloseTo(0.75, 6);
  });

  it('a channel or part no longer animated eases back to rest (scales to 1, the rest to 0)', () => {
    const cur: Record<string, PartPose> = { body: { py: 0.4, sy: 1.4 }, head: { rx: 0.6 } };
    blendPose(cur, { body: {} }, 0.5);
    expect(cur.body.py).toBeCloseTo(0.2, 6);
    expect(cur.body.sy).toBeCloseTo(1.2, 6);
    expect(cur.head.rx).toBeCloseTo(0.3, 6);
  });

  it('big jumps (wrapped spins like rotors) snap instead of spinning backwards', () => {
    const cur: Record<string, PartPose> = { rotor0: { ry: 6.2 } };
    blendPose(cur, { rotor0: { ry: 0.1 } }, 0.3);
    expect(cur.rotor0.ry).toBe(0.1);
  });

  it('a new part starts at its pose; blending is fast enough to keep attack snaps', () => {
    const cur: Record<string, PartPose> = {};
    blendPose(cur, { legL: { rx: 0.3 } }, 0.1);
    expect(cur.legL.rx).toBe(0.3);
    // after one 60 fps frame most of the way there; after 0.1 s almost all
    expect(1 - Math.exp(-POSE_BLEND / 60)).toBeGreaterThan(0.3);
    expect(1 - Math.exp(-POSE_BLEND * 0.1)).toBeGreaterThan(0.9);
    expect(DEATH_SECONDS).toBeGreaterThan(0.25);
    expect(DEATH_SECONDS).toBeLessThan(0.6);
  });
});
