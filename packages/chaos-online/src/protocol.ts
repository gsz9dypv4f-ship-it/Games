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
import type { CardId, Command, SimOptions, Team } from '@games/chaos-core';

export const PROTOCOL_VERSION = 1;

/** a move as the phone sends it (the server adds the team) */
export type NetCommand =
  | { tick: number; type: 'play'; card: CardId; x: number; y: number }
  | { tick: number; type: 'pickMod'; offerId: number; choice: 0 | 1 }
  | { tick: number; type: 'ability'; card: CardId; x?: number; y?: number };

/** a move without a tick yet (the lockstep client stamps it) */
export type MoveRequest =
  | { type: 'play'; card: CardId; x: number; y: number }
  | { type: 'pickMod'; offerId: number; choice: 0 | 1 }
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
}

export type ClientMsg =
  | Hello
  /** m = match number (a late message from an earlier match is ignored) */
  | { type: 'in'; m: number; seq: number; h: number; cmds?: NetCommand[] }
  | { type: 'hash'; m: number; tick: number; hash: string }
  | { type: 'ping'; t: number }
  | { type: 'emote'; id: string }
  | { type: 'replay'; match: number; data: string }
  | { type: 'rematch' }
  | { type: 'leave' };

export interface NetResult {
  winner: Team | null;
  reason: 'main tower' | 'more towers' | 'overtime tower' | 'draw' | 'opponent left';
  stars: [number, number];
  tick: number;
}

export type ErrorCode = 'not_found' | 'full' | 'expired' | 'rate_limited' | 'bad_deck' | 'bad_request' | 'version' | 'taken' | 'not_switched_on';

export interface MatchStart {
  match: number;
  options: SimOptions;
  names: [string, string];
  you: Team;
  equal: boolean;
}

export type ServerMsg =
  | { type: 'room'; code: string; you: Team; token: string; equal: boolean; names: [string | null, string | null]; expiresIn: number }
  | ({ type: 'start'; startIn: number } & MatchStart)
  | { type: 'frame'; m: number; from: number; upto: number; cmds: Command[] }
  | ({ type: 'resume'; cmds: Command[]; upto: number; horizon: number; seq: number; ended: NetResult | null } & MatchStart)
  | { type: 'pong'; t: number }
  | { type: 'emote'; id: string; from: Team }
  | { type: 'peer'; connected: boolean; reconnectWithin?: number }
  | { type: 'void'; m: number; reason: 'out_of_sync'; tick: number }
  | { type: 'result'; match: number; result: NetResult; verified: boolean; replays: [ReplayVerdict, ReplayVerdict] }
  | { type: 'rematch'; want: [boolean, boolean] }
  | { type: 'error'; code: ErrorCode; message: string }
  | { type: 'closed'; reason: 'expired' | 'opponent_left' | 'room_closed' };

export type ReplayVerdict = 'ok' | 'mismatch' | 'missing' | 'checking';

/** how far ahead of the confirmed tick a phone may promise (2 s) */
export const MAX_LEAD = 40;
/** every CHECKPOINT ticks both phones send a state hash (5 s) */
export const HASH_EVERY = 100;
/** everyone's cards and towers sit at this level when "Equal levels" is on */
export const EQUAL_LEVEL = 5;
