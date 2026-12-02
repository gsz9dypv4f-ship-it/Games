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
//   /api/invite  {id, key, who, mode, code} -> invite an online friend into a room (1v1 / 2v2)
// WebSocket /social?id=ID, then {type:'auth', key}: presence (online / in battle / offline)
// and live nudges ({type:'changed'} = re-fetch friends, {type:'invite', ...}). It uses the
// hibernation API, so an idle connection costs nothing.
import { DurableObject } from 'cloudflare:workers';
import { CARDS, cleanName, nameKey, nameProblem, parseFullName, RENAME_EVERY_MS } from '@games/chaos-core';

export interface PublicStats { trophies: number; best: number; level: number; fav: string | null; wins: number }
export interface PublicProfile extends PublicStats { id: string; name: string; tag: string }
export interface Account { id: string; name: string | null; tag: string | null; renamedAt: number | null; nextRename: number | null }

type Body = Record<string, unknown>;
export type ApiResult = { status: number; body: unknown };
export type Presence = 'online' | 'battle' | 'offline';
export interface FriendEntry extends PublicProfile { presence: Presence }
export interface FriendsList { friends: FriendEntry[]; incoming: PublicProfile[]; outgoing: PublicProfile[]; blocked: PublicProfile[] }

/** most friends a player can have, and requests they can have waiting */
export const MAX_FRIENDS = 100;
export const MAX_PENDING = 50;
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

/** the stats a player shares on their profile (reported by the game; not used for rankings) */
function cleanStats(s: unknown): PublicStats | null {
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  const fav = typeof o.fav === 'string' && o.fav in CARDS ? o.fav : null;
  const trophies = int(o.trophies, 0, 100_000);
  return { trophies, best: Math.max(trophies, int(o.best, 0, 100_000)), level: int(o.level, 1, 14), fav, wins: int(o.wins, 0, 10_000_000) };
}

interface PlayerRow { id: string; keyhash: string; name: string | null; name_lc: string | null; tag: string | null; renamed_at: number | null; trophies: number; best: number; level: number; fav: string | null; wins: number; [k: string]: SqlStorageValue }

export class Directory extends DurableObject {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, keyhash TEXT NOT NULL, name TEXT, name_lc TEXT, tag TEXT, renamed_at INTEGER,
      created INTEGER NOT NULL, seen INTEGER NOT NULL,
      trophies INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1, fav TEXT, wins INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS players_name ON players (name_lc, tag)');
    // a -> b: 'req' (a asked b), 'friend' (stored both ways), 'block' (a blocked b)
    this.sql.exec('CREATE TABLE IF NOT EXISTS links (a TEXT NOT NULL, b TEXT NOT NULL, state TEXT NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (a, b))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS links_b ON links (b, state)');
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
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
        const s = cleanStats(b.stats);
        if (s) this.sql.exec('UPDATE players SET trophies = ?, best = ?, level = ?, fav = ?, wins = ? WHERE id = ?', s.trophies, s.best, s.level, s.fav, s.wins, meRow.id);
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
      default: return fail(404, 'not_found', 'Unknown action.');
    }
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
    return { id: r.id, name: r.name, tag: r.tag, trophies: r.trophies, best: r.best, level: r.level, fav: r.fav, wins: r.wins };
  }

  // ------------------------------------------------------------------ friends

  private link(a: string, b: string): string | null {
    return this.sql.exec<{ state: string }>('SELECT state FROM links WHERE a = ? AND b = ?', a, b).toArray()[0]?.state ?? null;
  }

  private profiles(sql: string, id: string): PublicProfile[] {
    return this.sql.exec<PlayerRow>(sql, id).toArray().filter((r) => r.name && r.tag)
      .map((r) => ({ id: r.id, name: r.name!, tag: r.tag!, trophies: r.trophies, best: r.best, level: r.level, fav: r.fav, wins: r.wins }));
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
    this.send(who, { type: 'invite', from, mode, code, at: now });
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
}
