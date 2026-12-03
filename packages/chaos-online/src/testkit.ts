// Test kit: a room + two lockstep phones over a simulated network, in virtual time.
// Each phone is played by a bot. The network can add delay, jitter and reordering.
import { Bot, Rng, type CardId, type Team } from '@games/chaos-core';
import { LockstepClient } from './lockstep';
import { framePace, type Pacer } from './pacing';
import { PROTOCOL_VERSION, type ClientMsg, type Hello, type MoveRequest, type ServerMsg } from './protocol';
import { RoomCore, type OnlineResult, type RoomTimings, DEFAULT_TIMINGS } from './room';

export interface NetConfig {
  delayMs: number; jitterMs: number; reorder: number; seed: number;
  /** chance a message is "lost": like TCP, it's resent 300-500 ms later and everything behind it waits */
  loss?: number;
}
export const PERFECT: NetConfig = { delayMs: 1, jitterMs: 0, reorder: 0, seed: 1 };

export const DECK_A: CardId[] = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];
export const DECK_B: CardId[] = ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'turret', 'alienSwarm', 'plasmaBomb', 'raptorRider'];

export const hello = (mode: Hello['mode'], deck: CardId[], extra: Partial<Hello> = {}): Hello =>
  ({ type: 'hello', v: PROTOCOL_VERSION, mode, code: 'ABCDEF', name: mode === 'create' ? 'Ana' : 'Ben', deck, levels: {}, towerLevel: 3, ...extra });

interface Phone {
  team: Team;
  inbox: ServerMsg[];
  client: LockstepClient | null;
  bot: Bot | null;
  connected: boolean;
  token: string;
  lastStep: number;
  pings: number[];
  emotes: string[];
  /** frame mode: carried-over time and smoothness stats */
  acc: number;
  stats: FrameStats;
  results: Array<Extract<ServerMsg, { type: 'result' }>>;
  voided: boolean;
  closed: string[];
  replaySent: number;
}

/** how a 60 fps phone's match looked, frame by frame (frame mode) */
export interface FrameStats {
  frames: number;
  /** frames that wanted to move on but had no confirmed tick (the picture froze) */
  starved: number;
  /** longest freeze, ms */
  longestFreezeMs: number;
  /** frames that played more than 2 ticks at once (units visibly jump) */
  jumps: number;
  /** most ticks played in a single frame */
  maxSteps: number;
  /** frames where the drawing ran past the last tick (overshoot, then snap back) */
  overshoot: number;
  freezeRun: number;
}
const newStats = (): FrameStats => ({ frames: 0, starved: 0, longestFreezeMs: 0, jumps: 0, maxSteps: 0, overshoot: 0, freezeRun: 0 });

export class World {
  /** null: the classic 20 steps/s test stepping; else each phone draws 60 frames/s paced like the game */
  pacer: Pacer | null = null;
  now = 1_000_000;
  private q: Array<{ at: number; n: number; fn: () => void }> = [];
  private n = 0;
  private rng: Rng;
  room: RoomCore;
  phones: [Phone, Phone];
  log: string[] = [];
  /** verified 1v1 results the room handed to the player directory */
  reports: OnlineResult[] = [];
  private tokens = 0;
  private seeds: Rng;

  constructor(readonly net: NetConfig = PERFECT, timings: RoomTimings = DEFAULT_TIMINGS, readonly bots = true) {
    this.rng = new Rng(net.seed);
    this.seeds = new Rng(net.seed * 7 + 3);
    const mk = (team: Team): Phone => ({ team, inbox: [], client: null, bot: null, connected: false, token: '', lastStep: 0, pings: [], emotes: [], results: [], voided: false, closed: [], replaySent: 0, acc: 0, stats: newStats() });
    this.phones = [mk(0), mk(1)];
    this.room = new RoomCore({
      send: (t, m) => this.toPhone(t as Team, m),
      close: (t, reason) => { this.phones[t as Team].closed.push(reason); },
      rand32: () => this.seeds.nextU32(),
      token: () => `token-${++this.tokens}`,
      report: (r) => { this.reports.push(r); },
    }, timings);
  }

  /** run fn after the simulated network delay (jitter / reorder included) */
  private holdUntil = new Map<string, number>();
  private wire(fn: () => void, lane = '') {
    const { delayMs, jitterMs, reorder, loss = 0 } = this.net;
    let d = delayMs + this.rng.next() * jitterMs;
    if (this.rng.next() < reorder) d += this.rng.next() * 150; // this one overtakes / gets overtaken
    if (loss > 0) {
      // a lost packet is resent after a timeout and, on one connection, nothing overtakes it
      if (this.rng.next() < loss) d += 300 + this.rng.next() * 200;
      const at = Math.max(this.now + d, this.holdUntil.get(lane) ?? 0);
      this.holdUntil.set(lane, at);
      this.at(at, fn);
      return;
    }
    this.at(this.now + d, fn);
  }

  at(t: number, fn: () => void) { this.q.push({ at: t, n: this.n++, fn }); }

  private toPhone(team: Team, m: ServerMsg) {
    const copy = JSON.parse(JSON.stringify(m)) as ServerMsg;
    this.wire(() => { if (this.phones[team].connected) this.receive(team, copy); }, `down${team}`);
  }

  toRoom(team: Team, m: ClientMsg) {
    const copy = JSON.parse(JSON.stringify(m)) as ClientMsg;
    this.wire(() => { if (this.phones[team].connected) this.room.message(team, copy, this.now); }, `up${team}`);
  }

  connect(team: Team, h: Hello) {
    this.phones[team].connected = true;
    const r = this.room.hello(JSON.parse(JSON.stringify(h)), this.now);
    if (!r.ok) { this.phones[team].connected = false; return r; }
    return r;
  }

  disconnect(team: Team) {
    this.phones[team].connected = false;
    this.room.disconnected(team, this.now);
  }

  private receive(team: Team, m: ServerMsg) {
    const p = this.phones[team];
    p.inbox.push(m);
    const send = (msg: ClientMsg) => this.toRoom(team, msg);
    switch (m.type) {
      case 'room': p.token = m.token; break;
      case 'start':
        p.client = new LockstepClient(m.match, m.options, m.you, send);
        p.bot = this.bots ? new Bot(m.you, 'strong', 99 + team) : null;
        p.lastStep = this.now + m.startIn;
        break;
      case 'resume':
        if (this.rejoinInPlace && p.client && p.client.match === m.match) { p.client.rejoined(m); break; }
        p.client = LockstepClient.resume(m.match, m.options, m.you, send, m);
        p.bot = this.bots ? new Bot(m.you, 'strong', 99 + team) : null;
        p.lastStep = this.now;
        break;
      case 'frame': p.client?.onFrame(m); break;
      case 'pong': p.pings.push(this.now - m.t); p.client?.setPing(this.now - m.t); break;
      case 'emote': p.emotes.push(m.id); break;
      case 'result': p.results.push(m); break;
      case 'void': p.voided = true; break;
    }
  }

  /** each phone: think + step at 20 ticks/s of virtual time; ping every 2 s */
  private phoneTick(team: Team) {
    const p = this.phones[team];
    const c = p.client;
    if (!p.connected || !c || this.now < p.lastStep) return;
    if (c.sim.result) { this.sendReplay(team); return; }
    if (this.bots && p.bot) {
      for (const cmd of p.bot.think(c.sim)) {
        const flying = c.inFlight();
        if (cmd.type !== 'play' && flying.some((f) => f.type === cmd.type)) continue;
        const { tick: _t, team: _team, ...move } = cmd;
        c.issue(move as MoveRequest);
      }
    }
    c.flush(); // promise the next ticks even while waiting (it's what lets the match start)
    let n = 0;
    while (this.now - p.lastStep >= 50 && c.canStep() && n < 3) { c.step(); p.lastStep += 50; n++; }
    c.flush();
    if (this.now - p.lastStep > 150) p.lastStep = this.now - 150; // stalled: don't build up a huge backlog
    this.sendReplay(team);
  }

  /** frame mode: one 60 fps frame on a phone, paced exactly like the game (framePace) */
  private phoneFrame(team: Team) {
    const p = this.phones[team];
    const c = p.client;
    if (!p.connected || !c) return;
    if (c.sim.result) { this.sendReplay(team); return; }
    if (this.bots && p.bot) {
      for (const cmd of p.bot.think(c.sim)) {
        const flying = c.inFlight();
        if (cmd.type !== 'play' && flying.some((f) => f.type === cmd.type)) continue;
        const { tick: _t, team: _team, ...move } = cmd;
        c.issue(move as MoveRequest);
      }
    }
    c.flush();
    const available = Math.max(0, c.confirmed - c.sim.tick + 1);
    const r = framePace(p.acc, 1 / 60, available, c.delay, 1, this.pacer!);
    for (let i = 0; i < r.steps && c.canStep(); i++) c.step();
    p.acc = r.acc;
    if (this.pacer === 'smooth') c.noteFrame(r.starved);
    c.flush();
    const st = p.stats;
    st.frames++;
    if (r.starved) { st.starved++; st.freezeRun++; st.longestFreezeMs = Math.max(st.longestFreezeMs, Math.round(st.freezeRun * 1000 / 60)); } else st.freezeRun = 0;
    if (r.steps > 2) st.jumps++;
    st.maxSteps = Math.max(st.maxSteps, r.steps);
    if (r.alpha > 1.001) st.overshoot++;
    this.sendReplay(team);
  }

  private sendReplay(team: Team) {
    const p = this.phones[team], c = p.client!;
    if (!c.sim.result || p.replaySent === c.match || !this.autoReplay) return;
    p.replaySent = c.match;
    this.toRoom(team, { type: 'replay', match: c.match, data: this.tamper?.(team, c.replayText()) ?? c.replayText() });
  }
  autoReplay = true;
  /** a reconnecting phone keeps its match and catches up (like the game does on the same page) */
  rejoinInPlace = false;
  tamper: ((team: Team, data: string) => string) | null = null;

  /** run the world for ms of virtual time */
  run(ms: number, until?: () => boolean) {
    const end = this.now + ms;
    let nextFrame = this.now;
    let nextPing = this.now;
    while (this.now < end) {
      if (until?.()) return true;
      // deliver everything due before the next 10 ms slice
      const slice = Math.min(end, this.now + 10);
      this.q.sort((a, b) => a.at - b.at || a.n - b.n);
      while (this.q.length && this.q[0].at <= slice) { const e = this.q.shift()!; this.now = Math.max(this.now, e.at); e.fn(); }
      this.now = slice;
      if (this.pacer) {
        if (this.now >= nextFrame) { nextFrame += 1000 / 60; this.phoneFrame(0); this.phoneFrame(1); }
      } else if (this.now >= nextFrame) { nextFrame += 50; this.phoneTick(0); this.phoneTick(1); }
      if (this.now >= nextPing) { nextPing += 2000; for (const t of [0, 1] as Team[]) if (this.phones[t].connected) this.toRoom(t, { type: 'ping', t: this.now }); }
      const d = this.room.nextDeadline(this.now);
      if (d !== null && d <= this.now) this.room.tick(this.now);
    }
    return until?.() ?? false;
  }

  /** both phones in a fresh room, match started */
  start(equal = true, accounts: [string | undefined, string | undefined] = [undefined, undefined]) {
    this.room.claim('ABCDEF', this.now);
    this.connect(0, hello('create', DECK_A, { equal, accountId: accounts[0] }));
    this.connect(1, hello('join', DECK_B, { accountId: accounts[1] }));
    this.run(100);
  }
}
