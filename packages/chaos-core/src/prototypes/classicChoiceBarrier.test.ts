import { describe, expect, it } from 'vitest';
import { STARTER_DECK } from '../economy';
import { MOD_CHOICE_TICKS, MOD_INTERVAL, Simulation } from '../sim';
import { REPLAY_VERSION, ReplayRecorder, playReplay } from '../replay';
import {
  advanceClassicBarrier, openClassicBarrier, submitClassicChoice, type ClassicSeatOffer,
} from './classicChoiceBarrier';

const options = [
  { id: 'a', card: 'scrap', tier: 'common' },
  { id: 'b', card: 'frog', tier: 'rare' },
] as const;
const offer = (seat: number): ClassicSeatOffer<'scrap' | 'frog'> => ({ seat, offerId: 100 + seat, options });
const choose = (seat: number, choice: number) => ({ barrierId: 3, seat, offerId: 100 + seat, choice });
const make = (...seats: number[]) => openClassicBarrier(3, 890, 1_001, 20, seats.map(offer));

describe('isolated Classic choice barrier', () => {
  it('canonicalizes seats regardless of registration and pick arrival order', () => {
    const a = [3, 1, 2, 0].reduce((s, i) => submitClassicChoice(s, choose(i, i % 2)), make(2, 0, 3, 1));
    const b = [0, 1, 2, 3].reduce((s, i) => submitClassicChoice(s, choose(i, i % 2)), make(3, 1, 0, 2));
    expect(a).toEqual(b);
    expect(a.resolved?.map((x) => x.seat)).toEqual([0, 1, 2, 3]);
  });

  it('rejects duplicates, empty or invalid seats, out-of-range choices and stale barrier/offer IDs', () => {
    const original = make(0, 1);
    expect(() => make(1, 1)).toThrow(RangeError);
    expect(() => make(4)).toThrow(RangeError);
    const first = submitClassicChoice(original, choose(0, 1));
    for (const invalid of [
      choose(0, 0), choose(9, 0), choose(1, -1), choose(1, 2), choose(1, 0.5),
      { ...choose(1, 0), barrierId: 2 }, { ...choose(1, 0), offerId: 99 },
    ]) expect(submitClassicChoice(first, invalid)).toBe(first);
    expect(original.seats[0].picked).toBeNull();
    expect(first.seats[0].picked).toBe(1);
    expect(Object.isFrozen(first.seats)).toBe(true);
    expect(Object.isFrozen(first.seats[0].options[0])).toBe(true);
  });

  it('preserves submitted choices and defaults missing seats left at the deadline', () => {
    const waiting = submitClassicChoice(make(2, 0, 1), choose(2, 1));
    expect(advanceClassicBarrier(waiting, 1_020).resolved).toBeNull();
    const timed = advanceClassicBarrier(waiting, 1_021);
    expect(timed.resolved).toEqual([
      { seat: 0, offerId: 100, choice: 0, automatic: true },
      { seat: 1, offerId: 101, choice: 0, automatic: true },
      { seat: 2, offerId: 102, choice: 1, automatic: false },
    ]);
    expect(submitClassicChoice(timed, choose(1, 1))).toBe(timed);
    expect(advanceClassicBarrier(waiting, 2_000)).toEqual(timed);
  });

  it('resolves early once every offered seat has picked and remains terminal', () => {
    const first = submitClassicChoice(make(0, 1), choose(1, 0));
    const early = submitClassicChoice(advanceClassicBarrier(first, 1_005), choose(0, 1));
    expect(early.decisionTick).toBe(1_005);
    expect(early.resolved?.map((x) => x.automatic)).toEqual([false, false]);
    expect(early.resolved?.map((x) => x.choice)).toEqual([1, 0]);
    expect(advanceClassicBarrier(early, 1_100)).toBe(early);
  });

  it('advances only the decision clock, never the world tick', () => {
    const original = make(0, 1);
    const waiting = advanceClassicBarrier(original, 1_008);
    expect(waiting.decisionTick).toBe(1_008);
    expect(waiting.worldTick).toBe(890);
    expect(advanceClassicBarrier(waiting, 1_007)).toBe(waiting);
    const resolved = advanceClassicBarrier(waiting, 1_021);
    expect(resolved.worldTick).toBe(original.worldTick);
    expect(original.decisionTick).toBe(1_001);
  });

  it('keeps the ordinary sim and replay on the legacy three-choice running clock', () => {
    const recorder = new ReplayRecorder({ seed: 31, decks: [STARTER_DECK, STARTER_DECK] });
    const sim: Simulation = recorder.sim;
    while (sim.tick <= MOD_INTERVAL) recorder.step();
    expect(sim.players.every((seat) => seat.offer?.options.length === 3)).toBe(true);
    expect(sim.players[0].offer?.expiresTick).toBe(MOD_INTERVAL + MOD_CHOICE_TICKS);
    while (sim.tick <= MOD_INTERVAL + MOD_CHOICE_TICKS) recorder.step();
    expect(sim.players.every((seat) => seat.offer === null)).toBe(true);
    expect(sim.tick).toBe(MOD_INTERVAL + MOD_CHOICE_TICKS + 1);
    expect(REPLAY_VERSION).toBe(7);
    expect(playReplay(recorder.finish()).ok).toBe(true);
  });
});
