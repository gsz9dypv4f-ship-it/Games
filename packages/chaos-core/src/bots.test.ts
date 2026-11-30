// 200 headless bot-vs-bot matches: no crashes, sane results, and a per-card
// win-rate report (test-results/chaos-balance.md) to spot overpowered cards.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS, CARD_IDS, type CardId } from './balance';
import { Bot, botController, type Difficulty } from './bot';
import { Rng } from './rng';
import { MATCH_TICKS, OVERTIME_TICKS, Simulation } from './sim';
import type { Team } from './arena';

describe('bot vs bot', () => {
  it('plays 200 full matches without crashing and reports card win rates', () => {
    const rng = new Rng(2026);
    const diffs: Difficulty[] = ['easy', 'normal', 'hard'];
    const perCard: Record<string, { games: number; wins: number; played: number }> = {};
    const reasons: Record<string, number> = {};
    const sides = [0, 0, 0];
    let totalTicks = 0, mods = 0;
    const t0 = Date.now();
    for (let m = 0; m < 200; m++) {
      const decks = [rng.shuffle(CARD_IDS.slice()).slice(0, 8), rng.shuffle(CARD_IDS.slice()).slice(0, 8)] as [CardId[], CardId[]];
      // same difficulty on both sides so the card comparison is fair
      const d = diffs[m % 3];
      const sim = new Simulation({ seed: rng.nextU32(), decks });
      const played: Record<string, number> = {};
      const ctrl = botController([new Bot(0, d, rng.nextU32()), new Bot(1, d, rng.nextU32())]);
      const r = sim.runToEnd((s) => {
        ctrl(s);
        for (const e of s.events) if (e.type === 'played') played[`${e.team}:${e.card}`] = (played[`${e.team}:${e.card}`] ?? 0) + 1;
      });
      // sanity
      expect(r).not.toBeNull();
      expect(r.tick).toBeLessThanOrEqual(MATCH_TICKS + OVERTIME_TICKS);
      for (const p of sim.players) {
        expect(p.energy).toBeGreaterThanOrEqual(0);
        expect(p.hand.length).toBe(4);
        expect(new Set([...p.hand, ...p.queue]).size).toBe(8);
      }
      for (const e of sim.entities) expect(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.hp)).toBe(true);
      if (r.reason === 'main tower') expect(r.stars).toContain(3);
      sides[r.winner === null ? 2 : r.winner]++;
      reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      totalTicks += r.tick;
      mods += sim.players.reduce((a, p) => a + Object.values(p.mods).flat().length, 0);
      for (const t of [0, 1] as Team[]) {
        for (const c of decks[t]) {
          perCard[c] ??= { games: 0, wins: 0, played: 0 };
          perCard[c].games++;
          perCard[c].wins += r.winner === t ? 1 : r.winner === null ? 0.5 : 0;
          perCard[c].played += played[`${t}:${c}`] ?? 0;
        }
      }
    }
    const rows = Object.entries(perCard)
      .map(([c, s]) => ({ card: CARDS[c as CardId].name, cost: CARDS[c as CardId].cost, rate: (100 * s.wins) / s.games, games: s.games, usage: s.played / s.games }))
      .sort((a, b) => b.rate - a.rate);
    const lines = [
      '# Chaos Clash - bot vs bot balance report',
      '',
      `200 matches (easy/normal/hard mirrored), random 8-card decks. ${Date.now() - t0} ms.`,
      `Blue wins ${sides[0]}, red wins ${sides[1]}, draws ${sides[2]}. Avg length ${(totalTicks / 200 / 20).toFixed(0)} s. Endings: ${Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(', ')}. Modifiers picked per match: ${(mods / 200).toFixed(1)}.`,
      '',
      '| Card | Cost | Win rate when in deck | Decks | Times played per match |',
      '|---|---|---|---|---|',
      ...rows.map((r) => `| ${r.card} | ${r.cost} | ${r.rate.toFixed(1)}% | ${r.games} | ${r.usage.toFixed(1)} |`),
      '',
      'A card far above 55% is probably too strong; far below 45% too weak (the bots also play some cards better than others).',
    ];
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/chaos-balance.md', lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    // guard rails: no card absurdly dominant or useless, sides fair
    for (const r of rows) expect(r.rate).toBeGreaterThan(35), expect(r.rate).toBeLessThan(65);
    expect(Math.abs(sides[0] - sides[1])).toBeLessThan(40);
  }, 120_000);
});
