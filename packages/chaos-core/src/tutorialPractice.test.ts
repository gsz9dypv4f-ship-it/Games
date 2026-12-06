import { describe, expect, it } from 'vitest';
import { CARDS } from './balance';
import { Bot } from './bot';
import { botBrainSeed } from './botmatch';
import { makeBotOpponent } from './botSetup';
import { newProfile, STARTER_DECK } from './economy';
import { adoptProgress, applyOp, profileFromProgress, progressOf, type TimedOp } from './progress';
import { load, serialize } from './save';
import { Simulation, ticks } from './sim';
import { tutorialPracticeRecord, verifyTutorialPractice } from './tutorialPractice';

const SEED = 81937;
const AT = 1766000000000;
const options = () => {
  const bot = makeBotOpponent(0, SEED, { tutorial: true });
  return { seed: SEED, decks: [STARTER_DECK, bot.deck], levels: [{}, bot.levels], towerLevels: [1, 1] as [number, number] };
};

function lesson() {
  const o = options(), s = new Simulation({ ...o, tutorialPractice: true });
  const brain = new Bot(1, makeBotOpponent(0, SEED, { tutorial: true }).skill, botBrainSeed(SEED));
  const card = s.players[0].hand.find((c) => CARDS[c].kind === 'unit' && CARDS[c].cost <= 5)!;
  const step = () => { for (const c of brain.think(s)) s.queue(c); s.step(); };
  return {
    sim: s, card, step,
    deploy: () => s.queue({ tick: s.tick, type: 'play', team: 0, card, x: 5.8, y: 22 }),
    get record() { return tutorialPracticeRecord(SEED, s.log); },
  };
}

describe('guided first battle', () => {
  it('starts real offers only after a deployment; ordinary fights stay on the normal schedule', () => {
    const l = lesson(), regular = new Simulation(options());
    for (let i = 0; i < ticks(8); i++) l.step();
    expect(l.sim.players[0].offer).toBeNull();
    l.deploy();
    regular.queue({ tick: 0, type: 'play', team: 0, card: l.card, x: 5.8, y: 22 });
    for (let i = 0; i < ticks(6); i++) { l.step(); regular.step(); }
    expect(l.sim.players[0].offer).toBeNull();
    l.step(); regular.step();
    expect(l.sim.players[0].offer?.options).toHaveLength(3);
    expect(l.sim.players[1].offer).toBeNull();
    expect(regular.players[0].offer).toBeNull();
  });

  it('requires an actual manual choice, validates it deterministically and grants one unranked chest', () => {
    const l = lesson(), p = newProfile(111);
    l.deploy();
    for (let i = 0; i <= ticks(6); i++) l.step();
    expect(verifyTutorialPractice(p, l.record)).toBe(false);
    const offer = l.sim.players[0].offer!;
    l.sim.queue({ tick: l.sim.tick, team: 0, type: 'pickMod', offerId: offer.id + 44, choice: 0 });
    l.step();
    expect(verifyTutorialPractice(p, l.record)).toBe(false);
    l.sim.queue({ tick: l.sim.tick, team: 0, type: 'pickMod', offerId: offer.id, choice: 0 });
    l.step();
    expect(verifyTutorialPractice(p, l.record)).toBe(true);
    const before = { stats: { ...p.stats }, trophies: p.trophies, xp: p.xp, coins: p.coins };
    const op = { t: 'tutorialPractice', at: AT, tz: 0, record: l.record } as const;
    expect(applyOp(p, op, { verify: true }).ok).toBe(true);
    expect(p.tutorial).toBe('chest');
    expect(p.chests[0]).toMatchObject({ kind: 'wooden', unlockEnd: AT });
    expect(p).toMatchObject(before);
    expect(applyOp(p, op, { verify: true })).toEqual({ ok: false, reason: 'tutorial done' });
  });

  it('only stores known tips, idempotently, over save and server round trips', () => {
    const p = newProfile(111);
    const step = (tip: string) => applyOp(p, { at: AT, tz: 0, t: 'tutorialTip', tip } as TimedOp, { verify: true });
    expect(step('modes').ok && step('cards').ok && step('cards').ok).toBe(true);
    expect(step('coins').ok).toBe(false);
    expect(p.onboardingTips).toEqual(['cards', 'modes']);
    const progress = progressOf(p);
    const copy = profileFromProgress(progress);
    expect(copy.onboardingTips).toEqual(['cards', 'modes']);
    const joined = newProfile(222);
    adoptProgress(joined, progress);
    expect(joined.onboardingTips).toEqual(['cards', 'modes']);
    expect(load(serialize(copy), null, 222).profile.onboardingTips).toEqual(['cards', 'modes']);
    const { onboardingTips: _remove, ...old } = progress;
    expect(profileFromProgress(old as typeof progress).onboardingTips).toEqual([]);
  });
});
