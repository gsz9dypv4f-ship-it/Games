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
import { DurableObject } from 'cloudflare:workers';
import { CARDS, cleanName, nameKey, nameProblem, parseFullName, RENAME_EVERY_MS } from '@games/chaos-core';

export interface PublicStats { trophies: number; best: number; level: number; fav: string | null; wins: number }
export interface PublicProfile extends PublicStats { id: string; name: string; tag: string }
export interface Account { id: string; name: string | null; tag: string | null; renamedAt: number | null; nextRename: number | null }

type Body = Record<string, unknown>;
export type ApiResult = { status: number; body: unknown };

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
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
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
}
