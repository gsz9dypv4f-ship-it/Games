import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { BOT_PRESETS } from './botTiers';
import { BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, verifyBotMatch, type BotMatchRecord } from './botmatch';
import { MATCH_TICKS, OVERTIME_TICKS, Simulation } from './sim';
import type { CardId } from './balance';

const DECK: CardId[] = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];

/** play a match the way the game does (bot thinks first each tick; the "player" is another bot) */
function play(seed: number, botTrophies: number): BotMatchRecord {
  const rec = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: DECK, levels: Object.fromEntries(DECK.map((c) => [c, 4])), towerLevel: 5 };
  const { options, bot } = botMatchOptions(rec);
  const sim = new Simulation(options);
  const brain = new Bot(1, bot.skill, botBrainSeed(seed));
  const player = new Bot(0, BOT_PRESETS.average, seed + 7);
  while (!sim.result && sim.tick < MATCH_TICKS + OVERTIME_TICKS + 5) {
    for (const c of brain.think(sim)) sim.queue(c);
    for (const c of player.think(sim)) sim.queue(c);
    sim.step();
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
  it('a changed result, an easier bot or moves for the bot are caught', () => {
    const r = play(44, 2500);
    const lie: BotMatchRecord = { ...r, result: { ...r.result, winner: r.result.winner === 0 ? 1 : 0, stars: [3, 0] } };
    expect(verifyBotMatch(lie).ok).toBe(false);
    expect(verifyBotMatch({ ...r, botTrophies: 0 }).ok).toBe(false);
    expect(verifyBotMatch({ ...r, commands: [...r.commands, { ...r.commands[0], team: 1 }] }).ok).toBe(false);
    expect(verifyBotMatch({ ...r, levels: { ...r.levels, mechTitan: 99 } }).ok).toBe(false);
  });
});
