import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CLASSIC_PREVIEW_DECISION_SECONDS, CLASSIC_PREVIEW_RULESET, CLASSIC_PREVIEW_WAVES } from './classicPreviewRules';
import { STARTER_DECK } from './economy';
import { CLASSIC_PREVIEW_REPLAY_VERSION, decodeReplay, encodeReplay, playClassicPreviewReplay, playReplay, ReplayRecorder, REPLAY_VERSION, supportedReplayVersion, type Replay } from './replay';
import { MOD_INTERVAL, ticks, type Command, type SimOptions } from './sim';

const base: SimOptions = {
  decks: [
    ['meteorStrike', 'rocketKid', ...STARTER_DECK.slice(0, 6)],
    ['junkGolem', ...STARTER_DECK.slice(0, 7)],
  ],
  seed: 25,
};
const firstTick = ticks(CLASSIC_PREVIEW_WAVES[0].seconds);
const make = (seats = 2) => new ReplayRecorder({
  ...base,
  decks: Array.from({ length: seats }, (_, i) => base.decks[i % 2]),
  classicRuleset: CLASSIC_PREVIEW_RULESET,
});
function advanceTo(r: ReplayRecorder, t: number) {
  while (r.sim.tick < t) {
    const before = r.sim.tick;
    r.step();
    expect(r.sim.tick).toBe(before + 1);
  }
}
function pick(r: ReplayRecorder, i: number, choice: number) {
  const b = r.sim.classicPreviewChoice!;
  return r.sim.submitClassicPreviewChoice({
    barrierId: b.barrierId, seat: b.seats[i].seat, offerId: b.seats[i].offerId, choice,
  });
}
function withChoices() {
  const r = make();
  advanceTo(r, firstTick);
  r.step();
  expect(pick(r, 1, 0)).toBe(true);
  expect(pick(r, 0, 1)).toBe(true);
  r.step();
  const playTick = r.sim.tick + 30;
  const scrap = r.sim.players[0].hand.find((card) => r.sim.canPlay(0, card, 6, 18).ok)!;
  expect(scrap).toBeDefined();
  r.sim.queue({ type: 'play', tick: playTick, team: 0, card: scrap, x: 6, y: 18 });
  advanceTo(r, firstTick + 161);
  return r;
}

describe('opt-in Classic core preview', () => {
  it('opens two choices before speculative plays, freezes and times out to the left', () => {
    const r = make(), s = r.sim;
    advanceTo(r, firstTick);
    const card = s.players[0].hand.find((c) => s.canPlay(0, c, 6, 18).ok)!;
    expect(card).toBeDefined();
    s.queue({ type: 'play', tick: firstTick, team: 0, card, x: 6, y: 18 });
    s.advanceClassicPreviewClock(200);
    r.step();
    const b = s.classicPreviewChoice!;
    expect(b.seats.map((x) => x.options.length)).toEqual([2, 2]);
    expect(b.deadline - b.decisionTick).toBe(ticks(CLASSIC_PREVIEW_DECISION_SECONDS));
    expect(b.seats.flatMap((x) => x.options.map((o) => o.tier)).every((x) => x !== 'epic')).toBe(true);
    const world = [s.hash(), s.players[0].energy, s.tick, s.log.length];
    expect(pick(r, 0, 2)).toBe(false);
    expect(pick(r, 0, 1)).toBe(true);
    expect(pick(r, 0, 0)).toBe(false);
    s.advanceClassicPreviewClock(b.deadline - 1);
    r.step();
    expect([s.hash(), s.players[0].energy, s.tick, s.log.length]).toEqual(world);
    expect(() => r.finish()).toThrow('must settle');
    s.advanceClassicPreviewClock(b.deadline);
    expect(pick(r, 1, 1)).toBe(false);
    r.step();
    expect(s.tick).toBe(firstTick + 1);
    expect(s.log).toEqual([
      { type: 'pickMod', tick: firstTick, team: 0, offerId: b.seats[0].offerId, choice: 1 },
      { type: 'pickMod', tick: firstTick, team: 1, offerId: b.seats[1].offerId, choice: 0 },
    ]);
    expect(s.players.map((p) => Object.values(p.mods).flat())).toEqual([
      [b.seats[0].options[1].id], [b.seats[1].options[0].id],
    ]);
  });

  it('gives four regulation waves and one overtime wave, without repeated cards or legacy offers', () => {
    const r = make(4), s = r.sim;
    for (const [i, wave] of CLASSIC_PREVIEW_WAVES.entries()) {
      const t = ticks(wave.seconds);
      advanceTo(r, t);
      r.step();
      const b = s.classicPreviewChoice!;
      expect(b.barrierId).toBe(i + 1);
      expect(s.overtime).toBe(i === 4);
      expect(b.seats.map((slot) => slot.seat)).toEqual([0, 1, 2, 3]);
      for (const slot of b.seats) {
        expect(slot.options).toHaveLength(2);
        expect(new Set(slot.options.map((opt) => opt.card)).size).toBe(2);
        expect(slot.options.every((opt) => !s.players[slot.seat].mods[opt.card])).toBe(true);
        if (i === 4) expect(slot.options.every((opt) => opt.tier === 'epic')).toBe(true);
      }
      s.advanceClassicPreviewClock(b.deadline);
      r.step();
    }
    advanceTo(r, s.tick + MOD_INTERVAL * 2);
    expect(s.classicPreviewChoice).toBeNull();
    expect(s.players.every((p) => p.offer === null)).toBe(true);
    expect(s.players.map((p) => Object.keys(p.mods).length)).toEqual([5, 5, 5, 5]);
    expect(s.log.filter((c) => c.type === 'pickMod')).toHaveLength(20);
    expect(playClassicPreviewReplay(r.finish()).ok).toBe(true);
  });

  it('reconstructs the same Classic canonical choices, late play and hash only via the opt-in verifier', () => {
    const r = withChoices();
    const tape = decodeReplay(encodeReplay(r.finish()));
    expect(tape.v).toBe(CLASSIC_PREVIEW_REPLAY_VERSION);
    expect(tape.commands.map((c) => [c.type, c.team])).toEqual([['pickMod', 0], ['pickMod', 1], ['play', 0]]);
    expect(supportedReplayVersion(tape)).toBe(false);
    expect(() => playReplay(tape)).toThrow('not supported');
    expect(supportedReplayVersion({ ...tape, v: REPLAY_VERSION }, true)).toBe(false);
    expect(supportedReplayVersion({ ...tape, options: base }, true)).toBe(false);
    const replay = playClassicPreviewReplay(tape);
    expect(replay.ok).toBe(true);
    expect(replay.sim.hash()).toBe(r.sim.hash());
    expect(replay.sim.log).toEqual(r.sim.log);
  });

  it('rejects a missing, shuffled, stale or extra/index-2 pick, and choices outside the wave', () => {
    const replay = withChoices().finish();
    const [a, b, play] = replay.commands;
    const pick = a as Extract<Command, { type: 'pickMod' }>;
    const bad: Replay['commands'][] = [
      [b, play], [b, a, play], [a, a, b, play], [{ ...pick, offerId: pick.offerId + 10 }, b, play],
      [{ ...pick, choice: 2 }, b, play], [a, b, { ...play, tick: a.tick }], [{ ...pick, tick: a.tick - 1 }, b, play],
    ];
    for (const commands of bad) expect(playClassicPreviewReplay({ ...replay, commands }).ok).toBe(false);
  });

  it('keeps a pinned legacy v7 deployment and replay byte-for-byte', () => {
    const r = new ReplayRecorder(base);
    const t = MOD_INTERVAL + 1;
    const cmds = [
      { tick: t - 34, team: 0, card: 'rocketKid', x: 23.2, y: 24 },
      { tick: t - 29, team: 0, card: 'meteorStrike', x: 23.2, y: 28 },
      { tick: t - 25, team: 0, card: 'scrapBot', x: 5.8, y: 19 },
      { tick: t - 20, team: 1, card: 'junkGolem', x: 23.2, y: 28.4 },
    ] as const;
    for (const c of cmds) r.sim.queue({ type: 'play', ...c });
    advanceTo(r, t);
    expect(r.sim.players[0].offer?.options).toHaveLength(3);
    advanceTo(r, t + 220);
    const tape = r.finish();
    expect(tape.v).toBe(7);
    expect(createHash('sha256').update(encodeReplay(tape)).digest('hex')).toBe('78771a49b2aa7e62fc92538b71a74cc11cdc6adb351a280366f9eb9156d58d2d');
    expect(r.sim.hash()).toBe('65ad94d2');
    expect(playReplay(tape).ok).toBe(true);
    for (const v of [4, 5, 6]) {
      const legacy = playReplay({ ...tape, v });
      expect(legacy.ok).toBe(true);
      expect(legacy.sim.hash()).toBe('65ad94d2');
    }
  });
});
