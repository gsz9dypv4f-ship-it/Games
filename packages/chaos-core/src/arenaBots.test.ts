// Is climbing fair? An average player (a sensible deck from the arena's cards,
// the card levels typical at those trophies, average skill for them) plays full
// simulated matches against the real arena bots (random realistic deck, rolled
// levels, skill from trophies). Their win rate should be about 45-60% everywhere.
// Writes test-results/chaos-arena-bots.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type CardId } from './balance';
import { Bot, botController } from './bot';
import { BOT_TIERS, TOP_TROPHIES } from './botTiers';
import { botTierAt, botPlayerLevel, botSkillFor, buildBotDeck, makeBotOpponent } from './botSetup';
import { ARENAS } from './economy';
import { Rng } from './rng';
import { Simulation } from './sim';
import type { Team } from './arena';

type Lv = Partial<Record<CardId, number>>;
/** a typical player's average card level: the middle of the arena's level range at the
 *  arena's middle (a quarter of the way up at its start, three quarters at its end) */
function playerLevelMean(trophies: number): number {
  const { tier, t } = botTierAt(trophies);
  const [lo, hi] = tier.levels;
  return lo + (hi - lo) * (0.25 + 0.5 * t);
}
interface Row { arena: string; where: string; trophies: number; games: number; wins: number; losses: number; draws: number; botLvl: number; myLvl: number }

function run(arena: number, trophies: number, games: number, where: string): Row {
  const tower = botPlayerLevel(trophies);
  const mean = playerLevelMean(trophies);
  const rng = new Rng(1000 + arena * 77 + trophies);
  let wins = 0, losses = 0, draws = 0, botLvl = 0;
  for (let g = 0; g < games; g++) {
    const me = (g % 2) as Team, them = (1 - me) as Team;
    // an average player's deck: a sensible deck from the cards of their arena
    const deck = buildBotDeck(arena, rng).deck;
    // typical levels: e.g. a 4.5 average = half the cards at 4, half at 5
    const frac = mean - Math.floor(mean);
    const myLevels: Lv = Object.fromEntries(deck.map((c, i) => [c, i < Math.round(frac * 8) ? Math.ceil(mean) : Math.floor(mean)]));
    const bot = makeBotOpponent(trophies, rng.nextU32());
    botLvl += Object.values(bot.levels).reduce((a, b) => a + (b ?? 1), 0) / 8;
    const decks: [CardId[], CardId[]] = me === 0 ? [deck, bot.deck] : [bot.deck, deck];
    const levels: [Lv, Lv] = me === 0 ? [myLevels, bot.levels] : [bot.levels, myLevels];
    const towers: [number, number] = me === 0 ? [tower, bot.playerLevel] : [bot.playerLevel, tower];
    const sim = new Simulation({ seed: rng.nextU32(), decks, levels, towerLevels: towers });
    const r = sim.runToEnd(botController([new Bot(me, botSkillFor(trophies), rng.nextU32()), new Bot(them, bot.skill, rng.nextU32())]));
    if (r.winner === null) draws++; else if (r.winner === me) wins++; else losses++;
  }
  return { arena: ARENAS[arena].name, where, trophies, games, wins, losses, draws, botLvl: Math.round((botLvl / games) * 10) / 10, myLvl: Math.round(mean * 10) / 10 };
}

const GAMES = Number(process.env.ARENA_GAMES ?? 400);
const pct = (r: Row) => (r.wins + r.losses ? (100 * r.wins) / (r.wins + r.losses) : 50);

describe('arena bots: fair climbing', () => {
  it('an average player wins about 45-60% against the bots in the middle of every calibrated bot tier', () => {
    const rows: Row[] = [];
    for (let a = 0; a < BOT_TIERS.length; a++) {
      const from = ARENAS[a].trophies, to = a+1<BOT_TIERS.length?ARENAS[a+1].trophies:TOP_TROPHIES;
      rows.push(run(a, Math.round((from + to) / 2), GAMES, 'middle'));
      rows.push(run(a, from, 80, 'start'));
      rows.push(run(a, to - 1, 80, 'end'));
    }
    const md = '| Arena | Where | Trophies | Bot skill | Your levels | Bot levels (avg) | Games | Your win rate | Draws |\n|---|---|---|---|---|---|---|---|---|\n' +
      rows.map((r) => `| ${r.arena} | ${r.where} | ${r.trophies} | ${BOT_TIERS[ARENAS.findIndex((x) => x.name === r.arena)].label} | ${r.myLvl} | ${r.botLvl} | ${r.games} | ${pct(r).toFixed(1)}% | ${r.draws} |`).join('\n') + '\n';
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/chaos-arena-bots.md', md);
    console.log('\n' + md);
    for (const r of rows.filter((x) => x.where === 'middle')) {
      expect(pct(r), r.arena).toBeGreaterThanOrEqual(45);
      expect(pct(r), r.arena).toBeLessThanOrEqual(60);
    }
  }, 600_000);
});
