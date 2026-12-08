/**
 * Reference transcript for a future Classic room, not RoomCore or LockstepClient
 * wiring. Its private packet and signature have no live protocol meaning.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ReplayRecorder, STARTER_DECK, decodeReplay, encodeReplay, playReplay, ticks, type Command, type Seat, type SimOptions } from '@games/chaos-core';
import { CLASSIC_PREVIEW_RULESET, CLASSIC_PREVIEW_WAVES } from '../../chaos-core/src/classicPreviewRules';
import { playClassicPreviewReplay } from '../../chaos-core/src/replay';
import { PROTOCOL_VERSION } from './protocol';

const MATCH = 55;
const T = ticks(CLASSIC_PREVIEW_WAVES[0].seconds);
const KEY_FIXTURE_ONLY = Buffer.alloc(32, 0x34);
type Play = Extract<Command, { type: 'play' }>;
type Pick = Extract<Command, { type: 'pickMod' }>;
type Choice = { match: number; epoch: number; offerId: number; index: number };
interface Frame {
  match: number; epoch: number; from: number; upto: number; cmds: Command[];
}
interface Snapshot {
  options: SimOptions; confirmed: number; cmds: Command[];
  openedAt: number; accepted: Array<{ seat: Seat; choice: Choice }>;
}

function options(seats: 2 | 4): SimOptions {
  return { seed: 25, decks: Array.from({ length: seats }, () => [...STARTER_DECK]), classicRuleset: CLASSIC_PREVIEW_RULESET };
}

function authTag(text: string) {
  return createHmac('sha256', KEY_FIXTURE_ONLY).update('classic-room-contract-test-only\0').update(text).digest();
}

function verifyFixtureReplay(text: string, signature: Buffer) {
  const expected = authTag(text);
  return signature.length === expected.length && timingSafeEqual(signature, expected) && playClassicPreviewReplay(decodeReplay(text)).ok;
}

/** Feed a reference confirmed frame to a real independent core+recorder. */
function applyFrame(rec: ReplayRecorder, frame: Frame) {
  expect(frame.match).toBe(MATCH);
  expect(frame.from).toBe(rec.sim.tick);
  while (rec.sim.tick <= frame.upto) {
    const tick = rec.sim.tick;
    const cmds = frame.cmds.filter((c) => c.tick === tick);
    const b = rec.sim.prepareClassicTick();
    if (b) {
      expect(b.barrierId).toBe(frame.epoch);
      expect(cmds).toHaveLength(b.seats.length);
      for (const [i, raw] of cmds.entries()) {
        const c = raw as Pick;
        expect([c.type, c.team, c.offerId]).toEqual(['pickMod', b.seats[i].seat, b.seats[i].offerId]);
        expect(rec.sim.submitClassicPreviewChoice({
          barrierId: b.barrierId, seat: c.team, offerId: c.offerId, choice: c.choice,
        })).toBe(true);
      }
    } else {
      for (const c of cmds) {
        expect(c.type).not.toBe('pickMod');
        rec.sim.queue(c);
      }
    }
    rec.step();
    expect(rec.sim.tick).toBe(tick + 1);
  }
}

class RoomContractFixture {
  readonly rec: ReplayRecorder;
  epoch = 0;
  #openedAt = 0;
  #accepted: Snapshot['accepted'] = [];

  constructor(readonly options: SimOptions) { this.rec = new ReplayRecorder(options); }
  get sim() { return this.rec.sim; }
  get confirmed() { return this.sim.tick - 1; }

  /** Trusted fixture horizon; speculative input that crosses a wave is not confirmed. */
  confirm(epoch: number, through: number, speculative: readonly Play[] = []): Frame | null {
    if (epoch !== this.epoch || this.sim.classicPreviewChoice) return null;
    const from = this.sim.tick;
    const logged = this.sim.log.length;
    while (this.sim.tick <= through && !this.sim.result) {
      const barrier = this.sim.prepareClassicTick();
      if (barrier) {
        this.epoch = barrier.barrierId;
        this.#openedAt = barrier.decisionTick;
        break;
      }
      for (const c of speculative.filter((p) => p.tick === this.sim.tick)) this.sim.queue(c);
      this.rec.step();
    }
    return from <= this.confirmed ? { match: MATCH, epoch, from, upto: this.confirmed, cmds: this.sim.log.slice(logged) } : null;
  }

  /** Only own option IDs/labels are serialized; this is not adversarial secrecy. */
  pauseFor(authenticatedSeat: Seat) {
    const b = this.sim.classicPreviewChoice;
    const offer = b?.seats.find((s) => s.seat === authenticatedSeat);
    if (!b || !offer) return null;
    return { match: MATCH, epoch: this.epoch, worldTick: b.worldTick, deadline: b.deadline,
      offerId: offer.offerId, options: offer.options, picked: offer.picked !== null };
  }

  choice(authenticatedSeat: Seat, choice: Choice): Frame | null {
    if (choice.match !== MATCH || choice.epoch !== this.epoch ||
        !this.sim.submitClassicPreviewChoice({
          barrierId: choice.epoch, seat: authenticatedSeat, offerId: choice.offerId, choice: choice.index,
        })) return null;
    this.#accepted.push({ seat: authenticatedSeat, choice: { ...choice } });
    return this.settle();
  }

  time(trustedNow: number): Frame | null {
    this.sim.advanceClassicPreviewClock(trustedNow);
    return this.settle();
  }

  private settle(): Frame | null {
    if (!this.sim.classicPreviewChoice?.resolved) return null;
    const t = this.sim.tick;
    const at = this.sim.log.length;
    this.rec.step();
    this.#accepted = [];
    return { match: MATCH, epoch: this.epoch, from: t, upto: t, cmds: this.sim.log.slice(at) };
  }

  /** Durable room-private data, not a rejoin payload or signed reward ticket. */
  snapshot(): Snapshot {
    if (!this.sim.classicPreviewChoice) throw new Error('Fixture snapshot requires a pending barrier');
    const snapshot = { options: this.options, confirmed: this.confirmed, cmds: this.sim.log,
      openedAt: this.#openedAt, accepted: this.#accepted };
    return structuredClone(snapshot);
  }
  static restore(snap: Snapshot) {
    const room = new RoomContractFixture(snap.options);
    applyFrame(room.rec, { match: MATCH, epoch: 0, from: 0, upto: snap.confirmed, cmds: snap.cmds });
    room.time(snap.openedAt);
    expect(room.confirm(0, snap.confirmed + 1)).toBeNull();
    for (const { seat, choice } of snap.accepted) expect(room.choice(seat, choice)).toBeNull();
    return room;
  }
}
function choose(room: RoomContractFixture, seat: Seat, index: number): Choice {
  const p = room.pauseFor(seat)!;
  return { match: p.match, epoch: p.epoch, offerId: p.offerId, index };
}

describe('test-only Classic room/replica contract on real core', () => {
  it('holds confirmation at T−1, ignores speculative crossing input and only serializes a seat’s own offer', () => {
    const room = new RoomContractFixture(options(2));
    const peer = new ReplayRecorder(room.options);
    room.time(500);
    const card = room.sim.players[0].hand.find((c) => room.sim.canPlay(0, c, 5, 12).ok)!;
    const play = (tick: number): Play => ({ type: 'play', team: 0, tick, card, x: 5, y: 12 });
    const before = room.confirm(0, T + 5, [play(T - 4), play(T), play(T + 2)])!;
    expect(before.upto).toBe(T - 1);
    expect(before.cmds).toEqual([play(T - 4)]);
    expect(room.confirm(0, T + 5)).toBeNull();
    expect(room.confirm(1, T + 5)).toBeNull();
    applyFrame(peer, before);
    expect(peer.sim.tick).toBe(T);
    expect(peer.sim.classicPreviewChoice).toBeNull();
    const visible = room.pauseFor(0)!;
    const other = room.pauseFor(1)!;
    expect(Object.keys(visible).sort()).toEqual(['deadline','epoch','match','offerId','options','picked','worldTick']);
    expect(visible.options).toEqual(room.sim.classicPreviewChoice!.seats[0].options);
    expect(visible.offerId).not.toBe(other.offerId);
    expect(room.pauseFor(2)).toBeNull();
    expect(room.choice(0, choose(room, 1, 1))).toBeNull();
    expect(room.pauseFor(0)?.picked).toBe(false);
    const hash = room.sim.hash();
    room.time(visible.deadline - 1);
    expect(room.sim.hash()).toBe(hash);
    expect(room.confirmed).toBe(T - 1);
  });

  it('settles one four-seat frame early, in seat order regardless of arrival, and peers agree', () => {
    const room = new RoomContractFixture(options(4));
    const prefix = room.confirm(0, T + 4)!;
    const clients = Array.from({ length: 4 }, () => new ReplayRecorder(room.options));
    for (const c of clients) applyFrame(c, prefix);
    for (const s of [3, 1, 2] as const) {
      expect(room.choice(s, choose(room, s, s % 2))).toBeNull();
      expect(room.confirmed).toBe(T - 1);
    }
    const resume = room.choice(0, choose(room, 0, 0))!;
    expect([resume.from, resume.upto]).toEqual([T, T]);
    expect(resume.cmds.map((c) => c.team)).toEqual([0, 1, 2, 3]);
    expect((resume.cmds as Pick[]).map((c) => c.choice)).toEqual([0, 1, 0, 1]);
    expect(room.time(100_000)).toBeNull();
    for (const c of clients) {
      applyFrame(c, resume);
      expect(c.sim.hash()).toBe(room.sim.hash());
    }
    expect(room.confirm(0, T + 4)).toBeNull();
    const next = room.confirm(1, T + 4)!;
    for (const c of clients) applyFrame(c, next);
    const body = encodeReplay(room.rec.finish());
    const tag = authTag(body);
    expect(verifyFixtureReplay(body, tag)).toBe(true);
    expect(verifyFixtureReplay(body.replace('"m",1,0', '"m",1,1'), tag)).toBe(false);
    const invalid = decodeReplay(body);
    [invalid.commands[0], invalid.commands[1]] = [invalid.commands[1], invalid.commands[0]];
    const signedButNoncanonical = encodeReplay(invalid);
    expect(verifyFixtureReplay(signedButNoncanonical, authTag(signedButNoncanonical))).toBe(false);
    expect(() => playReplay(decodeReplay(body))).toThrow('not supported');
    expect(PROTOCOL_VERSION).toBe(8);
    for (const c of clients) expect(encodeReplay(c.finish())).toBe(body);
  });

  it('restores a partially picked private barrier without extending the deadline or settling twice', () => {
    const room = new RoomContractFixture(options(2));
    room.time(500);
    const prefix = room.confirm(0, T + 5)!;
    const right = choose(room, 1, 1);
    const deadline = room.pauseFor(0)!.deadline;
    expect(room.choice(1, right)).toBeNull();
    expect(room.pauseFor(1)?.picked).toBe(true);
    const backup = room.snapshot();
    const restored = RoomContractFixture.restore(backup);
    expect(restored.confirmed).toBe(T - 1);
    expect(restored.time(deadline - 1)).toBeNull();
    expect(restored.pauseFor(0)?.picked).toBe(false);
    expect(restored.pauseFor(1)?.picked).toBe(true);
    expect(restored.pauseFor(0)?.deadline).toBe(deadline);

    const rejoiningPeer = new ReplayRecorder(restored.options);
    applyFrame(rejoiningPeer, prefix);
    const final = restored.time(deadline)!;
    expect((final.cmds as Pick[]).map((c) => [c.team, c.choice])).toEqual([[0, 0], [1, 1]]);
    expect(restored.choice(1, right)).toBeNull();
    expect(restored.time(deadline + 9)).toBeNull();
    applyFrame(rejoiningPeer, final);
    expect(rejoiningPeer.sim.hash()).toBe(restored.sim.hash());
    expect(encodeReplay(rejoiningPeer.finish())).toBe(encodeReplay(restored.rec.finish()));
  });
});
