// Update F: the eight new cards. Each one exists with the right role, its special behaviour
// works in the sim, it unlocks in an arena, and it is part of the "every card" reward.
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, TOKENS, type CardId } from './balance';
import { ARENAS } from './economy';
import { Simulation, ticks } from './sim';

const NEW: CardId[] = ['mushroomMob', 'skyHarpoon', 'mirrorKnight', 'snowballRoller', 'lanternGhost', 'beehive', 'tarPit', 'healingRain'];
const ALL = CARD_IDS.filter((c) => CARDS[c].rarity !== 'god');
const sim = (card: CardId) => {
  const deck = (c: CardId) => [c, ...ALL.filter((x) => x !== c && CARDS[x].rarity !== 'mythic').slice(0, 7)];
  const s = new Simulation({ seed: 3, decks: [deck(card), deck('scrapBot')] });
  for (const t of s.entities) if (t.kind === 'tower') t.disabled = 1e9;
  return s;
};
const run = (s: Simulation, n: number) => { for (let i = 0; i < n; i++) s.step(); };

describe('Update F: eight new cards', () => {
  it('are all in the game: troops, buildings and spells, a Legendary, anti-air and a swarm', () => {
    for (const c of NEW) expect(CARDS[c], c).toBeTruthy();
    const kinds = new Set(NEW.map((c) => CARDS[c].kind));
    expect([...kinds].sort()).toEqual(['building', 'spell', 'unit']);
    expect(NEW.some((c) => CARDS[c].rarity === 'legendary')).toBe(true);
    expect(new Set(NEW.map((c) => CARDS[c].rarity)).size).toBeGreaterThanOrEqual(4);
    expect(CARDS.skyHarpoon.unit!.targets).toBe('air');
    expect(CARDS.mushroomMob.unit!.count).toBeGreaterThanOrEqual(5);
    expect(TOKENS.bee.flying).toBe(true);
  });

  it('each unlocks in an arena, and every one is in the "all cards" reward', () => {
    for (const c of NEW) expect(ARENAS.some((a) => a.cards.includes(c)), c).toBe(true);
    for (const c of NEW) expect(CARD_IDS).toContain(c);
  });

  it('Sky Harpoon hits flyers hard and reels them in; ground troops only get a small bolt', () => {
    const s = sim('skyHarpoon');
    const [h] = s.debugSpawn(0, 'skyHarpoon', 9, 14);
    const [g] = s.debugSpawn(1, 'streetBrawler', 9, 19); g.deployTicks = 1e9;
    run(s, ticks(3));
    const bolt = Math.round(CARDS.skyHarpoon.unit!.damage * 0.25);
    expect(g.maxHp - g.hp).toBeGreaterThan(0);
    expect((g.maxHp - g.hp) % bolt).toBe(0);
    g.hp = 0; g.alive = false;
    const [d] = s.debugSpawn(1, 'laserDrone', 9, 20); d.deployTicks = 1e9;
    const y0 = d.y;
    run(s, ticks(2.5));
    expect(d.hp < d.maxHp || !d.alive).toBe(true);
    if (d.alive) expect(d.maxHp - d.hp).toBeGreaterThanOrEqual(CARDS.skyHarpoon.unit!.damage);
    if (d.alive) expect(d.y).toBeLessThan(y0);
    void h;
  });

  it('Beehive sends out bees, never more than the cap', () => {
    const s = sim('beehive');
    s.debugSpawn(0, 'beehive', 9, 8);
    let most = 0;
    for (let i = 0; i < ticks(40); i++) {
      s.step();
      most = Math.max(most, s.entities.filter((e) => e.alive && e.team === 0 && e.variant === 'bee').length);
    }
    expect(most).toBeGreaterThanOrEqual(2);
    expect(most).toBeLessThanOrEqual(CARDS.beehive.traits!.summonCap!);
  });

  it('Healing Rain heals hurt troops but not towers', () => {
    const s = sim('healingRain');
    const [u] = s.debugSpawn(0, 'mechTitan', 9, 8); u.deployTicks = 1e9;
    u.hp = Math.round(u.maxHp / 2);
    const tower = s.entities.find((e) => e.kind === 'tower' && e.team === 0)!;
    tower.hp = Math.round(tower.maxHp / 2);
    const before = u.hp, tBefore = tower.hp;
    s.debugSpawn(0, 'healingRain', 9, 8);
    s.debugSpawn(0, 'healingRain', tower.x, tower.y);
    run(s, ticks(5));
    expect(u.hp).toBeGreaterThan(before + 300);
    expect(tower.hp).toBe(tBefore);
  });

  it('Tar Pit damages and slows ground troops', () => {
    const s = sim('tarPit');
    const [a] = s.debugSpawn(1, 'streetBrawler', 9, 22);
    const [b] = s.debugSpawn(1, 'streetBrawler', 15, 22);
    run(s, ticks(0.4));
    const ya = a.y, yb = b.y;
    s.debugSpawn(0, 'tarPit', 9, 22);
    run(s, ticks(2));
    expect(a.hp).toBeLessThan(a.maxHp);
    expect(Math.abs(a.y - ya)).toBeLessThan(Math.abs(b.y - yb));
  });

  it('Mirror Knight bounces damage back at troops that hit it', () => {
    const s = sim('mirrorKnight');
    const [k] = s.debugSpawn(0, 'mirrorKnight', 9, 20); k.deployTicks = 1e9;
    const [b] = s.debugSpawn(1, 'streetBrawler', 9, 21.2);
    run(s, ticks(6));
    expect(k.hp).toBeLessThan(k.maxHp);
    expect(b.hp).toBeLessThan(b.maxHp);
  });

  it('Snowball Roller grows as it rolls', () => {
    const s = sim('snowballRoller');
    const [r] = s.debugSpawn(0, 'snowballRoller', 9, 6);
    const hp0 = r.maxHp;
    run(s, ticks(8));
    expect(r.maxHp).toBeGreaterThan(hp0 * 1.2);
  });

  it('Lantern Ghost flies and steals life', () => {
    const s = sim('lanternGhost');
    const [g] = s.debugSpawn(0, 'lanternGhost', 9, 20);
    expect(g.flying).toBe(true);
    g.hp = 200;
    const [f] = s.debugSpawn(1, 'mechTitan', 9, 22); f.deployTicks = 1e9;
    run(s, ticks(3));
    expect(g.hp).toBeGreaterThan(200);
  });
});
