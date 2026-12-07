import { evolutionForDeck, isEvolutionId, type EvolutionId } from '@games/chaos-core';
import { EvolutionWallet, type ConfirmedShardAward } from './evolutionWallet';
import type { MasteryStarLoadout } from '@games/chaos-core';
import { MasteryWallet } from './masteryWallet';
import { SeasonLedger } from './seasonLedger';
import { seasonRequest } from './seasonService';
import { configuredSeasonStart, verifiedBotCrowns, verifiedRoomCrowns } from './seasonReceipts';
import { claimJournalLogin, claimJournalQuest, recordQuestBattle, refreshJournal, type QuestBattleCounters } from '@games/chaos-core';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  PLAYER DIRECTORY: names (name#tag) and public profiles               ║
// ╚══════════════════════════════════════════════════════════════════════╝
// One SQLite-backed Durable Object (named "global") holds every player. There is
// no login: each device makes a random player id + secret key, keeps them in the
// save (so the save code moves the identity to another device) and sends both
// with every call. The server only stores a SHA-256 of the key.
//
// HTTP API (POST, JSON body; plain text content type so browsers skip the CORS preflight):
//   /api/me      {id, key, stats?}      -> your account (registers a new id on first use)
//   /api/name    {id, key, name}        -> pick / change your name (once per week)
//   /api/profile {id, key, who}         -> someone's public profile (who = "name#tag" or an id)
//   /api/friends {id, key}              -> friends (with presence), requests in / out, blocked
//   /api/friend  {id, key, op, who}     -> op: add (who = name#tag) | accept | decline | remove | block | unblock (who = id)
//   /api/invite  {id, key, who, mode, code, team?} -> invite an online friend into a room (1v1 / 2v2)
//   /api/match   {id, key, trophies}    -> before a bot battle: {match, seed, botTrophies}
//   /api/result  {id, key, match, record | forfeit} -> after it: the server re-runs the match (bot included)
//                                          and, if it ends the same way, updates your verified trophies
//   /api/top     {id, key}              -> the top 100 (verified trophies) + your own rank
//   /api/sync    {id, key, ops, migrate?} -> server-stored progress (cards, levels, coins, gems, chests...):
//                                          the server applies the game's changes ("ops") in order with
//                                          its own checks and returns its copy, which the game adopts.
//                                          The first sync of a player keeps their phone's progress once.
// WebSocket /social?id=ID, then {type:'auth', key}: presence (online / in battle / offline)
// and live nudges ({type:'changed'} = re-fetch friends, {type:'invite', ...}). It uses the
// hibernation API, so an idle connection costs nothing.
import { DurableObject } from 'cloudflare:workers';
import { reserved, transition, type QueueState } from './publicQueue';
import { arenaIndex, deckProblem, grantChest, tournamentBotOptions } from '@games/chaos-core';
import { bracket, MONDAY, pinnedRotation, type Mode, periodAt, WEEK } from './tournament-ledger';
import { type Loadout, type Ticket, TournamentStore } from './tournament-store';
import type {TournamentRoomConfig, TournamentRoomResult} from '@games/chaos-online';
import type {Env} from './worker';
import {
  applyOp, CARDS, cleanName, ACHIEVEMENTS, TROPHY_ROAD, equippedEmotes, isEarnableEmote, newProfile, recordMatchesProfile, migrateProgress, nameKey, nameProblem, parseFullName, profileFromProgress, progressOf, RENAME_EVERY_MS,
  MASTERY_MATCH_PLAY_CAP, isMasteryCard, owns, type MasteryBattleCounts, STARTER_DECK, TICK_RATE, makeRoomCode, towerLevel, trophyChange, verifyBotMatch, type BotMatchRecord, type CardId, type Profile, type ServerProgress, type TimedOp,
} from '@games/chaos-core';

export interface PublicStats { trophies: number; best: number; level: number; fav: string | null; wins: number }
export interface PublicProfile extends PublicStats { id: string; name: string; tag: string; badge?: string }
export interface Account { id: string; name: string | null; tag: string | null; renamedAt: number | null; nextRename: number | null }

type Body = Record<string, unknown>;
export type ApiResult = { status: number; body: unknown };
export type Presence = 'online' | 'battle' | 'offline';
export interface FriendEntry extends PublicProfile { presence: Presence }
export interface FriendsList { friends: FriendEntry[]; incoming: PublicProfile[]; outgoing: PublicProfile[]; blocked: PublicProfile[] }

/** most friends a player can have, and requests they can have waiting */
export const MAX_FRIENDS = 100;
export const MAX_PENDING = 50;
/** a started bot battle can report its result for a day (e.g. after the phone was offline) */
export const MATCH_TTL = 24 * 3600_000;
/** a bot battle that hasn't reported back after this long was abandoned (counts as a loss) */
export const ABANDON_MS = 30 * 60_000;
/** most ops one sync takes (the rest wait for the next call) and most battles it re-runs */
export const SYNC_MAX_OPS = 200;
export const SYNC_MAX_BATTLES = 10;
/** win-trading limits for ranked online 1v1 (audit S5) */
export const PAIR_RESULTS_PER_DAY = 3;
export const EARLY_FORFEIT_TICKS = 60 * TICK_RATE;
const DAY_MS = 24 * 3600_000;
// A retired match may sync ordinary progress for seven days from issuance.
// Its receipt is never a live ticket for quests, ranked, masteries, or the pass.
const EVOLUTION_SYNC_TTL = 7 * DAY_MS;
const EVOLUTION_SYNC_SWEEP = 256;
/** how many recent battle seeds are remembered (the same battle can't count twice) */
const SEEDS_KEPT = 200;
/**
 * Accounts registered before this moment may bring the progress their phone already had on their
 * first sync (the move to server-stored progress). Anything newer starts from a new profile: a fresh
 * id is free, so trusting a first-sync import let anyone give themselves every card, coins and gems.
 */
export const MIGRATE_CUTOVER = Date.UTC(2026, 11, 6, 12, 0);
/** the day boundary (daily reward, free gift, daily deals, quests) follows a time zone the server
 *  keeps per player; it can change at most this often (travel), so switching zones can't repeat a day */
export const TZ_CHANGE_MS = 7 * 24 * 3600_000;
interface SocialAtt { id: string; authed: boolean; status: 'online' | 'battle' }

const ID = /^[0-9a-f]{32}$/;
const KEY = /^[0-9a-f]{64}$/;
const ok = (body: unknown): ApiResult => ({ status: 200, body });
const fail = (status: number, error: string, message: string): ApiResult => ({ status, body: { error, message } });

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const int = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.floor(x))) : lo);

/** A favourite is a personal display choice; progress counters are not. */
function sharedFavourite(stats: unknown): { fav: string | null } | null {
  if (!stats || typeof stats !== 'object') return null;
  const fav = (stats as Record<string, unknown>).fav;
  return { fav: typeof fav === 'string' && Object.hasOwn(CARDS, fav) ? fav : null };
}

interface PlayerRow { id: string; keyhash: string; name: string | null; name_lc: string | null; tag: string | null; renamed_at: number | null; trophies: number; best: number; level: number; fav: string | null; wins: number; [k: string]: SqlStorageValue }

type BotTicket = { player: string; seed: number; bot_trophies: number; created: number; evolution: string | null }

interface ProgressRow { id: string; data: string; ver: number; at: number; last_battle: number; seeds: string; migrated: number; [k: string]: SqlStorageValue }

export class Directory extends DurableObject<Env> {
  private sql: SqlStorage;
  private tournament: TournamentStore;
  private season?: SeasonLedger;
  private evolutions?: EvolutionWallet;
  private mastery?: MasteryWallet;
  /** a battle can't end sooner after the previous one than this share of its own length (0 = off, for fast test games) */
  private pace: number;
  private queueRooms?: DurableObjectNamespace;
  private migrateBefore: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const p = Number(env.BATTLE_PACE);
    this.pace = Number.isFinite(p) && p >= 0 ? p : 0.9;
    const mb = Number(env.MIGRATE_BEFORE);
    this.migrateBefore = Number.isFinite(mb) && mb > 0 ? mb : MIGRATE_CUTOVER;
    this.sql = ctx.storage.sql;
    this.queueRooms = env.ROOM;
    this.sql.exec('CREATE TABLE IF NOT EXISTS public_queue (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.tournament = new TournamentStore(ctx.storage);
    if (env.EVOLUTION_PREVIEW === '1') this.evolutions = new EvolutionWallet(ctx.storage);
    const epoch=configuredSeasonStart(env.SEASON_START_UTC);
    if(epoch!==undefined)this.season=new SeasonLedger(ctx.storage,epoch);
    if(env.CARD_MASTERY==='1')this.mastery=new MasteryWallet(ctx.storage);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, keyhash TEXT NOT NULL, name TEXT, name_lc TEXT, tag TEXT, renamed_at INTEGER,
      created INTEGER NOT NULL, seen INTEGER NOT NULL,
      trophies INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1, fav TEXT, wins INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS players_name ON players (name_lc, tag)');
    // a -> b: 'req' (a asked b), 'friend' (stored both ways), 'block' (a blocked b)
    this.sql.exec('CREATE TABLE IF NOT EXISTS links (a TEXT NOT NULL, b TEXT NOT NULL, state TEXT NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (a, b))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS links_b ON links (b, state)');
    // verified trophies (only server-checked battles count) and the battles waiting for their result
    const cols = new Set(this.sql.exec<{ name: string }>('PRAGMA table_info(players)').toArray().map((c) => c.name));
    if (!cols.has('vtrophies')) this.sql.exec('ALTER TABLE players ADD COLUMN vtrophies INTEGER NOT NULL DEFAULT 0');
    if (!cols.has('vtime')) this.sql.exec('ALTER TABLE players ADD COLUMN vtime INTEGER NOT NULL DEFAULT 0');
    this.sql.exec('CREATE INDEX IF NOT EXISTS players_v ON players (vtrophies DESC, vtime ASC)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS quest_bot_receipts (player TEXT NOT NULL, seed INTEGER NOT NULL, PRIMARY KEY (player, seed))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, player TEXT NOT NULL, seed INTEGER NOT NULL, bot_trophies INTEGER NOT NULL, created INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS matches_player ON matches (player)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS matches_created ON matches (created)');
    const matchCols = this.sql.exec<{name:string}>('PRAGMA table_info(matches)').toArray();
    if (!matchCols.some(c=>c.name==='evolution')) this.sql.exec('ALTER TABLE matches ADD COLUMN evolution TEXT');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS evolution_sync_receipts (
      id TEXT PRIMARY KEY NOT NULL, player TEXT NOT NULL, seed INTEGER NOT NULL, bot_trophies INTEGER NOT NULL,
      created INTEGER NOT NULL, evolution TEXT NOT NULL)`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS evolution_sync_by_age ON evolution_sync_receipts (created, id)');
    // server-stored progress: the whole economy part of the profile as JSON, a version counter, the
    // time of the last change the server accepted, the end of the last battle and recent battle seeds
    // online 1v1 results already counted (a match counts once, however often it's reported)
    this.sql.exec('CREATE TABLE IF NOT EXISTS online_results (key TEXT PRIMARY KEY, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS online_pairs (pair TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS progress (id TEXT PRIMARY KEY, data TEXT NOT NULL, ver INTEGER NOT NULL, at INTEGER NOT NULL, last_battle INTEGER NOT NULL, seeds TEXT NOT NULL, migrated INTEGER NOT NULL)');
    // the player's time zone as the server keeps it (null = not known yet) and when it last changed
    const pcols = new Set(this.sql.exec<{ name: string }>('PRAGMA table_info(progress)').toArray().map((c) => c.name));
    if (!pcols.has('tz')) this.sql.exec('ALTER TABLE progress ADD COLUMN tz INTEGER');
    if (!pcols.has('tz_at')) this.sql.exec('ALTER TABLE progress ADD COLUMN tz_at INTEGER NOT NULL DEFAULT 0');
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/internal/levels') {
      // the online rooms ask which levels a player really has (never reachable from outside: the worker
      // only forwards /api/* and /social here)
      const b = (await req.json().catch(() => ({}))) as Body;
      return new Response(JSON.stringify(await this.levels(b)), { headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === '/internal/online-result') {
      const b = (await req.json().catch(() => ({}))) as Body;
      return new Response(JSON.stringify(this.onlineResult(b, Date.now())), { headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === '/internal/tournament-result') {
      const r = await req.json<TournamentRoomResult>();
      const receipt = {player: r.owner, entryPeriod: r.period, mode: r.mode, room: r.ticket, receiptId: r.ticket, result: r.result};
      const duplicate = this.tournament.receiptCounted(r.ticket);
      const entry = duplicate ? null : this.tournament.settle(receipt, r.completedAt, Date.now());
      // An expired attempt is terminal; acknowledge it so the Room clears its outbox, without applying the result.
      const ack = duplicate || !!entry || this.tournament.receiptExpired(receipt);
      return Response.json({ack}, {status: ack ? 200 : 409});
    }
    if (url.pathname === '/social') {
      const id = url.searchParams.get('id') ?? '';
      if (!ID.test(id)) return new Response('bad id', { status: 400 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1], [id]);
      pair[1].serializeAttachment({ id, authed: false, status: 'online' } satisfies SocialAtt);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    let body: Body = {};
    try { body = (await req.json()) as Body; } catch { /* empty */ }
    const r = await this.handle(url.pathname.replace(/^\/api\//, ''), body, Date.now());
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }

  /** check the id + key; a new id is registered with this key on first use */
  private async auth(b: Body, now: number): Promise<PlayerRow | { err: ApiResult }> {
    const id = typeof b.id === 'string' ? b.id : '';
    const key = typeof b.key === 'string' ? b.key : '';
    if (!ID.test(id) || !KEY.test(key)) return { err: fail(400, 'bad_request', 'Missing player id.') };
    const hash = await sha256(key);
    const row = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).toArray()[0];
    if (!row) {
      this.sql.exec('INSERT INTO players (id, keyhash, created, seen) VALUES (?, ?, ?, ?)', id, hash, now, now);
      return this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).one();
    }
    if (row.keyhash !== hash) return { err: fail(403, 'forbidden', 'This player belongs to another device.') };
    this.sql.exec('UPDATE players SET seen = ? WHERE id = ?', now, id);
    return row;
  }

  async handle(action: string, b: Body, now: number): Promise<ApiResult> {
    const me = await this.auth(b, now);
    if ('err' in me && typeof me.err === 'object') return me.err as ApiResult;
    const meRow = me as PlayerRow;
    switch (action) {
      case 'me': {
        const preference = sharedFavourite(b.stats);
        if (preference) this.sql.exec('UPDATE players SET fav = ? WHERE id = ?', preference.fav, meRow.id);
        return ok(this.account(meRow.id));
      }
      case 'name': { const r = this.rename(meRow, b.name, now); return 'error' in r ? { status: 409, body: r } : ok(r); }
      case 'profile': {
        const who = typeof b.who === 'string' ? b.who : '';
        const p = this.find(who);
        return p ? ok(p) : fail(404, 'not_found', 'No player with that name#tag.');
      }
      case 'friends': return ok(this.friendsOf(meRow.id));
      case 'friend': return this.friendOp(meRow, String(b.op ?? ''), typeof b.who === 'string' ? b.who : '', now);
      case 'invite': return this.invite(meRow, b, now);
      case 'public-2v2': return this.public2v2(meRow.id, b, now);
      case 'match': return ok(this.newMatch(meRow, b, now));
      case 'result': return this.result(meRow, b, now);
      case 'tournament': return this.handleTournament(meRow, b, now);
      case 'season-pass': return this.handleSeason(meRow.id,b,now);
      case 'evolutions': return this.handleEvolutions(meRow.id,b);
      case 'card-mastery': return this.handleMastery(meRow.id,b);
      case 'quest-journal': return this.questJournal(meRow.id, b, now);
      case 'top': return ok(this.top(meRow.id));
      case 'sync': return this.sync(meRow, b, now);
      default: return fail(404, 'not_found', 'Unknown action.');
    }
  }

  private loadPublicQueue(): QueueState {
    const row = this.sql.exec<{ data: string }>('SELECT data FROM public_queue WHERE id = 1').toArray()[0];
    return row ? JSON.parse(row.data) as QueueState : { members: [], pairs: [] };
  }

  private savePublicQueue(value: QueueState) {
    this.sql.exec('INSERT INTO public_queue (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', JSON.stringify(value));
  }

  private async public2v2(owner: string, b: Body, now: number): Promise<ApiResult> {
    const rooms = this.queueRooms;
    if (!rooms) return fail(503, 'unavailable', 'Public 2v2 is unavailable.');
    const action = b.op;
    if (action !== 'enter' && action !== 'poll' && action !== 'cancel')
      return fail(400, 'bad_request', 'Unknown search operation.');
    const ticket = typeof b.ticket === 'string' ? b.ticket : '';
    if (action !== 'enter' && !ID.test(ticket)) return fail(400, 'bad_request', 'Missing search ticket.');
    if (action === 'enter' && !this.loadProgress(owner))
      return fail(409, 'sync_first', 'Synchronize your progress before searching.');
    const tokens = {
      id: () => crypto.randomUUID().replace(/-/g, ''),
      code: () => makeRoomCode(crypto.getRandomValues(new Uint32Array(1))[0]),
      canPair: (a: string, b: string) => !this.sql.exec("SELECT 1 FROM links WHERE state = 'block' AND ((a = ? AND b = ?) OR (a = ? AND b = ?)) LIMIT 1", a,b,b,a).toArray().length,
    };
    const { turn, departing } = this.ctx.storage.transactionSync(() => {
      const old = this.loadPublicQueue();
      const member = old.members.find(m => m.id === ticket && m.owner === owner);
      const departing = action === 'cancel' && member
        ? old.pairs.find(p => p.id === member.pair && p.stage !== 'confirm')
        : undefined;
      const turn = transition(old, action === 'enter' ? { kind: action, owner } : { kind: action, owner, ticket }, now, tokens);
      this.savePublicQueue(turn.state);
      return { turn, departing };
    });
    if (departing) {
      const room = rooms.get(rooms.idFromName(departing.code));
      this.ctx.waitUntil(room.fetch('https://room/internal/public-2v2/cancel', {
        method: 'POST', body: JSON.stringify({ id: departing.id, owner }),
      }).then(() => undefined, () => undefined));
    }
    if (!turn.launch) return ok(turn.reply);
    const launch = turn.launch;
    const room = rooms.get(rooms.idFromName(launch.code));
    const response = await room.fetch('https://room/internal/public-2v2/reserve', {
      method: 'POST',
      body: JSON.stringify({ code: launch.code, ticket: { id: launch.id, owners: launch.owners, until: launch.until } }),
    }).catch(() => null);
    this.ctx.storage.transactionSync(() => {
      const state = reserved(this.loadPublicQueue(), launch, Date.now(),
        response?.ok ? 'accepted' : response?.status === 409 ? 'collision' : 'retry', tokens.code);
      this.savePublicQueue(state);
    });
    return ok(turn.reply); // Client polls again to receive only the committed code.
  }

  private account(id: string): Account {
    const r = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).one();
    return { id, name: r.name, tag: r.tag, renamedAt: r.renamed_at, nextRename: r.renamed_at === null ? null : r.renamed_at + RENAME_EVERY_MS };
  }

  private rename(me: PlayerRow, raw: unknown, now: number): Account | { error: string; message: string; account: Account } {
    const name = cleanName(typeof raw === 'string' ? raw : '');
    const problem = nameProblem(name);
    if (problem) return { error: 'bad_name', message: problem, account: this.account(me.id) };
    // the first name is free; after that once a week (changing only the capitals is always allowed)
    const sameName = me.name_lc === nameKey(name);
    if (me.name && !sameName && me.renamed_at !== null && now - me.renamed_at < RENAME_EVERY_MS) {
      return { error: 'too_soon', message: 'You can change your name once a week.', account: this.account(me.id) };
    }
    let tag = me.tag;
    if (!sameName || !tag) tag = this.freeTag(nameKey(name));
    if (!tag) return { error: 'name_full', message: 'Too many players have that name. Pick another.', account: this.account(me.id) };
    this.sql.exec('UPDATE players SET name = ?, name_lc = ?, tag = ?, renamed_at = ? WHERE id = ?', name, nameKey(name), tag, sameName ? me.renamed_at : me.name ? now : null, me.id);
    // (the very first pick doesn't start the weekly clock: a player who picks right away can fix a typo)
    return this.account(me.id);
  }

  /** a random free 4-digit tag for this name */
  private freeTag(nameLc: string): string | null {
    const taken = new Set(this.sql.exec<{ tag: string }>('SELECT tag FROM players WHERE name_lc = ?', nameLc).toArray().map((r) => r.tag));
    if (taken.size >= 9000) return null;
    for (;;) {
      const t = String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000));
      if (!taken.has(t)) return t;
    }
  }

  /** a public profile by "name#tag" or by id */
  find(who: string): PublicProfile | null {
    const nt = parseFullName(who);
    const r = nt
      ? this.sql.exec<PlayerRow>('SELECT * FROM players WHERE name_lc = ? AND tag = ?', nameKey(nt.name), nt.tag).toArray()[0]
      : ID.test(who) ? this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', who).toArray()[0] : undefined;
    if (!r || !r.name || !r.tag) return null;
    return this.publicProfile(r);
  }

  // ------------------------------------------------------------------ friends

  private link(a: string, b: string): string | null {
    return this.sql.exec<{ state: string }>('SELECT state FROM links WHERE a = ? AND b = ?', a, b).toArray()[0]?.state ?? null;
  }

  private publicProfile(r: PlayerRow): PublicProfile {
    const progress = this.loadProgress(r.id)?.p;
    const badge = progress?.cosmetics.badge;
    return { id: r.id, name: r.name!, tag: r.tag!, fav: r.fav,
      trophies: progress?.trophies ?? 0, best: progress?.bestTrophies ?? 0, level: progress?.level ?? 1, wins: progress?.stats.wins ?? 0,
      ...(badge && badge !== 'badge.none' ? { badge } : {}) };
  }

  private profiles(sql: string, id: string): PublicProfile[] {
    return this.sql.exec<PlayerRow>(sql, id).toArray().filter((r) => r.name && r.tag)
      .map((r) => this.publicProfile(r));
  }

  friendsOf(id: string): FriendsList {
    const friends = this.profiles("SELECT p.* FROM links l JOIN players p ON p.id = l.b WHERE l.a = ? AND l.state = 'friend'", id)
      .map((f) => ({ ...f, presence: this.presence(f.id) }));
    const order: Record<Presence, number> = { online: 0, battle: 1, offline: 2 };
    friends.sort((x, y) => order[x.presence] - order[y.presence] || y.trophies - x.trophies);
    return {
      friends,
      incoming: this.profiles("SELECT p.* FROM links l JOIN players p ON p.id = l.a WHERE l.b = ? AND l.state = 'req' ORDER BY l.since DESC", id),
      outgoing: this.profiles("SELECT p.* FROM links l JOIN players p ON p.id = l.b WHERE l.a = ? AND l.state = 'req' ORDER BY l.since DESC", id),
      blocked: this.profiles("SELECT p.* FROM links l JOIN players p ON p.id = l.b WHERE l.a = ? AND l.state = 'block'", id),
    };
  }

  private count(sql: string, id: string): number {
    return this.sql.exec<{ n: number }>(sql, id).one().n;
  }

  private friendOp(me: PlayerRow, op: string, who: string, now: number): ApiResult {
    if (!me.name) return fail(409, 'no_name', 'Pick a name first.');
    const other = op === 'add' ? this.find(who) : ID.test(who) ? this.find(who) : null;
    if (!other) return fail(404, 'not_found', op === 'add' ? 'No player with that name#tag.' : 'Player not found.');
    if (other.id === me.id) return fail(409, 'self', "That's you!");
    const mine = this.link(me.id, other.id), theirs = this.link(other.id, me.id);
    const del = (a: string, b: string) => this.sql.exec('DELETE FROM links WHERE a = ? AND b = ?', a, b);
    const put = (a: string, b: string, state: string) => this.sql.exec('INSERT OR REPLACE INTO links (a, b, state, since) VALUES (?, ?, ?, ?)', a, b, state, now);
    const befriend = () => {
      if (this.count("SELECT COUNT(*) AS n FROM links WHERE a = ? AND state = 'friend'", me.id) >= MAX_FRIENDS) return false;
      put(me.id, other.id, 'friend'); put(other.id, me.id, 'friend');
      return true;
    };
    let message = '';
    switch (op) {
      case 'add':
        if (mine === 'friend') return fail(409, 'already', 'You are already friends.');
        if (mine === 'block') return fail(409, 'blocked', 'You blocked this player. Unblock them first.');
        if (theirs === 'req') { if (!befriend()) return fail(409, 'full', `You can have up to ${MAX_FRIENDS} friends.`); message = 'You are now friends!'; break; }
        if (mine === 'req') return fail(409, 'already', 'Request already sent.');
        if (this.count("SELECT COUNT(*) AS n FROM links WHERE a = ? AND state = 'req'", me.id) >= MAX_PENDING) return fail(409, 'full', 'Too many requests waiting. Wait for some answers.');
        // a player who blocked you never sees your request (and you aren't told)
        if (theirs !== 'block') put(me.id, other.id, 'req');
        message = 'Friend request sent!';
        break;
      case 'accept':
        if (theirs !== 'req') return fail(409, 'no_request', 'That request is gone.');
        if (!befriend()) return fail(409, 'full', `You can have up to ${MAX_FRIENDS} friends.`);
        message = 'You are now friends!';
        break;
      case 'decline': if (theirs === 'req') del(other.id, me.id); message = 'Request declined.'; break;
      case 'remove':
        if (mine === 'friend') { del(me.id, other.id); del(other.id, me.id); }
        if (mine === 'req') del(me.id, other.id);
        message = 'Removed.';
        break;
      case 'block':
        del(me.id, other.id);
        if (theirs !== 'block') del(other.id, me.id);
        put(me.id, other.id, 'block');
        message = 'Blocked. They can no longer send you requests or invites.';
        break;
      case 'unblock': if (mine === 'block') del(me.id, other.id); message = 'Unblocked.'; break;
      default: return fail(400, 'bad_request', 'Unknown friend action.');
    }
    this.nudge(me.id);
    this.nudge(other.id);
    return ok({ message, list: this.friendsOf(me.id) });
  }

  private invite(me: PlayerRow, b: Body, now: number): ApiResult {
    const who = typeof b.who === 'string' ? b.who : '';
    const mode = b.mode === '2v2' ? '2v2' : '1v1';
    const code = typeof b.code === 'string' && /^[A-Z0-9]{4,8}$/.test(b.code) ? b.code : '';
    if (!code || !ID.test(who)) return fail(400, 'bad_request', 'Bad invite.');
    if (this.link(me.id, who) !== 'friend') return fail(409, 'not_friends', 'You can only invite friends.');
    const p = this.presence(who);
    if (p === 'offline') return fail(409, 'offline', 'Your friend is offline.');
    const from = this.find(me.id)!;
    // 2v2: which team the friend is invited to (0 = the host's)
    const team = mode === '2v2' && (b.team === 0 || b.team === 1) ? b.team : undefined;
    this.send(who, { type: 'invite', from, mode, code, at: now, ...(team !== undefined ? { team } : {}) });
    return ok({ sent: true, busy: p === 'battle' });
  }

  // ------------------------------------------------------------------ live connections

  private sockets(id: string): WebSocket[] {
    return this.ctx.getWebSockets(id).filter((ws) => (ws.deserializeAttachment() as SocialAtt | null)?.authed);
  }

  private presence(id: string): Presence {
    const s = this.sockets(id);
    if (!s.length) return 'offline';
    return s.some((ws) => (ws.deserializeAttachment() as SocialAtt).status === 'online') ? 'online' : 'battle';
  }

  private send(id: string, msg: unknown) {
    const text = JSON.stringify(msg);
    for (const ws of this.sockets(id)) { try { ws.send(text); } catch { /* closing */ } }
  }

  /** tell a player to re-fetch their friends list */
  private nudge(id: string) { this.send(id, { type: 'changed' }); }

  /** my presence changed: nudge my online friends */
  private presenceChanged(id: string) {
    for (const r of this.sql.exec<{ b: string }>("SELECT b FROM links WHERE a = ? AND state = 'friend'", id).toArray()) {
      if (this.sockets(r.b).length) this.nudge(r.b);
    }
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 2000) return;
    let m: { type?: string; key?: string; status?: string };
    try { m = JSON.parse(data); } catch { return; }
    const att = ws.deserializeAttachment() as SocialAtt;
    if (!att.authed) {
      if (m.type !== 'auth' || typeof m.key !== 'string' || !KEY.test(m.key)) { ws.close(4000, 'auth'); return; }
      const row = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', att.id).toArray()[0];
      if (!row || row.keyhash !== (await sha256(m.key))) { ws.send(JSON.stringify({ type: 'error', code: 'forbidden' })); ws.close(4003, 'forbidden'); return; }
      const before = this.presence(att.id);
      ws.serializeAttachment({ ...att, authed: true, status: m.status === 'battle' ? 'battle' : 'online' } satisfies SocialAtt);
      ws.send(JSON.stringify({ type: 'ready' }));
      if (this.presence(att.id) !== before) this.presenceChanged(att.id);
      return;
    }
    if (m.type === 'status' && (m.status === 'online' || m.status === 'battle')) {
      const before = this.presence(att.id);
      ws.serializeAttachment({ ...att, status: m.status } satisfies SocialAtt);
      if (this.presence(att.id) !== before) this.presenceChanged(att.id);
    } else if (m.type === 'ping') ws.send('{"type":"pong"}');
  }

  async webSocketClose(ws: WebSocket) { this.closed(ws); }
  async webSocketError(ws: WebSocket) { this.closed(ws); }
  private closed(ws: WebSocket) {
    const att = ws.deserializeAttachment() as SocialAtt | null;
    if (!att?.authed) return;
    ws.serializeAttachment({ ...att, authed: false } satisfies SocialAtt);
    if (this.presence(att.id) === 'offline') this.presenceChanged(att.id);
  }

  // ------------------------------------------------------------------ verified trophies + leaderboard

  /** Preserve the server's original setup without keeping the ranked ticket live. */
  private retireBotTicket(id: string, now: number) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`INSERT OR IGNORE INTO evolution_sync_receipts
        SELECT id, player, seed, bot_trophies, created, evolution FROM matches
        WHERE id = ? AND created >= ? AND evolution IS NOT NULL`, id, now - EVOLUTION_SYNC_TTL);
      this.sql.exec('DELETE FROM matches WHERE id = ?', id);
    });
  }

  /** a bot battle is about to start: the server picks the seed (and how strong the bot is) */
  private newMatch(me: PlayerRow, b: Body, now: number) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`DELETE FROM evolution_sync_receipts WHERE id IN (
        SELECT id FROM evolution_sync_receipts WHERE created < ? ORDER BY created, id LIMIT ?
      )`, now - EVOLUTION_SYNC_TTL, EVOLUTION_SYNC_SWEEP);
      this.sql.exec(`INSERT OR IGNORE INTO evolution_sync_receipts
        SELECT id, player, seed, bot_trophies, created, evolution FROM matches
        WHERE created >= ? AND created < ? AND evolution IS NOT NULL`, now - EVOLUTION_SYNC_TTL, now - MATCH_TTL);
      this.sql.exec('DELETE FROM matches WHERE created < ?', now - MATCH_TTL);
    });
    // a battle of yours that never reported back (closed mid-battle?) counts as lost once it is
    // too old to still be running; at most 3 can wait at a time (the oldest one is counted lost)
    let v = (me.vtrophies as number) ?? 0;
    const waiting = this.sql.exec<{ id: string; created: number }>('SELECT id, created FROM matches WHERE player = ? ORDER BY created DESC', me.id).toArray();
    for (const [i, w] of waiting.entries()) {
      if (i >= 2 || w.created < now - ABANDON_MS) {
        this.retireBotTicket(w.id, now);
        v = this.applyOutcome(me.id, v, 'loss', now);
      }
    }
    // the bot is built from your trophies, but never weaker than your verified count allows
    const prog = this.loadProgress(me.id);
    const botTrophies = Math.max(prog ? prog.p.trophies : int(b.trophies, 0, 100_000), v);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const equipped = this.evolutions?.read(me.id);
    const evolution = prog?.p.tutorial === 'done' && equipped
      ? evolutionForDeck(equipped, Object.keys(prog.p.cards) as CardId[], true)
      : undefined;
    this.sql.exec('INSERT INTO matches (id, player, seed, bot_trophies, created, evolution) VALUES (?, ?, ?, ?, ?, ?)', id, me.id, seed, botTrophies, now, evolution ?? null);
    const chosen=Array.isArray(b.deck)?b.deck.filter(isMasteryCard).slice(0,8):prog?.p.deck;
    const stars=prog&&chosen&&this.mastery?.equippedStars(me.id,chosen,card=>prog.p.cards[card]?.level);
    return { match: id, seed, botTrophies, verified: v, ...(evolution ? {evolution} : {}), ...(stars&&Object.keys(stars).length?{masteryStars:stars}:{}) };
  }

  private lockedEvolution(value: unknown, record: BotMatchRecord): EvolutionId | undefined {
    return isEvolutionId(value) && Array.isArray(record.deck) && record.deck.includes(value) ? value : undefined;
  }

  private result(me: PlayerRow, b: Body, now: number): ApiResult {
    const id = typeof b.match === 'string' ? b.match : '';
    const m = this.sql.exec<BotTicket>('SELECT * FROM matches WHERE id = ?', id).toArray()[0];
    if (!m || m.player !== me.id) return fail(404, 'not_found', 'That battle is unknown or already counted.');
    // card levels are checked against the server's copy of your progress, so there must be one
    // (without it any deck at any level was accepted)
    const prog = this.loadProgress(me.id);
    if (!prog && b.forfeit !== true) return fail(409, 'sync_first', 'Your progress is not on the server yet.');
    const rec = b.record as BotMatchRecord;
    const before = (me.vtrophies as number) ?? 0;
    // a battle can't end sooner after it was started than it lasted: the battle stays open (it can be
    // sent again later, or is counted lost once abandoned)
    if (b.forfeit !== true && rec && typeof rec === 'object' && Number.isInteger(rec.result?.tick) && now - m.created < (rec.result.tick / TICK_RATE) * 1000 * this.pace) {
      return ok({ verified: false, reason: 'too fast', vtrophies: before, change: 0 });
    }
    // leaving a battle early = a loss (no need to check: it only costs the one who reports it)
    if (b.forfeit === true) {
      this.sql.exec('DELETE FROM matches WHERE id = ?', id);
      const after = this.applyOutcome(me.id, before, 'loss', now);
      return ok({ verified: true, outcome: 'loss', vtrophies: after, change: after - before, rank: this.rankOf(me.id) });
    }
    // a battle that fails the check counts as lost, like one never reported: otherwise sending a
    // broken record after losing would dodge the loss (audit S4)
    const lost = (reason: string) => {
      this.sql.exec('DELETE FROM matches WHERE id = ?', id);
      const after = this.applyOutcome(me.id, before, 'loss', now);
      return ok({ verified: false, reason, outcome: 'loss', vtrophies: after, change: after - before, rank: this.rankOf(me.id) });
    };
    if (!rec || typeof rec !== 'object' || rec.seed !== m.seed || rec.botTrophies !== m.bot_trophies) return lost('wrong battle');
    if (!Number.isInteger(rec.result?.tick)) return lost('missing record');
    if (rec.evolution !== this.lockedEvolution(m.evolution,rec)) return lost('evolution differs from match ticket');
    // card levels come from the server's copy of your progress, not from what the phone says
    if (prog && Array.isArray(rec.deck) && (rec.deck.some((c) => (rec.levels?.[c] ?? 1) !== (prog.p.cards[c]?.level ?? 0)) || rec.towerLevel !== towerLevel(prog.p))) return lost('levels');
    let played:MasteryBattleCounts|undefined;
    const v = verifyBotMatch(rec,this.mastery?(proof)=>{played=proof;}:undefined);
    if (!v.ok) return lost(v.reason);
    // /result settles ranked separately from the phone's ordinary progress sync.
    this.retireBotTicket(id, now);
    const receipt=verifiedBotCrowns({id,player:me.id,created:m.created},v);
    if(receipt)this.season?.recordVerifiedBattle(receipt,now);
    if(played)this.mastery?.record({owner:me.id,match:id,source:'ranked-bot',standardCompleted:true,win:v.winner===0,plays:played});
    const outcome = v.winner === 0 ? 'win' : v.winner === 1 ? 'loss' : 'draw';
    const after = this.applyOutcome(me.id, before, outcome, now);
    return ok({ verified: true, outcome, vtrophies: after, change: after - before, rank: this.rankOf(me.id) });
  }

  private applyOutcome(id: string, before: number, outcome: 'win' | 'loss' | 'draw', now: number): number {
    const after = Math.max(0, before + trophyChange(before, outcome));
    if (after !== before) this.sql.exec('UPDATE players SET vtrophies = ?, vtime = ? WHERE id = ?', after, now, id);
    return after;
  }

  private rankOf(id: string): number | null {
    const r = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).toArray()[0];
    if (!r || !r.name) return null;
    const ahead = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM players WHERE name IS NOT NULL AND (vtrophies > ? OR (vtrophies = ? AND vtime < ?))', r.vtrophies, r.vtrophies, r.vtime).one().n;
    return ahead + 1;
  }

  // ------------------------------------------------------------------ server-stored progress

  private handleEvolutions(id: string, b: Body): ApiResult {
    const wallet = this.evolutions;
    if (!wallet) return fail(404, 'evolutions_unavailable', 'Evolutions are not open.');
    const progress = this.loadProgress(id);
    if (!progress) return fail(409, 'sync_first', 'Sync your profile first.');
    if (progress.p.tutorial !== 'done') return fail(409, 'tutorial', 'Finish the tutorial first.');
    const ownsCard = (card: string) => Object.hasOwn(progress.p.cards, card);
    if (b.action === 'read') return ok({ wallet: wallet.read(id) });
    if (b.action === 'unlock') {
      const next = wallet.unlock(id, b.card, ownsCard);
      return next ? ok({ wallet: next }) : fail(409, 'evolution_locked', 'Own the card and earn six shards first.');
    }
    if (b.action === 'equip') {
      const next = b.card === null || (typeof b.card === 'string' && ownsCard(b.card)) ? wallet.equip(id, b.card) : null;
      return next ? ok({ wallet: next }) : fail(409, 'evolution_locked', 'Only an unlocked evolution can be equipped.');
    }
    return fail(400, 'bad_request', 'Unknown evolution action.');
  }

  private handleSeason(id:string, b:Body, now:number):ApiResult {
    if(!this.season)return fail(404,'season_unavailable','The Season Pass is not open.');
    return seasonRequest(this.season,{
      load: owner=>this.loadProgress(owner)?.p??null,
      save:(owner,profile)=>{
        // SeasonLedger owns this transaction, including the claim stamp.
        const exists=this.loadProgress(owner);
        if(!exists)return false;
        this.sql.exec('UPDATE progress SET data=?,ver=? WHERE id=?',JSON.stringify(progressOf(profile)),exists.row.ver+1,owner);
        return true;
      },
      onClaim: (owner, season, milestone) => {
        if (milestone === 54 || milestone === 90) {
          this.evolutions?.recordInPrizeTransaction({owner, source:'season', tier:milestone, receipt:`${season}:${milestone}`});
        }
      },
    },id,b,now);
  }

  private handleMastery(owner:string,b:Body):ApiResult {
    const wallet=this.mastery, card=b.card;
    if(!wallet)return fail(404,'mastery_unavailable','Card mastery is not open.');
    if(b.action==='loadout') {
      const p=this.loadProgress(owner)?.p;
      if(!p||p.tutorial!=='done')return ok({masteryStars:{}});
      const selected=Array.isArray(b.deck)?b.deck.filter(isMasteryCard).slice(0,8):p.deck;
      return ok({masteryStars:wallet.equippedStars(owner,selected,id=>p.cards[id]?.level)});
    }
    if(!isMasteryCard(card))return fail(400,'unknown_card','Pick a card first.');
    const read=()=>this.loadProgress(owner);
    const held=()=>{const p=read()?.p;return !!p&&p.tutorial==='done'&&owns(p,card);};
    if(!held())return fail(404,'unowned_card','Unlock this card first.');
    if(b.action==='read')return ok({card,...wallet.read(owner,card)});
    if(b.action==='claim'){
      const coins=wallet.claim(owner,card,held,count=>{
        const state=read();
        if(!state||!owns(state.p,card))return false;
        state.p.coins+=count;
        return this.sql.exec('UPDATE progress SET data=?,ver=? WHERE id=? RETURNING id',
          JSON.stringify(progressOf(state.p)),state.row.ver+1,owner).toArray().length===1;
      });
      return coins ? ok({card,...wallet.read(owner,card),coins}) : fail(409,'mastery_locked','This reward is locked or already claimed.');
    }
    if(b.action==='equip'){
      return wallet.equipStar(owner,card,b.star,id=>read()?.p.cards[id]?.level)
        ? ok({card,...wallet.read(owner,card)}) : fail(409,'stars_locked','Max out this card and claim its mastery first.');
    }
    return fail(400,'bad_action','Pick a mastery action first.');
  }

  private loadProgress(id: string): { p: Profile; row: ProgressRow } | null {
    const row = this.sql.exec<ProgressRow>('SELECT * FROM progress WHERE id = ?', id).toArray()[0];
    if (!row) return null;
    try { return { p: profileFromProgress(JSON.parse(row.data) as ServerProgress), row }; } catch { return null; }
  }

  /**
   * One free challenge of each kind per UTC week. No ladder, quest or ordinary battle credit.
   * The relay locks loadout/rules and the authoritative Room alone settles the result.
   */
  private async handleTournament(me: PlayerRow, b: Body, now: number): Promise<ApiResult> {
    const id = me.id;
    const mode: Mode | null = b.mode === 'regular' || b.mode === 'weekly' ? b.mode : null;
    if (!mode) return fail(400, 'bad_request', 'Unknown tournament.');
    const period = periodAt(now);
    const rotation = mode === 'weekly' ? pinnedRotation(now) : null;
    const event = rotation ? { id: rotation.id, rotation: rotation.rotation, v: rotation.v } : undefined;
    const window = { period, event, endsAt: MONDAY + (period + 1) * WEEK };
    const cur = this.loadProgress(id);
    if (!cur) return fail(409, 'sync_first', 'Sync your profile first.');
    if (cur.p.tutorial !== 'done') return fail(409, 'tutorial', 'Finish the tutorial first.');
    const expose = (entry: ReturnType<TournamentStore['get']>) => entry && ({
      period: entry.period, mode: entry.mode, wins: entry.wins, losses: entry.losses, claimed: entry.claimed,
    });
    const exposeTicket = ({room, period, mode, issued, expires, event}: Ticket) => ({room, period, mode, issued, expires, event});
    if (b.action === 'read') {
      const state = this.tournament.read(id, mode, period, now);
      const catchUp = state.earlier
        .flatMap(e => bracket.filter(prize => e.wins >= prize.wins && !e.claimed.includes(prize.wins)).map(prize => ({period: e.period, tier: prize.wins, prize: prize.prize})));
      return ok({...window, entry: expose(state.entry), active: state.active ? exposeTicket(state.active) : null, catchUp});
    }
    if (b.action === 'enter') return ok({...window, entry: expose(this.tournament.enter(id, mode, now))});
    if (b.action === 'start') {
      if (mode === 'weekly' && !event) return fail(409, 'tournament_unavailable', 'No weekly rule is available.');
      const raw = b.deck;
      if (!Array.isArray(raw) || !raw.every(c => typeof c === 'string' && Object.hasOwn(CARDS, c) && Object.hasOwn(cur.p.cards, c)) || deckProblem(raw)) {
        return fail(400, 'tournament_deck', 'Choose a valid deck that you own.');
      }
      const deck = raw as CardId[];
      const ticketId = [...crypto.getRandomValues(new Uint8Array(12))].map(n => n.toString(16).padStart(2, '0')).join('');
      const wallet = this.evolutions?.read(id);
      const evolution = wallet && evolutionForDeck(wallet,deck,mode==='regular');
      const loadout: Loadout = {
        ...(evolution ? {evolution} : {}),
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
        botTrophies: Math.max(cur.p.trophies, this.verifiedTrophies(id)),
        deck: deck.slice(), levels: Object.fromEntries(deck.map(c => [c, cur.p.cards[c]!.level])),
        towerLevel: towerLevel(cur.p),
      };
      const ticket = this.tournament.makeTicket(id, {room: ticketId, mode, period, issued: now, expires: now + 15 * 60_000, loadout, event}, now);
      if (!ticket) return fail(409, 'tournament_closed', 'Enter an active challenge before playing.');
      if (ticket.expires <= now) return fail(409, 'tournament_settling', 'The last round is still settling.');
      const {options, bot} = tournamentBotOptions(ticket.loadout, ticket.event);
      const cfg: TournamentRoomConfig = {ticket: ticket.room, owner: id, mode: ticket.mode, period: ticket.period,
        expires: ticket.expires, options, opponent: {name: bot.name, skill: bot.skill}, pace: this.pace > 0};
      try {
        const room = this.env.ROOM.get(this.env.ROOM.idFromName(`tournament:${ticket.room}`));
        const claim = await room.fetch('https://room/claim-tournament', {method: 'POST', body: JSON.stringify(cfg)});
        if (claim.ok) {
          this.tournament.markOpened(ticket.room);
          return ok({ticket: exposeTicket(ticket)});
        }
      } catch { /* a retry opens the same reservation rather than another match */ }
      return fail(503, 'tournament_room', 'Could not open the challenge. Try again to resume the same round.');
    }
    // Only the Room can settle a tournament. Browser replay payloads are never accepted here.
    if (b.action === 'claim') {
      if (typeof b.period !== 'number' || !Number.isSafeInteger(b.period) || b.period > period || b.period < period - 4 || typeof b.tier !== 'number') {
        return fail(400, 'bad_request', 'Invalid challenge reward.');
      }
      const { period: earnedPeriod, tier } = b;
      let reward: ReturnType<typeof grantChest> | undefined;
      const taken = this.tournament.take(id, mode, earnedPeriod, tier, kind => {
        reward = grantChest(cur.p, kind, arenaIndex(cur.p.trophies));
        if (tier === 6 || tier === 9 || tier === 12) {
          this.evolutions?.recordInPrizeTransaction({owner:id, source:'tournament', tier, receipt:`${mode}:${earnedPeriod}:${tier}`});
        }
        this.sql.exec('UPDATE progress SET data=?, ver=? WHERE id=?', JSON.stringify(progressOf(cur.p)), cur.row.ver + 1, id);
        return true;
      });
      return taken ? ok({entry: expose(taken.entry), reward}) : fail(409, 'tournament_reward', 'This reward is unavailable or was already claimed.');
    }
    return fail(400, 'bad_request', 'Unknown tournament action.');
  }

  private questJournal(id: string, b: Body, now: number): ApiResult {
    const cur = this.loadProgress(id);
    if (!cur) return fail(409, 'not_synced', 'Sync your profile before using the Quest Journal.');
    const { p, row } = cur;
    if (b.action === 'read') return ok({ journal: refreshJournal(p, now), now });
    if (b.action !== 'quest' && b.action !== 'login') return fail(400, 'bad_request', 'Unknown journal action.');
    if (p.tutorial !== 'done') return fail(409, 'tutorial', 'Finish the tutorial first.');
    const result = b.action === 'quest' ? claimJournalQuest(p, now, b.quest, b.period) : claimJournalLogin(p, now, b.period);
    if (!result.ok) return fail(409, 'quest_claim', result.reason);
    this.sql.exec('UPDATE progress SET data = ?, ver = ? WHERE id = ?', JSON.stringify(progressOf(p)), row.ver + 1, id);
    return ok({ journal: p.questJournal, now, reward: result.reward });
  }

  private sync(me: PlayerRow, b: Body, now: number): ApiResult {
    const cur = this.loadProgress(me.id);
    let migrated = false, cut: string[] = [];
    let p: Profile, at: number, lastBattle: number, seeds: number[], ver: number;
    const ops = Array.isArray(b.ops) ? (b.ops as TimedOp[]).slice(0, SYNC_MAX_OPS) : [];
    let tz: number | null = null, tzAt = 0;
    if (!cur) {
      const serverSeed = crypto.getRandomValues(new Uint32Array(1))[0];
      const raw = b.migrate && typeof b.migrate === 'object' ? (b.migrate as Partial<Profile>) : null;
      if (raw && (me.created as number) < this.migrateBefore) {
        // first time for an account from before server progress: keep the progress the phone already
        // has (cut down where it can't be real). The ops sent along are already part of it. The seed
        // (which decides chest contents) is always the server's.
        // A save code or first-sync body is not proof that a cosmetic was earned.
        const m = migrateProgress({ ...raw, seed: serverSeed, cosmetics: undefined, questJournal: undefined }, serverSeed);
        // Verified milestones, including frontier unlocks, must be claimed with verified trophies on the relay.
        m.profile.road.claimed = m.profile.road.claimed.filter((i)=>{
          const milestone=TROPHY_ROAD[i];
          return !!milestone && !milestone.verified && milestone.reward.type!=='cosmetic';
        });
        for (const a of ACHIEVEMENTS) if (a.stat === 'verifiedTrophies') delete m.profile.achievements[a.id];
        p = m.profile; refreshJournal(p, now); cut = m.cut; migrated = true;
        const prog = progressOf(p);
        this.sql.exec('INSERT INTO progress (id, data, ver, at, last_battle, seeds, migrated) VALUES (?, ?, ?, ?, ?, ?, ?)', me.id, JSON.stringify(prog), 1, now, 0, '[]', now);
        return ok({ progress: prog, ver: 1, applied: ops.length, rejected: [], now, migrated, cut, ...this.verified(me.id) });
      }
      // a newer account starts from a new profile; whatever it sends is applied as ordinary ops
      p = newProfile(serverSeed, typeof me.name === 'string' ? me.name : 'You'); refreshJournal(p, now);
      if (raw) cut = ['import ignored: new account'];
      at = 0; lastBattle = 0; seeds = []; ver = 0;
      this.sql.exec('INSERT INTO progress (id, data, ver, at, last_battle, seeds, migrated) VALUES (?, ?, ?, ?, ?, ?, ?)', me.id, JSON.stringify(progressOf(p)), 0, 0, 0, '[]', 0);
    } else {
      p = cur.p; refreshJournal(p, now); at = cur.row.at; lastBattle = cur.row.last_battle; ver = cur.row.ver;
      try { seeds = JSON.parse(cur.row.seeds) as number[]; } catch { seeds = []; }
      tz = (cur.row as ProgressRow & { tz?: number | null }).tz ?? null;
      tzAt = (cur.row as ProgressRow & { tz_at?: number }).tz_at ?? 0;
    }
    const rejected: Array<{ i: number; reason: string }> = [];
    const chestAwards: ConfirmedShardAward[] = [];
    const usedEvolutionReceipts: string[] = [];
    let applied = 0, battles = 0;
    for (const [i, raw] of ops.entries()) {
      if (!raw || typeof raw !== 'object' || typeof raw.t !== 'string') { rejected.push({ i, reason: 'bad op' }); applied++; continue; }
      if (raw.t === 'battle' && ++battles > SYNC_MAX_BATTLES) break;
      // the server's clock decides: never in the future, never before the last change it accepted
      // the day boundary follows the time zone the server keeps: the phone's is taken the first time,
      // and a change only counts once a week (switching zones back and forth repeated daily rewards)
      const asked = int(raw.tz, -14 * 60, 14 * 60);
      if (tz === null || (asked !== tz && now - tzAt >= TZ_CHANGE_MS)) { tzAt = now; tz = asked; }
      const op = { ...raw, at: Math.max(at, Math.min(now, int(raw.at, 0, now))), tz } as TimedOp;
      const slot = op.t === 'open' ? int(op.slot, 0, 3) : -1;
      const chest = this.evolutions && slot >= 0 ? p.chests[slot]?.kind : undefined;
      const original = op.t === 'battle' && op.match
        ? this.sql.exec<BotTicket>('SELECT * FROM matches WHERE id = ?', String(op.match)).toArray()[0]
        : undefined;
      const retired = !original && op.t === 'battle' && op.match
        ? this.sql.exec<BotTicket>('SELECT * FROM evolution_sync_receipts WHERE id = ? AND created >= ?', String(op.match), now - EVOLUTION_SYNC_TTL).toArray()[0]
        : undefined;
      const why = this.opProblem(me, p, op, lastBattle, seeds, original ?? retired);
      const r = why ? { ok: false as const, reason: why } : applyOp(p, op, { verify: true, verifiedTrophies: this.verifiedTrophies(me.id), minBotTrophies: op.t === 'battle' && !op.match ? p.trophies : undefined,
        onVerifiedBattle: op.t === 'battle' ? (won, counters, crowns, played) => {
          // Offline battles still earn the ordinary economy. Timed quest progress needs a
          // live ticket issued by this relay; a valid player-selected replay is not enough.
          if (!op.match) return;
          const ticket = this.sql.exec<{ player: string; seed: number; bot_trophies: number; created: number }>('SELECT player, seed, bot_trophies, created FROM matches WHERE id = ? AND created >= ?', String(op.match), now - MATCH_TTL).toArray()[0];
          if (!ticket || ticket.player !== me.id || ticket.seed !== op.record.seed || ticket.bot_trophies !== op.record.botTrophies) return;
          const inserted = this.sql.exec('INSERT OR IGNORE INTO quest_bot_receipts (player, seed) VALUES (?, ?) RETURNING seed', me.id, op.record.seed).toArray().length > 0;
          if (inserted) recordQuestBattle(p, now, won, false, counters);
          // The callback runs only after deterministic verification; the live ticket
          // binds the receipt to a server time, account, seed and difficulty.
          this.season?.recordVerifiedBattle({owner:me.id,battle:String(op.match),startedAt:ticket.created,crowns,source:'ranked-bot'},now);
          if(this.mastery){
            const plays=Object.fromEntries(Object.entries(played).map(([card,count])=>[card,Math.min(MASTERY_MATCH_PLAY_CAP,count)]));
            this.mastery.record({owner:me.id,match:String(op.match),source:'ranked-bot',standardCompleted:true,win:won,plays});
          }
        } : undefined });
      if (op.t === 'battle' || op.t === 'quit') {
        this.leaderboardResult(me, op, r, now);
      }
      if (!r.ok) rejected.push({ i, reason: r.reason });
      else {
        at = op.at;
        if (chest === 'legendary' || chest === 'chaos') {
          chestAwards.push({owner:me.id, source:'chest', tier:chest, receipt:`slots:${p.stats.chestsOpened ?? 0}`});
        }
        if (op.t === 'battle') {
          lastBattle = op.at;
          seeds = [...seeds, op.record.seed].slice(-SEEDS_KEPT);
          if (retired) usedEvolutionReceipts.push(String(op.match));
        }
      }
      applied++;
    }
    // changes made while offline can't be dated before this sync from now on
    at = Math.max(at, now);
    ver++;
    const prog = progressOf(p);
    const saveProgress = () => {
      this.sql.exec('UPDATE progress SET data = ?, ver = ?, at = ?, last_battle = ?, seeds = ?, tz = ?, tz_at = ? WHERE id = ?', JSON.stringify(prog), ver, at, lastBattle, JSON.stringify(seeds), tz, tzAt, me.id);
    };
    if (chestAwards.length || usedEvolutionReceipts.length) this.ctx.storage.transactionSync(() => {
      saveProgress();
      for (const id of usedEvolutionReceipts) this.sql.exec('DELETE FROM evolution_sync_receipts WHERE id = ? AND player = ?', id, me.id);
      for (const receipt of chestAwards) this.evolutions!.recordInPrizeTransaction(receipt);
    });
    else saveProgress();
    // the public profile shows the server's numbers
    this.sql.exec('UPDATE players SET trophies = ?, best = ?, level = ?, wins = ? WHERE id = ?', p.trophies, p.bestTrophies, p.level, p.stats.wins ?? 0, me.id);
    return ok({ progress: prog, ver, applied, rejected, now, migrated, cut, ...this.verified(me.id) });
  }

  /** checks only the server can make (time, replays of old battles, the bot the server picked) */
  private opProblem(me: PlayerRow, p: Profile, op: TimedOp, lastBattle: number, seeds: number[], ticket: BotTicket | undefined): string | null {
    if (op.t === 'road') {
      if (!Number.isInteger(op.i) || op.i < 0) return 'unknown milestone';
      const m = TROPHY_ROAD[op.i];
      if (m?.reward.type === 'cosmetic' && this.verifiedTrophies(me.id) < m.trophies) return 'cosmetic needs verified trophies';
    }
    if (op.t !== 'battle') return null;
    const r = op.record;
    if (!r || typeof r !== 'object' || !r.result || !Number.isInteger(r.result.tick)) return 'missing record';
    if (seeds.includes(r.seed)) return 'already counted';
    const own = Array.isArray(r.deck) && r.levels ? recordMatchesProfile(p, r) : 'missing record';
    if (own) return own;
    // a battle takes as long as it takes: two can't end closer together than the second one lasted
    const ms = (r.result.tick / TICK_RATE) * 1000 * this.pace;
    if (lastBattle && op.at - lastBattle < ms) return 'too fast';
    if (op.match) {
      const m = ticket;
      if (m && (m.player !== me.id || m.seed !== r.seed || m.bot_trophies !== r.botTrophies)) return 'wrong battle';
      if (m && op.at - m.created < ms) return 'too fast';
      if (r.evolution !== this.lockedEvolution(m?.evolution,r)) return 'evolution differs from match ticket';
      // (an unknown match id: e.g. it already timed out as abandoned. Still checked against your trophies.)
      if (!m && r.botTrophies < p.trophies) return 'bot too weak';
    } else if (r.evolution !== undefined) return 'evolution requires a match ticket';
    return null;
  }

  /** a synced battle that the server seeded also counts on the leaderboard */
  private leaderboardResult(me: PlayerRow, op: TimedOp, r: { ok: boolean; reason?: string }, now: number) {
    if ((op.t !== 'battle' && op.t !== 'quit') || !op.match) return;
    const m = this.sql.exec<{ id: string; player: string; seed: number }>('SELECT * FROM matches WHERE id = ?', String(op.match)).toArray()[0];
    if (!m || m.player !== me.id) return;
    // sent too soon, or a repeat: the battle stays open (it can come again, or is lost once abandoned)
    if (op.t === 'battle' && !r.ok && (r.reason === 'too fast' || r.reason === 'already counted')) return;
    this.sql.exec('DELETE FROM matches WHERE id = ?', m.id);
    const before = this.sql.exec<{ v: number }>('SELECT vtrophies AS v FROM players WHERE id = ?', me.id).one().v;
    // a server-seeded battle that fails the check counts as lost, like one never reported (audit S4)
    const failed = op.t === 'battle' && (!r.ok || op.record.seed !== m.seed);
    const outcome = op.t === 'quit' || failed ? 'loss' : op.record.result.winner === 0 ? 'win' : op.record.result.winner === 1 ? 'loss' : 'draw';
    this.applyOutcome(me.id, before, outcome, now);
  }

  private verifiedTrophies(id: string) {
    return this.sql.exec<{ v: number }>('SELECT vtrophies AS v FROM players WHERE id = ?', id).one().v;
  }

  private verified(id: string) {
    return { vtrophies: this.verifiedTrophies(id), rank: this.rankOf(id) };
  }

  /**
   * A verified online 1v1 (the room re-ran the players' replays, or the other player left): both
   * players' trophies move like any battle, on their server-stored progress and on the leaderboard.
   * Only between two players the server knows; each match counts once. 2v2 never comes here.
   */
  onlineResult(b: Body, now: number): { counted: boolean; reason?: string; players?: Array<{ change: number; trophies: number }> } {
    const key = typeof b.key === 'string' && b.key.length <= 80 ? b.key : '';
    const ids = Array.isArray(b.players) ? (b.players as unknown[]) : [];
    if (!key || ids.length !== 2 || !ids.every((x) => typeof x === 'string' && ID.test(x)) || ids[0] === ids[1]) return { counted: false, reason: 'bad request' };
    const winner = b.winner === 0 || b.winner === 1 ? b.winner : null;
    if (this.sql.exec('SELECT key FROM online_results WHERE key = ?', key).toArray().length) return { counted: false, reason: 'already counted' };
    const progs = (ids as string[]).map((id) => this.loadProgress(id));
    if (progs.some((p) => !p)) return { counted: false, reason: 'unknown player' };
    this.sql.exec('INSERT INTO online_results (key, at) VALUES (?, ?)', key, now);
    this.sql.exec('DELETE FROM online_results WHERE at < ?', now - 7 * 24 * 3600_000);
    // win-trading (audit S5): the same two players count at most PAIR_RESULTS_PER_DAY times a day,
    // and a match the loser left within the first minute costs the leaver but wins nothing
    const pair = [...(ids as string[])].sort().join(':');
    this.sql.exec('DELETE FROM online_pairs WHERE at < ?', now - DAY_MS);
    if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM online_pairs WHERE pair = ?', pair).one().n >= PAIR_RESULTS_PER_DAY) return { counted: false, reason: 'same opponent too often' };
    this.sql.exec('INSERT INTO online_pairs (pair, at) VALUES (?, ?)', pair, now);
    const early = b.left === true && !(typeof b.ticks === 'number' && b.ticks >= EARLY_FORFEIT_TICKS);
    if(this.season&&b.left!==true&&typeof b.startedAt==='number'&&Array.isArray(b.completedCrownScore)&&b.completedCrownScore.length===2) {
      for(const receipt of verifiedRoomCrowns({roomResultKey:key,startedAt:b.startedAt,
        players:[String(ids[0]),String(ids[1])],completedCrownScore:[b.completedCrownScore[0],b.completedCrownScore[1]]}))
        this.season.recordVerifiedBattle(receipt,now);
    }
    const out: Array<{ change: number; trophies: number }> = [];
    for (const [seat, id] of (ids as string[]).entries()) {
      const { p, row } = progs[seat]!;
      const outcome = winner === null ? 'draw' : winner === seat ? 'win' : 'loss';
      if (early && outcome !== 'loss') { out.push({ change: 0, trophies: p.trophies }); continue; }
      const evidence = Array.isArray(b.quest) ? b.quest[seat] as QuestBattleCounters | undefined : undefined;
      if (evidence && typeof evidence === 'object') recordQuestBattle(p, now, outcome === 'win', true, evidence);
      const plays=Array.isArray(b.masteryPlays)?b.masteryPlays[seat]:null;
      if(this.mastery&&b.left!==true&&plays&&typeof plays==='object'&&!Array.isArray(plays)){
        this.mastery.record({owner:id,match:key,source:'ranked-room',standardCompleted:true,win:outcome==='win',plays});
      }
      const change = trophyChange(p.trophies, outcome);
      p.trophies = Math.max(0, p.trophies + change);
      p.bestTrophies = Math.max(p.bestTrophies, p.trophies);
      p.stats.bestTrophies = p.bestTrophies;
      p.stats.onlineBattles = (p.stats.onlineBattles ?? 0) + 1;
      if (outcome === 'win') p.stats.onlineWins = (p.stats.onlineWins ?? 0) + 1;
      const before = this.verifiedTrophies(id);
      this.applyOutcome(id, before, outcome, now);
      this.sql.exec('UPDATE progress SET data = ?, ver = ? WHERE id = ?', JSON.stringify(progressOf(p)), row.ver + 1, id);
      this.sql.exec('UPDATE players SET trophies = ?, best = ? WHERE id = ?', p.trophies, p.bestTrophies, id);
      out.push({ change, trophies: p.trophies });
    }
    return { counted: true, players: out };
  }

  /** the levels an online room uses for this player (their real ones; level 1 for anyone unknown) */
  private async levels(b: Body): Promise<{ levels: Partial<Record<CardId, number>>; towerLevel: number; known: boolean; verifiedEmotes: string[]; unowned?: CardId; verifiedEvolution?: EvolutionId; masteryStars?: MasteryStarLoadout }> {
    const deck = Array.isArray(b.deck) ? (b.deck as unknown[]).filter((c): c is CardId => typeof c === 'string' && c in CARDS).slice(0, 8) : [];
    const id = typeof b.id === 'string' ? b.id : '', key = typeof b.key === 'string' ? b.key : '';
    const ones = { levels: Object.fromEntries(deck.map((c) => [c, 1])), towerLevel: 1, known: false, verifiedEmotes: [] as string[] };
    if (!ID.test(id) || !KEY.test(key)) return ones;
    const row = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).toArray()[0];
    if (!row || row.keyhash !== (await sha256(key))) return ones;
    const prog = this.loadProgress(id);
    if (!prog) return ones;
    // Arena relates to progression, never admission. Allow the first battle's starter
    // loans just as the bot verifier does; nothing else can enter a verified loadout unowned.
    const unowned = deck.find((c) => !prog.p.cards[c] && !STARTER_DECK.includes(c));
    const wallet = this.evolutions?.read(id);
    const verifiedEvolution = !unowned && wallet && prog.p.tutorial==='done'
      ? evolutionForDeck(wallet, deck.filter(c=>Object.hasOwn(prog.p.cards,c)), true) : undefined;
    const masteryStars = this.mastery?.equippedStars(id,deck,card=>prog.p.cards[card]?.level);
    return { levels: Object.fromEntries(deck.map((c) => [c, prog.p.cards[c]?.level ?? 1])), towerLevel: towerLevel(prog.p), known: true, verifiedEmotes: equippedEmotes(prog.p).filter(isEarnableEmote), unowned, verifiedEvolution,
      ...(masteryStars&&Object.keys(masteryStars).length?{masteryStars}:{}) };
  }

  top(id: string) {
    // Keep ranking entirely on verified trophies. Read the display level from the same
    // server save as public profiles, including immediately after eligible save migration.
    const rows = this.sql.exec<{ id: string; name: string; tag: string; vtrophies: number; level: number | null }>(`
      SELECT p.id,p.name,p.tag,p.vtrophies,
        CASE WHEN json_valid(s.data) THEN json_extract(s.data, '$.level') END AS level
      FROM (SELECT id,name,tag,vtrophies,vtime FROM players WHERE name IS NOT NULL ORDER BY vtrophies DESC,vtime ASC LIMIT 100) p
      LEFT JOIN progress s ON s.id=p.id ORDER BY p.vtrophies DESC,p.vtime ASC
    `).toArray();
    const list = rows.map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, tag: r.tag, trophies: r.vtrophies, level: int(r.level, 1, 14) }));
    const me = this.sql.exec<PlayerRow>('SELECT * FROM players WHERE id = ?', id).toArray()[0];
    return { top: list, me: me ? { rank: this.rankOf(id), trophies: me.vtrophies as number } : null, total: this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM players WHERE name IS NOT NULL').one().n };
  }
}
