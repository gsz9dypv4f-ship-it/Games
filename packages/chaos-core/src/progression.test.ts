// "Play 200 games": simulates players progressing through the economy (chests,
// upgrades, trophies, quests, road) in real time, and reports where they are
// after 1 day, 1 week and 200 games (test-results/chaos-progression.md).
// Battles use a win-chance model (the bot's levels come from its arena, as in
// the game; levels matter), not full simulations, so this runs in a second.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import {
  ACHIEVEMENTS, applyBattle, ARENAS, arenaIndex, cardLevel, cardProgress, chestState, claimAchievement, claimQuest,
  claimRoad, gemsToOpen, newProfile, openChest, refreshQuests, setDeckCard, startUnlock, TROPHY_ROAD, upgradeCard, type Profile,
} from './economy';
import { Rng } from './rng';
import { makeBotOpponent } from './botSetup';

const H = 3600 * 1000;
const START = Date.UTC(2026, 11, 1, 6, 0, 0);
const RARITY_RANK = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4, god: 5 } as const;

interface Snapshot { label: string; games: number; day: number; trophies: number; arena: string; level: number; deckLevel: number; coins: number; gems: number; cards: number; chests: number; wins: number }

function play(gamesPerDay: number, total: number, seed: number) {
  const rng = new Rng(seed);
  const p = newProfile(seed);
  p.tutorial = 'done'; // the tutorial is tested separately
  for (const c of ['freezePulse', 'raptorRider'] as CardId[]) p.cards[c] = { level: 1, count: 0 };
  const snaps: Snapshot[] = [];
  const sessionsPerDay = 4;
  const perSession = Math.ceil(gamesPerDay / sessionsPerDay);
  const sessionHours = [2, 6.5, 12, 15.5]; // 08:00, 12:30, 18:00, 21:30 (from 06:00)
  let games = 0;
  const deckAvg = (q: Profile) => q.deck.reduce((s, c) => s + cardLevel(q, c), 0) / 8;
  const snap = (label: string, now: number) => snaps.push({
    label, games, day: Math.floor((now - START) / (24 * H)) + 1, trophies: p.trophies, arena: ARENAS[arenaIndex(p.trophies)].name, level: p.level,
    deckLevel: Math.round(deckAvg(p) * 10) / 10, coins: p.coins, gems: p.gems, cards: Object.keys(p.cards).length, chests: p.stats.chestsOpened ?? 0, wins: p.stats.wins ?? 0,
  });
  const housekeeping = (now: number) => {
    refreshQuests(p, now);
    for (let i = 0; i < p.chests.length; i++) { const c = p.chests[i]; if (c && chestState(c, now) === 'ready') openChest(p, i, now); }
    // spend gems only on a nearly-done chest when there's a healthy pile
    for (let i = 0; i < p.chests.length; i++) { const c = p.chests[i]; if (c && p.gems > 200 && gemsToOpen(c, now) <= 30) openChest(p, i, now, true); }
    if (!p.chests.some((c) => c && c.unlockEnd !== null && now < c.unlockEnd)) {
      // unlock the quickest locked chest
      const order = p.chests.map((c, i) => ({ c, i })).filter((x) => x.c && x.c.unlockEnd === null).sort((a, b) => (a.c!.kind === 'wooden' ? 0 : 1) - (b.c!.kind === 'wooden' ? 0 : 1));
      if (order[0]) startUnlock(p, order[0].i, now);
    }
    for (const q of p.quests.list) claimQuest(p, q.id);
    for (const a of ACHIEVEMENTS) claimAchievement(p, a.id);
    TROPHY_ROAD.forEach((_, i) => claimRoad(p, i, now));
    // better cards into the deck: swap the weakest slot for a higher-rarity / higher-level card
    for (const c of Object.keys(p.cards) as CardId[]) {
      if (p.deck.includes(c)) continue;
      const score = (x: CardId) => cardLevel(p, x) + RARITY_RANK[CARDS[x].rarity] * 0.6;
      const worst = p.deck.map((x, i) => ({ x, i })).sort((a, b) => score(a.x) - score(b.x))[0];
      if (score(c) > score(worst.x) + 0.5) setDeckCard(p, worst.i, c);
    }
    // upgrade deck cards, cheapest first, while affordable
    for (let guard = 0; guard < 40; guard++) {
      const can = p.deck.filter((c) => cardProgress(p, c).canUpgrade).sort((a, b) => cardProgress(p, a).coins - cardProgress(p, b).coins);
      if (!can.length) break;
      upgradeCard(p, can[0]);
    }
  };
  for (let day = 0; games < total; day++) {
    for (let s = 0; s < sessionsPerDay && games < total; s++) {
      let now = START + day * 24 * H + sessionHours[s] * H;
      housekeeping(now);
      for (let g = 0; g < perSession && games < total; g++) {
        const bot = makeBotOpponent(p.trophies, rng.nextU32());
        const botAvg = Object.values(bot.levels).reduce((a, b) => a + (b ?? 1), 0) / 8;
        // full-match sims (arenaBots.test.ts) put a typical player at ~54-58% in every arena;
        // a person beats the clumsy low-arena bots a bit more often than a same-skill bot does
        const base = bot.label === 'beginner' ? 0.62 : bot.label === 'decent' ? 0.58 : 0.55;
        const pw = Math.max(0.1, Math.min(0.9, base + 0.07 * (deckAvg(p) - botAvg) - Math.max(0, p.trophies - 1500) / 20000));
        const r = rng.next();
        const result = r < pw ? 'win' : r < pw + 0.04 ? 'draw' : 'loss';
        const crowns = result === 'win' ? 1 + (rng.next() < 0.35 ? 1 : 0) + (rng.next() < 0.15 ? 1 : 0) : rng.next() < 0.3 ? 1 : 0;
        const deployed: Partial<Record<CardId, number>> = {};
        for (let k = 0; k < 12; k++) { const c = p.deck[rng.int(8)]; deployed[c] = (deployed[c] ?? 0) + 1; }
        applyBattle(p, { result, crowns, elixir: 35 + rng.int(15), chaosPicks: 2 + rng.int(2), deployed }, now);
        games++;
        now += 4 * 60 * 1000;
        housekeeping(now);
        if (games === gamesPerDay) snap('after 1 day', now);
        if (games === gamesPerDay * 7) snap('after 1 week', now);
        if (games === total) snap(`after ${total} games`, now);
      }
    }
  }
  return { p, snaps };
}

describe('progression over 200 games', () => {
  it('typical (12 games/day) and keen (30 games/day) players progress at a sensible pace', () => {
    const typical = play(12, 200, 101);
    const keen = play(30, 200, 202);
    const rows = [...typical.snaps.map((s) => ({ who: 'typical (12/day)', ...s })), ...keen.snaps.map((s) => ({ who: 'keen (30/day)', ...s }))];
    const md = '| player | when | games | day | trophies | arena | player lvl | deck lvl | coins | gems | cards found | chests opened | wins |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n' +
      rows.map((r) => `| ${r.who} | ${r.label} | ${r.games} | ${r.day} | ${r.trophies} | ${r.arena} | ${r.level} | ${r.deckLevel} | ${r.coins} | ${r.gems} | ${r.cards} | ${r.chests} | ${r.wins} |`).join('\n') + '\n';
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/chaos-progression.md', md);
    console.log('\n' + md);
    const end = typical.snaps[typical.snaps.length - 1];
    // sanity: after 200 games a typical player has left the first arena and upgraded,
    // but hasn't maxed everything (there's still lots to do)
    expect(end.trophies).toBeGreaterThan(400);
    expect(end.deckLevel).toBeGreaterThan(2);
    expect(end.deckLevel).toBeLessThan(8);
    expect(end.cards).toBeGreaterThanOrEqual(9);
    // the first day depends a lot on luck (12 games): check the average of a few typical players
    const day1 = [101, 102, 103, 104, 105, 106].map((seed) => play(12, 12, seed).snaps[0].trophies);
    expect(day1.reduce((a, b) => a + b, 0) / day1.length).toBeGreaterThan(80);
  });
});
