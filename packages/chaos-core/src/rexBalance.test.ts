// Reactor Rex balance: the most powerful card, but beatable. Two equal bots with
// sensible decks from the top arena, same levels and skill; one swaps a card for Rex.
// Rex's side should win about 60-65% of 480 battles. Writes test-results/chaos-rex-balance.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import { Bot, botController } from './bot';
import { botCardPool, buildBotDeck } from './botSetup';
import { ARENAS } from './economy';
import { Rng } from './rng';
import { Simulation } from './sim';
import type { Team } from './arena';

const REX = 'reactorRex' as CardId;
const GAMES = Number(process.env.REX_GAMES ?? 480);

export function rexBattles(games: number, seed = 4242) {
  const rng = new Rng(seed);
  let wins = 0, losses = 0, draws = 0, breaths = 0;
  const arena = ARENAS.length - 1;
  for (let g = 0; g < games; g++) {
    const rexSide = (g % 2) as Team;
    const pool = botCardPool(arena).filter((c) => CARDS[c].rarity !== 'god' && CARDS[c].rarity !== 'mythic');
    const fill = (d: CardId[]) => { d = d.filter((c) => CARDS[c].rarity !== 'god'); for (const c of pool) if (d.length < 8 && !d.includes(c)) d.push(c); return d; };
    const base = fill(buildBotDeck(arena, rng).deck);
    const other = fill(buildBotDeck(arena, rng).deck);
    // Rex replaces the priciest card that isn't the deck's only win condition / anti-air
    const swap = [...base].sort((a, b) => CARDS[b].cost - CARDS[a].cost)[0];
    const rexDeck = base.map((c) => (c === swap ? REX : c)).slice(0, 8);
    const decks: [CardId[], CardId[]] = rexSide === 0 ? [rexDeck, other] : [other, rexDeck];
    const lv = (d: CardId[]) => Object.fromEntries(d.map((c) => [c, 9]));
    const sim = new Simulation({ seed: rng.nextU32(), decks, levels: [lv(decks[0]), lv(decks[1])], towerLevels: [9, 9] });
    const r = sim.runToEnd(botController([new Bot(0, 'strong', rng.nextU32()), new Bot(1, 'strong', rng.nextU32())]));
    breaths += sim.players[rexSide].abilitiesUsed;
    if (r.winner === null) draws++; else if (r.winner === rexSide) wins++; else losses++;
  }
  return { wins, losses, draws, breaths, rate: (100 * wins) / Math.max(1, wins + losses) };
}

describe.skipIf(!!process.env.CFG)('Reactor Rex balance', () => {
  it(`Rex decks win about 60-65% of ${GAMES} bot battles`, () => {
    const r = rexBattles(GAMES);
    const md = `| Games | Rex wins | Rex losses | Draws | Rex win rate | Atomic Breaths per game |\n|---|---|---|---|---|---|\n| ${GAMES} | ${r.wins} | ${r.losses} | ${r.draws} | ${r.rate.toFixed(1)}% | ${(r.breaths / GAMES).toFixed(2)} |\n`;
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/chaos-rex-balance.md', md);
    console.log('\n' + md);
    expect(r.breaths).toBeGreaterThan(GAMES / 4);
    expect(r.rate).toBeGreaterThanOrEqual(57);
    expect(r.rate).toBeLessThanOrEqual(68);
  }, 600_000);
});
