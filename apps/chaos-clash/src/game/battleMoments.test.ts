import { describe, expect, it } from 'vitest';
import { momentCount, momentResultDelay } from './battleMoments';

describe('Battle Moments presentation timing', () => {
  it('finishes at the authoritative signed trophy delta, including reduced motion', () => {
    for (const delta of [18, -18, 0]) {
      const expected = delta >= 0 ? `+${delta}` : String(delta);
      expect(momentCount(delta, 560, false)).toEqual({ text: expected, done: true });
      expect(momentCount(delta, 1234, false)).toEqual({ text: expected, done: true });
      expect(momentCount(delta, 0, true)).toEqual({ text: expected, done: true });
    }
  });
  it('counts from zero without overshooting either sign', () => {
    expect(momentCount(20, -10, false)).toEqual({ text: '+0', done: false });
    expect(Number(momentCount(20, 220, false).text)).toBeGreaterThan(0);
    expect(Number(momentCount(20, 220, false).text)).toBeLessThan(20);
    expect(Number(momentCount(-20, 220, false).text)).toBeLessThan(0);
    expect(Number(momentCount(-20, 220, false).text)).toBeGreaterThan(-20);
  });
  it('limits the king fall and outcome to one short beat and honours reduced motion', () => {
    expect(momentResultDelay(true, false)).toBeGreaterThan(momentResultDelay(false, false));
    expect(momentResultDelay(true, false)).toBeLessThan(1.8);
    expect(momentResultDelay(true, true)).toBe(momentResultDelay(false, true));
    expect(momentResultDelay(true, true)).toBeLessThan(0.5);
  });
});
