// The phone's side of lockstep (plain TypeScript; the game wires it to a socket).
//
// - Moves are stamped `delay` ticks in the future (150-500 ms, from the measured
//   ping), so they reach the other phone before that tick is simulated.
// - Each step also sends a "horizon": a promise of no more moves up to that tick.
// - The simulation may only step tick T once the server's frames cover T.
//   If the opponent's promises are late, this phone simply waits.
import { REPLAY_VERSION, Simulation, encodeReplay, type Command, type Replay, type SimOptions, type Seat } from '@games/chaos-core';
import { HASH_EVERY, MAX_LEAD, type ClientMsg, type MoveRequest, type ServerMsg } from './protocol';

type Frame = Extract<ServerMsg, { type: 'frame' }>;

export interface SentMove {
  cmd: Command;
  /** sent = waiting for its tick; ok = applied; dropped = the server refused it */
  status: 'sent' | 'ok' | 'dropped';
}

export function delayFor(rttMs: number, jitterMs = 0): number {
  return Math.max(3, Math.min(10, Math.ceil((rttMs + 2 * jitterMs) / 50) + 1));
}

export class LockstepClient {
  readonly sim: Simulation;
  /** ticks between pressing a card and it landing (adaptive) */
  delay = 3;
  /** highest tick promised to the server */
  lastH = -1;
  private seq = 0;
  /** every tick <= confirmed is known from the server */
  confirmed = -1;
  private early = new Map<number, Frame>();
  private outbox: MoveRequest[] = [];
  readonly moves: SentMove[] = [];
  readonly checkpoints: Array<{ tick: number; hash: string }> = [];

  constructor(readonly match: number, readonly options: SimOptions, readonly you: Seat, private send: (m: ClientMsg) => void) {
    this.sim = new Simulation(JSON.parse(JSON.stringify(options)));
  }

  /** rebuild after a reconnect / page reload from the server's confirmed moves */
  static resume(match: number, options: SimOptions, you: Seat, send: (m: ClientMsg) => void, r: { cmds: Command[]; upto: number; horizon: number; seq: number }): LockstepClient {
    const c = new LockstepClient(match, options, you, send);
    for (const cmd of r.cmds) c.sim.queue({ ...cmd });
    while (c.sim.tick <= r.upto && !c.sim.result) c.stepQuiet();
    c.confirmed = r.upto;
    c.lastH = r.horizon;
    c.seq = r.seq;
    return c;
  }

  /** never use a shorter input delay than this (tests raise it; the server allows up to MAX_LEAD) */
  minDelay = 3;

  /** Back after a dropped connection on the same page: take the moves we missed, and
   *  restart our promises from what the server actually received (messages sent
   *  while offline were lost; without this both sides would wait for each other). */
  rejoined(r: { cmds: Command[]; upto: number; horizon: number }) {
    this.onFrame({ type: 'frame', m: this.match, from: this.confirmed + 1, upto: r.upto, cmds: r.cmds.filter((c) => c.tick > this.confirmed) });
    this.lastH = r.horizon;
    this.outbox = [];
  }

  private rtt = 0;
  private jitter = 0;
  /** extra input delay (ticks) learnt from freezes on this connection */
  boost = 0;
  private starveScore = 0;
  private calmFrames = 0;

  setPing(rttMs: number, jitterMs = 0) {
    this.rtt = rttMs;
    this.jitter = jitterMs;
    this.applyDelay();
  }

  /** The frame pacer reports each frame: repeated freezes (the other phone's moves
   *  arriving too late, e.g. lost packets on mobile) raise the input delay a tick at a
   *  time, so cards take a little longer to land but the picture keeps moving; after
   *  ~20 calm seconds it comes back down one tick at a time. */
  noteFrame(starved: boolean) {
    if (starved) {
      this.calmFrames = 0;
      this.starveScore += 1;
      if (this.starveScore >= 6 && this.boost < 6) { this.boost++; this.starveScore = 0; this.applyDelay(); }
    } else {
      this.starveScore = Math.max(0, this.starveScore - 0.02);
      if (++this.calmFrames > 60 * 20 && this.boost > 0) { this.boost--; this.calmFrames = 0; this.applyDelay(); }
    }
  }

  private applyDelay() {
    this.delay = Math.max(this.minDelay, Math.min(MAX_LEAD - 4, delayFor(this.rtt, this.jitter) + this.boost));
  }

  /** the player pressed something */
  issue(move: MoveRequest) {
    if (this.sim.result) return;
    this.outbox.push(move);
    this.flush();
  }

  /** send pending moves + the newest promise */
  flush() {
    if (this.sim.result) return;
    let h = Math.max(this.lastH, this.sim.tick + this.delay);
    if (this.outbox.length && h <= this.lastH) h = this.lastH + 1;
    if (h === this.lastH && !this.outbox.length) return;
    const cmds = this.outbox.map((m) => ({ ...m, tick: h }));
    this.outbox = [];
    for (const c of cmds) this.moves.push({ cmd: { ...c, team: this.you } as Command, status: 'sent' });
    this.send({ type: 'in', m: this.match, seq: this.seq++, h, cmds: cmds.length ? cmds : undefined });
    this.lastH = h;
  }

  /** a frame from the server (frames may arrive late or out of order) */
  onFrame(f: Frame) {
    if (f.m !== this.match || f.upto <= this.confirmed) return;
    this.early.set(f.from, f);
    for (let next = this.takeNext(); next; next = this.takeNext()) {
      for (const c of next.cmds) if (c.tick > this.confirmed) this.sim.queue({ ...c });
      this.confirmed = next.upto;
    }
    // settle my own moves whose tick is now confirmed
    for (const m of this.moves) {
      if (m.status !== 'sent' || m.cmd.tick > this.confirmed) continue;
      m.status = this.sim.log.some((c) => sameMove(c, m.cmd)) || this.queuedHas(m.cmd) ? 'ok' : 'dropped';
    }
  }

  private queuedHas(cmd: Command) {
    // a confirmed move that hasn't been simulated yet sits in the sim's queue
    return (this.sim as unknown as { pending: Command[] }).pending.some((c) => sameMove(c, cmd));
  }

  private takeNext(): Frame | null {
    // the frame that continues right after what we know (or overlaps it)
    for (const [from, f] of this.early) {
      if (f.upto <= this.confirmed) { this.early.delete(from); continue; }
      if (from <= this.confirmed + 1) { this.early.delete(from); return f; }
    }
    return null;
  }

  /** may the next tick be simulated? */
  canStep() {
    return !this.sim.result && this.sim.tick <= this.confirmed;
  }

  /** simulate one tick (only when canStep()). Call flush() after the frame's steps. */
  step() {
    this.stepQuiet(true);
  }

  private stepQuiet(report = false) {
    this.sim.step();
    if (this.sim.tick % HASH_EVERY === 0) {
      const hash = this.sim.hash();
      this.checkpoints.push({ tick: this.sim.tick, hash });
      if (report) this.send({ type: 'hash', m: this.match, tick: this.sim.tick, hash });
    }
  }

  /** moves I sent that haven't landed yet (cards in flight: hide them from the hand, show a ghost) */
  inFlight(): Command[] {
    return this.moves.filter((m) => m.status === 'sent').map((m) => m.cmd);
  }

  /** the whole match as a replay (sent to the server for checking at the end) */
  replay(): Replay {
    return {
      v: REPLAY_VERSION, options: JSON.parse(JSON.stringify(this.options)), commands: this.sim.log.map((c) => ({ ...c })),
      checkpoints: [...this.checkpoints, { tick: this.sim.tick, hash: this.sim.hash() }],
      result: this.sim.result ? JSON.parse(JSON.stringify(this.sim.result)) : null, ticks: this.sim.tick,
    };
  }

  replayText(): string {
    return encodeReplay(this.replay());
  }
}

export function sameMove(a: Command, b: Command): boolean {
  if (a.tick !== b.tick || a.team !== b.team || a.type !== b.type) return false;
  if (a.type === 'play' && b.type === 'play') return a.card === b.card && Math.abs(a.x - b.x) < 0.006 && Math.abs(a.y - b.y) < 0.006;
  if (a.type === 'ability' && b.type === 'ability') return a.card === b.card;
  if (a.type === 'pickMod' && b.type === 'pickMod') return a.offerId === b.offerId && a.choice === b.choice;
  return false;
}
