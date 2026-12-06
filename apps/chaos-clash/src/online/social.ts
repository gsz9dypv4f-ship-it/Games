// Friends: the list (with presence), requests, invites. One small WebSocket to the relay's
// player directory says "I'm online / in battle" and brings live nudges ("your friends list
// changed", "Milo#4821 invites you"); everything else is a plain API call.
import { normalizeRoomCode, type Profile } from '@games/chaos-core';
import { api, isError, relayBase, type PublicProfile } from './account';
import { PROTOCOL_VERSION } from '@games/chaos-online';

export type Presence = 'online' | 'battle' | 'offline';
export interface Friend extends PublicProfile { presence: Presence }
export interface FriendsList { friends: Friend[]; incoming: PublicProfile[]; outgoing: PublicProfile[]; blocked: PublicProfile[] }
export interface Invite { from: PublicProfile; mode: '1v1' | '2v2'; code: string; at: number; /** 2v2: the team you're invited to (0 = the host's) */ team?: 0 | 1 }
export type FriendOp = 'add' | 'accept' | 'decline' | 'remove' | 'block' | 'unblock';

const EMPTY: FriendsList = { friends: [], incoming: [], outgoing: [], blocked: [] };
const INVITE_TTL = 120_000;
const HELLO_TIMEOUT = 8000;
const BACKOFF = [500, 1000, 2000, 4000, 8000, 15_000, 30_000];

function readInvite(m: Record<string, unknown>, now: number): Invite | null {
  const from = m.from as PublicProfile | undefined;
  const code = typeof m.code === 'string' ? normalizeRoomCode(m.code) : null;
  const mode = m.mode;
  if (!code || !from || typeof from.id !== 'string' || typeof from.name !== 'string'
    || typeof from.tag !== 'string' || (mode !== '1v1' && mode !== '2v2')
    || typeof m.at !== 'number' || !Number.isFinite(m.at) || Math.abs(now - m.at) >= INVITE_TTL
    || (m.team !== undefined && (mode !== '2v2' || (m.team !== 0 && m.team !== 1)))) return null;
  return { from, mode, code, at: Math.min(now, m.at), team: m.team as 0 | 1 | undefined };
}

export class Social {
  list: FriendsList = EMPTY;
  loaded = false;
  private ws: WebSocket | null = null;
  private status: 'online' | 'battle' = 'online';
  private retry = 0;
  private authenticated = false;
  private rejected = false;
  private generation = 0;
  private request = 0;
  private acceptedRequest = 0;
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private seenInvites = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  onInvite: ((inv: Invite) => void) | null = null;

  constructor(private p: () => Profile) {}

  /** a player needs a name#tag before friends work */
  get ready() { return !!this.p().account?.tag && relayBase() !== null; }

  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private changed() { for (const fn of this.listeners) fn(); }

  /** connect (or reconnect) the live line; safe to call often */
  start() {
    if (!this.ready || this.ws || this.rejected) return;
    this.clearRetry();
    const base = relayBase()!;
    const a = this.p().account!;
    let ws: WebSocket;
    try { ws = new WebSocket(`${base}/social?id=${encodeURIComponent(a.id)}&cv=${PROTOCOL_VERSION}`); } catch { this.again(); return; }
    this.ws = ws;
    this.authenticated = false;
    const generation = this.generation;
    const isCurrent = () => this.ws === ws && generation === this.generation
      && this.p().account?.id === a.id && this.p().account?.key === a.key;
    const failed = () => {
      if (this.ws !== ws) return;
      this.clearHello();
      this.ws = null;
      this.authenticated = false;
      try { ws.close(); } catch { /* closing */ }
      this.again();
    };
    this.helloTimer = setTimeout(failed, HELLO_TIMEOUT);
    ws.onopen = () => {
      if (!isCurrent()) return;
      try { ws.send(JSON.stringify({ type: 'auth', key: a.key, status: this.status })); }
      catch { failed(); }
    };
    ws.onmessage = (e) => {
      if (!isCurrent()) return;
      let m: Record<string, unknown> | null;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.type === 'error' && !this.authenticated) { this.rejected = true; failed(); return; }
      if (m.type === 'ready' && !this.authenticated) {
        this.clearHello();
        this.authenticated = true;
        this.retry = 0;
        this.sendStatus();
        void this.refresh();
      } else if (this.authenticated && m.type === 'changed') void this.refresh();
      else if (this.authenticated && m.type === 'invite') {
        const now = Date.now();
        const inv = readInvite(m, now);
        if (!inv) return;
        for (const [k, exp] of this.seenInvites) if (exp <= now) this.seenInvites.delete(k);
        const key = JSON.stringify([inv.from.id, inv.code, inv.mode, inv.team, m.at]);
        if (this.seenInvites.has(key)) return;
        if (this.seenInvites.size >= 128) this.seenInvites.delete(this.seenInvites.keys().next().value!);
        this.seenInvites.set(key, now + INVITE_TTL);
        this.onInvite?.(inv);
      }
    };
    ws.onclose = failed;
    ws.onerror = failed;
  }

  private clearHello() {
    if (this.helloTimer !== null) clearTimeout(this.helloTimer);
    this.helloTimer = null;
  }

  private clearRetry() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private again() {
    if (this.timer !== null || this.rejected) return;
    const wait = BACKOFF[Math.min(this.retry++, BACKOFF.length - 1)];
    // Keep clients from all retrying together after a relay or access-point outage.
    this.timer = setTimeout(() => { this.timer = null; this.start(); }, Math.round(wait * (0.8 + Math.random() * 0.4)));
  }

  private sendStatus() {
    if (!this.authenticated || this.ws?.readyState !== WebSocket.OPEN) return;
    try { this.ws.send(JSON.stringify({ type: 'status', status: this.status })); }
    catch { /* the socket close/error path reconnects */ }
  }

  /** shown to friends as "In battle" while true */
  setBattle(on: boolean) {
    this.status = on ? 'battle' : 'online';
    this.sendStatus();
  }

  private adopt(list: FriendsList, generation: number, request: number) {
    if (generation !== this.generation || request < this.acceptedRequest) return;
    this.acceptedRequest = request;
    this.list = list;
    this.loaded = true;
    this.changed();
  }

  async refresh(): Promise<FriendsList> {
    if (!this.ready) return this.list;
    const generation = this.generation;
    const request = ++this.request;
    const r = await api<FriendsList>(this.p(), 'friends');
    if (!isError(r)) this.adopt(r, generation, request);
    return this.list;
  }

  /** add (who = name#tag) / accept / decline / remove / block / unblock (who = player id) */
  async op(op: FriendOp, who: string): Promise<{ ok: boolean; message: string }> {
    const generation = this.generation;
    const request = ++this.request;
    const r = await api<{ message: string; list: FriendsList }>(this.p(), 'friend', { op, who });
    if (isError(r)) return { ok: false, message: r.message };
    if (generation !== this.generation) return { ok: false, message: 'The active profile changed.' };
    this.adopt(r.list, generation, request);
    return { ok: true, message: r.message };
  }

  async invite(who: string, mode: '1v1' | '2v2', code: string, team?: 0 | 1): Promise<{ ok: boolean; message: string }> {
    const normalized = normalizeRoomCode(code);
    if (!normalized) return { ok: false, message: 'This room code is not valid.' };
    const generation = this.generation;
    const r = await api<{ sent: boolean; busy: boolean }>(this.p(), 'invite', { who, mode, code: normalized, ...(mode === '2v2' && team !== undefined ? { team } : {}) });
    if (generation !== this.generation) return { ok: false, message: 'The active profile changed.' };
    if (isError(r)) return { ok: false, message: r.message };
    return { ok: true, message: r.busy ? 'Invite sent. Your friend is in a battle right now.' : 'Invite sent!' };
  }

  /** after loading another save (a different player): start again */
  restart() {
    this.generation++;
    this.clearRetry();
    this.clearHello();
    this.seenInvites.clear();
    this.list = EMPTY;
    this.loaded = false;
    this.retry = 0;
    this.authenticated = false;
    this.rejected = false;
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* gone */ }
    this.start();
  }

  incomingCount() { return this.list.incoming.length; }
}
