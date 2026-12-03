import { describe, expect, it } from 'vitest';
import { ARENA, inRiver, onBridge, type Team } from './arena';
import { CARDS, MOD_BY_ID, RULES, TOWERS, type CardId } from './balance';
import { Bot, botController } from './bot';
import { DOUBLE_START, ENERGY_UNIT, MATCH_TICKS, MOD_CHOICE_TICKS, MOD_INTERVAL, MAX_MATCH_TICKS, Simulation, ticks, type Entity } from './sim';

const DECK_A: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'mechTitan', 'raptorRider', 'gooMonster'];
const DECK_B: CardId[] = ['turret', 'plasmaBomb', 'freezePulse', 'portal', 'scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm'];
const ALL: CardId[] = Object.keys(CARDS) as CardId[];

const mk = (seed = 1, decks: [CardId[], CardId[]] = [DECK_A, DECK_B]) => new Simulation({ seed, decks });
const run = (s: Simulation, n: number) => { for (let i = 0; i < n; i++) s.step(); };
/** Put a card in a team's hand (swapping with whatever is there) so play commands can be tested. */
function toHand(s: Simulation, team: Team, card: CardId) {
  const p = s.players[team];
  if (p.hand.includes(card)) return;
  const qi = p.queue.indexOf(card);
  if (qi < 0) throw new Error(`${card} not in deck`);
  [p.hand[0], p.queue[qi]] = [p.queue[qi], p.hand[0]];
}
/** A spot on blue's side out of every tower's range: good for unit-vs-unit tests. */
const NEUTRAL = { x: 9, y: 12 };
const freezeTowers = (s: Simulation) => { for (const t of s.entities) if (t.kind === 'tower') { t.disabled = 1e9; } };

describe('energy', () => {
  it('starts at 5, gains 1 every 2.8 s and caps at 10', () => {
    const s = mk();
    expect(s.energyOf(0)).toBe(RULES.energyStart);
    run(s, ENERGY_UNIT);
    expect(s.energyOf(0)).toBe(RULES.energyStart + 1);
    run(s, ENERGY_UNIT * 20);
    expect(s.energyOf(0)).toBe(RULES.energyMax);
  });
  it('doubles in the last 60 s', () => {
    const s = mk();
    s.tick = DOUBLE_START;
    s.setEnergy(0, 0);
    run(s, ENERGY_UNIT / 2);
    expect(s.energyOf(0)).toBe(1);
    expect(s.doubleEnergy).toBe(true);
  });
});

describe('playing cards', () => {
  it('spends energy and cycles the card (hand of 4 + next card)', () => {
    const s = mk();
    const p = s.players[0];
    const card = p.hand[1];
    const next = p.queue[0];
    s.setEnergy(0, 10);
    const x = CARDS[card].kind === 'spell' ? 9 : 9, y = card === 'portal' ? 12 : 8;
    if (card === 'portal') s.debugSpawn(0, 'scrapBot', 9, 12);
    s.queue({ tick: s.tick, team: 0, type: 'play', card, x, y });
    s.step();
    expect(s.energyOf(0)).toBeCloseTo(10 - CARDS[card].cost + 1 / ENERGY_UNIT, 5);
    expect(p.hand[1]).toBe(next);
    expect(p.queue[p.queue.length - 1]).toBe(card);
    expect(p.hand.length).toBe(4);
  });
  it('rejects cards you cannot afford', () => {
    const s = mk();
    toHand(s, 0, 'mechTitan');
    s.queue({ tick: 0, team: 0, type: 'play', card: 'mechTitan', x: 9, y: 8 });
    s.step();
    expect(s.events.some((e) => e.type === 'rejected' && e.reason === 'not enough energy')).toBe(true);
  });
  it('units go on your own half only; spells anywhere; Portal needs one of your units', () => {
    const s = mk();
    toHand(s, 0, 'scrapBot');
    expect(s.canPlay(0, 'scrapBot', 9, 8).ok).toBe(true);
    expect(s.canPlay(0, 'scrapBot', 9, ARENA.riverMax + 3).ok).toBe(false);   // enemy half
    expect(s.canPlay(0, 'scrapBot', 9, ARENA.riverCenter).ok).toBe(false);   // the gap
    expect(s.canPlay(0, 'scrapBot', ARENA.mid, 4.75).ok).toBe(false); // on top of own main tower
    const r = mk(1, [DECK_B, DECK_A]);
    toHand(r, 0, 'plasmaBomb');
    r.setEnergy(0, 10);
    expect(r.canPlay(0, 'plasmaBomb', 9, 40).ok).toBe(true);
    toHand(r, 0, 'portal');
    expect(r.canPlay(0, 'portal', 9, 12).ok).toBe(false);
    r.debugSpawn(0, 'scrapBot', 9, 12);
    expect(r.canPlay(0, 'portal', 9.5, 12).ok).toBe(true);
  });
  it('a destroyed enemy side tower opens that lane for deploying', () => {
    const s = mk();
    toHand(s, 0, 'scrapBot');
    s.setEnergy(0, 10);
    expect(s.canPlay(0, 'scrapBot', 4.5, ARENA.riverMax + 2.5).ok).toBe(false);
    const left = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
    left.alive = false;
    expect(s.canPlay(0, 'scrapBot', 4.5, ARENA.riverMax + 2.5).ok).toBe(true);
    expect(s.canPlay(0, 'scrapBot', ARENA.width - 4.5, ARENA.riverMax + 2.5).ok).toBe(false);
  });
});

describe('placement snapping (Clash-style)', () => {
  const { width: W, height: H, riverMin, riverMax } = ARENA;
  it('a spot that is already fine stays put', () => {
    const s = mk();
    expect(s.snapDeploy(0, 9, 8)).toEqual({ x: 9, y: 8 });
  });
  it('enemy half and river snap to the nearest legal row on your side, straight down from the finger', () => {
    const s = mk();
    for (const y of [riverMin + 1, riverMax + 3, H - 3]) {
      const p = s.snapDeploy(0, 7.3, y)!;
      expect(p.x).toBeCloseTo(7.3, 1);
      expect(p.y).toBeGreaterThan(riverMin - 0.6);
      expect(p.y).toBeLessThanOrEqual(riverMin - 0.5);
      expect(s.canDeployUnitAt(0, p.x, p.y)).toBe(true);
    }
  });
  it('red snaps the other way (mirror)', () => {
    const s = mk();
    const p = s.snapDeploy(1, 7.3, 5)!;
    expect(p.y).toBeGreaterThanOrEqual(riverMax + 0.5);
    expect(p.y).toBeLessThan(riverMax + 0.6);
    expect(s.canDeployUnitAt(1, p.x, p.y)).toBe(true);
  });
  it('outside the edges snaps back inside', () => {
    const s = mk();
    for (const [x, y] of [[-3, 8], [W + 4, 8], [9, -5], [-2, -2], [W + 1, riverMax + 10]]) {
      const p = s.snapDeploy(0, x, y)!;
      expect(s.canDeployUnitAt(0, p.x, p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0.5);
      expect(p.x).toBeLessThanOrEqual(W - 0.5);
    }
  });
  it('dropping on a tower steps just outside it', () => {
    const s = mk();
    for (const t of s.entities.filter((e) => e.kind === 'tower' && e.team === 0)) {
      const p = s.snapDeploy(0, t.x + 0.1, t.y + 0.1)!;
      expect(s.canDeployUnitAt(0, p.x, p.y)).toBe(true);
      expect(Math.hypot(p.x - t.x, p.y - t.y)).toBeLessThan(t.radius + 1.2);
    }
  });
  it('dropping on your own building steps next to it', () => {
    const s = mk();
    const [b] = s.debugSpawn(0, 'turret', 9, 10);
    const p = s.snapDeploy(0, 9, 10)!;
    expect(s.canDeployUnitAt(0, p.x, p.y)).toBe(true);
    expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeLessThan(b.radius + 1.2);
  });
  it('an opened pocket is used once the enemy side tower in that lane falls (and only that lane)', () => {
    const s = mk();
    const pocketY = riverMax + 3;
    expect(s.snapDeploy(0, 4.5, pocketY)!.y).toBeLessThan(riverMin);
    s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!.alive = false;
    expect(s.snapDeploy(0, 4.5, pocketY)).toEqual({ x: 4.5, y: pocketY });
    // deeper than the pocket: snaps to the pocket's far edge, not back over the river
    const deep = s.snapDeploy(0, 4.5, riverMax + 9)!;
    expect(deep.y).toBeGreaterThan(riverMax + 5);
    expect(s.canDeployUnitAt(0, deep.x, deep.y)).toBe(true);
    // the other lane is still closed
    expect(s.snapDeploy(0, W - 2.5, pocketY)!.y).toBeLessThan(riverMin);
  });
  it('the snapped spot is accepted by the rules (also after the online room rounds it)', () => {
    const s = mk();
    toHand(s, 0, 'scrapBot');
    s.setEnergy(0, 10);
    for (let i = 0; i < 200; i++) {
      const x = -2 + ((i * 37) % 29), y = -2 + ((i * 53) % 50) + (i % 7) * 0.137;
      const p = s.dropSpot(0, 'scrapBot', x, y)!;
      const q = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
      expect(q).toEqual(p);
      expect(s.canPlay(0, 'scrapBot', p.x, p.y).ok).toBe(true);
    }
  });
  it('spells are never moved', () => {
    const s = mk();
    expect(s.dropSpot(0, 'plasmaBomb', 9, 40)).toEqual({ x: 9, y: 40 });
  });
});

describe('damage and targeting', () => {
  it('towers shoot enemy units in range', () => {
    const s = mk();
    const [bot] = s.debugSpawn(1, 'streetBrawler', 3.5, 11);
    run(s, 40);
    expect(bot.hp).toBeLessThan(bot.maxHp);
  });
  it('Mech Titan ignores units and goes for buildings', () => {
    const s = mk();
    freezeTowers(s);
    const [titan] = s.debugSpawn(0, 'mechTitan', NEUTRAL.x, NEUTRAL.y);
    s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1.5);
    run(s, 10);
    const target = s.entity(titan.targetId)!;
    expect(target.kind).not.toBe('unit');
  });
  it('ground melee units cannot hit flying units; drones can hit ground', () => {
    const s = mk();
    freezeTowers(s);
    const [brawler] = s.debugSpawn(0, 'streetBrawler', NEUTRAL.x, NEUTRAL.y);
    const [drone] = s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 1);
    run(s, 40);
    expect(drone.hp).toBe(drone.maxHp);
    expect(brawler.hp).toBeLessThan(brawler.maxHp);
  });
  it('ground units only cross the gap on a bridge', () => {
    const s = mk();
    const units = [...s.debugSpawn(0, 'scrapBot', 9, 12), ...s.debugSpawn(0, 'streetBrawler', 12, 13)];
    for (let i = 0; i < 400; i++) {
      s.step();
      for (const u of units) if (u.alive && inRiver(u.y)) expect(onBridge(u.x)).toBe(true);
    }
    expect(units.some((u) => u.y > 17)).toBe(true);
  });
  it('flying units fly straight over the gap', () => {
    const s = mk();
    const [drone] = s.debugSpawn(0, 'laserDrone', 9, 12);
    let overGap = false;
    for (let i = 0; i < 200; i++) { s.step(); if (inRiver(drone.y) && !onBridge(drone.x)) overGap = true; }
    expect(overGap).toBe(true);
  });
  it('spells hit towers for reduced damage', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
    s.debugSpawn(0, 'plasmaBomb', tower.x, tower.y);
    run(s, ticks(1));
    expect(tower.maxHp - tower.hp).toBe(Math.round(CARDS.plasmaBomb.spell!.damage * CARDS.plasmaBomb.spell!.towerFactor));
  });
  it('Goo Monster splits into 2 when killed; Turret expires', () => {
    const s = mk();
    const [goo] = s.debugSpawn(0, 'gooMonster', NEUTRAL.x, NEUTRAL.y);
    goo.hp = 1;
    s.debugSpawn(1, 'scrapBot', NEUTRAL.x, NEUTRAL.y + 1.2);
    run(s, 40);
    expect(s.entities.filter((e) => e.variant === 'smallGoo' && e.team === 0).length).toBe(2);
    const r = mk(1, [DECK_B, DECK_A]);
    const [turret] = r.debugSpawn(0, 'turret', 9, 10);
    run(r, ticks(CARDS.turret.unit!.lifetime!) + 2);
    expect(turret.alive).toBe(false);
  });
  it('Hacker hits briefly disable towers', () => {
    const s = mk();
    const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
    s.debugSpawn(0, 'hacker', tower.x, tower.y - 6.5);
    let disabled = false;
    for (let i = 0; i < 120; i++) { s.step(); if (tower.disabled > 0) disabled = true; }
    expect(disabled).toBe(true);
  });
});

// ------------------------------------------------------------------ modifiers
/** Fresh sim where every card is in both decks' reach: two decks covering all 12 cards. */
function modSim(card: CardId, seed = 3) {
  const deckWith = (c: CardId) => {
    const rest = ALL.filter((x) => x !== c).slice(0, 7);
    return [c, ...rest];
  };
  return new Simulation({ seed, decks: [deckWith(card), deckWith('scrapBot')] });
}

describe('card traits and abilities', () => {
  const chains = (card: CardId, min: number) => (s: Simulation) => {
    freezeTowers(s);
    s.debugSpawn(0, card, NEUTRAL.x, NEUTRAL.y, false);
    const foes = [...s.debugSpawn(1, 'scrapBot', 9, 15), ...s.debugSpawn(1, 'scrapBot', 10.2, 15), ...s.debugSpawn(1, 'scrapBot', 7.8, 15)];
    for (const f of foes) f.deployTicks = 1e9;
    run(s, 60);
    expect(foes.filter((f) => f.hp < f.maxHp).length).toBeGreaterThanOrEqual(min);
  };
  it('Storm Wyrm: flies, its breath chains to 3 more enemies, and Tempest Dive takes it out of reach, then lands with a storm', () => {
    const s = modSim('stormWyrm'); freezeTowers(s);
    const [w] = s.debugSpawn(0, 'stormWyrm', NEUTRAL.x, NEUTRAL.y);
    expect(w.flying).toBe(true);
    const foes = [0, 1, 2, 3].map((i) => { const [f] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x - 1.5 + i, NEUTRAL.y + 3.5); f.deployTicks = 1e9; return f; });
    run(s, 60);
    expect(foes.filter((f) => f.hp < f.maxHp).length).toBeGreaterThanOrEqual(3);
    // Tempest Dive on a spot: untargetable while in the air, then lands there with damage + a lightning storm
    s.setEnergy(0, 10);
    for (const f of foes) f.hp = f.maxHp;
    s.queue({ tick: s.tick, team: 0, type: 'ability', card: 'stormWyrm', x: NEUTRAL.x, y: NEUTRAL.y + 4 });
    run(s, 2);
    expect(w.diving).toBeGreaterThan(0);
    const [hunter] = s.debugSpawn(1, 'laserDrone', NEUTRAL.x + 1, NEUTRAL.y);
    run(s, 4);
    expect(hunter.targetId).not.toBe(w.id);
    run(s, 30);
    expect(w.diving).toBe(0);
    expect(Math.hypot(w.x - NEUTRAL.x, w.y - (NEUTRAL.y + 4))).toBeLessThan(0.5);
    expect(s.zones.some((z) => z.kind === 'storm' && z.team === 0)).toBe(true);
    expect(foes.filter((f) => f.hp < f.maxHp).length).toBeGreaterThanOrEqual(3);
  });

  it('M3 traits: the Tesla Coil chains and the Cyber Yeti slows without any modifier', () => {
    const t = modSim('teslaCoil'); chains('teslaCoil', 2)(t);
    const s = modSim('cyberYeti'); freezeTowers(s);
    s.debugSpawn(0, 'cyberYeti', NEUTRAL.x, NEUTRAL.y);
    const [foe] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1.9); foe.deployTicks = 1e9;
    let slowed = false;
    for (let i = 0; i < 120 && !slowed; i++) { s.step(); slowed = foe.slowed > 0; }
    expect(slowed).toBe(true);
  });

  it('Gravity Well pulls enemies to the middle; Meteor Strike stuns', () => {
    const s = modSim('gravityWell');
    const [foe] = s.debugSpawn(1, 'mechTitan', 10.8, 21.5); foe.deployTicks = 1e9;
    s.debugSpawn(0, 'gravityWell', 9, 20);
    const d0 = Math.hypot(foe.x - 9, foe.y - 20); run(s, 20);
    expect(Math.hypot(foe.x - 9, foe.y - 20)).toBeLessThan(d0 - 0.5);
    const m = modSim('meteorStrike');
    const [f2] = m.debugSpawn(1, 'streetBrawler', 9, 20); f2.deployTicks = 1e9;
    m.debugSpawn(0, 'meteorStrike', 9, 20); run(m, 30);
    expect(f2.stunned).toBeGreaterThan(0);
  });

  it('Update A cards: the Black Hole pulls enemies in then collapses with a blast; the Colossus only hits buildings', () => {
    const s = modSim('voidColossus'); freezeTowers(s);
    const [c] = s.debugSpawn(0, 'voidColossus', NEUTRAL.x, NEUTRAL.y);
    expect(c.buildingsOnly).toBe(true);
    const foes = [-2, 2].map((dx) => { const [f] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x + dx, NEUTRAL.y + 5); f.deployTicks = 1e9; f.damage = 0; return f; });
    s.setEnergy(0, 10);
    s.queue({ tick: s.tick, team: 0, type: 'ability', card: 'voidColossus', x: NEUTRAL.x, y: NEUTRAL.y + 5 });
    const d0 = foes.map((f) => Math.abs(f.x - NEUTRAL.x));
    run(s, 30);
    foes.forEach((f, i) => expect(Math.abs(f.x - NEUTRAL.x)).toBeLessThan(d0[i] - 0.4));
    run(s, 40);
    expect(s.events.some((e) => e.type === 'collapse') || s.zones.every((z) => z.kind !== 'blackhole')).toBe(true);
    expect(foes.every((f) => f.hp < f.maxHp - 300)).toBe(true);
  });

  it('Update A cards: the Raven Queen flies and sends ravens that dive in and are gone', () => {
    const s = modSim('ravenQueen'); freezeTowers(s);
    const [q] = s.debugSpawn(0, 'ravenQueen', NEUTRAL.x, NEUTRAL.y);
    expect(q.flying).toBe(true);
    const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 4); foe.deployTicks = 1e9; foe.damage = 0;
    let raven: Entity | undefined;
    for (let i = 0; i < 60 && !raven; i++) { s.step(); raven = s.entities.find((e) => e.variant === 'raven'); }
    expect(raven?.flying).toBe(true);
    run(s, 60);
    expect(raven!.alive).toBe(false); // dived in
  });

  it('Update A cards: the Mecha Shark can go anywhere but the river, tunnels out of reach, then bites', () => {
    const s = modSim('mechaShark'); freezeTowers(s);
    toHand(s, 0, 'mechaShark'); s.setEnergy(0, 10);
    expect(s.canPlay(0, 'mechaShark', 9, ARENA.riverMax + 6).ok).toBe(true);   // enemy half: fine
    expect(s.canPlay(0, 'mechaShark', 9, ARENA.riverCenter).ok).toBe(false);   // the river: no
    expect(s.dropSpot(0, 'mechaShark', 9, ARENA.riverCenter)!.y).not.toBeCloseTo(ARENA.riverCenter, 1);
    const [foe] = s.debugSpawn(1, 'streetBrawler', 9, 34); foe.deployTicks = 1e9; foe.damage = 0;
    const [sh] = s.debugSpawn(0, 'mechaShark', 9, 33.2, false);
    expect(sh.tunnelling).toBe(true);
    const [hunter] = s.debugSpawn(1, 'scrapBot', 9.5, 33.5);
    run(s, 3);
    expect(hunter.targetId).not.toBe(sh.id);
    run(s, sh.deployTicks + 1);
    expect(s.events.some((e) => e.type === 'emerge') || !sh.tunnelling).toBe(true);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it('Update A cards: Graffiti paint speeds allies and slows enemies; Skate Goblins kickflip the river; bubbles trap; Pogo hops; 4 Firefly Drones fly', () => {
    const g = modSim('graffitiKid'); freezeTowers(g);
    g.debugSpawn(0, 'graffitiKid', NEUTRAL.x, NEUTRAL.y);
    const [foe] = g.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 3.5); foe.deployTicks = 1e9; foe.damage = 0;
    let z;
    for (let i = 0; i < 80 && !z; i++) { g.step(); z = g.zones.find((q) => q.kind === 'paint'); }
    expect(z).toBeDefined();
    const [ally] = g.debugSpawn(0, 'scrapBot', z!.x, z!.y);
    run(g, 2);
    expect(ally.boost).toBeGreaterThan(0);
    expect(foe.slowed).toBeGreaterThan(0);

    const k = modSim('skateGoblins'); freezeTowers(k);
    const gobs = k.debugSpawn(0, 'skateGoblins', 14.5, ARENA.riverMin - 1.5);
    expect(gobs).toHaveLength(2);
    let leapt = false;
    for (let i = 0; i < 40; i++) { k.step(); leapt ||= k.events.some((e) => e.type === 'leap'); }
    expect(leapt).toBe(true);
    expect(gobs.some((u) => u.y > ARENA.riverMax)).toBe(true);

    const b = modSim('bubbleCannon'); freezeTowers(b);
    b.debugSpawn(0, 'bubbleCannon', NEUTRAL.x, NEUTRAL.y);
    const [walker] = b.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 3); walker.deployTicks = 1e9;
    let trapped = false;
    for (let i = 0; i < 80 && !trapped; i++) { b.step(); trapped = walker.stunned > 0; }
    expect(trapped).toBe(true);

    const p = modSim('pogoBot'); freezeTowers(p);
    const [pogo] = p.debugSpawn(0, 'pogoBot', 5.8, 14);
    const [wall] = p.debugSpawn(1, 'mechTitan', 5.8, 15.6); wall.deployTicks = 1e9;
    let hopped = false;
    for (let i = 0; i < 60 && !hopped; i++) { p.step(); hopped = p.events.some((e) => e.type === 'hop'); }
    expect(hopped).toBe(true);
    expect(pogo.y).toBeGreaterThan(wall.y);
    expect(pogo.hopsLeft).toBe(0);

    const f = modSim('fireflyDrones');
    const flies = f.debugSpawn(0, 'fireflyDrones', 9, 10);
    expect(flies).toHaveLength(4);
    expect(flies.every((u) => u.flying && u.hitsAir)).toBe(true);
  });

  it('Update C cards: pounce, hidden frog + tongue, sound waves, banana bursts, trample, time warp, rhino charge, phoenix egg + Rebirth Flare', () => {
    // Sabre-tooth leaps onto the first enemy it sees
    const a = modSim('sabreTooth'); freezeTowers(a);
    const [cat] = a.debugSpawn(0, 'sabreTooth', NEUTRAL.x, NEUTRAL.y);
    const [prey] = a.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 4); prey.deployTicks = 1e9;
    let pounce = false;
    for (let i = 0; i < 40 && !pounce; i++) { a.step(); pounce = a.events.some((e) => e.type === 'pounce'); }
    expect(pounce).toBe(true);
    expect(Math.hypot(cat.x - prey.x, cat.y - prey.y)).toBeLessThan(cat.radius + prey.radius + 0.3);
    // Ninja Frog: can't be targeted while hidden; the first hit reveals it and yanks the target
    const b = modSim('ninjaFrog'); freezeTowers(b);
    const [frog] = b.debugSpawn(0, 'ninjaFrog', NEUTRAL.x, NEUTRAL.y, false);
    expect(frog.hidden).toBeGreaterThan(0);
    const [drone] = b.debugSpawn(1, 'laserDrone', NEUTRAL.x + 1, NEUTRAL.y + 2); drone.deployTicks = 0;
    run(b, 10);
    expect(drone.targetId).not.toBe(frog.id);
    // Boom Box: waves knock back every ground enemy nearby
    const c = modSim('boomBox'); freezeTowers(c);
    c.debugSpawn(0, 'boomBox', NEUTRAL.x, NEUTRAL.y);
    const foes = [c.debugSpawn(1, 'scrapBot', NEUTRAL.x - 1, NEUTRAL.y + 2.5)[0], c.debugSpawn(1, 'scrapBot', NEUTRAL.x + 1, NEUTRAL.y + 2.5)[0]];
    for (const f of foes) f.deployTicks = 1e9;
    run(c, 80);
    expect(foes.every((f) => f.hp < f.maxHp)).toBe(true);
    // Jetpack Chimp: a banana burst hurts the target and those next to it
    const d = modSim('jetpackChimp'); freezeTowers(d);
    d.debugSpawn(0, 'jetpackChimp', NEUTRAL.x, NEUTRAL.y);
    const pair = [d.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 3)[0], d.debugSpawn(1, 'streetBrawler', NEUTRAL.x + 0.9, NEUTRAL.y + 3.2)[0]];
    for (const f of pair) { f.deployTicks = 1e9; f.damage = 0; }
    run(d, 80);
    expect(pair.every((f) => f.hp < f.maxHp)).toBe(true);
    // Woolly Mammoth: tramples troops in its way on the way to the towers
    const e = modSim('woollyMammoth'); freezeTowers(e);
    const [mam] = e.debugSpawn(0, 'woollyMammoth', 5.8, 14);
    const [rat] = e.debugSpawn(1, 'streetBrawler', 5.8, 17); rat.deployTicks = 1e9; rat.damage = 0;
    run(e, 120);
    expect(rat.hp).toBeLessThan(rat.maxHp);
    expect(mam.targetId === rat.id).toBe(false);
    // Time Warp: enemies inside are slowed, allies sped up
    const w = modSim('timeWarp'); freezeTowers(w);
    const [slow] = w.debugSpawn(1, 'streetBrawler', 9, 20); slow.deployTicks = 0;
    const [fast] = w.debugSpawn(0, 'scrapBot', 9.5, 20.5); fast.deployTicks = 0;
    w.debugSpawn(0, 'timeWarp', 9, 20);
    run(w, 3);
    expect(slow.warped).toBeGreaterThan(0);
    expect(fast.boost).toBeGreaterThan(0);
    // Thunder Rhino: charges after a short run and stuns what it slams into
    const r = modSim('thunderRhino'); freezeTowers(r);
    r.debugSpawn(0, 'thunderRhino', 5.8, 12);
    const [wall] = r.debugSpawn(1, 'mechTitan', 5.8, 19); wall.deployTicks = 1e9; wall.damage = 0;
    let slam = false;
    for (let i = 0; i < 300 && !slam; i++) { r.step(); slam = r.events.some((x) => x.type === 'charge' && x.phase === 'slam'); }
    expect(slam).toBe(true);
    expect(wall.stunned).toBeGreaterThan(0);
    // Phoenix: falls as an egg that hatches it back once (half health); Rebirth Flare hurts enemies and heals friends
    const p = modSim('phoenix'); freezeTowers(p);
    const [bird] = p.debugSpawn(0, 'phoenix', NEUTRAL.x, NEUTRAL.y);
    bird.hp = 1;
    p.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 2);
    let egg: Entity | undefined;
    for (let i = 0; i < 60 && !egg; i++) { p.step(); egg = p.entities.find((x) => x.alive && x.variant === 'phoenixEgg'); }
    expect(egg).toBeDefined();
    let reborn: Entity | undefined;
    for (let i = 0; i < 80 && !reborn; i++) { p.step(); reborn = p.entities.find((x) => x.alive && x.card === 'phoenix' && x.reborn); }
    expect(reborn).toBeDefined();
    reborn!.hp = 1;
    let eggs = 0;
    for (let i = 0; i < 80 && reborn!.alive; i++) { p.step(); eggs += p.events.filter((x) => x.type === 'egg').length; }
    expect(reborn!.alive).toBe(false);
    expect(eggs).toBe(0); // no second egg
    const n = modSim('phoenix'); freezeTowers(n);
    const [ph] = n.debugSpawn(0, 'phoenix', NEUTRAL.x, NEUTRAL.y);
    const [friend] = n.debugSpawn(0, 'streetBrawler', NEUTRAL.x + 1, NEUTRAL.y); friend.hp = 100;
    const [enemy] = n.debugSpawn(1, 'streetBrawler', NEUTRAL.x - 1, NEUTRAL.y + 1); enemy.deployTicks = 1e9; enemy.damage = 0;
    n.setEnergy(0, 10);
    const hp0 = enemy.hp;
    n.queue({ tick: n.tick, team: 0, type: 'ability', card: 'phoenix' });
    run(n, 2);
    expect(friend.hp).toBeGreaterThan(100);
    expect(enemy.hp).toBeLessThan(hp0);
    void ph;
  });

});

describe('chaos modifier offers', () => {
  it('every 45 s both players get 3 options for 3 different cards of their own deck', () => {
    const s = mk();
    run(s, MOD_INTERVAL + 1);
    for (const p of s.players) {
      expect(p.offer).not.toBeNull();
      const opts = p.offer!.options;
      expect(opts.length).toBe(3);
      expect(new Set(opts.map((id) => MOD_BY_ID[id].card)).size).toBe(3);
      for (const id of opts) expect(p.deck).toContain(MOD_BY_ID[id].card);
    }
  });
  it('a pick applies the modifier; no pick = auto-pick after 8 s', () => {
    const s = mk();
    run(s, MOD_INTERVAL + 1);
    const offer = s.players[0].offer!;
    s.queue({ tick: s.tick, team: 0, type: 'pickMod', offerId: offer.id, choice: 2 });
    s.step();
    const chosen = MOD_BY_ID[offer.options[2]];
    expect(s.players[0].mods[chosen.card]).toContain(chosen.id);
    expect(s.players[1].offer).not.toBeNull();
    run(s, MOD_CHOICE_TICKS);
    expect(s.players[1].offer).toBeNull();
    expect(Object.values(s.players[1].mods).flat().length).toBe(1);
  });
});

describe('winning, time-up and overtime', () => {
  const kill = (s: Simulation, team: Team, type: 'main' | 'side') => {
    const t = s.entities.find((e) => e.team === team && e.towerType === type && e.alive)!;
    t.hp = 1;
    s.debugSpawn(team === 0 ? 1 : 0, 'plasmaBomb', t.x, t.y);
    for (let i = 0; i < 20 && !s.result; i++) s.step();
    return t;
  };
  it('destroying the main tower wins instantly with 3 stars', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    kill(s, 1, 'main');
    expect(s.result).toMatchObject({ winner: 0, reason: 'main tower', stars: [3, 0] });
  });
  it('no time-up win: more crowns at 3:00 just goes to overtime', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    kill(s, 1, 'side');
    expect(s.players[0].stars).toBe(1);
    s.tick = MATCH_TICKS - 1;
    s.step();
    expect(s.result).toBeNull();
    expect(s.overtime).toBe(true);
    expect(s.events.some((e) => e.type === 'overtime')).toBe(true);
  });
  it('a side tower in overtime is a crown, not a win; only the main tower ends it', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    s.tick = MATCH_TICKS - 1;
    s.step();
    kill(s, 1, 'side');
    expect(s.result).toBeNull();
    expect(s.players[0].stars).toBe(1);
    kill(s, 0, 'main');
    expect(s.result).toMatchObject({ winner: 1, reason: 'main tower', stars: [1, 3] });
  });
  it('no draws: overtime never runs out (tied at 3:00, still going 20 minutes later)', () => {
    const s = mk();
    s.tick = MATCH_TICKS - 1;
    s.step();
    for (let i = 0; i < ticks(20 * 60); i++) { s.step(); if (s.result) break; }
    expect(s.result).toBeNull();
    expect(s.overtime).toBe(true);
    expect(s.timeLeftTicks).toBe(0);
    expect(s.overtimeTicks).toBe(ticks(20 * 60));
  });
  it('overtime pressure grows: towers and home defenders take more damage, towers shoot weaker', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    expect(s.overtimeTowerFactor).toBe(1);
    s.tick = MATCH_TICKS - 1;
    s.step();
    expect(s.overtimeTowerFactor).toBe(2);
    for (let i = 0; i < ticks(RULES.overtimeRampSeconds * 3); i++) s.step();
    expect(s.overtimeTowerFactor).toBe(5);
    // a red side tower takes 5x a bomb's tower damage now
    const t = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.alive)!;
    const hp = t.hp;
    s.debugSpawn(0, 'plasmaBomb', t.x, t.y);
    for (let i = 0; i < 20; i++) s.step();
    const sp = CARDS.plasmaBomb.spell!;
    expect(hp - t.hp).toBeGreaterThanOrEqual(Math.round(sp.damage * sp.towerFactor) * 5);
  });
  it('overtime elixir comes 2x as fast', () => {
    const s = mk();
    s.tick = MATCH_TICKS;
    s.step(); // overtime starts
    s.setEnergy(0, 0);
    s.step();
    expect(s.players[0].energy).toBe(RULES.overtimeEnergyRate);
  });
  it('tower stats come from the balance file', () => {
    const s = mk();
    expect(s.towers(0).find((t) => t.towerType === 'main')!.maxHp).toBe(TOWERS.main.hp);
  });
});

describe('determinism', () => {
  const play = (seed: number) => {
    const s = mk(seed);
    const ctrl = botController([new Bot(0, 'strong', seed + 1), new Bot(1, 'average', seed + 2)]);
    const hashes: string[] = [];
    while (!s.result && s.tick < MAX_MATCH_TICKS) { ctrl(s); s.step(); if (s.tick % 200 === 0) hashes.push(s.hash()); }
    return { s, hashes };
  };
  it('same seed + same commands = identical match, tick by tick', () => {
    const a = play(42), b = play(42);
    expect(a.hashes).toEqual(b.hashes);
    expect(a.s.result).toEqual(b.s.result);
    expect(a.s.hash()).toBe(b.s.hash());
  });
  it('replaying only the recorded commands reproduces the match exactly', () => {
    const a = play(7);
    const r = mk(7);
    for (const c of a.s.log) r.queue(c);
    r.runToEnd();
    expect(r.hash()).toBe(a.s.hash());
    expect(r.result).toEqual(a.s.result);
  });
  it('a different seed gives a different match', () => {
    expect(play(1).s.hash()).not.toBe(play(2).s.hash());
  });
});

describe('bot', () => {
  it('a strong bot beats a weak one most of the time (same rules, no cheating)', () => {
    let strongWins = 0;
    for (let i = 0; i < 30; i++) {
      const s = new Simulation({ seed: 500 + i, decks: [DECK_A, DECK_A] });
      const strongTeam = (i % 2) as Team;
      const r = s.runToEnd(botController([new Bot(strongTeam, 'strong', i), new Bot((1 - strongTeam) as Team, 'weak', i + 77)]));
      if (r.winner === strongTeam) strongWins++;
    }
    expect(strongWins).toBeGreaterThanOrEqual(20);
  }, 30_000); // 30 bot-vs-bot matches: slow when the machine is busy
  it('only sends legal commands for its own team', () => {
    const s = mk(9);
    const bot = new Bot(1, 'strong', 3);
    for (let i = 0; i < 2000 && !s.result; i++) {
      for (const c of bot.think(s)) { expect(c.team).toBe(1); s.queue(c); }
      s.step();
    }
    expect(s.players[1].cardsPlayed).toBeGreaterThan(5);
  });
});

void (0 as unknown as Entity);

describe('Update D: Freeze Pulse freezes towers', () => {
  it('a plain Freeze Pulse freezes an enemy tower for the full time, and it stops shooting', () => {
    const s = new Simulation({ seed: 5, decks: [DECK_B, DECK_B] });
    const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
    const [u] = s.debugSpawn(0, 'mechTitan', tower.x, tower.y - tower.radius - 2.5); u.deployTicks = 0;
    s.debugSpawn(0, 'freezePulse', tower.x, tower.y);
    expect(tower.frozen).toBe(ticks(CARDS.freezePulse.spell!.freeze!));
    const hp = u.hp;
    run(s, ticks(CARDS.freezePulse.spell!.freeze!) - 2);
    expect(u.hp).toBe(hp); // the tower never fired while frozen
    run(s, ticks(3));
    expect(u.hp).toBeLessThan(hp); // and shoots again afterwards
  });
});
