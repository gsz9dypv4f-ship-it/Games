import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { STARTER_DECK } from '../economy';
import { decodeReplay, encodeReplay, playReplay, ReplayRecorder } from '../replay';
import { MOD_INTERVAL, type Command, type SimOptions, type Simulation } from '../sim';
import { CLASSIC_OFFLINE_FIXTURE_VERSION, ClassicOfflineDriver } from './classicOfflineDriver';

const boundary = MOD_INTERVAL + 1;
const options: SimOptions = {
  decks: [
    ['meteorStrike', 'rocketKid', ...STARTER_DECK.slice(0, 6)],
    ['junkGolem', ...STARTER_DECK.slice(0, 7)],
  ],
  seed: 25,
};
type Play = Extract<Command, { type: 'play' }>;
type Pick = Extract<Command, { type: 'pickMod' }>;
const play = (tick: number, team: 0 | 1, card: Play['card'], x: number, y: number): Play => ({
  type: 'play', tick, team, card, x, y,
});
const initialMoves = [
  play(boundary - 34, 0, 'rocketKid', 23.2, 24),
  play(boundary - 29, 0, 'meteorStrike', 23.2, 28),
  play(boundary - 25, 0, 'scrapBot', 5.8, 19),
  play(boundary - 20, 1, 'junkGolem', 23.2, 28.4),
];
const context = (epoch: number, fixtureVersion = CLASSIC_OFFLINE_FIXTURE_VERSION) => ({ fixtureVersion, epoch });

function create() {
  const driver = new ClassicOfflineDriver(options);
  for (const move of initialMoves) expect(driver.submitOrdinary(move, context(0))).toBe(true);
  while (driver.sim.tick < boundary) expect(driver.step()).toBe(true);
  expect(driver.sim.log).toEqual(initialMoves);
  return driver;
}

function observation(sim: Simulation) {
  const scrap = sim.entities.find((unit) => unit.card === 'scrapBot')!;
  const golem = sim.entities.find((unit) => unit.card === 'junkGolem')!;
  const shot = sim.projectiles.find((projectile) => projectile.sourceCard === 'rocketKid')!;
  return {
    ticks: sim.tick,
    hash: sim.hash(),
    energy: sim.players[0].energy,
    movingTroopY: scrap.y,
    stunnedTicks: golem.stunned,
    projectile: [shot.x, shot.y, shot.ticksLeft],
    log: structuredClone(sim.log),
  };
}

describe('Classic offline adapter on the real battle simulation', () => {
  it('holds active movement, energy, projectile and stun timers until exactly one world step resumes', () => {
    const driver = create();
    const world = observation(driver.sim);
    expect(driver.sim.entities.find((unit) => unit.card === 'scrapBot')!.py).toBeLessThan(world.movingTroopY);
    expect(world.stunnedTicks).toBeGreaterThan(1);
    expect(world.projectile[2]).toBeGreaterThan(1);
    // Synthetic 20 decision ticks; not a claim about original timeout.
    driver.openFromStockOffers(100, 20);
    driver.advanceDecisionClock(110);
    const b = driver.barrier!;
    expect(b.worldTick).toBe(boundary);
    expect(b.decisionTick).toBe(110);
    expect(driver.step()).toBe(false);
    expect(driver.settleAndStep()).toBe(false);
    expect(driver.submitChoice({ barrierId: b.barrierId, seat: 0, offerId: b.seats[0].offerId, choice: 1 }, context(1))).toBe(true);
    expect(observation(driver.sim)).toEqual(world);
    driver.advanceDecisionClock(120);
    expect(observation(driver.sim)).toEqual(world);
    expect(driver.barrier?.resolved?.map((x) => [x.seat, x.choice, x.automatic])).toEqual([[0, 1, false], [1, 0, true]]);
    expect(driver.settleAndStep()).toBe(true);
    expect(driver.settleAndStep()).toBe(false);
    const resumed = observation(driver.sim);
    expect(resumed.ticks).toBe(world.ticks + 1);
    expect(resumed.energy).toBe(world.energy + 1);
    expect(resumed.movingTroopY).toBeGreaterThan(world.movingTroopY);
    expect(resumed.stunnedTicks).toBe(world.stunnedTicks - 1);
    expect(resumed.projectile[2]).toBe(world.projectile[2] - 1);
    expect(resumed.projectile.slice(0, 2)).not.toEqual(world.projectile.slice(0, 2));
  });

  it('rejects old-epoch and prequeued crossing plays, and accepts only fresh post-resume input', () => {
    const driver = create();
    const crossing = play(boundary, 0, 'laserDrone', 5, 11);
    const inFlight = play(boundary + 4, 1, 'alienSwarm', 7, 42);
    expect(driver.submitOrdinary(crossing, context(0))).toBe(true);
    expect(driver.submitOrdinary(inFlight, context(0))).toBe(true);
    expect(driver.openFromStockOffers(50, 4)).toEqual([crossing, inFlight]);
    expect(driver.submitOrdinary(inFlight, context(1))).toBe(false);
    const b = driver.barrier!;
    const stale = { barrierId: b.barrierId, seat: 0, offerId: b.seats[0].offerId, choice: 1 };
    expect(driver.submitChoice(stale, context(0))).toBe(false);
    expect(driver.submitChoice(stale, context(1, 0))).toBe(false);
    driver.advanceDecisionClock(54);
    expect(driver.settleAndStep()).toBe(true);
    expect(driver.submitOrdinary(inFlight, context(0))).toBe(false);
    const seat = driver.sim.players[1];
    const card = seat.hand.find((c) => driver.sim.canPlay(1, c, 23, 40).ok)!;
    expect(card).toBeDefined();
    const fresh = play(boundary + 1, 1, card, 23, 40);
    expect(driver.submitOrdinary(fresh, context(1))).toBe(true);
    for (let i = 0; i < 5; i++) expect(driver.step()).toBe(true);
    expect(driver.sim.log.filter((cmd) => cmd.type === 'play')).toEqual([...initialMoves, fresh]);
  });

  it('encodes same-tick seat-ordered picks and reproduces log, hashes and world state on replay', () => {
    const early = create();
    const timed = create();
    early.openFromStockOffers(62, 20);
    timed.openFromStockOffers(201, 70);
    const issue = (driver: ClassicOfflineDriver, seat: number, choice: 0 | 1) => {
      const b = driver.barrier!;
      return driver.submitChoice({ barrierId: b.barrierId, seat, offerId: b.seats[seat].offerId, choice }, context(1));
    };
    expect(issue(early, 1, 0)).toBe(true);
    expect(issue(early, 0, 1)).toBe(true);
    expect(issue(timed, 0, 1)).toBe(true);
    timed.advanceDecisionClock(271);
    expect(early.settleAndStep()).toBe(true);
    expect(timed.settleAndStep()).toBe(true);
    const moves: Pick[] = [
      { team: 0, offerId: 1, choice: 1, type: 'pickMod', tick: boundary },
      { team: 1, offerId: 2, choice: 0, type: 'pickMod', tick: boundary },
    ];
    expect(early.sim.log).toEqual([...initialMoves, ...moves]);
    expect(timed.sim.log).toEqual(early.sim.log);
    for (let i = 0; i < 119; i++) { early.step(); timed.step(); }
    const replay = encodeReplay(early.finish());
    expect(encodeReplay(timed.finish())).toBe(replay);
    const decoded = playReplay(decodeReplay(replay));
    expect(decoded.ok).toBe(true);
    expect(decoded.sim.log).toEqual(early.sim.log);
    expect(decoded.sim.tick).toBe(early.sim.tick);
    expect(decoded.sim.hash()).toBe(early.sim.hash());
    expect(decoded.sim.players.map((p) => p.mods)).toEqual(early.sim.players.map((p) => p.mods));
    expect(decoded.sim.entities).toEqual(early.sim.entities);
    expect(decoded.sim.projectiles).toEqual(early.sim.projectiles);
  });

  it('leaves a pinned stock replay byte-for-byte unchanged when Classic is not used', () => {
    // Vector captured from the unmodified stock Recorder before adding this adapter.
    const stock = new ReplayRecorder(options);
    for (const move of initialMoves) stock.sim.queue(move);
    const bypass = create();
    expect(bypass.barrier).toBeNull();
    while (stock.sim.tick < boundary + 220) stock.step();
    while (bypass.sim.tick < boundary + 220) bypass.step();
    const bytes = encodeReplay(stock.finish());
    expect(stock.sim.hash()).toBe('65ad94d2');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe('78771a49b2aa7e62fc92538b71a74cc11cdc6adb351a280366f9eb9156d58d2d');
    expect(encodeReplay(bypass.finish())).toBe(bytes);
  });
});
