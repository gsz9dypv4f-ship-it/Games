import { describe, expect, it } from 'vitest';
import { ARENA, inRiver, onBridge, type Team } from './arena';
import { ALL_MODS, CARDS, MOD_BY_ID, RULES, TOWERS, type CardId } from './balance';
import { Bot, botController } from './bot';
import { DOUBLE_START, ENERGY_UNIT, FIELD_PACE, MATCH_TICKS, MOD_CHOICE_TICKS, MOD_INTERVAL, OVERTIME_TICKS, Simulation, ticks, type Entity } from './sim';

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
const hits = (s: Simulation, id: number) => s.events.filter((e) => e.type === 'hit' && e.id === id).map((e) => (e as { amount: number }).amount);

describe('every chaos modifier does what it says', () => {
  const base = (card: CardId) => CARDS[card].unit!;
  const cases: Record<string, (s: Simulation) => void> = {
    'scrapBot.plating': (s) => { const [u] = s.debugSpawn(0, 'scrapBot', 9, 10); expect(u.maxHp).toBe(Math.round(base('scrapBot').hp * 1.25)); },
    'scrapBot.twin': (s) => { expect(s.debugSpawn(0, 'scrapBot', 9, 10).length).toBe(2); },
    'scrapBot.burst': (s) => {
      const [u] = s.debugSpawn(0, 'scrapBot', NEUTRAL.x, NEUTRAL.y); u.hp = 1; freezeTowers(s);
      s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1); run(s, 40);
      expect(s.entities.filter((e) => e.variant === 'miniBot' && e.team === 0).length).toBe(3);
    },
    'laserDrone.lens': (s) => { const [u] = s.debugSpawn(0, 'laserDrone', 9, 10); expect(u.damage).toBe(Math.round(base('laserDrone').damage * 1.2)); },
    'laserDrone.shield': (s) => {
      const [u] = s.debugSpawn(0, 'laserDrone', NEUTRAL.x, NEUTRAL.y); freezeTowers(s);
      expect(u.shield).toBe(250);
      s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 3); run(s, 30);
      expect(u.hp).toBe(u.maxHp); expect(u.shield).toBeLessThan(250);
    },
    'laserDrone.chain': (s) => {
      freezeTowers(s);
      s.debugSpawn(0, 'laserDrone', NEUTRAL.x, NEUTRAL.y);
      const foes = [...s.debugSpawn(1, 'scrapBot', 9, 15), ...s.debugSpawn(1, 'scrapBot', 10.2, 15), ...s.debugSpawn(1, 'scrapBot', 7.8, 15)];
      for (const f of foes) f.deployTicks = 1e9; // stand still in a group
      let beams = 0;
      for (let i = 0; i < 40; i++) { s.step(); beams += s.events.filter((e) => e.type === 'beam').length; }
      expect(beams).toBeGreaterThanOrEqual(2);
      expect(foes.filter((f) => f.hp < f.maxHp).length).toBe(3);
    },
    'streetBrawler.skin': (s) => { const [u] = s.debugSpawn(0, 'streetBrawler', 9, 10); expect(u.maxHp).toBe(Math.round(base('streetBrawler').hp * 1.2)); },
    'streetBrawler.rage': (s) => {
      freezeTowers(s);
      const [u] = s.debugSpawn(0, 'streetBrawler', NEUTRAL.x, NEUTRAL.y); u.hp = u.maxHp * 0.4;
      const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 1.6);
      void foe;
      let gaps: number[] = []; let last = -1;
      for (let i = 0; i < 120; i++) { s.step(); if (hits(s, foe.id).length) { if (last >= 0) gaps.push(s.tick - last); last = s.tick; } }
      gaps = gaps.filter((g) => g > 0);
      expect(Math.min(...gaps)).toBe(Math.round(ticks(base('streetBrawler').hitSpeed) / 1.5));
    },
    'streetBrawler.haymaker': (s) => {
      freezeTowers(s);
      s.debugSpawn(0, 'streetBrawler', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'gooMonster', NEUTRAL.x, NEUTRAL.y + 1.4);
      let knocked = false, stunned = false;
      for (let i = 0; i < 60; i++) { s.step(); if (s.events.some((e) => e.type === 'knock' && e.id === foe.id)) knocked = true; if (foe.stunned > 0) stunned = true; }
      expect(knocked && stunned).toBe(true);
    },
    'alienSwarm.hyper': (s) => { const [u] = s.debugSpawn(0, 'alienSwarm', 9, 10); expect(u.speed).toBeCloseTo((base('alienSwarm').speed * 1.2 * FIELD_PACE) / 20, 8); },
    'alienSwarm.acid': (s) => {
      freezeTowers(s);
      const aliens = s.debugSpawn(0, 'alienSwarm', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 0.8);
      for (const a of aliens) a.hp = 1;
      s.debugSpawn(1, 'plasmaBomb', NEUTRAL.x, NEUTRAL.y);
      const before = foe.hp; run(s, 20);
      expect(before - foe.hp).toBeGreaterThanOrEqual(40);
    },
    'alienSwarm.hive': (s) => {
      freezeTowers(s);
      const aliens = s.debugSpawn(0, 'alienSwarm', NEUTRAL.x, NEUTRAL.y);
      for (const a of aliens) a.hp = 1;
      // kill the whole swarm repeatedly with bombs; new aliens keep coming, at most 8
      let spawned = 0;
      for (let k = 0; k < 6; k++) {
        s.debugSpawn(1, 'plasmaBomb', NEUTRAL.x, NEUTRAL.y);
        for (let i = 0; i < 30; i++) { s.step(); spawned += s.events.filter((e) => e.type === 'spawn' && e.team === 0).length; }
        for (const e of s.entities) if (e.team === 0 && e.kind === 'unit') e.hp = 1;
      }
      expect(spawned).toBe(8);
    },
    'hacker.uplink': (s) => {
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      s.debugSpawn(0, 'hacker', tower.x, tower.y - 6.5);
      let max = 0; for (let i = 0; i < 120; i++) { s.step(); max = Math.max(max, tower.disabled); }
      expect(max).toBe(Math.round(ticks(RULES.hackerDisable) * 1.6));
    },
    'hacker.breach': (s) => {
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      s.debugSpawn(0, 'hacker', tower.x, tower.y - 6.5);
      let amounts: number[] = []; for (let i = 0; i < 120; i++) { s.step(); amounts = amounts.concat(hits(s, tower.id)); }
      expect(amounts[0]).toBe(base('hacker').damage * 2);
    },
    'hacker.mind': (s) => {
      freezeTowers(s);
      s.debugSpawn(0, 'hacker', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 4);
      let hacked = false; for (let i = 0; i < 60; i++) { s.step(); if (s.events.some((e) => e.type === 'hack')) hacked = true; }
      expect(hacked).toBe(true);
      expect(foe.team).toBe(0);
    },
    'mechTitan.armor': (s) => { const [u] = s.debugSpawn(0, 'mechTitan', 9, 10); expect(u.maxHp).toBe(Math.round(base('mechTitan').hp * 1.15)); },
    'mechTitan.rockets': (s) => { const [u] = s.debugSpawn(0, 'mechTitan', 9, 10); expect(u.range).toBeCloseTo(base('mechTitan').range + 2.5, 8); },
    'mechTitan.stomp': (s) => {
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      tower.disabled = 1e9;
      s.debugSpawn(0, 'mechTitan', tower.x, tower.y - 2.8);
      const [foe] = s.debugSpawn(1, 'scrapBot', tower.x + 1.5, tower.y - 2.5);
      foe.deployTicks = 1e9; // stands still
      let stomped = false, stunned = false;
      for (let i = 0; i < 60; i++) { s.step(); if (s.events.some((e) => e.type === 'stomp')) stomped = true; if (foe.stunned > 0) stunned = true; }
      expect(stomped && stunned).toBe(true);
    },
    'raptorRider.claws': (s) => { const [u] = s.debugSpawn(0, 'raptorRider', 9, 10); expect(u.damage).toBe(Math.round(base('raptorRider').damage * 1.2)); },
    'raptorRider.sprint': (s) => {
      const [u] = s.debugSpawn(0, 'raptorRider', 3.5, 9);
      let fastest = 0;
      for (let i = 0; i < 60; i++) { const y0 = u.y; s.step(); fastest = Math.max(fastest, Math.abs(u.y - y0)); }
      expect(fastest).toBeCloseTo((base('raptorRider').speed * FIELD_PACE / 20) * 2.1, 2);
    },
    'raptorRider.leap': (s) => {
      const [u] = s.debugSpawn(0, 'raptorRider', 9, 13);
      let leapt = false;
      for (let i = 0; i < 80; i++) { s.step(); if (inRiver(u.y) && !onBridge(u.x)) leapt = true; }
      expect(leapt).toBe(true);
    },
    'gooMonster.extra': (s) => { const [u] = s.debugSpawn(0, 'gooMonster', 9, 10); expect(u.maxHp).toBe(Math.round(base('gooMonster').hp * 1.2)); },
    'gooMonster.triple': (s) => {
      freezeTowers(s);
      const [goo] = s.debugSpawn(0, 'gooMonster', NEUTRAL.x, NEUTRAL.y); goo.hp = 1;
      s.debugSpawn(1, 'scrapBot', NEUTRAL.x, NEUTRAL.y + 1.2); run(s, 40);
      expect(s.entities.filter((e) => e.variant === 'smallGoo' && e.team === 0).length).toBe(3);
    },
    'gooMonster.slime': (s) => {
      freezeTowers(s);
      const [goo] = s.debugSpawn(0, 'gooMonster', NEUTRAL.x, NEUTRAL.y);
      run(s, 25);
      expect(s.zones.some((z) => z.kind === 'slime')).toBe(true);
      const [foe] = s.debugSpawn(1, 'scrapBot', goo.x, goo.y + 0.5);
      foe.deployTicks = 5; run(s, 2);
      expect(foe.slowed).toBeGreaterThan(0);
    },
    'turret.battery': (s) => { const [u] = s.debugSpawn(0, 'turret', 9, 10, false); expect(u.lifetime).toBe(ticks(CARDS.turret.unit!.lifetime! + 10)); },
    'turret.aa': (s) => {
      const [u] = s.debugSpawn(0, 'turret', NEUTRAL.x, NEUTRAL.y);
      expect(u.hitsAir).toBe(true);
      freezeTowers(s);
      const [drone] = s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 4); drone.deployTicks = 1e9;
      run(s, 40); expect(drone.hp).toBeLessThan(drone.maxHp);
    },
    'turret.omni': (s) => {
      freezeTowers(s);
      s.debugSpawn(0, 'turret', NEUTRAL.x, NEUTRAL.y);
      for (const [dx, dy] of [[-2, 2], [2, 2], [0, 3], [0, -3]]) { const [f] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x + dx, NEUTRAL.y + dy); f.deployTicks = 1e9; }
      let maxShots = 0; for (let i = 0; i < 40; i++) { s.step(); maxShots = Math.max(maxShots, s.events.filter((e) => e.type === 'shot' && e.team === 0).length); }
      expect(maxShots).toBe(4);
    },
    'plasmaBomb.bigger': (s) => {
      s.debugSpawn(0, 'plasmaBomb', 9, 20);
      const r = s.events.find((e) => e.type === 'spell') as { radius: number };
      expect(r.radius).toBeCloseTo(CARDS.plasmaBomb.spell!.radius * 1.25, 8);
    },
    'plasmaBomb.shock': (s) => {
      const [foe] = s.debugSpawn(1, 'mechTitan', 9, 20); foe.deployTicks = 1e9;
      s.debugSpawn(0, 'plasmaBomb', 9, 19);
      const y0 = foe.y; run(s, 20);
      expect(foe.y).toBeGreaterThan(y0 + 0.3);
    },
    'plasmaBomb.inferno': (s) => {
      const [foe] = s.debugSpawn(1, 'mechTitan', 9, 20); foe.deployTicks = 1e9;
      s.debugSpawn(0, 'plasmaBomb', 9, 20);
      run(s, 15);
      const afterBlast = foe.hp;
      expect(s.zones.some((z) => z.kind === 'burn')).toBe(true);
      run(s, 40);
      expect(foe.hp).toBeLessThan(afterBlast);
    },
    'freezePulse.deep': (s) => {
      const [foe] = s.debugSpawn(1, 'streetBrawler', 9, 20);
      s.debugSpawn(0, 'freezePulse', 9, 20);
      expect(foe.frozen).toBe(ticks(CARDS.freezePulse.spell!.freeze! + 1));
    },
    'freezePulse.shatter': (s) => {
      const [foe] = s.debugSpawn(1, 'mechTitan', 9, 20); foe.deployTicks = 1e9;
      s.debugSpawn(0, 'freezePulse', 9, 20);
      expect(foe.maxHp - foe.hp).toBe(CARDS.freezePulse.spell!.damage); // the freeze itself isn't boosted
      s.debugSpawn(0, 'plasmaBomb', 9, 20);
      const before = foe.hp; run(s, 15);
      expect(before - foe.hp).toBe(Math.round(CARDS.plasmaBomb.spell!.damage * 1.3));
    },
    'freezePulse.zero': (s) => {
      s.debugSpawn(0, 'freezePulse', 9, 20);
      const r = s.events.find((e) => e.type === 'spell') as { radius: number };
      expect(r.radius).toBeCloseTo(CARDS.freezePulse.spell!.radius * 1.3, 8);
    },
    'portal.long': (s) => {
      const [u] = s.debugSpawn(0, 'scrapBot', 3.5, 5);
      s.debugSpawn(0, 'portal', 3.5, 5);
      expect(u.y).toBeCloseTo(5 + CARDS.portal.spell!.jump! + 2, 8);
    },
    'portal.twin': (s) => {
      const units = [...s.debugSpawn(0, 'scrapBot', 3, 5), ...s.debugSpawn(0, 'streetBrawler', 4, 5)];
      s.debugSpawn(0, 'portal', 3.5, 5);
      expect(s.events.filter((e) => e.type === 'teleport').length).toBe(2);
      void units;
    },
    'portal.deep': (s) => {
      const [u] = s.debugSpawn(0, 'scrapBot', 3.5, 8);
      s.debugSpawn(0, 'portal', 3.5, 8);
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      expect(Math.hypot(u.x - tower.x, u.y - tower.y)).toBeLessThan(tower.radius + u.radius + 1);
    },
  };

  // ---- M3 cards ----
  const statHp = (card: CardId, k: number) => (s: Simulation) => { const [u] = s.debugSpawn(0, card, 9, 10); expect(u.maxHp).toBe(Math.round(base(card).hp * k)); };
  const stunsNearby = (card: CardId) => (s: Simulation) => {
    freezeTowers(s);
    s.debugSpawn(0, card, NEUTRAL.x, NEUTRAL.y);
    const [a] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1.8); const [b] = s.debugSpawn(1, 'scrapBot', NEUTRAL.x + 1.2, NEUTRAL.y + 1.6);
    a.deployTicks = 1e9; b.deployTicks = 1e9;
    let stunned = false;
    for (let i = 0; i < 120 && !stunned; i++) { s.step(); stunned = b.stunned > 0 || a.stunned > 0; }
    expect(stunned).toBe(true);
  };
  const knocks = (card: CardId) => (s: Simulation) => {
    freezeTowers(s);
    s.debugSpawn(0, card, NEUTRAL.x, NEUTRAL.y);
    const [foe] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1.9); foe.deployTicks = 1e9;
    let knocked = false;
    for (let i = 0; i < 120 && !knocked; i++) { s.step(); knocked = s.events.some((e) => e.type === 'knock' && e.id === foe.id); }
    expect(knocked).toBe(true);
  };
  const chains = (card: CardId, min: number) => (s: Simulation) => {
    freezeTowers(s);
    s.debugSpawn(0, card, NEUTRAL.x, NEUTRAL.y, false);
    const foes = [...s.debugSpawn(1, 'scrapBot', 9, 15), ...s.debugSpawn(1, 'scrapBot', 10.2, 15), ...s.debugSpawn(1, 'scrapBot', 7.8, 15)];
    for (const f of foes) f.deployTicks = 1e9;
    run(s, 60);
    expect(foes.filter((f) => f.hp < f.maxHp).length).toBeGreaterThanOrEqual(min);
  };
  const deathSplash = (card: CardId) => (s: Simulation) => {
    freezeTowers(s);
    const [u] = s.debugSpawn(0, card, NEUTRAL.x, NEUTRAL.y); u.hp = 1; u.damage = 0;
    s.debugSpawn(1, 'scrapBot', NEUTRAL.x, NEUTRAL.y + 1.0); // the killer
    const [bystander] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x + 0.6, NEUTRAL.y + 0.6); bystander.deployTicks = 1e9; bystander.damage = 0;
    run(s, 60);
    expect(u.alive).toBe(false);
    expect(bystander.hp).toBeLessThan(bystander.maxHp);
  };
  Object.assign(cases, {
    'ratPack.big': statHp('ratPack', 1.25),
    'ratPack.king': (s: Simulation) => { expect(s.debugSpawn(0, 'ratPack', 9, 10).length).toBe(4); },
    'ratPack.plague': deathSplash('ratPack'),
    'rocketKid.fuel': (s: Simulation) => { const [u] = s.debugSpawn(0, 'rocketKid', 9, 10); expect(u.damage).toBe(Math.round(base('rocketKid').damage * 1.2)); },
    'rocketKid.scope': (s: Simulation) => { const [u] = s.debugSpawn(0, 'rocketKid', 9, 10); expect(u.range).toBeCloseTo(base('rocketKid').range + 1.5, 6); },
    'rocketKid.cluster': chains('rocketKid', 2),
    'teslaCoil.battery': (s: Simulation) => { const [u] = s.debugSpawn(0, 'teslaCoil', 9, 10, false); expect(u.lifetime).toBe(ticks(40)); },
    'teslaCoil.over': (s: Simulation) => { const [u] = s.debugSpawn(0, 'teslaCoil', 9, 10, false); expect(u.damage).toBe(Math.round(base('teslaCoil').damage * 1.3)); },
    'teslaCoil.storm': chains('teslaCoil', 3),
    'meteorStrike.wide': (s: Simulation) => { s.debugSpawn(0, 'meteorStrike', 9, 20); const r = s.events.find((e) => e.type === 'spell') as { radius: number }; expect(r.radius).toBeCloseTo(CARDS.meteorStrike.spell!.radius * 1.2, 8); },
    'meteorStrike.quake': (s: Simulation) => { const [foe] = s.debugSpawn(1, 'mechTitan', 9, 20); foe.deployTicks = 1e9; s.debugSpawn(0, 'meteorStrike', 9, 19); const y0 = foe.y; run(s, 40); expect(foe.y).toBeGreaterThan(y0 + 0.3); },
    'meteorStrike.lava': (s: Simulation) => { s.debugSpawn(0, 'meteorStrike', 9, 20); run(s, 40); expect(s.zones.some((z) => z.kind === 'burn')).toBe(true); },
    'gravityWell.long': (s: Simulation) => { s.debugSpawn(0, 'gravityWell', 9, 20); const z = s.zones.find((q) => q.kind === 'pull')!; expect(z.ticksLeft).toBe(ticks(CARDS.gravityWell.spell!.pull!.seconds + 1)); },
    'gravityWell.wide': (s: Simulation) => { s.debugSpawn(0, 'gravityWell', 9, 20); const z = s.zones.find((q) => q.kind === 'pull')!; expect(z.radius).toBeCloseTo(3 * 1.25, 6); },
    'gravityWell.crush': (s: Simulation) => { const [foe] = s.debugSpawn(1, 'mechTitan', 9, 21); foe.deployTicks = 1e9; s.debugSpawn(0, 'gravityWell', 9, 20); run(s, 21); expect(foe.maxHp - foe.hp).toBeGreaterThanOrEqual(30 * 4); },
    'cyberYeti.fur': statHp('cyberYeti', 1.15),
    'cyberYeti.stomp': stunsNearby('cyberYeti'),
    'cyberYeti.fists': knocks('cyberYeti'),
    'octoOverlord.brain': statHp('octoOverlord', 1.15),
    'octoOverlord.arcs': chains('octoOverlord', 2),
    'octoOverlord.ink': deathSplash('octoOverlord'),
    'junkGolem.plate': statHp('junkGolem', 1.15),
    'junkGolem.swing': knocks('junkGolem'),
    'junkGolem.quake': stunsNearby('junkGolem'),
    'stormWyrm.scales': statHp('stormWyrm', 1.15),
    'stormWyrm.crackle': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'stormWyrm', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'cyberYeti', NEUTRAL.x, NEUTRAL.y + 3); foe.deployTicks = 1e9;
      let burning = false;
      for (let i = 0; i < 80 && !burning; i++) { s.step(); burning = s.zones.some((z) => z.kind === 'burn' && z.team === 0); }
      expect(burning).toBe(true);
    },
    'stormWyrm.brood': (s: Simulation) => {
      freezeTowers(s);
      const [u] = s.debugSpawn(0, 'stormWyrm', NEUTRAL.x, NEUTRAL.y); u.hp = 1; u.damage = 0;
      s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 1.5); // the killer (hits air)
      run(s, 80);
      expect(u.alive).toBe(false);
      expect(s.entities.filter((e) => e.alive && e.variant === 'smallWyrm' && e.team === 0)).toHaveLength(2);
    },
    // ---- Update A cards ----
    'voidColossus.core': statHp('voidColossus', 1.15),
    'voidColossus.horizon': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'voidColossus', NEUTRAL.x, NEUTRAL.y);
      s.setEnergy(0, 10);
      s.queue({ tick: s.tick, team: 0, type: 'ability', card: 'voidColossus', x: NEUTRAL.x, y: NEUTRAL.y + 4 });
      run(s, 2);
      const z = s.zones.find((q) => q.kind === 'blackhole')!;
      expect(z.radius).toBeCloseTo(3.0 * 1.25, 6);
    },
    'voidColossus.shell': (s: Simulation) => {
      freezeTowers(s);
      const [u] = s.debugSpawn(0, 'voidColossus', NEUTRAL.x, NEUTRAL.y); u.hp = 1;
      s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 1.6);
      run(s, 80);
      expect(u.alive).toBe(false);
      expect(s.entities.filter((e) => e.alive && e.variant === 'voidShard' && e.team === 0)).toHaveLength(3);
    },
    'ravenQueen.plumage': statHp('ravenQueen', 1.15),
    'ravenQueen.murder': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'ravenQueen', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 4); foe.deployTicks = 1e9;
      let ravens = 0;
      for (let i = 0; i < 60 && !ravens; i++) { s.step(); ravens = s.entities.filter((e) => e.variant === 'raven').length; }
      expect(ravens).toBe(2);
    },
    'ravenQueen.thief': (s: Simulation) => {
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      freezeTowers(s);
      s.debugSpawn(0, 'ravenQueen', tower.x, tower.y - 4);
      s.setEnergy(1, 10);
      let steal: { amount: number } | undefined;
      for (let i = 0; i < 200 && !steal; i++) { s.step(); steal = s.events.find((e) => e.type === 'steal') as { amount: number } | undefined; }
      expect(steal?.amount).toBeCloseTo(1, 6);
    },
    'mechaShark.hull': statHp('mechaShark', 1.15),
    'mechaShark.deep': (s: Simulation) => {
      const plain = modSim('mechaShark');
      const [a] = plain.debugSpawn(0, 'mechaShark', 9, 30, false);
      const [b] = s.debugSpawn(0, 'mechaShark', 9, 30, false);
      expect(b.deployTicks).toBeLessThan(a.deployTicks * 0.7);
    },
    'mechaShark.frenzy': (s: Simulation) => {
      freezeTowers(s);
      const [u] = s.debugSpawn(0, 'mechaShark', NEUTRAL.x, NEUTRAL.y, false);
      run(s, u.deployTicks + 1);
      expect(u.tunnelling).toBe(false);
      expect(u.frenzyTicks).toBeGreaterThan(0);
    },
    'graffitiKid.hoodie': statHp('graffitiKid', 1.15),
    'graffitiKid.bigcan': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'graffitiKid', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 3.5); foe.deployTicks = 1e9;
      let z;
      for (let i = 0; i < 80 && !z; i++) { s.step(); z = s.zones.find((q) => q.kind === 'paint'); }
      expect(z!.radius).toBeCloseTo(2.6, 6);
    },
    'graffitiKid.toxic': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'graffitiKid', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x, NEUTRAL.y + 3.5); foe.deployTicks = 1e9; foe.damage = 0;
      let z;
      for (let i = 0; i < 80 && !z; i++) { s.step(); z = s.zones.find((q) => q.kind === 'paint'); }
      expect(z!.amount).toBe(Math.round(45 / 4));
    },
    'skateGoblins.pads': statHp('skateGoblins', 1.15),
    'skateGoblins.third': (s: Simulation) => { expect(s.debugSpawn(0, 'skateGoblins', 9, 10)).toHaveLength(3); },
    'skateGoblins.grind': (s: Simulation) => {
      const tower = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!;
      freezeTowers(s);
      const [g] = s.debugSpawn(0, 'skateGoblins', tower.x, tower.y - tower.radius - 0.9);
      let hit: { amount: number } | undefined;
      for (let i = 0; i < 60 && !hit; i++) { s.step(); hit = s.events.find((e) => e.type === 'hit' && e.id === tower.id) as { amount: number } | undefined; }
      expect(hit!.amount).toBe(g.damage * 3);
    },
    'bubbleCannon.tank': statHp('bubbleCannon', 1.15),
    'bubbleCannon.long': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'bubbleCannon', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x, NEUTRAL.y + 3); foe.deployTicks = 1e9;
      let b: { seconds: number } | undefined;
      for (let i = 0; i < 80 && !b; i++) { s.step(); b = s.events.find((e) => e.type === 'bubble') as { seconds: number } | undefined; }
      expect(b!.seconds).toBe(3.5);
    },
    'bubbleCannon.double': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'bubbleCannon', NEUTRAL.x, NEUTRAL.y);
      for (const dx of [-1.5, 1.5]) { const [f] = s.debugSpawn(1, 'streetBrawler', NEUTRAL.x + dx, NEUTRAL.y + 3); f.deployTicks = 1e9; }
      let maxShots = 0; for (let i = 0; i < 60; i++) { s.step(); maxShots = Math.max(maxShots, s.events.filter((e) => e.type === 'shot' && e.team === 0).length); }
      expect(maxShots).toBe(2);
    },
    'fireflyDrones.glow': statHp('fireflyDrones', 1.15),
    'fireflyDrones.fifth': (s: Simulation) => { expect(s.debugSpawn(0, 'fireflyDrones', 9, 10)).toHaveLength(5); },
    'fireflyDrones.burst': (s: Simulation) => {
      freezeTowers(s);
      const [f] = s.debugSpawn(0, 'fireflyDrones', NEUTRAL.x, NEUTRAL.y);
      const [foe] = s.debugSpawn(1, 'mechTitan', f.x, f.y + 0.6); foe.deployTicks = 1e9;
      const hp0 = foe.hp;
      f.hp = 1;
      const [killer] = s.debugSpawn(1, 'laserDrone', f.x + 1, f.y + 1); void killer;
      run(s, 60);
      expect(f.alive).toBe(false);
      expect(hp0 - foe.hp).toBeGreaterThanOrEqual(70);
    },
    'pogoBot.spring': statHp('pogoBot', 1.15),
    'pogoBot.super': (s: Simulation) => { const [u] = s.debugSpawn(0, 'pogoBot', 9, 10); expect(u.hopsLeft).toBe(2); },
    'pogoBot.stomp': (s: Simulation) => {
      freezeTowers(s);
      const [p] = s.debugSpawn(0, 'pogoBot', 5.8, 14);
      const [blocker] = s.debugSpawn(1, 'mechTitan', 5.8, 15.6); blocker.deployTicks = 1e9;
      let hop: { x: number; y: number } | undefined;
      for (let i = 0; i < 60 && !hop; i++) { s.step(); hop = s.events.find((e) => e.type === 'hop') as { x: number; y: number } | undefined; }
      expect(hop).toBeDefined();
      expect(s.events.some((e) => e.type === 'hit' && e.id === blocker.id)).toBe(true); // landed right by it: stomped
      void p;
    },
  });

  // ---- Update C cards ----
  /** a foe walking towards `card` placed at NEUTRAL; returns it (towers frozen) */
  const foeNear = (s: Simulation, dy = 3, card: CardId = 'streetBrawler') => { freezeTowers(s); const [f] = s.debugSpawn(1, card, NEUTRAL.x, NEUTRAL.y + dy); f.deployTicks = 1e9; return f; };
  const findEv = (s: Simulation, type: string, n = 120) => { for (let i = 0; i < n; i++) { s.step(); const e = s.events.find((x) => x.type === type); if (e) return e; } return undefined; };
  Object.assign(cases, {
    'sabreTooth.fur': statHp('sabreTooth', 1.15),
    'sabreTooth.leap': (s: Simulation) => {
      const f = foeNear(s, 6.2); f.damage = 0;
      s.debugSpawn(0, 'sabreTooth', NEUTRAL.x, NEUTRAL.y);
      expect(findEv(s, 'pounce', 10)).toBeDefined(); // 6.2 tiles: only the long leap reaches
    },
    'sabreTooth.maul': (s: Simulation) => {
      const f = foeNear(s, 4); f.damage = 0;
      const [g] = s.debugSpawn(1, 'scrapBot', NEUTRAL.x + 0.9, NEUTRAL.y + 4.3); g.deployTicks = 1e9;
      s.debugSpawn(0, 'sabreTooth', NEUTRAL.x, NEUTRAL.y);
      expect(findEv(s, 'pounce', 10)).toBeDefined();
      expect(f.stunned > 0 || g.stunned > 0).toBe(true);
    },
    'ninjaFrog.gi': statHp('ninjaFrog', 1.15),
    'ninjaFrog.smoke': (s: Simulation) => { const [u] = s.debugSpawn(0, 'ninjaFrog', 9, 4, false); expect(u.hidden).toBe(u.deployTicks + 100); },
    'ninjaFrog.sticky': (s: Simulation) => {
      const f = foeNear(s, 2.5, 'mechTitan'); f.damage = 0;
      s.debugSpawn(0, 'ninjaFrog', NEUTRAL.x, NEUTRAL.y);
      let yanks = 0;
      for (let i = 0; i < 120; i++) { s.step(); yanks += s.events.filter((e) => e.type === 'tongue').length; }
      expect(yanks).toBeGreaterThanOrEqual(2);
      expect(f.slowed).toBeGreaterThan(0);
    },
    'boomBox.case': statHp('boomBox', 1.15),
    'boomBox.bass': (s: Simulation) => { const [u] = s.debugSpawn(0, 'boomBox', 9, 10); expect(u.range).toBeCloseTo(base('boomBox').range + 1, 5); },
    'boomBox.drop': (s: Simulation) => {
      const f = foeNear(s, 3);
      s.debugSpawn(0, 'boomBox', NEUTRAL.x, NEUTRAL.y);
      let stunned = false;
      for (let i = 0; i < 120 && !stunned; i++) { s.step(); stunned = f.stunned > 0; }
      expect(stunned).toBe(true);
    },
    'jetpackChimp.tank': statHp('jetpackChimp', 1.15),
    'jetpackChimp.bunch': (s: Simulation) => { const [u] = s.debugSpawn(0, 'jetpackChimp', 9, 10); expect(u.fx.hitSplash).toBeCloseTo(1.8, 5); },
    'jetpackChimp.peels': (s: Simulation) => {
      foeNear(s, 3);
      s.debugSpawn(0, 'jetpackChimp', NEUTRAL.x, NEUTRAL.y);
      let slime = false;
      for (let i = 0; i < 160 && !slime; i++) { s.step(); slime = s.zones.some((z) => z.kind === 'slime' && z.team === 0); }
      expect(slime).toBe(true);
    },
    'woollyMammoth.coat': statHp('woollyMammoth', 1.15),
    'woollyMammoth.tusks': (s: Simulation) => { const [u] = s.debugSpawn(0, 'woollyMammoth', 9, 10); expect(u.damage).toBe(Math.round(base('woollyMammoth').damage * 1.25)); },
    'woollyMammoth.stampede': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'woollyMammoth', 5.8, 14);
      const [f] = s.debugSpawn(1, 'scrapBot', 5.8, 17); f.deployTicks = 1e9; f.damage = 0;
      let stunned = false;
      for (let i = 0; i < 160 && !stunned; i++) { s.step(); stunned = f.stunned > 0; }
      expect(stunned).toBe(true);
    },
    'timeWarp.long': (s: Simulation) => { s.debugSpawn(0, 'timeWarp', 9, 20); expect(s.zones.find((z) => z.kind === 'warp')!.ticksLeft).toBe(Math.round(6.5 * 20)); },
    'timeWarp.wide': (s: Simulation) => { s.debugSpawn(0, 'timeWarp', 9, 20); expect(s.zones.find((z) => z.kind === 'warp')!.radius).toBeCloseTo(CARDS.timeWarp.spell!.radius * 1.2, 5); },
    'timeWarp.stop': (s: Simulation) => { const [f] = s.debugSpawn(1, 'streetBrawler', 9, 20); f.deployTicks = 1e9; s.debugSpawn(0, 'timeWarp', 9, 20); expect(f.frozen).toBe(20); },
    'thunderRhino.plates': statHp('thunderRhino', 1.15),
    'thunderRhino.quick': (s: Simulation) => {
      freezeTowers(s);
      const [r] = s.debugSpawn(0, 'thunderRhino', 5.8, 12);
      const y0 = r.y;
      expect(findEv(s, 'charge', 200)).toBeDefined();
      expect(r.y - y0).toBeLessThan(2.2); // half of the 3-tile run (+ a step)
    },
    'thunderRhino.clap': (s: Simulation) => {
      freezeTowers(s);
      s.debugSpawn(0, 'thunderRhino', 5.8, 12);
      const [f] = s.debugSpawn(1, 'mechTitan', 5.8, 19); f.deployTicks = 1e9; f.damage = 0;
      const [g] = s.debugSpawn(1, 'scrapBot', 6.9, 19.4); g.deployTicks = 1e9; g.damage = 0;
      for (let i = 0; i < 300 && g.hp === g.maxHp && g.alive; i++) s.step();
      expect(g.hp).toBeLessThan(g.maxHp);
    },
    'phoenix.plume': statHp('phoenix', 1.15),
    'phoenix.warm': (s: Simulation) => {
      freezeTowers(s);
      const [p] = s.debugSpawn(0, 'phoenix', NEUTRAL.x, NEUTRAL.y);
      p.hp = 1; s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 2);
      const egg = findEv(s, 'egg', 120) as { id: number } | undefined;
      expect(egg).toBeDefined();
      expect(s.entity(egg!.id)!.lifetime).toBeLessThanOrEqual(Math.round(3 * 0.66 * 20));
    },
    'phoenix.ashes': (s: Simulation) => {
      freezeTowers(s);
      const [p] = s.debugSpawn(0, 'phoenix', NEUTRAL.x, NEUTRAL.y);
      p.hp = 1;
      const [k] = s.debugSpawn(1, 'laserDrone', NEUTRAL.x, NEUTRAL.y + 2); k.hp = 1e6; k.maxHp = 1e6;
      const [near] = s.debugSpawn(1, 'mechTitan', NEUTRAL.x + 1.2, NEUTRAL.y); near.deployTicks = 1e9; near.damage = 0;
      expect(findEv(s, 'hatch', 200)).toBeDefined();
      expect(near.hp).toBeLessThan(near.maxHp);
    },
  });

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

  it('has a test for all 111 modifiers', () => {
    expect(ALL_MODS.length).toBe(111);
    expect(Object.keys(cases).sort()).toEqual(ALL_MODS.map((m) => m.id).sort());
  });
  for (const mod of ALL_MODS) {
    it(`${mod.rarity.padEnd(6)} ${mod.id}: ${mod.description}`, () => {
      const s = modSim(mod.card);
      s.grantMod(0, mod.id);
      cases[mod.id](s);
    });
  }
  it('modifiers stack (multipliers multiply)', () => {
    const s = modSim('scrapBot');
    s.grantMod(0, 'scrapBot.plating');
    s.grantMod(0, 'scrapBot.twin');
    const units = s.debugSpawn(0, 'scrapBot', 9, 10);
    expect(units.length).toBe(2);
    expect(units[0].maxHp).toBe(Math.round(330 * 1.25));
  });
});

describe('chaos modifier offers', () => {
  it('every 45 s both players get 2 different options from their own deck', () => {
    const s = mk();
    run(s, MOD_INTERVAL + 1);
    for (const p of s.players) {
      expect(p.offer).not.toBeNull();
      const [a, b] = p.offer!.options;
      expect(a).not.toBe(b);
      for (const id of [a, b]) expect(p.deck).toContain(MOD_BY_ID[id].card);
    }
  });
  it('a pick applies the modifier; no pick = auto-pick after 8 s', () => {
    const s = mk();
    run(s, MOD_INTERVAL + 1);
    const offer = s.players[0].offer!;
    s.queue({ tick: s.tick, team: 0, type: 'pickMod', offerId: offer.id, choice: 1 });
    s.step();
    const chosen = MOD_BY_ID[offer.options[1]];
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
  it('more towers destroyed wins at time-up', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    kill(s, 1, 'side');
    s.tick = MATCH_TICKS - 1;
    s.step();
    expect(s.result).toMatchObject({ winner: 0, reason: 'more towers' });
  });
  it('tied at time-up -> overtime; first tower destroyed wins', () => {
    const s = mk(1, [DECK_B, DECK_A]);
    s.tick = MATCH_TICKS - 1;
    s.step();
    expect(s.result).toBeNull();
    expect(s.overtime).toBe(true);
    kill(s, 1, 'side');
    expect(s.result).toMatchObject({ winner: 0, reason: 'overtime tower' });
  });
  it('still tied after overtime -> draw', () => {
    const s = mk();
    s.tick = MATCH_TICKS - 1;
    s.step();
    s.tick = MATCH_TICKS + OVERTIME_TICKS - 1;
    s.step();
    expect(s.result).toMatchObject({ winner: null, reason: 'draw' });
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
    while (!s.result && s.tick < MATCH_TICKS + OVERTIME_TICKS + 5) { ctrl(s); s.step(); if (s.tick % 200 === 0) hashes.push(s.hash()); }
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
