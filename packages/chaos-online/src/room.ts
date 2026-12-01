// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH ONLINE - ONE ROOM (runs inside a Cloudflare Durable      ║
// ║  Object, but is plain TypeScript: time, randomness and sockets are    ║
// ║  passed in, so every rule here is unit-tested without Cloudflare).    ║
// ╚══════════════════════════════════════════════════════════════════════╝
// The room keeps its own copy of the match. It
//   - picks the seed,
//   - checks every move against the real game rules and drops illegal ones,
//   - confirms ticks once both players have promised no more moves for them
//     ("frames"), so both phones apply identical moves on identical ticks,
//   - compares state hashes every 5 s (a mismatch voids the match),
//   - re-runs both players' replays at the end and confirms the winner,
//   - gives a disconnected player 30 s to come back, else the opponent wins.
import {
  CARDS, decodeReplay, deckProblem, ReplayRunner, Simulation,
  type CardId, type Command, type Replay, type SimOptions, type Team,
} from '@games/chaos-core';
import { LIMITS, TokenBucket } from './limits';
import {
  EQUAL_LEVEL, HASH_EVERY, MAX_LEAD, PROTOCOL_VERSION,
  type ClientMsg, type ErrorCode, type Hello, type MatchStart, type NetCommand, type NetResult, type ReplayVerdict, type ServerMsg,
} from './protocol';

export interface RoomTimings {
  /** a room nobody joins is closed after this */
  expireMs: number;
  /** a dropped player has this long to come back */
  reconnectMs: number;
  /** how long the server waits for the players' replays after a match */
  replayWaitMs: number;
  /** "3, 2, 1" before a match */
  countdownMs: number;
  /** a finished room with nobody connected is deleted after this */
  closeAfterMs: number;
}

export const DEFAULT_TIMINGS: RoomTimings = {
  expireMs: 10 * 60_000,
  reconnectMs: 30_000,
  replayWaitMs: 15_000,
  countdownMs: 3_000,
  closeAfterMs: 30 * 60_000,
};

export interface RoomIO {
  send(team: Team, msg: ServerMsg): void;
  /** disconnect a player's socket(s) */
  close(team: Team, reason: string): void;
  /** a random 32-bit seed */
  rand32(): number;
  /** a random secret for rejoining */
  token(): string;
}

export type RoomStatus = 'new' | 'waiting' | 'playing' | 'ended' | 'void' | 'expired' | 'closed';

interface Player {
  name: string;
  token: string;
  deck: CardId[];
  levels: Partial<Record<CardId, number>>;
  towerLevel: number;
  connected: boolean;
  /** when the socket dropped (null = connected or never) */
  droppedAt: number | null;
  /** left on purpose: won't come back */
  left: boolean;
  /** the player promised no more moves for ticks <= horizon */
  horizon: number;
  /** next expected 'in' sequence number (-1 = take whatever comes next, after a restart) */
  nextSeq: number;
  buffer: Map<number, Extract<ClientMsg, { type: 'in' }>>;
  pending: Command[];
  msgs: TokenBucket;
  cmds: TokenBucket;
  emotes: TokenBucket;
  drops: number;
  rematch: boolean;
}

interface MatchState {
  n: number;
  options: SimOptions;
  names: [string, string];
  /** every tick <= H is confirmed and sent to both players */
  H: number;
  sim: Simulation;
  log: Command[];
  hashes: Record<number, string>;
  result: NetResult | null;
  verdicts: [ReplayVerdict, ReplayVerdict];
  runners: [ReplayRunner | null, ReplayRunner | null];
  verifyDeadline: number;
  resultSent: boolean;
}

/** what gets saved in Durable Object storage (enough to rebuild the room after a restart) */
export interface RoomSnapshot {
  v: 1;
  status: RoomStatus;
  code: string;
  createdAt: number;
  equal: boolean;
  matchCount: number;
  endedAt: number | null;
  players: Array<null | Pick<Player, 'name' | 'token' | 'deck' | 'levels' | 'towerLevel' | 'connected' | 'droppedAt' | 'left' | 'horizon' | 'rematch'>>;
  match: null | { n: number; options: SimOptions; names: [string, string]; H: number; log: Command[]; hashes: Record<number, string>; result: NetResult | null; verdicts: [ReplayVerdict, ReplayVerdict]; verifyDeadline: number; resultSent: boolean };
}

const other = (t: Team): Team => (t === 0 ? 1 : 0);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** JSON with sorted keys (field order must not matter when comparing) */
export function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${stable((x as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(x ?? null);
}

export function cleanName(x: unknown): string {
  const s = typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) : '';
  return s || 'Player';
}

export function checkDeck(deck: unknown): CardId[] | null {
  if (!Array.isArray(deck) || deck.length !== 8) return null;
  if (!deck.every((c) => typeof c === 'string' && Object.prototype.hasOwnProperty.call(CARDS, c))) return null;
  return deckProblem(deck as string[]) ? null : (deck as CardId[]).slice();
}

function cleanLevels(deck: CardId[], levels: unknown): Partial<Record<CardId, number>> {
  const out: Partial<Record<CardId, number>> = {};
  const src = levels && typeof levels === 'object' ? (levels as Record<string, unknown>) : {};
  for (const c of deck) { const v = src[c]; out[c] = isInt(v) ? Math.max(1, Math.min(10, v)) : 1; }
  return out;
}

/** Check a move's shape and round its position (untrusted input). Rules are checked later, at its tick. */
export function cleanCommand(c: unknown): NetCommand | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (!isInt(o.tick) || o.tick < 0) return null;
  const known = (x: unknown): x is CardId => typeof x === 'string' && Object.prototype.hasOwnProperty.call(CARDS, x);
  switch (o.type) {
    case 'play':
      if (!known(o.card) || !isNum(o.x) || !isNum(o.y) || Math.abs(o.x) > 100 || Math.abs(o.y) > 100) return null;
      return { tick: o.tick, type: 'play', card: o.card, x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100 };
    case 'ability':
      if (!known(o.card)) return null;
      // an aimed ability (Tempest Dive) carries the spot; anything odd there is dropped, not trusted
      if (isNum(o.x) && isNum(o.y) && Math.abs(o.x) <= 100 && Math.abs(o.y) <= 100) return { tick: o.tick, type: 'ability', card: o.card, x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100 };
      return { tick: o.tick, type: 'ability', card: o.card };
    case 'pickMod':
      return isInt(o.offerId) && (o.choice === 0 || o.choice === 1) ? { tick: o.tick, type: 'pickMod', offerId: o.offerId, choice: o.choice } : null;
    default:
      return null;
  }
}

function newPlayer(h: Hello, deck: CardId[], token: string): Player {
  return {
    name: cleanName(h.name), token, deck, levels: cleanLevels(deck, h.levels),
    towerLevel: isInt(h.towerLevel) ? Math.max(1, Math.min(14, h.towerLevel)) : 1,
    connected: true, droppedAt: null, left: false, horizon: -1, nextSeq: 0, buffer: new Map(), pending: [],
    msgs: new TokenBucket(LIMITS.messages.capacity, LIMITS.messages.perSecond),
    cmds: new TokenBucket(LIMITS.commands.capacity, LIMITS.commands.perSecond),
    emotes: new TokenBucket(LIMITS.emotes.capacity, LIMITS.emotes.perSecond),
    drops: 0, rematch: false,
  };
}

export class RoomCore {
  status: RoomStatus = 'new';
  code = '';
  createdAt = 0;
  equal = true;
  matchCount = 0;
  endedAt: number | null = null;
  players: [Player | null, Player | null] = [null, null];
  match: MatchState | null = null;
  private dirty = false;
  /** the time of the call being handled (time is always passed in) */
  private now = 0;

  constructor(private io: RoomIO, readonly timings: RoomTimings = DEFAULT_TIMINGS) {}

  /** true once after anything worth saving changed */
  takeDirty(): boolean { const d = this.dirty; this.dirty = false; return d; }

  /** the Worker reserves a fresh code for a new room */
  claim(code: string, now: number): boolean {
    this.now = now;
    if (this.status !== 'new') return false;
    this.status = 'waiting';
    this.code = code;
    this.createdAt = now;
    this.dirty = true;
    return true;
  }

  // ------------------------------------------------------------------ joining

  /** first message on a new socket: create / join / rejoin. Returns the player's team. */
  hello(raw: unknown, now: number): { ok: true; team: Team } | { ok: false; code: ErrorCode; message: string } {
    this.now = now;
    const fail = (code: ErrorCode, message: string) => ({ ok: false as const, code, message });
    const h = raw as Hello;
    if (!h || typeof h !== 'object' || h.type !== 'hello') return fail('bad_request', 'Expected hello.');
    if (h.v !== PROTOCOL_VERSION) return fail('version', 'Please reload the game: it was updated.');
    if (this.status === 'expired') return fail('expired', 'This room expired. Ask your friend for a new code.');
    if (this.status === 'closed') return fail('not_found', 'No room with that code.');

    if (h.mode === 'rejoin') {
      const team = this.players.findIndex((p) => p && typeof h.token === 'string' && p.token === h.token && !p.left);
      if (team < 0) return fail('not_found', 'That match is over.');
      const p = this.players[team]!;
      p.connected = true;
      p.droppedAt = null;
      this.sendRoom(team as Team);
      if (this.match) this.sendResume(team as Team);
      const o = this.players[other(team as Team)];
      if (o?.connected) this.io.send(other(team as Team), { type: 'peer', connected: true });
      this.dirty = true;
      return { ok: true, team: team as Team };
    }

    const deck = checkDeck(h.deck);
    if (!deck) return fail('bad_deck', 'Your deck has a card the server does not know. Pick 8 normal cards.');

    if (h.mode === 'create') {
      if (this.status === 'new') return fail('not_found', 'No room with that code.');
      if (this.players[0]) return fail('taken', 'That room is already taken.');
      this.players[0] = newPlayer(h, deck, this.io.token());
      this.equal = h.equal !== false;
      this.sendRoom(0);
      this.dirty = true;
      return { ok: true, team: 0 };
    }
    if (h.mode === 'join') {
      if (this.status === 'new' || !this.players[0]) return fail('not_found', 'No room with that code.');
      if (this.players[1] || this.status !== 'waiting') return fail('full', 'That room already has two players.');
      this.players[1] = newPlayer(h, deck, this.io.token());
      this.sendRoom(1);
      this.startMatch(now);
      return { ok: true, team: 1 };
    }
    return fail('bad_request', 'Unknown mode.');
  }

  private sendRoom(team: Team) {
    const p = this.players[team]!;
    this.io.send(team, {
      type: 'room', code: this.code, you: team, token: p.token, equal: this.equal,
      names: [this.players[0]?.name ?? null, this.players[1]?.name ?? null],
      expiresIn: Math.max(0, this.createdAt + this.timings.expireMs - this.now),
    });
  }

  private matchStart(team: Team): MatchStart {
    const m = this.match!;
    return { match: m.n, options: m.options, names: m.names, you: team, equal: this.equal };
  }

  private sendResume(team: Team) {
    const m = this.match!;
    const p = this.players[team]!;
    // the rejoining phone rebuilds the match from the confirmed moves and carries on
    p.nextSeq = -1;
    this.io.send(team, {
      type: 'resume', ...this.matchStart(team), cmds: m.log, upto: m.H, horizon: Math.max(p.horizon, m.H), seq: 0,
      ended: this.status === 'playing' ? null : m.result,
    });
    if (m.result && m.resultSent) this.io.send(team, { type: 'result', match: m.n, result: m.result, verified: this.verified(), replays: m.verdicts });
  }

  // ------------------------------------------------------------------ the match

  private startMatch(now: number) {
    const [a, b] = this.players as [Player, Player];
    const seed = this.io.rand32() >>> 0;
    const lv = (d: CardId[]) => Object.fromEntries(d.map((c) => [c, EQUAL_LEVEL])) as Partial<Record<CardId, number>>;
    const options: SimOptions = {
      seed,
      decks: [a.deck.slice(), b.deck.slice()],
      levels: this.equal ? [lv(a.deck), lv(b.deck)] : [{ ...a.levels }, { ...b.levels }],
      towerLevels: this.equal ? [EQUAL_LEVEL, EQUAL_LEVEL] : [a.towerLevel, b.towerLevel],
    };
    this.matchCount++;
    this.match = {
      n: this.matchCount, options, names: [a.name, b.name], H: -1, sim: new Simulation(options), log: [], hashes: {},
      result: null, verdicts: ['missing', 'missing'], runners: [null, null], verifyDeadline: 0, resultSent: false,
    };
    for (const p of [a, b]) { p.horizon = -1; p.nextSeq = 0; p.buffer.clear(); p.pending = []; p.rematch = false; p.drops = 0; }
    this.status = 'playing';
    this.endedAt = null;
    for (const t of [0, 1] as Team[]) this.io.send(t, { type: 'start', startIn: this.timings.countdownMs, ...this.matchStart(t) });
    this.dirty = true;
    void now;
  }

  /** a message from a player's socket */
  message(team: Team, raw: unknown, now: number) {
    this.now = now;
    const p = this.players[team];
    if (!p || !raw || typeof raw !== 'object') return;
    const msg = raw as ClientMsg;
    // over the limit: other messages are dropped, but a lockstep message never is
    // (a gap in its sequence would stall the match); a real flood gets disconnected instead
    if (!p.msgs.take(now)) { this.drop(team); if (msg.type !== 'in') return; }
    switch (msg.type) {
      case 'ping': if (isNum(msg.t)) this.io.send(team, { type: 'pong', t: msg.t }); return;
      case 'in': return this.onIn(team, msg);
      case 'hash': return this.onHash(team, msg);
      case 'emote': {
        if (typeof msg.id !== 'string' || !/^[a-z]{1,16}$/.test(msg.id) || !p.emotes.take(now)) return;
        this.io.send(other(team), { type: 'emote', id: msg.id, from: team });
        return;
      }
      case 'replay': return this.onReplay(team, msg);
      case 'rematch': {
        if (this.status !== 'ended' && this.status !== 'void') return;
        p.rematch = true;
        const want: [boolean, boolean] = [!!this.players[0]?.rematch, !!this.players[1]?.rematch];
        for (const t of [0, 1] as Team[]) this.io.send(t, { type: 'rematch', want });
        if (want[0] && want[1] && this.players.every((q) => q?.connected)) this.startMatch(now);
        return;
      }
      case 'leave': {
        p.left = true;
        p.connected = false;
        if (this.status === 'playing' && this.match) this.forfeit(team, now);
        else if (this.status === 'waiting') this.status = 'closed';
        if (this.players[other(team)]?.connected) this.io.send(other(team), { type: 'closed', reason: 'opponent_left' });
        this.io.close(team, 'left');
        this.dirty = true;
        return;
      }
    }
  }

  private drop(team: Team) {
    const p = this.players[team]!;
    if (++p.drops > LIMITS.kickAfterDrops) {
      this.io.send(team, { type: 'error', code: 'rate_limited', message: 'Too many messages.' });
      this.io.close(team, 'rate_limited');
    }
  }

  private onIn(team: Team, msg: Extract<ClientMsg, { type: 'in' }>) {
    const m = this.match, p = this.players[team]!;
    if (!m || this.status !== 'playing' || msg.m !== m.n || !isInt(msg.seq) || !isInt(msg.h)) return;
    if (p.nextSeq === -1) p.nextSeq = msg.seq; // first message after a restart / rejoin
    if (msg.seq < p.nextSeq) return; // a repeat
    if (msg.seq > p.nextSeq) { if (p.buffer.size < 64) p.buffer.set(msg.seq, msg); return; } // early: wait for the gap
    this.applyIn(team, msg);
    p.nextSeq++;
    for (let next = p.buffer.get(p.nextSeq); next; next = p.buffer.get(p.nextSeq)) {
      p.buffer.delete(p.nextSeq);
      this.applyIn(team, next);
      p.nextSeq++;
    }
    this.advance();
  }

  private applyIn(team: Team, msg: Extract<ClientMsg, { type: 'in' }>) {
    const m = this.match!, p = this.players[team]!;
    const now = this.now;
    const oldH = p.horizon;
    const h = Math.min(msg.h, Math.max(m.H, oldH) + MAX_LEAD);
    const cmds = Array.isArray(msg.cmds) ? msg.cmds.slice(0, 4) : [];
    for (const raw of cmds) {
      if (!p.cmds.take(now)) { this.drop(team); continue; }
      const c = cleanCommand(raw);
      if (!c || c.tick <= oldH || c.tick <= m.H || c.tick > h || p.pending.length >= 32) { this.drop(team); continue; }
      p.pending.push({ ...c, team } as Command);
    }
    if (h > p.horizon) p.horizon = h;
  }

  /** confirm every tick both players have promised, checking moves against the rules */
  private advance() {
    const m = this.match;
    const [a, b] = this.players;
    if (!m || !a || !b || this.status !== 'playing') return;
    const newH = Math.min(a.horizon, b.horizon);
    if (newH <= m.H) return;
    const from = m.H + 1;
    const sent: Command[] = [];
    for (let T = from; T <= newH; T++) {
      const sim = m.sim; // sim.tick === T here
      for (const team of [0, 1] as Team[]) {
        const p = this.players[team]!;
        const due = p.pending.filter((c) => c.tick === T);
        if (!due.length) continue;
        p.pending = p.pending.filter((c) => c.tick !== T);
        for (const c of due) {
          const ok = c.type === 'play' ? sim.canPlay(team, c.card, c.x, c.y).ok
            : c.type === 'ability' ? sim.canUseAbility(team, c.card).ok
              : sim.players[team].offer?.id === c.offerId;
          if (!ok) { p.drops++; continue; }
          sim.queue(c);
          sent.push(c);
        }
      }
      sim.step();
      m.H = T;
      if (sim.tick % HASH_EVERY === 0) m.hashes[sim.tick] = sim.hash();
      if (sim.tick % 400 === 0) this.dirty = true; // a safety save every 20 s of play
      if (sim.result) break;
    }
    // (saved every 20 s and on every disconnect, not every frame: storage writes are the scarce part of the free plan)
    m.log.push(...sent);
    for (const t of [0, 1] as Team[]) if (this.players[t]?.connected) this.io.send(t, { type: 'frame', m: m.n, from, upto: m.H, cmds: sent });
    if (m.sim.result) this.endMatch({ ...m.sim.result }, this.now);
  }

  private onHash(team: Team, msg: Extract<ClientMsg, { type: 'hash' }>) {
    const m = this.match;
    if (!m || msg.m !== m.n || !isInt(msg.tick) || typeof msg.hash !== 'string') return;
    const mine = m.hashes[msg.tick];
    if (mine === undefined || mine === msg.hash) return;
    // the two copies disagree: nobody can trust this match
    this.status = 'void';
    this.endedAt = this.now;
    for (const t of [0, 1] as Team[]) this.io.send(t, { type: 'void', m: m.n, reason: 'out_of_sync', tick: msg.tick });
    this.dirty = true;
    void team;
  }

  // ------------------------------------------------------------------ the end

  private endMatch(result: NetResult, now: number) {
    const m = this.match!;
    this.status = 'ended';
    this.endedAt = now;
    m.result = result;
    m.verdicts = ['checking', 'checking'];
    m.verifyDeadline = now + this.timings.replayWaitMs;
    this.dirty = true;
  }

  private forfeit(loser: Team, now: number) {
    const m = this.match!;
    this.status = 'ended';
    this.endedAt = now;
    const s = m.sim.players;
    m.result = { winner: other(loser), reason: 'opponent left', stars: [s[0].stars, s[1].stars], tick: m.sim.tick };
    m.verdicts = ['missing', 'missing'];
    this.sendResult();
  }

  private verified(): boolean {
    const m = this.match!;
    if (m.result?.reason === 'opponent left') return true; // decided by the server itself
    return m.verdicts.includes('ok') && !m.verdicts.includes('mismatch');
  }

  private sendResult() {
    const m = this.match!;
    m.resultSent = true;
    this.dirty = true;
    for (const t of [0, 1] as Team[]) this.io.send(t, { type: 'result', match: m.n, result: m.result!, verified: this.verified(), replays: m.verdicts });
  }

  private onReplay(team: Team, msg: Extract<ClientMsg, { type: 'replay' }>) {
    const m = this.match;
    if (!m || this.status !== 'ended' || msg.match !== m.n || m.resultSent || m.runners[team] || m.verdicts[team] !== 'checking') return;
    let r: Replay;
    try {
      if (typeof msg.data !== 'string' || msg.data.length > 300_000) throw new Error('too big');
      r = decodeReplay(msg.data);
    } catch { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
    // quick checks first: same match, same moves, same result as the server's own copy
    const same = stable(r.options) === stable(m.options) && stable(r.commands) === stable(m.log) && stable(r.result) === stable(m.sim.result);
    if (!same) { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
    // then re-run the whole match from the replay (spread over work() calls)
    try { m.runners[team] = new ReplayRunner(r); } catch { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
  }

  /** do some replay checking; returns true while there is more to do */
  work(now: number, budgetTicks = 600): boolean {
    this.now = now;
    const m = this.match;
    if (!m || m.resultSent) return false;
    for (const t of [0, 1] as Team[]) {
      const run = m.runners[t];
      if (!run) continue;
      const verdict = run.run(budgetTicks);
      if (verdict) { m.verdicts[t] = verdict.ok ? 'ok' : 'mismatch'; m.runners[t] = null; }
      return true;
    }
    this.maybeFinish(now);
    return false;
  }

  private maybeFinish(now: number) {
    const m = this.match!;
    if (m.resultSent || this.status !== 'ended') return;
    const busy = m.runners.some(Boolean);
    const waiting = m.verdicts.some((v) => v === 'checking') && now < m.verifyDeadline;
    if (busy || waiting) return;
    m.verdicts = m.verdicts.map((v) => (v === 'checking' ? 'missing' : v)) as [ReplayVerdict, ReplayVerdict];
    this.sendResult();
  }

  // ------------------------------------------------------------------ sockets and time

  disconnected(team: Team, now: number) {
    this.now = now;
    const p = this.players[team];
    if (!p || !p.connected) return;
    p.connected = false;
    p.droppedAt = now;
    const o = this.players[other(team)];
    if (this.status === 'playing' && o?.connected) this.io.send(other(team), { type: 'peer', connected: false, reconnectWithin: this.timings.reconnectMs });
    else if (o?.connected && (this.status === 'ended' || this.status === 'void')) this.io.send(other(team), { type: 'peer', connected: false });
    this.dirty = true;
  }

  /** timers: room expiry, reconnect deadlines, the replay wait, clean-up. Returns false once the room can be deleted. */
  tick(now: number): boolean {
    this.now = now;
    if (this.status === 'waiting' && !this.players[1] && now >= this.createdAt + this.timings.expireMs) {
      this.status = 'expired';
      this.endedAt = now;
      if (this.players[0]?.connected) { this.io.send(0, { type: 'closed', reason: 'expired' }); this.io.close(0, 'expired'); }
      this.dirty = true;
    }
    if (this.status === 'playing' && this.match) {
      for (const t of [0, 1] as Team[]) {
        const p = this.players[t];
        if (p && !p.connected && p.droppedAt !== null && now >= p.droppedAt + this.timings.reconnectMs) { this.forfeit(t, now); break; }
      }
    }
    if (this.status === 'ended' && this.match && !this.match.resultSent) { this.work(now, 600); this.maybeFinish(now); }
    const nobody = !this.players.some((p) => p?.connected);
    const doneAt = this.endedAt ?? this.createdAt;
    if (nobody && this.status !== 'playing' && this.status !== 'new' && now >= doneAt + this.timings.closeAfterMs) {
      this.status = 'closed';
      return false;
    }
    return true;
  }

  /** when tick() should run next (null = nothing scheduled) */
  nextDeadline(now: number): number | null {
    const ds: number[] = [];
    if (this.status === 'waiting' && !this.players[1]) ds.push(this.createdAt + this.timings.expireMs);
    if (this.status === 'playing') for (const p of this.players) if (p && !p.connected && p.droppedAt !== null) ds.push(p.droppedAt + this.timings.reconnectMs);
    if (this.status === 'ended' && this.match && !this.match.resultSent) ds.push(this.match.runners.some(Boolean) ? now : this.match.verifyDeadline);
    if (this.status !== 'playing' && this.status !== 'new' && this.status !== 'closed') ds.push((this.endedAt ?? this.createdAt) + this.timings.closeAfterMs);
    return ds.length ? Math.min(...ds) : null;
  }

  // ------------------------------------------------------------------ saving

  snapshot(): RoomSnapshot {
    const m = this.match;
    return {
      v: 1, status: this.status, code: this.code, createdAt: this.createdAt, equal: this.equal, matchCount: this.matchCount, endedAt: this.endedAt,
      players: this.players.map((p) => p && { name: p.name, token: p.token, deck: p.deck, levels: p.levels, towerLevel: p.towerLevel, connected: p.connected, droppedAt: p.droppedAt, left: p.left, horizon: p.horizon, rematch: p.rematch }),
      match: m && { n: m.n, options: m.options, names: m.names, H: m.H, log: m.log, hashes: m.hashes, result: m.result, verdicts: m.verdicts, verifyDeadline: m.verifyDeadline, resultSent: m.resultSent },
    };
  }

  /** rebuild after the Durable Object restarted (the match is re-simulated from its moves) */
  static restore(s: RoomSnapshot, io: RoomIO, timings: RoomTimings = DEFAULT_TIMINGS): RoomCore {
    const r = new RoomCore(io, timings);
    Object.assign(r, { status: s.status, code: s.code, createdAt: s.createdAt, equal: s.equal, matchCount: s.matchCount, endedAt: s.endedAt });
    r.players = s.players.map((p) => p && {
      ...newPlayer({ type: 'hello', v: PROTOCOL_VERSION, mode: 'join', code: s.code, name: p.name, deck: p.deck, levels: p.levels, towerLevel: p.towerLevel }, p.deck, p.token),
      levels: p.levels, connected: p.connected, droppedAt: p.droppedAt, left: p.left, horizon: p.horizon, rematch: p.rematch, nextSeq: -1,
    }) as [Player | null, Player | null];
    if (s.match) {
      const sim = new Simulation(s.match.options);
      for (const c of s.match.log) sim.queue({ ...c });
      while (sim.tick <= s.match.H && !sim.result) sim.step();
      r.match = { ...s.match, sim, runners: [null, null] };
      // horizons can't be behind what was already confirmed
      for (const p of r.players) if (p) p.horizon = Math.max(p.horizon, s.match.H);
    }
    return r;
  }
}
