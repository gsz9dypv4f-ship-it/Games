import { describe, expect, it } from 'vitest';
import {
  CLASSIC_CONFIRMED, CLASSIC_REPORTED_WAVES, isClassicDeckEligible,
  resolveClassicOffer, rollClassicPair, type ClassicModifier,
} from './classicChaos';

const deck = ['scrap', 'yeti', 'frog', 'titan', 'rex', 'hound', 'golem', 'archer'];
const mods: readonly ClassicModifier[] = [
  { id: 'y-rare', card: 'yeti', tier: 'rare' },
  { id: 's-common', card: 'scrap', tier: 'common' },
  { id: 'f-epic', card: 'frog', tier: 'epic' },
  { id: 's-rare', card: 'scrap', tier: 'rare' },
  { id: 'y-common', card: 'yeti', tier: 'common' },
  { id: 'not-in-deck', card: 'drone', tier: 'common' },
  { id: 'h-epic', card: 'hound', tier: 'epic' },
];

describe('classic C.H.A.O.S. prototype policy', () => {
  it('keeps the launch rules distinct from reported countdown values', () => {
    expect(CLASSIC_CONFIRMED).toEqual({ options: 2, timeoutChoice: 0, cardLevel: 11 });
    expect(CLASSIC_REPORTED_WAVES.map((w) => w.displaySecondsRemaining)).toEqual([176, 131, 86, 26, 86]);
    expect(CLASSIC_REPORTED_WAVES.slice(-1)[0].phase).toBe('overtime');
    expect(CLASSIC_REPORTED_WAVES.every((w) => w.weights.reduce((a: number, b: number) => a + b, 0) === 100)).toBe(true);
  });

  it('requires a distinct eight-card deck from the eligibility pool', () => {
    const pool = new Set(deck);
    expect(isClassicDeckEligible(deck, pool)).toBe(true);
    expect(isClassicDeckEligible([...deck.slice(1), deck[1]], pool)).toBe(false);
    expect(isClassicDeckEligible([...deck.slice(1), 'drone'], pool)).toBe(false);
    expect(isClassicDeckEligible(deck.slice(1), pool)).toBe(false);
  });

  it('returns a stable pair of distinct eligible cards for identical random draws', () => {
    const expected = ['s-common', 'y-common'];
    const getOffer = (input: readonly ClassicModifier[]) =>
      rollClassicPair(deck, input, {}, [90, 10, 0], () => 0)?.map((mod) => mod.id);
    expect(getOffer(mods)).toEqual(expected);
    expect(getOffer([...mods].reverse())).toEqual(expected);
  });

  it('never includes an upgraded card or a tier disallowed for the wave', () => {
    expect(rollClassicPair(deck, mods, { scrap: 's-common' }, [90, 10, 0], () => 0)).toBeNull();
    expect(rollClassicPair(deck, mods, {}, [0, 0, 100], () => 0)?.map((mod) => mod.id)).toEqual(['f-epic', 'h-epic']);
  });

  it('rejects invalid weights or randomness rather than drifting out of sync', () => {
    expect(() => rollClassicPair(deck, mods, {}, [0, 0, 0], () => 0)).toThrow(RangeError);
    expect(() => rollClassicPair(deck, mods, {}, [90, 10, 0], () => 1)).toThrow(RangeError);
  });

  it('keeps earlier picks, uses the left one exactly at timeout, and rejects stale choices', () => {
    const offer = { id: 11, options: rollClassicPair(deck, mods, {}, [90, 10, 0], () => 0)!, deadline: 70 };
    const picked = { hound: 'h-epic' };
    expect(resolveClassicOffer(offer, 11, picked, 69, 1)).toEqual({ ...picked, yeti: 'y-common' });
    expect(resolveClassicOffer(offer, 11, picked, 70, 1)).toEqual({ ...picked, scrap: 's-common' });
    expect(resolveClassicOffer(offer, 11, picked, 90)).toEqual({ ...picked, scrap: 's-common' });
    expect(resolveClassicOffer(offer, 11, picked, 69, 2)).toBeNull();
    expect(resolveClassicOffer(offer, 10, picked, 90)).toBeNull();
    expect(resolveClassicOffer(offer, 11, { scrap: 's-rare' }, 70)).toBeNull();
    expect(resolveClassicOffer(offer, 11, { scrap: 's-common' }, 69, 1)).toBeNull();
    expect(picked).toEqual({ hound: 'h-epic' });
  });
});
