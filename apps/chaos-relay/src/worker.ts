import type { MasteryStarLoadout } from '@games/chaos-core';
import { configuredSeasonStart } from './seasonReceipts';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH ONLINE RELAY (Cloudflare Worker + Durable Objects)       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Routes (all WebSockets except /health):
//   GET /health                    -> {"ok":true}
//   GET /ws/create?device=ID       -> a new room with a fresh 6-character code
//   GET /ws/join/CODE?device=ID    -> join a friend's room
//   GET /ws/rejoin/CODE            -> come back after a dropped connection
//   POST /api/...                  -> players: names, profiles, friends (see directory.ts)
//   GET /social?id=ID              -> presence + live friend nudges / invites (WebSocket)
// After connecting, the game sends {type:'hello', ...}; see packages/chaos-online.
//
// Each room is one Durable Object (named by its code). It uses the WebSocket
// hibernation API, so a room that's waiting for a friend costs nothing while idle.
import { DurableObject } from 'cloudflare:workers';
import { eventRotation, makeRoomCode, normalizeRoomCode, isEvolutionId, type EvolutionId, type Seat } from '@games/chaos-core';
import { Directory } from './directory';
import { DEFAULT_TIMINGS, LIMITS, PROTOCOL_VERSION, RoomCore, WindowLimiter, type ErrorCode, type OnlineResult, type PublicPair, type RoomSnapshot, type RoomTimings, type ServerMsg, type TournamentRoomConfig, type TournamentRoomResult } from '@games/chaos-online';
import { checksDeckOwnership } from './tournament-admission';

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  LIMITER: DurableObjectNamespace<Limiter>;
  DIR: DurableObjectNamespace<Directory>;
  /** name changes / friend requests per IP per 10 minutes (default 60) */
  API_PER_IP?: string;
  SYNC_PER_IP?: string;
  BATTLE_PACE?: string;
  MIGRATE_BEFORE?: string;
  /** One canonical launch date e.g. 2026-12-07. Unset keeps the free pass off. */
  SEASON_START_UTC?: string;
  /** Private feature gate; wallet only, never changes a battle. */
  EVOLUTION_PREVIEW?: string;
  /** Unset keeps the private card-mastery integration off. */
  CARD_MASTERY?: string;
  /** optional overrides (tests use short timers): */
  ROOM_EXPIRE_MS?: string;
  RECONNECT_MS?: string;
  REPLAY_WAIT_MS?: string;
  COUNTDOWN_MS?: string;
  CREATES_PER_DEVICE?: string;
  CREATES_PER_IP?: string;
  JOINS_PER_DEVICE?: string;
  JOINS_PER_IP?: string;
}

const VERSION = 1;
/** API calls that change something (rate-limited per IP) */
const WRITES = new Set(['/api/name', '/api/friend', '/api/invite', '/api/match', '/api/result', '/api/tournament', '/api/season-pass', '/api/evolutions', '/api/card-mastery']);
const MAX_MESSAGE = 300_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
});

/** accept the socket just long enough to say why not (browsers can't read a refused handshake) */
function refuse(code: ErrorCode, message: string): Response {
  const pair = new WebSocketPair();
  pair[1].accept();
  pair[1].send(JSON.stringify({ type: 'error', code, message } satisfies ServerMsg));
  pair[1].close(4000, code);
  return new Response(null, { status: 101, webSocket: pair[0] });
}

const num = (s: string | undefined, d: number) => (s && Number.isFinite(Number(s)) ? Number(s) : d);

function timings(env: Env): RoomTimings {
  return {
    ...DEFAULT_TIMINGS,
    expireMs: num(env.ROOM_EXPIRE_MS, DEFAULT_TIMINGS.expireMs),
    reconnectMs: num(env.RECONNECT_MS, DEFAULT_TIMINGS.reconnectMs),
    replayWaitMs: num(env.REPLAY_WAIT_MS, DEFAULT_TIMINGS.replayWaitMs),
    countdownMs: num(env.COUNTDOWN_MS, DEFAULT_TIMINGS.countdownMs),
  };
}

async function allowed(env: Env, key: string, max: number): Promise<boolean> {
  const stub = env.LIMITER.get(env.LIMITER.idFromName(key));
  const r = await stub.fetch(`https://limiter/hit?max=${max}&window=${LIMITS.windowMs}`);
  return r.ok;
}

/** what a phone on another version of the game gets from the API and the friends socket */
export const UPDATE_REQUIRED = { error: 'update_required', message: 'Chaos Clash was updated. Reload the game to keep playing online.' } as const;
/** the API body carries the app's protocol version (cv) since the release that added it */
function sameVersion(body: string): boolean {
  try { return (JSON.parse(body) as { cv?: unknown } | null)?.cv === PROTOCOL_VERSION; } catch { return false; }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health' || url.pathname === '/') return json({ ok: true, service: 'chaos-clash-relay', version: VERSION, protocol: PROTOCOL_VERSION, features: { public2v2: true, tournaments: true, cardMastery: env.CARD_MASTERY==='1', evolutions: env.EVOLUTION_PREVIEW === '1', seasonPass: configuredSeasonStart(env.SEASON_START_UTC) !== undefined } });
    if (url.pathname === '/events' && req.method === 'GET') {
      // Events owns the Season Pass entry. Advertise it in this existing request
      // so the tab need not fetch a second capability endpoint before rendering.
      return json({
        ...eventRotation(Date.now()),
        features: { seasonPass: configuredSeasonStart(env.SEASON_START_UTC) !== undefined },
      });
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
      if (req.method !== 'POST') return json({ error: 'bad_request', message: 'Use POST.' }, 405);
      const text = await req.text();
      if (text.length > 20_000) return json({ error: 'bad_request', message: 'Too big.' }, 413);
      // a phone on an older (or newer) version of the game: its rules and battle replays don't
      // match this server's, so nothing it sends is applied. Old apps keep their changes queued
      // and send them again once the player reloads into the new version (docs/release.md).
      if (!sameVersion(text)) return json(UPDATE_REQUIRED, 426);
      const ip = req.headers.get('cf-connecting-ip') ?? 'local';
      // (only the calls that write are rate-limited: every check is one more Durable Object request)
      if (WRITES.has(url.pathname) && !(await allowed(env, `api:ip:${ip}`, num(env.API_PER_IP, 60)))) return json({ error: 'rate_limited', message: 'Too many requests. Wait a few minutes.' }, 429);
      // sync re-runs up to 10 battles per call on the one shared Directory (audit S6): its own, more
      // generous limit (a classroom of Chromebooks can share one address; a refused phone keeps its
      // queue and tries again later, so nothing is lost)
      if (url.pathname === '/api/sync' && !(await allowed(env, `sync:ip:${ip}`, num(env.SYNC_PER_IP, num(env.API_PER_IP, 60) * 4)))) return json({ error: 'rate_limited', message: 'Too many requests. Wait a few minutes.' }, 429);
      if (url.pathname === '/api/public-2v2' && !(await allowed(env, `public-queue:${ip}`, 750)))
        return json({ error: 'rate_limited', message: 'Too many searches. Try again shortly.' }, 429);
      const r = await env.DIR.get(env.DIR.idFromName('global')).fetch(`https://dir${url.pathname}`, { method: 'POST', body: text });
      return json(await r.json(), r.status);
    }
    if (url.pathname === '/social') {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected a WebSocket' }, 426);
      if (url.searchParams.get('cv') !== String(PROTOCOL_VERSION)) return json(UPDATE_REQUIRED, 426);
      return env.DIR.get(env.DIR.idFromName('global')).fetch(`https://dir/social${url.search}`, req);
    }
    if (!url.pathname.startsWith('/ws/')) return json({ error: 'not found' }, 404);
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected a WebSocket' }, 426);
    const device = (url.searchParams.get('device') ?? '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40) || 'unknown';
    const ip = req.headers.get('cf-connecting-ip') ?? 'local';
    const [, , action, rawCode] = url.pathname.split('/');

    if (action === 'tournament' || (action === 'rejoin' && /^[0-9a-f]{24}$/.test(rawCode ?? ''))) {
      if (!/^[0-9a-f]{24}$/.test(rawCode ?? '')) return refuse('not_found', 'That challenge was not found.');
      if (!(await allowed(env, `join:dev:${device}`, num(env.JOINS_PER_DEVICE, LIMITS.joinsPerDevice)))) {
        return refuse('rate_limited', 'Too many tries. Wait a few minutes.');
      }
      const stub = env.ROOM.get(env.ROOM.idFromName(`tournament:${rawCode}`));
      return stub.fetch('https://room/ws', req);
    }

    if (action === 'create') {
      const requested=url.searchParams.get('event'), active=eventRotation(Date.now()).rules;
      const rotation=url.searchParams.get('rotation');
      if(requested!==null && (active.id!==requested || String(active.rotation)!==rotation)) return refuse('expired','The event has rotated. Open the new event.');
      if (!(await allowed(env, `create:dev:${device}`, num(env.CREATES_PER_DEVICE, LIMITS.createsPerDevice)))
        || !(await allowed(env, `create:ip:${ip}`, num(env.CREATES_PER_IP, LIMITS.createsPerIp)))) {
        return refuse('rate_limited', 'Too many new rooms. Wait a few minutes.');
      }
      // pick a free code (a clash is very unlikely: 31^6 = 887 million codes)
      for (let i = 0; i < 6; i++) {
        const code = makeRoomCode(crypto.getRandomValues(new Uint32Array(1))[0]);
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        const event=requested===null?'':`&event=${active.id}&rotation=${active.rotation}&bot=${url.searchParams.get('opponent')==='bot'?'1':'0'}`;
        const claim = await stub.fetch(`https://room/claim?code=${code}${event}`, { method: 'POST' });
        if (claim.ok) return stub.fetch(`https://room/ws?code=${code}`, req);
      }
      return refuse('taken', 'Could not find a free room code. Try again.');
    }
    if (action === 'join' || action === 'rejoin') {
      const code = normalizeRoomCode(decodeURIComponent(rawCode ?? ''));
      if (!code) return refuse('not_found', 'That is not a room code.');
      // Share a generous fresh-join budget across devices on one network.
      // Authenticated token reconnect uses its existing grace window, not this limit.
      if (action === 'join' &&
        (!(await allowed(env, `join:dev:${device}`, num(env.JOINS_PER_DEVICE, LIMITS.joinsPerDevice))) ||
          !(await allowed(env, `join:ip:${ip}`, num(env.JOINS_PER_IP, LIMITS.joinsPerIp))))) {
        return refuse('rate_limited', 'Too many tries. Wait a few minutes.');
      }
      const stub = env.ROOM.get(env.ROOM.idFromName(code));
      return stub.fetch(`https://room/ws?code=${code}`, req);
    }
    return json({ error: 'not found' }, 404);
  },
} satisfies ExportedHandler<Env>;

export { Directory };

interface Attachment { team: Seat | null }

/** One room. All game rules live in RoomCore (packages/chaos-online); this class only
 *  connects it to sockets, storage and the alarm clock. */
export class Room extends DurableObject<Env> {
  private room!: RoomCore;
  private t: RoomTimings;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.t = timings(env);
    ctx.blockConcurrencyWhile(async () => {
      const snap = await ctx.storage.get<RoomSnapshot>('room');
      this.room = snap ? RoomCore.restore(snap, this.io, this.t) : new RoomCore(this.io, this.t);
    });
  }

  private io = {
    send: (team: Seat, msg: ServerMsg) => {
      const text = JSON.stringify(msg);
      if (this.helloBuffer) {
        this.helloBuffer.push([team, text]);
        if (this.room.tournament) return;
      }
      if (this.room.tournament) {
        this.confirmedOutput.push([team, text]);
        return;
      }
      for (const ws of this.sockets(team)) { try { ws.send(text); } catch { /* closing */ } }
    },
    close: (team: Seat, reason: string) => {
      for (const ws of this.sockets(team)) { try { ws.close(4001, reason.slice(0, 100)); } catch { /* already closed */ } }
    },
    rand32: () => crypto.getRandomValues(new Uint32Array(1))[0],
    token: () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''),
    // a verified 1v1: the directory moves both players' trophies, then each player hears their change
    report: (r: OnlineResult) => {
      this.ctx.waitUntil((async () => {
        try {
          const res = await this.env.DIR.get(this.env.DIR.idFromName('global')).fetch('https://dir/internal/online-result', { method: 'POST', body: JSON.stringify(r) });
          const v = (await res.json()) as { counted: boolean; players?: Array<{ change: number; trophies: number }> };
          if (v.counted && v.players) v.players.forEach((p, seat) => this.io.send(seat as Seat, { type: 'trophies', match: r.match, change: p.change, trophies: p.trophies }));
        } catch (err) { console.warn('online result not counted', err); }
      })());
    },
  };

  private sockets(team: Seat): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => (ws.deserializeAttachment() as Attachment | null)?.team === team);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/internal/public-2v2/reserve') {
      const body = await req.json().catch(() => null) as { code?: unknown; ticket?: PublicPair } | null;
      const ok = body && typeof body.code === 'string' && body.ticket && this.room.reservePublicPair(body.code, body.ticket, Date.now());
      await this.after();
      return new Response(null, { status: ok ? 200 : 409 });
    }
    if (req.method === 'POST' && url.pathname === '/internal/public-2v2/cancel') {
      const body = await req.json().catch(() => null) as { id?: unknown; owner?: unknown } | null;
      const state = body && typeof body.id === 'string' && typeof body.owner === 'string'
        ? this.room.cancelPublicPair(body.id, body.owner, Date.now()) : 'gone';
      await this.after();
      return json({ state });
    }
    if (url.pathname === '/claim-tournament' && req.method === 'POST') {
      const config = await req.json<TournamentRoomConfig>();
      const ok = this.room.claimTournament(config, Date.now());
      await this.after();
      return new Response(null, {status: ok ? 200 : 409});
    }
    if (url.pathname === '/claim') {
      const now=Date.now(), selected=url.searchParams.get('event'), rules=eventRotation(now).rules;
      if(selected!==null && (selected!==rules.id || String(rules.rotation)!==url.searchParams.get('rotation'))) return new Response(null,{status:409});
      const ok = this.room.claim(url.searchParams.get('code') ?? '',now,selected===null?undefined:{rules,bot:url.searchParams.get('bot')==='1'});
      await this.after();
      return new Response(null, { status: ok ? 200 : 409 });
    }
    if (url.pathname === '/ws') {
      if (this.room.status === 'new') return refuse('not_found', 'That room was not prepared.');
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ team: null } satisfies Attachment);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const now = Date.now();
    if (typeof data !== 'string' || data.length > MAX_MESSAGE) return;
    let msg: unknown;
    try { msg = JSON.parse(data); } catch { return; }
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att?.team === null || att === null) {
      // before the seat is known only a hello counts (a ping sent while the hello is still being
      // looked at below must not be taken for a broken hello)
      if (!msg || typeof msg !== 'object' || (msg as { type?: unknown }).type !== 'hello') return;
      // the version first: an old app's deck may hold cards this server sees differently, and
      // "reload to update" is the message that helps
      if ((msg as { v?: unknown }).v !== PROTOCOL_VERSION) {
        ws.send(JSON.stringify({ type: 'error', code: 'version', message: UPDATE_REQUIRED.message } satisfies ServerMsg));
        ws.close(4000, 'version');
        return;
      }
      // card levels come from the server-stored progress, never from the phone
      const { hello, verifiedEmotes, verifiedEvolution, masteryStars, unowned } = await this.realLevels(msg as Record<string, unknown>);
      // (the socket may have closed while waiting)
      if (ws.readyState !== WebSocket.OPEN) return;
      if (unowned) {
        ws.send(JSON.stringify({ type: 'error', code: 'bad_deck', message: 'Your deck has a card not found in your account. Sync progress or pick an owned card and try again.' } satisfies ServerMsg));
        ws.close(4000, 'bad_deck');
        return;
      }
      this.helloBuffer = [];
      const r = this.room.hello(hello, now, verifiedEmotes, verifiedEvolution, masteryStars);
      if (!r.ok) {
        this.helloBuffer = null;
        ws.send(JSON.stringify({ type: 'error', code: r.code, message: r.message } satisfies ServerMsg));
        ws.close(4000, r.code);
      } else {
        // a rejoin replaces any old socket still hanging around for that seat
        for (const old of this.sockets(r.team)) if (old !== ws) { try { old.close(4002, 'replaced'); } catch { /* gone */ } }
        ws.serializeAttachment({ team: r.team } satisfies Attachment);
        // the 'room' / 'resume' messages were sent before the seat was attached: resend them to this socket
        const welcome = this.helloBuffer;
        this.helloBuffer = null;
        if (this.room.tournament) await this.after();
        this.flushHello(ws, r.team, welcome);
      }
    } else {
      this.room.message(att.team, msg, now);
    }
    await this.after();
  }

  private async realLevels(h: Record<string, unknown>): Promise<{ hello: Record<string, unknown>; verifiedEmotes: string[]; verifiedEvolution?: EvolutionId; masteryStars?: MasteryStarLoadout; unowned?: string }> {
    // A room token resumes the already-validated saved loadout. The phone's
    // current deck can legitimately differ after reload; do not revalidate it.
    if (h.mode === 'rejoin') return { hello: { ...h, account: undefined }, verifiedEmotes: [] };
    const a = (h.account ?? {}) as { id?: unknown; key?: unknown };
    // Tournament admission checks the account against the reserved deck rather than any deck
    // selected after opening the round. RoomCore uses only the Directory's locked options.
    const requestedDeck = this.room.tournament?.options.decks[0] ?? h.deck;
    try {
      const r = await this.env.DIR.get(this.env.DIR.idFromName('global')).fetch('https://dir/internal/levels', { method: 'POST', body: JSON.stringify({ id: a.id, key: a.key, deck: requestedDeck }) });
      const v = (await r.json()) as { levels: Record<string, number>; towerLevel: number; known: boolean; verifiedEmotes?: string[]; verifiedEvolution?: unknown; masteryStars?: MasteryStarLoadout; unowned?: string };
      // the id only goes in when the key checked out (online 1v1 trophies are tied to it)
      return { hello: { ...h, account: undefined, accountId: v.known ? a.id : undefined, levels: v.levels, towerLevel: v.towerLevel }, verifiedEmotes: v.known ? v.verifiedEmotes ?? [] : [], verifiedEvolution: v.known && isEvolutionId(v.verifiedEvolution) ? v.verifiedEvolution : undefined, masteryStars: v.known ? v.masteryStars : undefined, unowned: v.known && checksDeckOwnership(this.room.tournament) ? v.unowned : undefined };
    } catch {
      return { hello: { ...h, account: undefined, accountId: undefined, levels: {}, towerLevel: 1 }, verifiedEmotes: [] };
    }
  }

  // RoomCore sends its welcome messages during hello(), before the socket has a team.
  // Buffer them per team for that moment and hand them to the new socket.
  private helloBuffer: Array<[Seat, string]> | null = null;
  private confirmedOutput: Array<[Seat, string]> = [];
  private flushHello(ws: WebSocket, team: Seat, welcome: Array<[Seat, string]> | null) {
    for (const [t, text] of welcome ?? []) if (t === team) ws.send(text);
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.dropped(ws);
  }

  private async dropped(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att?.team === null || att === null) return;
    const team = att.team;
    ws.serializeAttachment({ team: null } satisfies Attachment);
    if (this.sockets(team).length === 0) this.room.disconnected(team, Date.now());
    await this.after();
  }

  async alarm() {
    const alive = this.room.tick(Date.now());
    if (!alive && !(await this.ctx.storage.get<TournamentRoomResult>('tournament-result'))) {
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(4003, 'room closed'); } catch { /* gone */ } }
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.after();
    if (!alive && !(await this.ctx.storage.get<TournamentRoomResult>('tournament-result'))) {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    }
  }

  /** save if something important changed, and set the next timer */
  private async after() {
    const changed = this.room.takeDirty();
    const result = this.room.terminalTournamentResult();
    if (this.room.tournament) {
      // Persist the exact confirmed prefix, and terminal receipt if any, before desktop or
      // phone sees it. Storage writes preserve queue order in this one object.
      const out = this.confirmedOutput.splice(0);
      if (changed) {
        const snapshot = this.room.snapshot();
        await this.ctx.storage.transaction(async tx => {
          await tx.put('room', snapshot);
          if (result && !(await tx.get('tournament-ack'))) await tx.put('tournament-result', result);
        });
      }
      for (const [team, data] of out) for (const ws of this.sockets(team)) { try { ws.send(data); } catch { /* closing */ } }
      const done = await this.ctx.storage.get<string>('tournament-ack');
      const pending = done ? null : (await this.ctx.storage.get<TournamentRoomResult>('tournament-result')) ?? result;
      if (pending) {
        // Durable receipt was committed before dispatch; retry on network failure, and let
        // the Directory acknowledge a duplicate after a lost ACK without granting twice.
        try {
          const response = await this.env.DIR.get(this.env.DIR.idFromName('global')).fetch('https://dir/internal/tournament-result',
            {method: 'POST', body: JSON.stringify(pending)});
          if (response.ok && (await response.json<{ack: boolean}>()).ack) {
            await this.ctx.storage.transaction(async tx => {
              await tx.put('tournament-ack', pending.ticket);
              await tx.delete(['tournament-result', 'tournament-retries']);
            });
          } else {
            await this.retryTournamentResult();
            return;
          }
        } catch {
          await this.retryTournamentResult();
          return;
        }
      }
    } else if (changed) {
      await this.ctx.storage.put('room', this.room.snapshot());
    }
    const next = this.room.nextDeadline(Date.now());
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 5));
  }

  private async retryTournamentResult() {
    const attempts = (await this.ctx.storage.get<number>('tournament-retries')) ?? 0;
    await this.ctx.storage.put('tournament-retries', Math.min(8, attempts + 1));
    await this.ctx.storage.setAlarm(Date.now() + Math.min(300_000, 2500 * (2 ** attempts)));
  }

}

/** Rate limits per device and per IP (create / join attempts in a 10-minute window). */
export class Limiter extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const max = num(url.searchParams.get('max') ?? undefined, 10);
    const windowMs = num(url.searchParams.get('window') ?? undefined, LIMITS.windowMs);
    const now = Date.now();
    const lim = new WindowLimiter(max, windowMs, (await this.ctx.storage.get<number[]>('hits')) ?? []);
    const ok = lim.hit(now);
    await this.ctx.storage.put('hits', lim.hits);
    await this.ctx.storage.setAlarm(now + windowMs + 1000);
    return new Response(null, { status: ok ? 200 : 429 });
  }
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
