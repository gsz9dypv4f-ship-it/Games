import { describe, expect, it } from 'vitest';
import { autoStartTier, hitStopFor, tierBelow } from './tiers';

const CROS = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

describe('graphics quality tiers', () => {
  it('Auto starts on Low on a Chromebook, Medium on a phone, High on other computers', () => {
    expect(autoStartTier({ stored: null, userAgent: CROS, isMobile: false, lowPower: false })).toBe('low');
    expect(autoStartTier({ stored: null, userAgent: MAC, isMobile: true, lowPower: false })).toBe('medium');
    expect(autoStartTier({ stored: null, userAgent: MAC, isMobile: false, lowPower: false })).toBe('high');
    expect(autoStartTier({ stored: null, userAgent: MAC, isMobile: false, lowPower: true })).toBe('low');
  });
  it('Auto remembers the tier it dropped to on this device, and ignores junk', () => {
    expect(autoStartTier({ stored: 'medium', userAgent: MAC, isMobile: false, lowPower: false })).toBe('medium');
    expect(autoStartTier({ stored: 'ultra', userAgent: MAC, isMobile: false, lowPower: false })).toBe('high');
  });
  it('drops one tier at a time and never below Low', () => {
    expect(tierBelow('high')).toBe('medium');
    expect(tierBelow('medium')).toBe('low');
    expect(tierBelow('low')).toBe('low');
  });
  it('hit-stop only on a heavy new impact, a flash only on the heaviest, never on Low', () => {
    expect(hitStopFor('high', 0, 0.3).hold).toBe(0); // small shake
    expect(hitStopFor('high', 0.65, 0.7).hold).toBe(0); // the same impact still shaking
    expect(hitStopFor('medium', 0, 0.7)).toEqual({ hold: 0.07, flash: false });
    expect(hitStopFor('high', 0, 1.4)).toEqual({ hold: 0.07, flash: true });
    expect(hitStopFor('low', 0, 1.4).hold).toBe(0);
  });
});
