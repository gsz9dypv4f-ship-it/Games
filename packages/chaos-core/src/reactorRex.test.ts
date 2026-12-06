// Reactor Rex (GOD card): Atomic Breath charges, then a beam tracks troops; towers take half.
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, type CardId } from './balance';
import { towerSpots } from './arena';
import { Simulation } from './sim';

const REX = 'reactorRex' as CardId;
const deck = (first: CardId) => [first, ...CARD_IDS.filter((c) => c !== first && !CARDS[c].dev && CARDS[c].rarity !== 'god').slice(0, 7)];
const mk = () => new Simulation({ seed: 7, decks: [deck(REX), deck('scrapBot' as CardId)] });
const seen: string[] = [];
const run = (s: Simulation, n: number) => { for (let i = 0; i < n; i++) { s.step(); for (const e of s.events) if (e.type === 'breath') seen.push(e.phase); } };
const freezeTowers = (s: Simulation) => { for (const t of s.entities) if (t.kind === 'tower') t.disabled = 1e9; };
const breathe = (s: Simulation) => { s.setEnergy(0, 10); s.queue({ tick: s.tick, team: 0, type: 'ability', card: REX }); };

describe('Reactor Rex', () => {
  it('is a unique GOD card: the tankiest unit, very slow, with four chaos upgrades', () => {
    const r = CARDS[REX];
    expect(r.rarity).toBe('god');
    expect(r.unique).toBe(true);
    expect(r.modifiers).toHaveLength(4);
    const others = CARD_IDS.filter((c) => c !== REX && CARDS[c].unit && !CARDS[c].dev).map((c) => CARDS[c].unit!.hp * (CARDS[c].unit!.count ?? 1));
    expect(r.unit!.hp).toBeGreaterThan(Math.max(...others));
    expect(r.unit!.speed).toBeLessThanOrEqual(0.6);
    expect(r.ability?.cost).toBe(2);
  });

  it('Atomic Breath charges first, then the beam turns to track and destroys a troop', () => {
    seen.length = 0;
    const s = mk(); freezeTowers(s);
    const [rex] = s.debugSpawn(0, REX, 14, 12); rex.deployTicks = 0;
    const [foe] = s.debugSpawn(1, 'streetBrawler' as CardId, 18, 15); foe.deployTicks = 1e9;
    rex.damage = 0; // only the beam hurts
    breathe(s);
    run(s, 2);
    expect(s.zones.some((z) => z.kind === 'breath')).toBe(true);
    expect(seen).toContain('charge');
    const hp0 = foe.hp;
    run(s, 10); // still charging: nothing hit
    expect(foe.hp).toBe(hp0);
    run(s, 70);
    expect(seen).toContain('fire');
    expect(foe.alive).toBe(false);
  });

  it('towers in the beam take only half the damage a troop does', () => {
    const s = mk();
    for (const t of s.entities) if (t.kind === 'tower') t.disabled = 1e9;
    const side = towerSpots(1).find((t) => t.type === 'side' && t.x < 14)!;
    const tower = s.entities.find((e) => e.kind === 'tower' && e.team === 1 && Math.abs(e.x - side.x) < 0.1 && Math.abs(e.y - side.y) < 0.1)!;
    const [rex] = s.debugSpawn(0, REX, side.x, side.y - 3.5); rex.deployTicks = 0; rex.damage = 0;
    // a tough troop just past the tower, so the beam runs through both
    const [foe] = s.debugSpawn(1, 'mechTitan' as CardId, side.x, side.y + 1.6); foe.deployTicks = 1e9; foe.damage = 0;
    foe.hp = foe.maxHp = 1e6;
    const t0 = tower.hp;
    breathe(s);
    run(s, 140);
    const troopLoss = 1e6 - foe.hp, towerLoss = t0 - tower.hp;
    expect(troopLoss).toBeGreaterThan(1000);
    expect(towerLoss).toBeGreaterThan(0);
    expect(towerLoss / troopLoss).toBeGreaterThan(0.4);
    expect(towerLoss / troopLoss).toBeLessThan(0.6);
  });

  it('a frozen Rex holds its fire', () => {
    const s = mk(); freezeTowers(s);
    const [rex] = s.debugSpawn(0, REX, 14, 12); rex.deployTicks = 0; rex.damage = 0;
    const [foe] = s.debugSpawn(1, 'streetBrawler' as CardId, 14, 15); foe.deployTicks = 1e9;
    breathe(s);
    run(s, 1);
    rex.stunned = 1e9;
    const hp0 = foe.hp;
    run(s, 80);
    expect(foe.hp).toBe(hp0);
  });

  it('its stomp hurts troops standing around its target', () => {
    const s = mk(); freezeTowers(s);
    const [rex] = s.debugSpawn(0, REX, 14, 12); rex.deployTicks = 0;
    const foes = [[14, 13.4], [15.2, 13.6]].map(([x, y]) => { const [f] = s.debugSpawn(1, 'streetBrawler' as CardId, x, y); f.deployTicks = 1e9; f.damage = 0; return f; });
    run(s, 90);
    expect(foes.every((f) => f.hp < f.maxHp)).toBe(true);
  });
});
