// 2v2: four seats (0 + 2 vs 1 + 3), each with its own deck, hand and elixir; teams share towers.
import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { BOT_PRESETS } from './botTiers';
import { playReplay, ReplayRecorder } from './replay';
import { MATCH_TICKS, OVERTIME_TICKS, Simulation, seatTeam, type Seat, type SimOptions } from './sim';
import type { CardId } from './balance';

const D: CardId[][] = [
  ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'],
  ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'turret', 'alienSwarm', 'plasmaBomb', 'raptorRider'],
  ['stormWyrm', 'scrapBot', 'laserDrone', 'streetBrawler', 'portal', 'plasmaBomb', 'freezePulse', 'turret'],
  ['ravenQueen', 'mechaShark', 'graffitiKid', 'skateGoblins', 'bubbleCannon', 'fireflyDrones', 'pogoBot', 'meteorStrike'],
];
const opts = (seed: number): SimOptions => ({ seed, decks: D, levels: D.map((d) => Object.fromEntries(d.map((c) => [c, 3]))), towerLevels: [4, 4] });

function play(seed: number) {
  const rec = new ReplayRecorder(opts(seed));
  const sim = rec.sim;
  const bots = ([0, 1, 2, 3] as Seat[]).map((s) => new Bot(s, BOT_PRESETS.average, seed * 7 + s));
  while (!sim.result && sim.tick < MATCH_TICKS + OVERTIME_TICKS + 5) {
    for (const b of bots) for (const c of b.think(sim)) sim.queue(c);
    rec.step();
  }
  return { sim, replay: rec.finish() };
}

describe('2v2', () => {
  it('four seats with their own decks and elixir; seats 0 + 2 and 1 + 3 share sides and towers', () => {
    const sim = new Simulation(opts(5));
    expect(sim.seats).toBe(4);
    expect(sim.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    expect(sim.towers(0).length).toBe(3);
    expect(sim.towers(1).length).toBe(3);
    // seat 2 deploys on team 0's half; its unit belongs to it
    const p2 = sim.players[2];
    sim.setEnergy(2, 10);
    const card = p2.hand.find((c) => c !== 'portal' && c !== 'plasmaBomb' && c !== 'freezePulse')!;
    expect(sim.canPlay(2, card, 14.5, 46).ok).toBe(false); // enemy half
    expect(sim.canPlay(2, card, 14.5, 8).ok).toBe(true);
    sim.queue({ tick: 0, team: 2, type: 'play', card, x: 14.5, y: 8 });
    sim.step();
    const u = sim.entities.find((e) => e.card === card && e.kind !== 'tower')!;
    expect(u.team).toBe(0);
    expect(u.owner).toBe(2);
    // only seat 2 paid
    expect(sim.energyOf(2)).toBeLessThan(10);
    expect(sim.energyOf(0)).toBeCloseTo(sim.energyOf(1), 5);
  });

  it('a whole 2v2 bot match finishes, the same every time, and replays exactly', () => {
    for (const seed of [3, 4]) {
      const a = play(seed), b = play(seed);
      expect(a.sim.result).not.toBeNull();
      expect(a.sim.hash()).toBe(b.sim.hash());
      expect(a.sim.result).toEqual(b.sim.result);
      // all four seats played cards
      for (const p of a.sim.players) expect(p.cardsPlayed).toBeGreaterThan(3);
      // every unit belongs to a seat of its own team
      for (const e of a.sim.entities) expect(seatTeam(e.owner)).toBe(e.team);
      const check = playReplay(a.replay);
      expect(check.ok).toBe(true);
    }
  });
});
