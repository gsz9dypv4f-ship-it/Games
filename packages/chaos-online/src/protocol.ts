import type { MasteryStarLoadout } from '@games/chaos-core';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH ONLINE - MESSAGES between the game and the relay server  ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Lockstep: both phones run the same simulation. They only send their moves.
//
//  phone --in{seq, h, cmds}--> server     "these are my moves; I will send
//                                          no more moves for ticks <= h"
//  server --frame{from, upto, cmds}--> both phones
//                                         "every move for ticks from..upto,
//                                          checked against the rules"
//
// A phone may simulate tick T only once a frame covering T has arrived, so
// both phones (and the server's own copy) apply exactly the same moves on
// exactly the same ticks. Messages carry sequence numbers / tick ranges, so
// late or out-of-order delivery can't change the outcome.
import type { CardId, ChaosEventRules, DraftPair, Command, Seat, SimOptions, Team } from '@games/chaos-core';

// bump with every rules / stats change too: players on different versions must not share a room (v3: balance pass)
export const PROTOCOL_VERSION = 7;

/** a move as the phone sends it (the server adds the team) */
export type NetCommand =
  | { tick: number; type: 'play'; card: CardId; x: number; y: number }
  | { tick: number; type: 'pickMod'; offerId: number; choice: 0 | 1 | 2 }
  | { tick: number; type: 'ability'; card: CardId; x?: number; y?: number };

/** a move without a tick yet (the lockstep client stamps it) */
export type MoveRequest =
  | { type: 'play'; card: CardId; x: number; y: number }
  | { type: 'pickMod'; offerId: number; choice: 0 | 1 | 2 }
  | { type: 'ability'; card: CardId; x?: number; y?: number };

export interface Hello {
  type: 'hello';
  v: number;
  mode: 'create' | 'join' | 'rejoin';
  code: string;
  /** rejoin only: the secret from the 'room' message */
  token?: string;
  name: string;
  deck: CardId[];
  levels: Partial<Record<CardId, number>>;
  towerLevel: number;
  /** create only: everyone plays at the same card level (default on) */
  equal?: boolean;
  /** create only: 2 = 1v1 (default), 4 = 2v2 */
  size?: 2 | 4;
  /** join a 2v2 room: the team you'd like (0 = the host's team) */
  team?: Team;
  /** your trophies (2v2 bots are made to match the players) */
  trophies?: number;
  /** your player id + key: the relay looks up your real card levels (the ones in `levels` are ignored) */
  account?: { id: string; key: string };
  /** set by the relay itself once the key checked out (anything the phone puts here is replaced) */
  accountId?: string;
}

/** a 2v2 seat as the lobby shows it */
export interface SeatInfo { name: string | null; human: boolean; connected: boolean }
/** quick team pings (2v2) */
export const TEAM_PINGS = ['left', 'right', 'defend', 'push'] as const;
export type TeamPing = (typeof TEAM_PINGS)[number];

export type ClientMsg =
  | Hello
  /** m = match number (a late message from an earlier match is ignored) */
  | { type: 'in'; m: number; seq: number; h: number; cmds?: NetCommand[] }
  | { type: 'hash'; m: number; tick: number; hash: string }
  | { type: 'ping'; t: number }
  | { type: 'emote'; id: string }
  | { type: 'replay'; match: number; data: string }
  | { type: 'rematch' }
  | { type: 'leave' }
  /** 2v2 host: start now (empty seats get bots) */
  | { type: 'begin' }
  | { type: 'draftPick'; round: number; choice: 0 | 1 }
  /** 2v2 lobby: move to the other team (if it has a free seat) */
  | { type: 'switch' }
  /** 2v2: a quick ping for your teammate */
  | { type: 'team'; id: TeamPing };

export interface NetResult {
  winner: Team | null;
  reason: 'main tower' | 'more towers' | 'overtime tower' | 'first tower' | 'draw' | 'opponent left';
  stars: [number, number];
  tick: number;
}

export type ErrorCode = 'not_found' | 'full' | 'expired' | 'rate_limited' | 'bad_deck' | 'bad_request' | 'version' | 'taken' | 'not_switched_on';

export interface MatchStart {
  match: number;
  options: SimOptions;
  /** one per seat */
  names: string[];
  /** your seat (= your team in 1v1) */
  you: Seat;
  equal: boolean;
  /** Verified appearance per seat, not replay or gameplay input. */
  masteryStars?: MasteryStarLoadout[];
  /** 2v2: which seats a bot plays */
  bots?: boolean[];
}

export interface EventRoomConfig { rules: ChaosEventRules; bot: boolean }
export type ServerMsg =
  | { type: 'room'; code: string; you: Seat; token: string; equal: boolean; names: Array<string | null>; expiresIn: number; event?: EventRoomConfig; size?: 2 | 4; seats?: SeatInfo[]; publicPair?: true }
  /** 2v2 lobby changed (someone joined / switched / left) */
  | { type: 'eventDraft'; rules: ChaosEventRules; round: number; total: number; ms: number; pair: DraftPair; picked: boolean; deck: CardId[] }
  | { type: 'lobby'; seats: SeatInfo[]; you: Seat }
  | ({ type: 'start'; startIn: number } & MatchStart)
  | { type: 'frame'; m: number; from: number; upto: number; cmds: Command[] }
  | ({ type: 'resume'; cmds: Command[]; upto: number; horizon: number; seq: number; ended: NetResult | null } & MatchStart)
  | { type: 'pong'; t: number }
  | { type: 'emote'; id: string; from: Seat }
  | { type: 'team'; id: TeamPing; from: Seat }
  /** 2v2: a bot took over a seat (its player left or dropped), or the player came back */
  | { type: 'seat'; seat: Seat; bot: boolean; name: string }
  | { type: 'peer'; connected: boolean; reconnectWithin?: number }
  | { type: 'void'; m: number; reason: 'out_of_sync'; tick: number }
  | { type: 'result'; match: number; result: NetResult; verified: boolean; replays: ReplayVerdict[] }
  /** 1v1 only, after a verified result: your trophy change and your new trophies */
  | { type: 'trophies'; match: number; change: number; trophies: number }
  | { type: 'rematch'; want: boolean[] }
  | { type: 'error'; code: ErrorCode; message: string }
  | { type: 'closed'; reason: 'expired' | 'opponent_left' | 'room_closed' };

export type ReplayVerdict = 'ok' | 'mismatch' | 'missing' | 'checking';

/** how far ahead of the confirmed tick a phone may promise (2 s) */
export const MAX_LEAD = 40;
/** every CHECKPOINT ticks both phones send a state hash (5 s) */
export const HASH_EVERY = 100;
/** everyone's cards and towers sit at this level when "Equal levels" is on */
export const EQUAL_LEVEL = 5;
