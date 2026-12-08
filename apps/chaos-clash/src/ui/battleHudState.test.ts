import { describe, expect, it } from 'vitest';
import { aimedAbilityHint, formatOfferTime } from './battleHudState';

describe('quiet battle HUD presentation', () => {
  it('only makes intended abilities point-and-tap, not Reactor Rex or healing actions', () => {
    expect(aimedAbilityHint('worldsplitter')).toContain('Riftjaw');
    expect(aimedAbilityHint('blackhole')).toContain('Black Hole');
    expect(aimedAbilityHint('dive')).toContain('dive');
    for (const kind of ['breath', 'nova', 'shield', undefined]) expect(aimedAbilityHint(kind)).toBeNull();
  });
  it('rounds a live choice up and never shows negative seconds at expiration', () => {
    expect([161, 160, 21, 20, 1, 0, -8].map(t => formatOfferTime(t, 20))).toEqual(['9s', '8s', '2s', '1s', '1s', '0s', '0s']);
  });
});
