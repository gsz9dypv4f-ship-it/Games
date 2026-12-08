import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { BOT_PRESETS } from './botTiers';
import { BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, verifyBotMatch, type BotMatchRecord } from './botmatch';
import { MAX_MATCH_TICKS, Simulation } from './sim';
import type { CardId } from './balance';

const DECK: CardId[] = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];

/** play a match the way the game does (bot thinks first each tick; the "player" is another bot) */
function play(seed: number, botTrophies: number, accepted?: Partial<Record<CardId, number>>): BotMatchRecord {
  const rec = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: DECK, levels: Object.fromEntries(DECK.map((c) => [c, 4])), towerLevel: 5 };
  const { options, bot } = botMatchOptions(rec);
  const sim = new Simulation(options);
  const brain = new Bot(1, bot.skill, botBrainSeed(seed));
  const player = new Bot(0, BOT_PRESETS.average, seed + 7);
  while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
    for (const c of brain.think(sim)) sim.queue(c);
    for (const c of player.think(sim)) sim.queue(c);
    sim.step();
    if (accepted) for (const e of sim.events) if(e.type==='played'&&e.seat===0) {
      accepted[e.card]=Math.min(16,(accepted[e.card]??0)+1);
    }
  }
  return { ...rec, commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })), result: { winner: sim.result!.winner, stars: sim.result!.stars, tick: sim.result!.tick } };
}

describe('verified bot matches', () => {
  it('re-running the match with the real bot gives the same ending', () => {
    for (const seed of [11, 22, 33]) {
      const r = play(seed, 1500);
      const t = performance.now();
      const v = verifyBotMatch(JSON.parse(JSON.stringify(r)));
      console.log(`verify ${r.result.tick} ticks in ${(performance.now() - t).toFixed(0)} ms`);
      expect(v).toMatchObject({ ok: true, winner: r.result.winner });
    }
  });
  it('verified play counts come from the player seat and match the actual accepted deploys', () => {
    const expected: Partial<Record<CardId,number>> = {};
    const record = play(33, 1500, expected);
    const reports: Partial<Record<CardId, number>>[] = [];
    expect(verifyBotMatch(record, counts => reports.push({...counts})).ok).toBe(true);
    expect(reports).toEqual([expected]);
    expect(Object.values(reports[0]!).reduce((n,c)=>n+c,0)).toBeGreaterThan(0);
    expect(Object.keys(reports[0]!).every(id=>DECK.includes(id as CardId))).toBe(true);
    expect(Object.values(reports[0]!).every(c=>c>0&&c<=16)).toBe(true);
    const commands=record.commands.filter(c=>c.type==='play').length;
    expect(Object.values(reports[0]!).reduce((n,c)=>n+c,0)).toBeLessThanOrEqual(commands);
  });
  it('a changed result, an easier bot or moves for the bot are caught', () => {
    const r = play(44, 2500);
    const lie: BotMatchRecord = { ...r, result: { ...r.result, winner: r.result.winner === 0 ? 1 : 0, stars: [3, 0] } };
    expect(verifyBotMatch(lie).ok).toBe(false);
    expect(verifyBotMatch({ ...r, botTrophies: 0 }).ok).toBe(false);
    expect(verifyBotMatch({ ...r, commands: [...r.commands, { ...r.commands[0], team: 1 }] }).ok).toBe(false);
    expect(verifyBotMatch({ ...r, levels: { ...r.levels, mechTitan: 99 } }).ok).toBe(false);
  });
  it('malformed moves are rejected, not crashed on (audit: pickMod choice -1 threw in the re-run)', () => {
    const r = play(55, 1500);
    const bad: unknown[] = [
      { tick: 10, team: 0, type: 'pickMod', offerId: 0, choice: -1 },
      { tick: 10, team: 0, type: 'pickMod', offerId: 0, choice: 1.5 },
      { tick: 10, team: 0, type: 'play', card: 'notACard', x: 1, y: 1 },
      { tick: 10, team: 0, type: 'play', card: 'scrapBot', x: Infinity, y: 1 },
      { tick: 10, team: 0, type: 'teleport' },
    ];
    for (const c of bad) {
      const rec = { ...r, commands: [c as BotMatchRecord['commands'][number], ...r.commands] };
      expect(() => verifyBotMatch(rec)).not.toThrow();
      expect(verifyBotMatch(rec)).toEqual({ ok: false, reason: 'commands' });
    }
  });
});
