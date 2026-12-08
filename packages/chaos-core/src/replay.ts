// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH - REPLAYS (the base for online 1v1)                     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// A whole match is just: the match options (seed, decks, levels) + the list of
// commands each player sent, stamped with the tick they took effect.
// Re-running the simulation with the same inputs gives the identical match,
// on any device. Checkpoint hashes every CHECKPOINT ticks let a viewer (or an
// online peer / server) spot the exact moment two copies stop agreeing.
import { NEXT_CARD_IDS } from './expansionNextCatalogue';
import { MAX_MATCH_TICKS, Simulation, type Command, type MatchResult, type SimOptions } from './sim';

// bump whenever card stats or rules change how a recorded match plays out (v2: balance pass after the no-draw rule)
export const REPLAY_VERSION = 7;

/** Older records contain fixed decks and commands. Expansion cards require v6. */
export function supportedReplayVersion(replay: Pick<Replay,'v'|'options'>): boolean {
  if (replay.v === REPLAY_VERSION) return true;
  if (replay.v === 6) return Array.isArray(replay.options?.decks) && replay.options.decks.every(deck => Array.isArray(deck) && !deck.some(card => String(card) === 'titan'));
  if (replay.v !== 5 && !(replay.v === 4 && replay.options.evolutions === undefined)) return false;
  const decks = replay.options?.decks;
  return Array.isArray(decks) && decks.every(deck=>Array.isArray(deck)&&deck.every(card=>String(card)!=='titan'&&!NEXT_CARD_IDS.some(id=>id===card)));
}
export const CHECKPOINT = 100; // ticks (5 s)

export interface Replay {
  v: number;
  options: SimOptions;
  commands: Command[];
  /** state hash at every CHECKPOINT ticks, and at the end */
  checkpoints: Array<{ tick: number; hash: string }>;
  result: MatchResult | null;
  ticks: number;
}

/** Wraps a simulation and records everything needed to replay it. */
export class ReplayRecorder {
  readonly sim: Simulation;
  private checkpoints: Array<{ tick: number; hash: string }> = [];
  constructor(readonly options: SimOptions) {
    this.sim = new Simulation(cloneOptions(options));
  }
  /** advance one tick (call controllers / queue commands before this) */
  step() {
    this.sim.step();
    if (this.sim.tick % CHECKPOINT === 0) this.checkpoints.push({ tick: this.sim.tick, hash: this.sim.hash() });
  }
  finish(): Replay {
    return {
      v: REPLAY_VERSION,
      options: cloneOptions(this.options),
      commands: this.sim.log.map((c) => ({ ...c })),
      checkpoints: [...this.checkpoints, { tick: this.sim.tick, hash: this.sim.hash() }],
      result: this.sim.result ? JSON.parse(JSON.stringify(this.sim.result)) : null,
      ticks: this.sim.tick,
    };
  }
}

export type ReplayCheck = { ok: true; sim: Simulation } | { ok: false; sim: Simulation; divergedAt: number; reason: string };

/** Replays a match a slice at a time (so a server can spread the work over
 *  several short requests). Call run() until it returns a ReplayCheck. */
export class ReplayRunner {
  readonly sim: Simulation;
  private want: Map<number, string>;
  private limit: number;
  constructor(readonly replay: Replay, private onTick?: (sim: Simulation) => void) {
    if (!supportedReplayVersion(replay)) throw new Error(`Replay version ${replay.v} is not supported`);
    this.sim = new Simulation(cloneOptions(replay.options));
    for (const c of replay.commands) this.sim.queue({ ...c });
    this.want = new Map(replay.checkpoints.map((c) => [c.tick, c.hash]));
    this.limit = Math.max(replay.ticks, 0) || MAX_MATCH_TICKS;
  }
  /** advance up to maxTicks; returns the verdict when finished, else null */
  run(maxTicks = Infinity): ReplayCheck | null {
    const sim = this.sim;
    for (let n = 0; n < maxTicks; n++) {
      if (!(sim.tick < this.limit && !sim.result)) return this.finish();
      sim.step();
      this.onTick?.(sim);
      const h = this.want.get(sim.tick);
      if (h !== undefined && h !== sim.hash()) return { ok: false, sim, divergedAt: sim.tick, reason: 'state hash differs' };
    }
    return sim.tick < this.limit && !sim.result ? null : this.finish();
  }
  private finish(): ReplayCheck {
    const sim = this.sim, r = this.replay;
    const last = r.checkpoints[r.checkpoints.length - 1];
    if (last && last.tick === sim.tick && last.hash !== sim.hash()) return { ok: false, sim, divergedAt: sim.tick, reason: 'final state differs' };
    if (JSON.stringify(sim.result) !== JSON.stringify(r.result)) return { ok: false, sim, divergedAt: sim.tick, reason: 'result differs' };
    return { ok: true, sim };
  }
}

/** Play a replay back. `onTick` runs after every tick (to draw it, for example). */
export function playReplay(r: Replay, onTick?: (sim: Simulation) => void): ReplayCheck {
  return new ReplayRunner(r, onTick).run()!;
}

// ---- compact text form (to save, share or send) ----

const TYPE = { play: 'p', pickMod: 'm', ability: 'a' } as const;

/** Encode as compact JSON: commands become short arrays, positions keep 2 decimals at most. */
export function encodeReplay(r: Replay): string {
  const cmds = r.commands.map((c) =>
    c.type === 'play' ? [c.tick, c.team, TYPE.play, c.card, c.x, c.y]
      : c.type === 'pickMod' ? [c.tick, c.team, TYPE.pickMod, c.offerId, c.choice]
        : c.x !== undefined && c.y !== undefined ? [c.tick, c.team, TYPE.ability, c.card, c.x, c.y] : [c.tick, c.team, TYPE.ability, c.card]);
  return JSON.stringify({ v: r.v, o: r.options, c: cmds, k: r.checkpoints.map((k) => [k.tick, k.hash]), r: r.result, t: r.ticks });
}

export function decodeReplay(text: string): Replay {
  const o = JSON.parse(text) as { v: number; o: SimOptions; c: unknown[][]; k: Array<[number, string]>; r: MatchResult | null; t: number };
  const commands: Command[] = o.c.map((a) => {
    const [tick, team, t] = a as [number, 0 | 1, string];
    if (t === TYPE.play) return { tick, team, type: 'play', card: a[3] as never, x: a[4] as number, y: a[5] as number };
    if (t === TYPE.pickMod) return { tick, team, type: 'pickMod', offerId: a[3] as number, choice: a[4] as 0 | 1 | 2 };
    if (t === TYPE.ability) return a.length >= 6 ? { tick, team, type: 'ability', card: a[3] as never, x: a[4] as number, y: a[5] as number } : { tick, team, type: 'ability', card: a[3] as never };
    throw new Error('bad command');
  });
  return { v: o.v, options: o.o, commands, checkpoints: o.k.map(([tick, hash]) => ({ tick, hash })), result: o.r, ticks: o.t };
}

function cloneOptions(o: SimOptions): SimOptions {
  return JSON.parse(JSON.stringify(o)) as SimOptions;
}
