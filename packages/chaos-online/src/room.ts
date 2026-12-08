import { collectMasteryPlays, countQuestEvents, masteryStar, isEarnableEmote, isFreeEmote, type MasteryBattleCounts, type MasteryStarLoadout, type QuestBattleCounters } from '@games/chaos-core';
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
// 2v2 rooms (4 seats: 0 + 2 vs 1 + 3): the host starts when ready and bots fill any empty
// seat; the room runs those bots itself (their moves go out in the frames like anyone's),
// and a player who leaves or drops is replaced by a bot until they come back.
import {
  isEvolutionId, type EvolutionId, ARENA, autoDraftPick, Bot, botSkillFor, CARDS, dist2, DRAFT_ROUNDS, draftPairs, eventDeck, eventRotation, EVENT_LEVEL, finishDraftRound, isChaosEventRules, laneOf, newEventDraft, type EventDraft, decodeReplay, deckProblem, makeBotOpponent, REPLAY_VERSION, ReplayRunner, seatTeam, Simulation, TICK_RATE,
  type BotSkill, type BotState, type CardId, type Command, type Replay, type Seat, type SimOptions, type Team,
} from '@games/chaos-core';
import { LIMITS, TokenBucket } from './limits';
import {
  EQUAL_LEVEL, HASH_EVERY, MAX_LEAD, PROTOCOL_VERSION,
  TEAM_PINGS, type ClientMsg, type EventRoomConfig, type ErrorCode, type Hello, type MatchStart, type NetCommand, type NetResult, type ReplayVerdict, type SeatInfo, type ServerMsg, type TeamPing,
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
  /** (seat = the team in 1v1) */
  send(seat: Seat, msg: ServerMsg): void;
  /** disconnect a player's socket(s) */
  close(seat: Seat, reason: string): void;
  /** a random 32-bit seed */
  rand32(): number;
  /** a random secret for rejoining */
  token(): string;
  /** a verified 1v1 result between two players the server knows: trophies change (2v2 is friendly) */
  report?(r: OnlineResult): void;
}

/** what the room tells the player directory after a verified 1v1 */
export interface OnlineResult {
  /** unique per match (a match counts once) */
  key: string;
  /** player ids by seat */
  players: [string, string];
  winner: Team | null;
  match: number;
  quest?: [QuestBattleCounters, QuestBattleCounters];
  masteryPlays?: [MasteryBattleCounts, MasteryBattleCounts];
  /** the loser left (a forfeit), and how long the match had run: an early forfeit wins nothing */
  left?: boolean;
  ticks?: number;
  startedAt?: number;
  completedCrownScore?: [number, number];
}

export interface TournamentRoomConfig {
  ticket: string;
  owner: string;
  mode: 'regular' | 'weekly';
  period: number;
  expires: number;
  options: SimOptions;
  opponent: {name: string; skill: BotSkill};
  /** Set when the owner first enters, not when the ticket was issued. */
  startAt?: number;
  pace: boolean;
}

export interface TournamentRoomResult {
  ticket: string;
  owner: string;
  mode: TournamentRoomConfig['mode'];
  period: number;
  result: 'win' | 'loss' | 'draw';
  completedAt: number;
}

export type RoomStatus = 'new' | 'waiting' | 'drafting' | 'playing' | 'ended' | 'void' | 'expired' | 'closed';

interface Player {
  /** false: a seat the room fills with a bot (2v2) */
  human: boolean;
  /** the bot playing this seat (a bot seat, or a player who left / dropped in 2v2) */
  bot: Bot | null;
  botSkill: BotSkill | null;
  trophies: number;
  name: string;
  token: string;
  deck: CardId[];
  levels: Partial<Record<CardId, number>>;
  towerLevel: number;
  verifiedEvolution?: EvolutionId;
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
  /** Authenticated directory result, never read from Hello. */
  verifiedEmotes: string[];
  /** Render-only Directory result, passed separately from any client Hello. */
  masteryStars: MasteryStarLoadout;
  drops: number;
  rematch: boolean;
  /** the player's id when the relay checked their key (null = playing without an account) */
  accountId: string | null;
}

interface MatchState {
  startedAt?:number;
  quest: QuestBattleCounters[];
  masteryPlays?: [MasteryBattleCounts, MasteryBattleCounts];
  n: number;
  options: SimOptions;
  names: string[];
  bots: boolean[];
  /** every tick <= H is confirmed and sent to both players */
  H: number;
  sim: Simulation;
  log: Command[];
  hashes: Record<number, string>;
  result: NetResult | null;
  verdicts: ReplayVerdict[];
  runners: Array<ReplayRunner | null>;
  verifyDeadline: number;
  resultSent: boolean;
}

type SavedPlayer = Pick<Player, 'name' | 'token' | 'deck' | 'levels' | 'towerLevel' | 'connected' | 'droppedAt' | 'left' | 'horizon' | 'rematch'> & { accountId?: string | null; verifiedEmotes?: string[]; verifiedEvolution?: EvolutionId; masteryStars?: MasteryStarLoadout } & { human?: boolean; ai?: boolean; botSkill?: BotSkill | null; trophies?: number; botState?: BotState; pending?: Command[] };

/** what gets saved in Durable Object storage (enough to rebuild the room after a restart) */
export type PublicPair = { id: string; owners: [string, string]; until: number };

export interface RoomSnapshot {
  publicPair?: PublicPair;
  v: 1;
  /** Stored matches cannot safely continue across rules versions. */
  protocol?: number;
  event?: EventRoomConfig;
  tournament?: TournamentRoomConfig;
  draft?: EventDraft;
  status: RoomStatus;
  code: string;
  createdAt: number;
  equal: boolean;
  matchCount: number;
  endedAt: number | null;
  size?: 2 | 4;
  players: Array<null | SavedPlayer>;
  match: null | { n: number; startedAt?:number; options: SimOptions; names: string[]; bots?: boolean[]; H: number; log: Command[]; hashes: Record<number, string>; result: NetResult | null; verdicts: ReplayVerdict[]; verifyDeadline: number; resultSent: boolean };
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
      return isInt(o.offerId) && (o.choice === 0 || o.choice === 1 || o.choice === 2) ? { tick: o.tick, type: 'pickMod', offerId: o.offerId, choice: o.choice } : null;
    default:
      return null;
  }
}

function cleanMasteryStars(deck: readonly CardId[], verified: MasteryStarLoadout | undefined): MasteryStarLoadout {
  const out: MasteryStarLoadout={};
  for (const card of deck) {
    const rank=masteryStar(verified?.[card]);
    if(rank)out[card]=rank;
  }
  return out;
}

function newPlayer(h: Hello, deck: CardId[], token: string, verifiedEmotes: readonly string[] = [], verifiedEvolution?: EvolutionId, verifiedStars?: MasteryStarLoadout): Player {
  return {
    human: true, bot: null, botSkill: null, trophies: isInt(h.trophies) ? Math.max(0, Math.min(100_000, h.trophies)) : 0,
    name: cleanName(h.name), token, deck, levels: cleanLevels(deck, h.levels),
    towerLevel: isInt(h.towerLevel) ? Math.max(1, Math.min(14, h.towerLevel)) : 1,
    connected: true, droppedAt: null, left: false, horizon: -1, nextSeq: 0, buffer: new Map(), pending: [],
    msgs: new TokenBucket(LIMITS.messages.capacity, LIMITS.messages.perSecond),
    cmds: new TokenBucket(LIMITS.commands.capacity, LIMITS.commands.perSecond),
    emotes: new TokenBucket(LIMITS.emotes.capacity, LIMITS.emotes.perSecond),
    verifiedEmotes: verifiedEmotes.filter(isEarnableEmote),
    verifiedEvolution: isEvolutionId(verifiedEvolution) && deck.includes(verifiedEvolution) ? verifiedEvolution : undefined,
    masteryStars:cleanMasteryStars(deck,verifiedStars),
    drops: 0, rematch: false,
    accountId: typeof h.accountId === 'string' && /^[0-9a-f]{32}$/.test(h.accountId) ? h.accountId : null,
  };
}

export class RoomCore {
  status: RoomStatus = 'new';
  code = '';
  createdAt = 0;
  equal = true;
  matchCount = 0;
  endedAt: number | null = null;
  /** 2 = 1v1, 4 = 2v2 */
  size: 2 | 4 = 2;
  players: Array<Player | null> = [null, null];
  match: MatchState | null = null;
  event?: EventRoomConfig;
  tournament?: TournamentRoomConfig;
  draft?: EventDraft;
  private publicPair?: PublicPair;
  private dirty = false;
  /** the time of the call being handled (time is always passed in) */
  private now = 0;
  /** Cosmetic only. It is never part of a frame, snapshot, or replay. */
  private botTactics: Array<{ match: number; tick: number } | undefined> = [];

  constructor(private io: RoomIO, readonly timings: RoomTimings = DEFAULT_TIMINGS) {}

  /** true once after anything worth saving changed */
  takeDirty(): boolean { const d = this.dirty; this.dirty = false; return d; }

  /** the Worker reserves a fresh code for a new room */
  claim(code: string, now: number, event?: EventRoomConfig): boolean {
    this.now = now;
    if (this.status !== 'new') return false;
    if (event && (!isChaosEventRules(event.rules) || eventRotation(now).rules.rotation !== event.rules.rotation)) return false;
    this.event = event;
    this.status = 'waiting';
    this.code = code;
    this.createdAt = now;
    this.dirty = true;
    return true;
  }

  /** Internal relay only. Public clients cannot claim or choose the participants. */
  reservePublicPair(code: string, reservation: PublicPair, now: number): boolean {
    if (!/^[A-HJKMNP-Z2-9]{6}$/.test(code) || !reservation || !/^[a-f0-9]{32}$/.test(reservation.id)
      || !Array.isArray(reservation.owners) || reservation.owners.length !== 2
      || reservation.owners.some(o => typeof o !== 'string' || !/^[a-f0-9]{32}$/.test(o))
      || reservation.owners[0] === reservation.owners[1]
      || !Number.isSafeInteger(reservation.until) || reservation.until <= now || reservation.until > now + 50_000) return false;
    if (this.publicPair?.id === reservation.id) {
      return this.status === 'waiting' && this.code === code && this.publicPair.until === reservation.until &&
        this.publicPair.owners.every((o, i) => o === reservation.owners[i]);
    }
    if (!this.claim(code, now)) return false;
    this.publicPair = { ...reservation, owners: [...reservation.owners] };
    this.size = 4;
    this.equal = true;
    this.players = [null, null, null, null];
    return true;
  }

  cancelPublicPair(id: string, owner: string, now: number): 'cancelled' | 'started' | 'gone' {
    if (this.publicPair?.id !== id || !this.publicPair.owners.includes(owner)) return 'gone';
    if (this.status !== 'waiting') return this.match ? 'started' : 'gone';
    this.expireWaitingRoom(now);
    return 'cancelled';
  }

  private startPublicPair(now: number) {
    if (this.publicPair && this.status === 'waiting' && now < this.publicPair.until &&
      this.publicPair.owners.every((o, i) => this.players[i]?.human && this.players[i]?.connected && this.players[i]?.accountId === o))
      this.startMatch(now);
  }

  /** Internal only: reservation was authenticated and created by the Directory. */
  claimTournament(config: TournamentRoomConfig, now: number): boolean {
    // Stock Room frames and settlement cannot represent Classic decision barriers.
    if (config.options.classicRuleset !== undefined) return false;
    if (this.tournament?.ticket === config.ticket) return this.tournament.owner === config.owner;
    if (this.status !== 'new' || config.expires <= now || config.options.decks.length !== 2) return false;
    this.now = now;
    this.tournament = config;
    this.status = 'waiting';
    this.code = config.ticket;
    this.createdAt = now;
    this.dirty = true;
    return true;
  }

  terminalTournamentResult(): TournamentRoomResult | null {
    const t = this.tournament;
    if (!t || (this.status !== 'ended' && this.status !== 'expired') || this.endedAt === null) return null;
    const verdict = this.status === 'expired' ? 'loss' : this.match?.result?.winner;
    return {ticket: t.ticket, owner: t.owner, mode: t.mode, period: t.period,
      result: verdict === 0 ? 'win' : verdict === null ? 'draw' : 'loss', completedAt: Math.min(this.endedAt, t.expires)};
  }

  // ------------------------------------------------------------------ joining

  /** first message on a new socket: create / join / rejoin. Returns the player's team. */
  hello(raw: unknown, now: number, verifiedEmotes: readonly string[] = [], verifiedEvolution?: EvolutionId, verifiedStars?: MasteryStarLoadout): { ok: true; team: Seat } | { ok: false; code: ErrorCode; message: string } {
    this.now = now;
    const fail = (code: ErrorCode, message: string) => ({ ok: false as const, code, message });
    let h = raw as Hello;
    if (!h || typeof h !== 'object' || h.type !== 'hello') return fail('bad_request', 'Expected hello.');
    if (h.v !== PROTOCOL_VERSION) return fail('version', 'Please reload the game: it was updated.');
    if (this.status === 'expired') return fail('expired', 'This room expired. Ask your friend for a new code.');
    if (this.publicPair && this.status === 'waiting' && now >= this.publicPair.until) return fail('expired', 'That pairing expired. Search for another player.');
    if (this.status === 'closed') return fail('not_found', 'No room with that code.');

    const t = this.tournament;
    if (t && h.mode !== 'rejoin') {
      if (h.mode !== 'create' || h.accountId !== t.owner) return fail('not_found', 'This challenge belongs to another player.');
      if (this.players[0]) {
        h = {...h, mode: 'rejoin', token: this.players[0].token};
      } else {
        if (now >= t.expires) return fail('expired', 'This challenge round expired.');
        const opt = t.options;
        this.equal = !!opt.event;
        t.startAt = now + this.timings.countdownMs;
        this.players = [
          newPlayer({...h, levels: opt.levels?.[0] ?? {}, towerLevel: opt.towerLevels?.[0] ?? 1}, opt.decks[0].slice(), this.io.token(), verifiedEmotes, undefined, verifiedStars),
          {...newPlayer({...h, name: t.opponent.name, accountId: undefined, levels: opt.levels?.[1] ?? {}, towerLevel: opt.towerLevels?.[1] ?? 1}, opt.decks[1].slice(), this.io.token()),
            human: false, connected: false, botSkill: t.opponent.skill},
        ];
        this.sendRoom(0);
        this.startMatch(now, opt.seed);
        return {ok: true, team: 0};
      }
    }

    if (h.mode === 'rejoin') {
      const seat = this.players.findIndex((p) => p && p.human && typeof h.token === 'string' && p.token === h.token && !p.left) as Seat;
      if (seat < 0) return fail('not_found', 'That match is over.');
      const p = this.players[seat]!;
      if (this.lastHumanReconnectDeadline() !== null && (p.droppedAt === null || now >= p.droppedAt + this.timings.reconnectMs)) {
        return fail('not_found', 'That match is over.');
      }
      p.connected = true;
      p.droppedAt = null;
      this.sendRoom(seat);
      if (this.size === 4) {
        // back in control of the seat a bot was keeping warm
        if (p.bot && this.status === 'playing' && this.match) { p.bot = null; p.horizon = Math.max(p.horizon, this.match.H); this.seatEvent(seat); }
        if (this.status === 'waiting') this.lobby();
      }
      if (this.match && this.status !== 'drafting') this.sendResume(seat);
      if (this.status === 'drafting') this.sendDraft(seat, now);
      this.startPublicPair(now);
      if (this.size === 2) {
        const o = this.players[other(seat as Team)];
        if (o?.connected) this.io.send(other(seat as Team), { type: 'peer', connected: true });
      }
      this.dirty = true;
      return { ok: true, team: seat };
    }

    if (this.event && this.event.rules.rotation !== eventRotation(now).rules.rotation) return fail('expired', 'The event has rotated. Open the new event.');
    if (this.event && h.mode === 'join' && this.event.bot) return fail('full', 'This event room is a solo bot match.');
    if (this.event && h.mode === 'join' && h.accountId && h.accountId === this.players[0]?.accountId) return fail('bad_request', 'The same account cannot play itself.');
    const selected=checkDeck(h.deck);
    const fixed=this.event?.rules.id==='draftChaos'||this.event?.rules.id==='mirrorMatch';
    const validEventDeck=selected&&!selected.some(c=>CARDS[c].dev||CARDS[c].rarity==='god');
    const deck=this.event?(fixed||!validEventDeck?eventDeck(this.io.rand32()):selected):selected;
    if (!deck) return fail('bad_deck', 'Your deck has a card the server does not know. Pick 8 normal cards.');

    if (this.publicPair) {
      if (h.mode !== 'join' || this.status !== 'waiting' || h.code !== this.code) return fail('not_found', 'That pairing is not available.');
      const seat = this.publicPair.owners.indexOf(h.accountId ?? '');
      if (seat !== 0 && seat !== 1) return fail('not_found', 'That pairing is not available.');
      const player = this.players[seat];
      if (player?.connected) return fail('taken', 'This seat is already connected.');
      this.players[seat] = newPlayer(h, deck, this.io.token(), verifiedEmotes, verifiedEvolution, verifiedStars);
      this.sendRoom(seat);
      this.lobby();
      this.dirty = true;
      this.startPublicPair(now);
      return { ok: true, team: seat };
    }

    if (h.mode === 'create') {
      if (this.status === 'new') return fail('not_found', 'No room with that code.');
      if (this.players[0]) return fail('taken', 'That room is already taken.');
      this.size = !this.event && h.size === 4 ? 4 : 2;
      this.players = Array(this.size).fill(null);
      this.players[0] = newPlayer(h, deck, this.io.token(), verifiedEmotes, verifiedEvolution, verifiedStars);
      this.equal = !!this.event || h.equal !== false;
      this.sendRoom(0);
      if (this.size === 4) this.lobby();
      if (this.event?.bot) {
        const bot = newPlayer({ ...h, mode:'join', name: 'Mayhem Bot', accountId: undefined }, eventDeck(this.io.rand32()), this.io.token());
        bot.human=false; bot.connected=false; bot.botSkill=botSkillFor(1550);
        this.players[1]=bot;
        this.beginMatch(now);
      }
      this.dirty = true;
      return { ok: true, team: 0 };
    }
    if (h.mode === 'join' && this.size === 4) {
      if (this.status === 'new' || !this.players[0]) return fail('not_found', 'No room with that code.');
      if (this.status !== 'waiting') return fail('full', 'That 2v2 has already started.');
      // a free seat: on the team asked for if possible (teammate first, then the other team)
      const order: Seat[] = h.team === 1 ? [1, 3, 2] : h.team === 0 ? [2, 1, 3] : [2, 1, 3];
      const seat = order.find((s) => !this.players[s]);
      if (seat === undefined) return fail('full', 'That room already has four players.');
      this.players[seat] = newPlayer(h, deck, this.io.token(), verifiedEmotes, verifiedEvolution, verifiedStars);
      this.sendRoom(seat);
      this.lobby();
      this.dirty = true;
      if (this.players.every((q) => q?.human)) this.startMatch(now);
      return { ok: true, team: seat };
    }
    if (h.mode === 'join') {
      if (this.status === 'new' || !this.players[0]) return fail('not_found', 'No room with that code.');
      if (this.players[1] || this.status !== 'waiting') return fail('full', 'That room already has two players.');
      this.players[1] = newPlayer(h, deck, this.io.token(), verifiedEmotes, verifiedEvolution, verifiedStars);
      this.sendRoom(1);
      this.beginMatch(now);
      return { ok: true, team: 1 };
    }
    return fail('bad_request', 'Unknown mode.');
  }

  private sendRoom(seat: Seat) {
    const p = this.players[seat]!;
    this.io.send(seat, {
      type: 'room', code: this.code, you: seat, token: p.token, equal: this.equal,
      names: this.players.map((q) => (q?.human ? q.name : null)),
      expiresIn: Math.max(0, (this.publicPair?.until ?? this.createdAt + this.timings.expireMs) - this.now),
      ...(this.publicPair ? { publicPair: true as const } : {}),
      ...(this.event ? { event: this.event } : {}),
      ...(this.size === 4 ? { size: 4 as const, seats: this.seatInfo() } : {}),
    });
  }

  private seatInfo(): SeatInfo[] {
    return this.players.map((q) => ({ name: q?.human ? q.name : null, human: !!q?.human, connected: !!q?.human && q.connected && !q.left }));
  }

  /** humans in the room (2v2) */
  private humans(): Seat[] {
    return this.players.flatMap((q, i) => (q?.human && !q.left ? [i as Seat] : []));
  }

  /** tell everyone in a 2v2 lobby who is where */
  private lobby() {
    const seats = this.seatInfo();
    for (const s of this.humans()) if (this.players[s]!.connected) this.io.send(s, { type: 'lobby', seats, you: s });
  }

  /** 2v2: tell everyone a seat changed hands (a bot took over, or its player came back) */
  private seatEvent(seat: Seat) {
    const p = this.players[seat]!;
    for (const s of this.humans()) if (s !== seat && this.players[s]!.connected) this.io.send(s, { type: 'seat', seat, bot: !!p.bot, name: p.name });
  }

  private matchStart(seat: Seat): MatchStart {
    const m = this.match!;
    const masteryStars=m.options.decks.map((deck,i)=>cleanMasteryStars(deck,this.players[i]?.masteryStars));
    return { match: m.n, options: m.options, names: m.names, you: seat, equal: this.equal,
      ...(masteryStars.some(s=>Object.keys(s).length)?{masteryStars}:{}),
      ...((this.size === 4 || this.event?.bot || this.tournament) ? { bots: m.bots } : {}) };
  }

  private sendResume(team: Seat) {
    const m = this.match!;
    const p = this.players[team]!;
    // the rejoining phone rebuilds the match from the confirmed moves and carries on
    p.nextSeq = -1;
    this.io.send(team, {
      type: 'resume', ...this.matchStart(team), cmds: m.log, upto: m.H, horizon: Math.max(p.horizon, m.H), seq: 0,
      ended: this.status === 'playing' ? null : m.result,
    });
    if ((this.event || this.tournament) && m.result && m.resultSent) {
      this.io.send(team,{type:'result',match:m.n,result:m.result,verified:this.verified(),replays:m.verdicts});
    }
  }

  // ------------------------------------------------------------------ the match

  private beginMatch(now: number) {
    if (this.event?.rules.id !== 'draftChaos') { this.startMatch(now); return; }
    this.status='drafting';
    this.draft=newEventDraft(this.io.rand32()>>>0,now);
    this.announceDraft(now);
  }

  private sendDraft(team: Seat, now: number) {
    const d=this.draft, rules=this.event?.rules;
    if (!d || !rules || (team!==0&&team!==1) || d.round>=DRAFT_ROUNDS) return;
    this.io.send(team,{type:'eventDraft',rules,round:d.round,total:DRAFT_ROUNDS,ms:Math.max(0,d.deadline-now),pair:draftPairs(d.seed,d.round)[team],picked:d.choices[team]!==null,deck:d.decks[team].slice()});
  }
  private announceDraft(now: number) {
    if(this.draft && this.event?.bot) this.draft.choices[1]=autoDraftPick(this.draft,1);
    for(const s of this.humans()) if(this.players[s]?.connected) this.sendDraft(s,now);
    this.dirty=true;
  }
  private advanceDraft(now: number) {
    const d=this.draft;
    if(!d || this.status!=='drafting' || (d.choices.includes(null)&&now<d.deadline)) return;
    this.draft=finishDraftRound(d,now);
    if(this.draft.round>=DRAFT_ROUNDS){
      this.players[0]!.deck=this.draft.decks[0];
      this.players[1]!.deck=this.draft.decks[1];
      this.startMatch(now,this.draft.seed);
      this.draft=undefined;
      return;
    }
    this.announceDraft(now);
  }

  private startMatch(now: number, draftSeed?: number) {
    const seed = draftSeed ?? (this.io.rand32() >>> 0);
    if(this.event?.rules.id==='mirrorMatch') {
      const shared=eventDeck(seed);
      for(const p of this.players) if(p) p.deck=shared.slice();
    }
    if (this.size === 4) {
      // empty seats (and players who left) get bots, made to match the players' trophies
      const hs = this.humans().map((s) => this.players[s]!);
      const avg = hs.length ? Math.round(hs.reduce((a, p) => a + p.trophies, 0) / hs.length) : 0;
      for (let s = 0 as Seat; s < 4; s++) {
        const q = this.players[s];
        if (q?.human && !q.left) { q.bot = null; continue; }
        const b = makeBotOpponent(avg, (seed ^ Math.imul(s + 1, 0x9e3779b1)) >>> 0);
        this.players[s] = {
          ...newPlayer({ type: 'hello', v: PROTOCOL_VERSION, mode: 'join', code: this.code, name: b.name, deck: b.deck, levels: b.levels, towerLevel: b.playerLevel }, b.deck, ''),
          // (names are at most 16 characters: keep the " Bot" and shorten the name instead)
          name: `${b.name.slice(0, 12).trim()} Bot`,
          human: false, connected: false, botSkill: b.skill, trophies: avg, levels: { ...b.levels },
        };
      }
    }
    const ps = this.players as Player[];
    const equalLevel=this.event ? EVENT_LEVEL : EQUAL_LEVEL;
    const lv = (d: CardId[]) => Object.fromEntries(d.map((c) => [c, equalLevel])) as Partial<Record<CardId, number>>;
    const tower = (t: Team) => Math.max(...ps.filter((_, i) => seatTeam(i) === t).map((p) => p.towerLevel));
    const options: SimOptions = this.tournament?.options ?? {
      seed,
      decks: ps.map((p) => p.deck.slice()),
      ...(!this.event && ps.some(p=>p.human && p.accountId && p.verifiedEvolution) ? {evolutions:ps.map(p=>p.human && p.accountId && p.verifiedEvolution && p.deck.includes(p.verifiedEvolution) ? p.verifiedEvolution : null)} : {}),
      levels: this.equal ? ps.map((p) => lv(p.deck)) : ps.map((p) => ({ ...p.levels })),
      towerLevels: this.equal ? [equalLevel, equalLevel] : [tower(0), tower(1)],
      ...(this.event ? {event:this.event.rules} : {}),
    };
    this.matchCount++;
    this.match = {
      n: this.matchCount, startedAt:now, options, names: ps.map((p) => p.name), bots: ps.map((p) => !p.human), H: -1, sim: new Simulation(options), log: [], hashes: {},
      quest: ps.map(() => ({ deploys: 0, unstoppable: 0 })),
      ...(!this.event && !this.tournament && ps.length === 2 && ps.every(p => !!p.accountId) ? {masteryPlays: [{}, {}] as [MasteryBattleCounts, MasteryBattleCounts]} : {}),
      result: null, verdicts: ps.map(() => 'missing' as ReplayVerdict), runners: ps.map(() => null), verifyDeadline: 0, resultSent: false,
    };
    for (const [i, p] of ps.entries()) {
      p.horizon = -1; p.nextSeq = 0; p.buffer.clear(); p.pending = []; p.rematch = false; p.drops = 0;
      p.bot = p.human ? null : new Bot(i as Seat, p.botSkill ?? 'average', (seed ^ (i * 7919)) >>> 0);
    }
    this.status = 'playing';
    this.endedAt = null;
    for (const [i, p] of ps.entries()) if (p.human) this.io.send(i as Seat, { type: 'start', startIn: this.timings.countdownMs, ...this.matchStart(i as Seat) });
    this.dirty = true;
    void now;
  }

  /** With no human controller, hold the lockstep horizon until a dropped seat returns or expires. */
  private lastHumanReconnectDeadline(): number | null {
    if (this.size !== 4 || this.status !== 'playing' || this.players.some(p => p?.human && !p.bot)) return null;
    let deadline: number | null = null;
    for (const p of this.players) {
      if (p?.human && !p.left && !p.connected && p.droppedAt !== null) {
        deadline = Math.max(deadline ?? -Infinity, p.droppedAt + this.timings.reconnectMs);
      }
    }
    return deadline;
  }

  /** 2v2: a bot plays this seat from now on (its player left or dropped) */
  private takeover(seat: Seat) {
    const p = this.players[seat]!;
    if (p.bot || !this.match) return;
    p.botSkill ??= botSkillFor(p.trophies);
    p.bot = new Bot(seat, p.botSkill, (this.match.options.seed ^ (seat * 104729) ^ this.match.H) >>> 0);
    p.pending = [];
    this.seatEvent(seat);
    if (this.players.some(q => q?.human && !q.bot)) this.advance();
    else if ((this.lastHumanReconnectDeadline() ?? -Infinity) <= this.now) {
      this.status = 'closed';
      this.endedAt = this.now;
    }
  }

  /** a message from a player's socket */
  message(team: Seat, raw: unknown, now: number) {
    this.now = now;
    if (this.tournament && this.status === 'playing' && now >= this.tournament.expires) { this.tick(now); return; }
    const p = this.players[team];
    if (!p || !p.human || !raw || typeof raw !== 'object') return;
    const msg = raw as ClientMsg;
    // over the limit: other messages are dropped, but a lockstep message never is
    // (a gap in its sequence would stall the match); a real flood gets disconnected instead
    if (!p.msgs.take(now)) { this.drop(team); if (msg.type !== 'in') return; }
    switch (msg.type) {
      case 'ping': if (isNum(msg.t)) this.io.send(team, { type: 'pong', t: msg.t }); return;
      case 'in': return this.onIn(team, msg);
      case 'hash': return this.onHash(team, msg);
      case 'emote': {
        if (typeof msg.id !== 'string' || (!isFreeEmote(msg.id) && !p.verifiedEmotes.includes(msg.id)) || !p.emotes.take(now)) return;
        for (const s of this.humans()) if (s !== team && this.players[s]!.connected) this.io.send(s, { type: 'emote', id: msg.id, from: team });
        return;
      }
      case 'team': {
        // a quick ping for your teammate(s) only
        if (this.size !== 4 || !(TEAM_PINGS as readonly string[]).includes(msg.id) || !p.emotes.take(now)) return;
        for (const s of this.humans()) if (s !== team && seatTeam(s) === seatTeam(team) && this.players[s]!.connected) this.io.send(s, { type: 'team', id: msg.id, from: team });
        return;
      }
      case 'begin': {
        if (!this.publicPair && this.size === 4 && team === 0 && this.status === 'waiting') this.startMatch(now);
        return;
      }
      case 'draftPick': {
        const d=this.draft;
        if(!d || this.status!=='drafting' || (team!==0&&team!==1) || d.round!==msg.round || d.choices[team]!==null || (msg.choice!==0&&msg.choice!==1)) return;
        if(now>=d.deadline) {this.advanceDraft(now);return;}
        d.choices[team]=msg.choice;
        this.sendDraft(team,now);
        this.dirty=true;
        this.advanceDraft(now);
        return;
      }
      case 'replay': return this.onReplay(team, msg);
      case 'rematch': {
        if (this.event || this.tournament) return; // new event runs enter from the current rotation screen
        if (this.status !== 'ended' && this.status !== 'void') return;
        p.rematch = true;
        if (this.size === 4) {
          // every player still here wants another: go (bots fill the rest again)
          const here = this.humans().filter((s) => this.players[s]!.connected);
          const want = this.players.map((q) => !!q?.human && q.rematch);
          for (const s of here) this.io.send(s, { type: 'rematch', want });
          if (here.length && here.every((s) => this.players[s]!.rematch)) this.startMatch(now);
          return;
        }
        const want: [boolean, boolean] = [!!this.players[0]?.rematch, !!this.players[1]?.rematch];
        for (const t of [0, 1] as Team[]) this.io.send(t, { type: 'rematch', want });
        if (want[0] && want[1] && this.players.every((q) => q?.connected)) this.startMatch(now);
        return;
      }
      case 'leave': {
        p.left = true;
        p.connected = false;
        if (this.size === 4) {
          if (this.status === 'playing' && this.match) this.takeover(team);
          else if (this.status === 'waiting') {
            if (this.publicPair) this.expireWaitingRoom(now);
            else if (team === 0) { this.status = 'closed'; for (const s of this.humans()) if (this.players[s]!.connected) this.io.send(s, { type: 'closed', reason: 'room_closed' }); }
            else { this.players[team] = null; this.lobby(); }
          }
          this.io.close(team, 'left');
          this.dirty = true;
          return;
        }
        if (this.status === 'playing' && this.match) this.forfeit(team as Team, now);
        else if (this.status === 'waiting' || this.status === 'drafting') this.status = 'closed';
        if (this.players[other(team as Team)]?.connected) this.io.send(other(team as Team), { type: 'closed', reason: 'opponent_left' });
        this.io.close(team, 'left');
        this.dirty = true;
        return;
      }
    }
  }

  private drop(team: Seat) {
    const p = this.players[team]!;
    if (++p.drops > LIMITS.kickAfterDrops) {
      this.io.send(team, { type: 'error', code: 'rate_limited', message: 'Too many messages.' });
      this.io.close(team, 'rate_limited');
    }
  }

  private onIn(team: Seat, msg: Extract<ClientMsg, { type: 'in' }>) {
    const m = this.match, p = this.players[team]!;
    if (!m || this.status !== 'playing' || msg.m !== m.n || !isInt(msg.seq) || !isInt(msg.h) || p.bot) return;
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

  private applyIn(team: Seat, msg: Extract<ClientMsg, { type: 'in' }>) {
    const m = this.match!, p = this.players[team]!;
    const now = this.now;
    const oldH = p.horizon;
    const paced = this.tournament?.pace ? Math.max(-1, Math.floor((now - this.tournament.startAt!) * TICK_RATE / 1000)) + MAX_LEAD : Infinity;
    const h = Math.min(msg.h, Math.max(m.H, oldH) + MAX_LEAD, paced);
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
    if (!m || this.status !== 'playing' || this.players.some((q) => !q)) return;
    // ticks are confirmed once every player in control of a seat has promised them (bots never wait)
    const ctrl = (this.players as Player[]).filter((q) => q.human && !q.bot);
    if (!ctrl.length) return;
    const newH = Math.min(...ctrl.map((q) => q.horizon));
    if (newH <= m.H) return;
    const from = m.H + 1;
    const sent: Command[] = [];
    for (let T = from; T <= newH; T++) {
      const sim = m.sim; // sim.tick === T here
      // the room's bots think first (like the game's own bot does)
      for (const q of this.players as Player[]) if (q.bot) for (const c of q.bot.think(sim)) if (q.pending.length < 32) q.pending.push(c);
      for (let team = 0 as Seat; team < this.size; team++) {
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
          if (p.bot && c.type === 'play') this.botTactic(m, team, c);
        }
      }
      sim.step();
      for (let s = 0 as Seat; s < this.size; s++) countQuestEvents(sim.events, s, m.quest[s]);
      if (m.masteryPlays && sim.events.length) {
        collectMasteryPlays(sim.events, 0, m.masteryPlays[0]); collectMasteryPlays(sim.events, 1, m.masteryPlays[1]);
      }
      m.H = T;
      if (sim.tick % HASH_EVERY === 0) m.hashes[sim.tick] = sim.hash();
      if (sim.tick % 400 === 0) this.dirty = true; // a safety save every 20 s of play
      if (sim.result) break;
    }
    // (saved every 20 s and on every disconnect, not every frame: storage writes are the scarce part of the free plan)
    m.log.push(...sent);
    if (this.tournament) this.dirty = true; // an authoritative challenge never rewinds confirmed frames
    for (let t = 0 as Seat; t < this.size; t++) if (this.players[t]?.human && this.players[t]!.connected) this.io.send(t, { type: 'frame', m: m.n, from, upto: m.H, cmds: sent });
    if (m.sim.result) this.endMatch({ ...m.sim.result }, this.now);
  }

  /** Tell the connected human teammate what the bot is doing, not the opponent.
   * Use only existing quick pings for accepted unit plays, with a long cooldown. */
  private botTactic(m: MatchState, seat: Seat, c: Extract<Command, { type: 'play' }>) {
    if (this.size !== 4 || CARDS[c.card].kind !== 'unit') return;
    const mate = (seat ^ 2) as Seat;
    if (!this.players[mate]?.human || !this.players[mate]?.connected || this.players[mate]?.bot) return;
    const last = this.botTactics[seat];
    if (last?.match === m.n && m.sim.tick - last.tick < 20 * TICK_RATE) return;
    const team = seatTeam(seat);
    const fromHome = (y: number) => team === 0 ? y : ARENA.height - y;
    const lane = laneOf(c.x);
    const defend = fromHome(c.y) < 13 && m.sim.entities.some((e) =>
      e.alive && e.kind === 'unit' && e.team !== team && fromHome(e.y) < 17 &&
      laneOf(e.x) === lane && dist2(e.x, e.y, c.x, c.y) < 8 ** 2);
    const push = fromHome(c.y) > 9 && m.sim.entities.some((e) =>
      e.alive && e.kind === 'unit' && e.owner === mate && fromHome(e.y) > 17 &&
      laneOf(e.x) === lane && Math.abs(e.y - c.y) < 14);
    const id: TeamPing | undefined = defend ? 'defend' : push ? 'push' : undefined;
    if (!id) return;
    this.botTactics[seat] = { match: m.n, tick: m.sim.tick };
    this.io.send(mate, { type: 'team', id, from: seat });
  }

  private onHash(team: Seat, msg: Extract<ClientMsg, { type: 'hash' }>) {
    const m = this.match;
    // only while playing: a hash sent after the end can't void a finished match (audit O1b)
    if (this.tournament || !m || this.status !== 'playing' || msg.m !== m.n || !isInt(msg.tick) || typeof msg.hash !== 'string') return;
    const mine = m.hashes[msg.tick];
    if (mine === undefined || mine === msg.hash) return;
    // the two copies disagree: nobody can trust this match
    console.warn(`room ${this.code}: out of sync at tick ${msg.tick} (seat ${team}: ${msg.hash}, room: ${mine}, confirmed ${m.H})`);
    this.status = 'void';
    this.endedAt = this.now;
    for (const t of this.humans()) this.io.send(t, { type: 'void', m: m.n, reason: 'out_of_sync', tick: msg.tick });
    this.dirty = true;
    void team;
  }

  // ------------------------------------------------------------------ the end

  private endMatch(result: NetResult, now: number) {
    const m = this.match!;
    this.status = 'ended';
    this.endedAt = now;
    m.result = result;
    m.verdicts = this.players.map((q) => (q?.human && !q.left && !q.bot ? 'checking' : 'missing'));
    m.verifyDeadline = now + this.timings.replayWaitMs;
    this.dirty = true;
  }

  private forfeit(loser: Team, now: number) {
    const m = this.match!;
    this.status = 'ended';
    this.endedAt = now;
    const s = m.sim.players;
    m.result = { winner: other(loser), reason: 'opponent left', stars: [s[0].stars, s[1].stars], tick: m.sim.tick };
    m.verdicts = this.players.map(() => 'missing' as ReplayVerdict);
    this.sendResult();
  }

  private verified(): boolean {
    const m = this.match!;
    if(this.event && !this.tournament) return !!m.result && m.result.reason!=='opponent left' && this.players.every((p,seat)=>!p?.human || m.verdicts[seat]==='ok');
    // The room ran every move itself (each one checked against the rules), so its own result is
    // the result. A bad or missing replay only marks the player who sent it: the loser can't
    // cancel a lost match by sending garbage (audit O1).
    return !!m.result;
  }

  private sendResult() {
    const m = this.match!;
    m.resultSent = true;
    this.dirty = true;
    for (const t of this.humans()) this.io.send(t, { type: 'result', match: m.n, result: m.result!, verified: this.verified(), replays: m.verdicts });
    // online 1v1 between two known players: a verified result moves trophies (2v2 stays friendly)
    // Event matches are friendly only. Never report them to ordinary progression.
    if (this.event || this.tournament) return;
    const [a, b] = this.players;
    if (this.size === 2 && this.verified() && m.result && a?.accountId && b?.accountId && a.accountId !== b.accountId) {
      this.io.report?.({ key: `${this.code}:${this.createdAt}:${m.n}`, players: [a.accountId, b.accountId], winner: m.result.winner as Team | null, match: m.n,
        left: m.result.reason === 'opponent left', ticks: m.result.tick,
        ...(m.result.reason === 'opponent left' ? {} : { quest: [m.quest[0], m.quest[1]], startedAt:m.startedAt, completedCrownScore:[m.result.stars[0],m.result.stars[1]], masteryPlays:m.masteryPlays }) });
    }
  }

  private onReplay(team: Seat, msg: Extract<ClientMsg, { type: 'replay' }>) {
    const m = this.match;
    if (!m || this.status !== 'ended' || msg.match !== m.n || m.resultSent || m.runners[team] || m.verdicts[team] !== 'checking') return;
    let r: Replay;
    try {
      if (typeof msg.data !== 'string' || msg.data.length > 300_000) throw new Error('too big');
      r = decodeReplay(msg.data);
    } catch { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
    // quick checks first: same match, same moves, same result as the server's own copy
    // compare with the moves in the order the sim applied them (sorted by tick, team, type), which is
    // what the phones record; m.log is in arrival order and differs when two moves share a tick (audit O2)
    const expectedCommands = m.sim.log;
    const same = r.v === REPLAY_VERSION && stable(r.options) === stable(m.options) && stable(r.commands) === stable(expectedCommands) && stable(r.result) === stable(m.sim.result);
    if (!same) { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
    // then re-run the whole match from the replay (spread over work() calls)
    try { m.runners[team] = new ReplayRunner(r); } catch { m.verdicts[team] = 'mismatch'; return this.maybeFinish(this.now); }
  }

  /** do some replay checking; returns true while there is more to do */
  work(now: number, budgetTicks = 600): boolean {
    this.now = now;
    const m = this.match;
    if (!m || m.resultSent) return false;
    for (let t = 0; t < m.runners.length; t++) {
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
    m.verdicts = m.verdicts.map((v) => (v === 'checking' ? 'missing' : v));
    this.sendResult();
  }

  // ------------------------------------------------------------------ sockets and time

  disconnected(team: Seat, now: number) {
    this.now = now;
    const p = this.players[team];
    if (!p || !p.connected) return;
    p.connected = false;
    p.droppedAt = now;
    if (this.size === 4) {
      // 2v2 keeps going: a bot plays the seat until its player is back
      if (this.status === 'playing' && this.match) this.takeover(team);
      else if (this.status === 'waiting') this.lobby();
      this.dirty = true;
      return;
    }
    const ot = other(team as Team);
    const o = this.players[ot];
    if (this.status === 'playing' && o?.connected) this.io.send(ot, { type: 'peer', connected: false, reconnectWithin: this.timings.reconnectMs });
    else if (o?.connected && (this.status === 'ended' || this.status === 'void')) this.io.send(ot, { type: 'peer', connected: false });
    this.dirty = true;
  }

  private expireWaitingRoom(now: number) {
    this.status = 'expired';
    this.endedAt = now;
    for (const seat of this.humans()) if (this.players[seat]!.connected) {
      this.players[seat]!.connected = false;
      this.io.send(seat, { type: 'closed', reason: 'expired' });
      this.io.close(seat, 'expired');
    }
    this.dirty = true;
  }

  /** timers: room expiry, reconnect deadlines, the replay wait, clean-up. Returns false once the room can be deleted. */
  tick(now: number): boolean {
    this.now = now;
    if (this.tournament && this.status === 'playing' && this.match && now >= this.tournament.expires) this.forfeit(0, now);
    if (this.status === 'waiting' && now >= (this.tournament?.expires ?? this.publicPair?.until ?? (this.createdAt + this.timings.expireMs))) {
      this.expireWaitingRoom(now);
    }
    if (this.status === 'playing' && this.match && this.size === 2) {
      for (const t of [0, 1] as Team[]) {
        const p = this.players[t];
        if (p && !p.connected && p.droppedAt !== null && now >= p.droppedAt + this.timings.reconnectMs) { this.forfeit(t, now); break; }
      }
    }
    const reconnect = this.lastHumanReconnectDeadline();
    if (reconnect !== null && now >= reconnect) {
      this.status = 'closed';
      this.endedAt = now;
      return false;
    }
    if (this.status === 'drafting') this.advanceDraft(now);
    if (this.status === 'ended' && this.match && !this.match.resultSent) { this.work(now, 600); this.maybeFinish(now); }
    const nobody = !this.players.some((p) => p?.human && p.connected);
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
    const reconnect = this.lastHumanReconnectDeadline();
    if (reconnect !== null) ds.push(reconnect);
    if (this.status === 'waiting') ds.push(this.tournament?.expires ?? this.publicPair?.until ?? (this.createdAt + this.timings.expireMs));
    if (this.status === 'playing' && this.tournament) ds.push(this.tournament.expires);
    if (this.status === 'drafting' && this.draft) ds.push(this.draft.deadline);
    if (this.status === 'playing' && this.size === 2) for (const p of this.players) if (p && !p.connected && p.droppedAt !== null) ds.push(p.droppedAt + this.timings.reconnectMs);
    if (this.status === 'ended' && this.match && !this.match.resultSent) ds.push(this.match.runners.some(Boolean) ? now : this.match.verifyDeadline);
    if (this.status !== 'playing' && this.status !== 'new' && this.status !== 'closed') ds.push((this.endedAt ?? this.createdAt) + this.timings.closeAfterMs);
    return ds.length ? Math.min(...ds) : null;
  }

  // ------------------------------------------------------------------ saving

  snapshot(): RoomSnapshot {
    const m = this.match;
    return {
      v: 1, protocol: PROTOCOL_VERSION, publicPair: this.publicPair, event: this.event, tournament: this.tournament, draft: this.draft, status: this.status, code: this.code, createdAt: this.createdAt, equal: this.equal, matchCount: this.matchCount, endedAt: this.endedAt, size: this.size,
      players: this.players.map((p) => p && { accountId: p.accountId, verifiedEmotes: p.verifiedEmotes.slice(), verifiedEvolution:p.verifiedEvolution, masteryStars:{...p.masteryStars}, name: p.name, token: p.token, deck: p.deck, levels: p.levels, towerLevel: p.towerLevel, connected: p.connected, droppedAt: p.droppedAt, left: p.left, horizon: p.horizon, rematch: p.rematch, human: p.human, ai: !!p.bot, botSkill: p.botSkill, trophies: p.trophies, ...(this.tournament ? {botState: p.bot?.snapshot(), pending: p.pending.map(c => ({...c}))} : {}) }),
      match: m && { n: m.n, startedAt:m.startedAt, options: m.options, names: m.names, bots: m.bots, H: m.H, log: m.log, hashes: m.hashes, result: m.result, verdicts: m.verdicts, verifyDeadline: m.verifyDeadline, resultSent: m.resultSent },
    };
  }

  /** rebuild after the Durable Object restarted (the match is re-simulated from its moves) */
  static restore(s: RoomSnapshot, io: RoomIO, timings: RoomTimings = DEFAULT_TIMINGS): RoomCore {
    const r = new RoomCore(io, timings);
    r.publicPair = s.protocol === PROTOCOL_VERSION ? s.publicPair : undefined;
    Object.assign(r, { status: s.status, code: s.code, createdAt: s.createdAt, equal: s.equal, matchCount: s.matchCount, endedAt: s.endedAt, size: s.size ?? 2, event: s.event, tournament: s.tournament, draft: s.draft });
    r.players = s.players.map((p, i) => p && {
      ...newPlayer({ type: 'hello', v: PROTOCOL_VERSION, mode: 'join', code: s.code, name: p.name, deck: p.deck, levels: p.levels, towerLevel: p.towerLevel, trophies: p.trophies }, p.deck, p.token, p.verifiedEmotes, p.verifiedEvolution, p.masteryStars),
      levels: p.levels, connected: p.connected, droppedAt: p.droppedAt, left: p.left, horizon: p.horizon, rematch: p.rematch, nextSeq: -1,
      accountId: p.accountId ?? null,
      human: p.human ?? true, botSkill: p.botSkill ?? null,
      // (a bot's memory isn't saved: after a restart it starts thinking afresh from the current state)
      bot: p.ai ? new Bot(i as Seat, p.botSkill ?? 'average', (s.match?.options.seed ?? 1) ^ (i * 7919)) : null,
    });
    if (s.tournament) for (const [i,p] of r.players.entries()) {
      const saved = s.players[i];
      if (p && saved) {
        if (saved.botState) p.bot?.restore(saved.botState);
        p.pending = saved.pending ?? [];
      }
    }
    // The current snapshot/replay schema has no decision epoch, deadline or
    // authoritative draw transcript. Do not re-simulate or settle the match as
    // stock: at its first Classic barrier sim.tick would stop advancing.
    const unsupportedClassic = s.match?.options.classicRuleset !== undefined ||
      s.tournament?.options.classicRuleset !== undefined;
    if (unsupportedClassic || ((s.match || s.draft || s.publicPair || s.tournament) && s.protocol !== PROTOCOL_VERSION)) {
      if (unsupportedClassic) r.tournament = undefined; // expiry must not produce a tournament loss receipt
      r.status = 'expired';
      r.endedAt = s.endedAt ?? s.createdAt;
      r.players = r.players.map(p => p && { ...p, connected: false });
      return r;
    }
    if (s.match) {
      const sim = new Simulation(s.match.options);
      for (const c of s.match.log) sim.queue({ ...c });
      // Build the same counters from confirmed moves after a Room resumes. Old
      // snapshots do not need a serialized stat field or a protocol bump.
      const masteryPlays: [MasteryBattleCounts, MasteryBattleCounts] | undefined =
        !r.event && !r.tournament && s.match.names.length===2 && r.players.slice(0,2).every(p=>!!p?.accountId) ? [{}, {}] : undefined;
      const quest = s.match.names.map(() => ({ deploys: 0, unstoppable: 0 }));
      while (sim.tick <= s.match.H && !sim.result) {
        sim.step();
        for (let seat = 0 as Seat; seat < quest.length; seat++) countQuestEvents(sim.events, seat, quest[seat]);
        if(masteryPlays && sim.events.length) {
          collectMasteryPlays(sim.events, 0, masteryPlays[0]); collectMasteryPlays(sim.events, 1, masteryPlays[1]);
        }
      }
      r.match = { ...s.match, quest, masteryPlays, bots: s.match.bots ?? s.match.names.map(() => false), sim, runners: s.match.names.map(() => null) };
      // horizons can't be behind what was already confirmed
      for (const p of r.players) if (p) p.horizon = Math.max(p.horizon, s.match.H);
    }
    return r;
  }
}
