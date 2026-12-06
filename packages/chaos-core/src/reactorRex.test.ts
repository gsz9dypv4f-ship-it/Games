import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { ReplayRecorder, ReplayRunner } from './replay';
import { ENERGY_UNIT, Simulation, ticks, type Entity, type SimEvent, type SimOptions } from './sim';

const REX = 'reactorRex';
const effect = (() => {
  const e = CARDS[REX].ability!.effect;
  if (e.kind !== 'atomicBreath') throw new Error('Rex missing Atomic Breath');
  return e;
})();
const deck: CardId[] = [...STARTER_DECK.slice(0, 7), REX];
const opposing: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'gooMonster', 'turret', 'freezePulse'];
const opts: SimOptions = { seed: 328, decks: [deck, opposing] };
type Breath = Extract<SimEvent, { type: 'atomicBreath' }>;

function play(s: Simulation, seat: 0 | 1, card: CardId, x: number, y: number) {
  const p = s.players[seat];
  if (!p.hand.includes(card)) {
    const i = p.queue.indexOf(card);
    if (i < 0) throw new Error('fixture card not in deck');
    [p.hand[0], p.queue[i]] = [p.queue[i], p.hand[0]];
  }
  s.setEnergy(seat, 10);
  expect(s.canPlay(seat, card, x, y).ok).toBe(true);
  s.queue({ type: 'play', team: seat, tick: s.tick, card, x, y });
  s.step();
  return s.entities.filter(e => e.alive && e.owner === seat && e.card === card);
}

function pin(u: Entity, x: number, y: number) {
  u.x = u.px = x; u.y = u.py = y;
  u.deployTicks = 0; u.speed = 0; u.damage = 0; u.cooldown = 400;
  return u;
}

function fixture() {
  const sim = new Simulation(opts);
  const [rex] = play(sim, 0, REX, 10, 14);
  expect(sim.canUseAbility(0, REX).ok).toBe(false);
  pin(rex, 10, 14);
  const [ground] = play(sim, 1, 'scrapBot', 10, 34);
  const [air] = play(sim, 1, 'laserDrone', 14, 34);
  pin(ground, 10, 19); pin(air, 14, 20);
  const tower = sim.entities.find(e => e.kind === 'tower' && e.team === 1)!;
  tower.x = tower.px = 10; tower.y = tower.py = 22;
  tower.cooldown = 400; tower.damage = 0;
  return { sim, rex, ground, air, tower };
}

function cast(sim: Simulation) {
  sim.setEnergy(0, 4);
  const energySpent = sim.players[0].energySpent;
  sim.queue({ type: 'ability', team: 0, card: REX, tick: sim.tick });
  sim.step();
  expect(sim.players[0].energySpent - energySpent).toBe(2);
  expect(sim.players[0].energy).toBeLessThan(3 * ENERGY_UNIT);
  const cue = sim.events.find((e): e is Breath => e.type === 'atomicBreath');
  expect(cue).toMatchObject({ phase: 'windup', ticksLeft: ticks(effect.windup) });
  return cue!;
}

describe('Reactor Rex Atomic Breath', () => {
  it('telegraphs, pierces a troop and crown tower at exactly half damage, and pays 2 only once', () => {
    const { sim, ground, tower, air } = fixture();
    const original = { troop: ground.hp, tower: tower.hp, air: air.hp };
    const begin = sim.tick;
    expect(cast(sim).target).toBe(ground.id);
    sim.queue({ type: 'ability', team: 0, card: REX, tick: sim.tick });
    sim.step();
    expect(sim.events.some(e => e.type === 'rejected' && e.reason === 'cooling down')).toBe(true);
    while (sim.tick < begin + ticks(effect.windup)) {
      sim.step();
      expect(ground.hp).toBe(original.troop);
      expect(tower.hp).toBe(original.tower);
    }
    sim.step();
    expect(sim.events.some(e => e.type === 'atomicBreath' && e.phase === 'fire')).toBe(true);
    expect(ground.hp).toBe(original.troop - effect.damage);
    expect(tower.hp).toBe(original.tower - Math.round(effect.damage / 2));
    expect(air.hp).toBe(original.air);
  });

  it('takes a closer visible troop via a bounded turn, not a snap, and ends exactly once', () => {
    const { sim, rex, ground, air } = fixture();
    cast(sim);
    while (sim.tick < 100 && !sim.events.some(e => e.type === 'atomicBreath' && e.phase === 'fire')) sim.step();
    const first = sim.events.find((e): e is Breath => e.type === 'atomicBreath' && e.phase === 'fire')!;
    expect(first.target).toBe(ground.id);
    pin(ground, 21, 20);
    pin(air, 14.5, 14);
    const hp = air.hp;
    sim.step();
    const second = sim.events.find((e): e is Breath => e.type === 'atomicBreath' && e.phase === 'fire')!;
    expect(second.target).toBe(air.id);
    const dot = ((first.x2-first.x1)*(second.x2-second.x1)+(first.y2-first.y1)*(second.y2-second.y1))/(effect.range**2);
    expect(dot).toBeGreaterThan(0.997);
    expect(dot).toBeLessThan(0.999);
    expect(air.hp).toBe(hp);
    let ended = 0;
    for (let i = 0; i < ticks(effect.seconds) + 2; i++) {
      sim.step(); ended += sim.events.filter(e => e.type === 'atomicBreath' && e.phase === 'end').length;
    }
    expect(ended).toBe(1);
    expect(rex.atomicBreath).toBeUndefined();
    expect(air.hp).toBeLessThan(hp);
  });

  it('allows freeze to cancel the windup with no damage and never refunds or restarts', () => {
    const { sim, rex, ground } = fixture();
    const original = ground.hp;
    cast(sim);
    rex.frozen = ticks(1);
    sim.step();
    expect(sim.events.find(e => e.type === 'atomicBreath')).toMatchObject({ phase: 'end', ticksLeft: 0 });
    expect(rex.atomicBreath).toBeUndefined();
    for (let i = 0; i < 24; i++) {
      sim.step(); expect(sim.events.every(e => e.type !== 'atomicBreath')).toBe(true);
    }
    expect(ground.hp).toBe(original);
    expect(sim.canUseAbility(0, REX)).toMatchObject({ ok: false, reason: 'cooling down' });
  });

  it('stomps nearby ground troops without damaging flyers or towers via splash', () => {
    const { sim, rex, ground, air, tower } = fixture();
    const swarm = play(sim, 1, 'alienSwarm', 14, 34);
    pin(rex, 10, 14);
    rex.damage = 100; rex.cooldown = 0;
    pin(ground, 10, 16.5); pin(air, 11, 16.7);
    for (let i = 0; i < swarm.length; i++) pin(swarm[i], 11.3 + i * 0.45, 17);
    rex.targetId = ground.id;
    const hp = [ground.hp, ...swarm.map(e => e.hp), air.hp, tower.hp];
    sim.step();
    expect(sim.events.some(e => e.type === 'stomp' && e.team === 0)).toBe(true);
    expect(ground.hp).toBe(hp[0] - 100);
    expect(swarm[0].hp).toBeLessThan(hp[1]);
    expect(air.hp).toBe(hp.at(-2));
    expect(tower.hp).toBe(hp.at(-1));
  });

  it('is deterministic from same seed, commands, fixed targeting/headings and status', () => {
    const a = fixture(), b = fixture();
    cast(a.sim); cast(b.sim);
    for (let i = 0; i < 180; i++) {
      if (i === 20) for (const f of [a,b]) pin(f.air, 11.75, 17.8);
      if (i === 38) for (const f of [a,b]) pin(f.ground, 18, 18);
      a.sim.step(); b.sim.step();
      expect(a.sim.hash()).toBe(b.sim.hash());
      expect(a.sim.events).toEqual(b.sim.events);
    }
    expect(a.sim.log).toEqual(b.sim.log);
  });
  it('records and reruns an actual command-only cast with matching replay checkpoints', () => {
    const seed = Array.from({ length: 40 }, (_, i) => i).find(n => new Simulation({ ...opts, seed: n }).players[0].hand.includes(REX));
    const r = new ReplayRecorder({ ...opts, seed: seed! });
    for (let i = 0; i < 800 && r.sim.players[0].energy < CARDS[REX].cost * ENERGY_UNIT; i++) r.step();
    r.sim.queue({ type: 'play', tick: r.sim.tick, team: 0, card: REX, x: 10, y: 16 });
    r.step();
    for (let i = 0; i < 800 && !r.sim.canUseAbility(0, REX).ok; i++) r.step();
    expect(r.sim.canUseAbility(0, REX).ok).toBe(true);
    r.sim.queue({ type: 'ability', tick: r.sim.tick, team: 0, card: REX });
    let fire = 0;
    for (let i = 0; i < 160; i++) {
      r.step(); fire += r.sim.events.filter(e => e.type === 'atomicBreath' && e.phase === 'fire').length;
    }
    expect(fire).toBe(ticks(effect.seconds));
    const replay = r.finish();
    expect(replay.commands.map(c => c.type)).toEqual(['play', 'ability']);
    const verified = new ReplayRunner(replay).run();
    expect(verified?.ok).toBe(true);
    expect(verified?.sim.hash()).toBe(r.sim.hash());
  });
});


import { hashCode, type SecretCode, redeemCode, verifyReactorMigrationUnlock } from './codes';
import { newProfile } from './economy';
it('only valid queued Rex proof may grant it on first server migration', () => {
  const p = newProfile(19), n = Date.UTC(2026, 11, 6, 10);
  const example: SecretCode = { salt: 'unit-fixture', hash: hashCode('test-fixture-input', 'unit-fixture'), reward: { type: 'card', card: 'reactorRex' } };
  p.codes = [example.hash];
  expect(verifyReactorMigrationUnlock(p, [{ t: 'code', code: 'nope' }], n, [example])).toBe(false);
  expect(p.cards.reactorRex).toBeUndefined();
  expect(p.codes).toEqual([]);
  expect(verifyReactorMigrationUnlock(p, [{ t: 'code', code: 'test-fixture-input' }], n, [example])).toBe(true);
  expect(p.cards.reactorRex?.level).toBe(1);
  expect(redeemCode(p, 'test-fixture-input', [example], n)).toMatchObject({ ok: false, why: 'used' });
});
