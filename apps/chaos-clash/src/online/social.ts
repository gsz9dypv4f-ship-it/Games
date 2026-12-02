// Friends: the list (with presence), requests, invites. One small WebSocket to the relay's
// player directory says "I'm online / in battle" and brings live nudges ("your friends list
// changed", "Milo#4821 invites you"); everything else is a plain API call.
import type { Profile } from '@games/chaos-core';
import { api, isError, relayBase, type PublicProfile } from './account';

export type Presence = 'online' | 'battle' | 'offline';
export interface Friend extends PublicProfile { presence: Presence }
export interface FriendsList { friends: Friend[]; incoming: PublicProfile[]; outgoing: PublicProfile[]; blocked: PublicProfile[] }
export interface Invite { from: PublicProfile; mode: '1v1' | '2v2'; code: string; at: number; /** 2v2: the team you're invited to (0 = the host's) */ team?: 0 | 1 }
export type FriendOp = 'add' | 'accept' | 'decline' | 'remove' | 'block' | 'unblock';

const EMPTY: FriendsList = { friends: [], incoming: [], outgoing: [], blocked: [] };

export class Social {
  list: FriendsList = EMPTY;
  loaded = false;
  private ws: WebSocket | null = null;
  private status: 'online' | 'battle' = 'online';
  private retry = 0;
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
    if (!this.ready || this.ws) return;
    const base = relayBase()!;
    const a = this.p().account!;
    let ws: WebSocket;
    try { ws = new WebSocket(`${base}/social?id=${a.id}`); } catch { this.again(); return; }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', key: a.key, status: this.status }));
    ws.onmessage = (e) => {
      let m: { type?: string } & Partial<Invite>;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.type === 'ready') { this.retry = 0; void this.refresh(); }
      else if (m.type === 'changed') void this.refresh();
      else if (m.type === 'invite' && m.from && m.code && m.mode) this.onInvite?.({ from: m.from, code: m.code, mode: m.mode, at: Date.now(), team: m.team === 1 ? 1 : m.team === 0 ? 0 : undefined });
      else if (m.type === 'error') { this.retry = 99; }
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.again(); } };
    ws.onerror = () => { try { ws.close(); } catch { /* closing */ } };
  }

  private again() {
    if (this.timer || this.retry >= 99) return;
    const wait = Math.min(30_000, 2000 * 2 ** this.retry++);
    this.timer = setTimeout(() => { this.timer = null; this.start(); }, wait);
  }

  /** shown to friends as "In battle" while true */
  setBattle(on: boolean) {
    this.status = on ? 'battle' : 'online';
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'status', status: this.status }));
  }

  async refresh(): Promise<FriendsList> {
    if (!this.ready) return this.list;
    const r = await api<FriendsList>(this.p(), 'friends');
    if (!isError(r)) { this.list = r; this.loaded = true; this.changed(); }
    return this.list;
  }

  /** add (who = name#tag) / accept / decline / remove / block / unblock (who = player id) */
  async op(op: FriendOp, who: string): Promise<{ ok: boolean; message: string }> {
    const r = await api<{ message: string; list: FriendsList }>(this.p(), 'friend', { op, who });
    if (isError(r)) return { ok: false, message: r.message };
    this.list = r.list;
    this.loaded = true;
    this.changed();
    return { ok: true, message: r.message };
  }

  async invite(who: string, mode: '1v1' | '2v2', code: string, team?: 0 | 1): Promise<{ ok: boolean; message: string }> {
    const r = await api<{ sent: boolean; busy: boolean }>(this.p(), 'invite', { who, mode, code, ...(team !== undefined ? { team } : {}) });
    if (isError(r)) return { ok: false, message: r.message };
    return { ok: true, message: r.busy ? 'Invite sent. Your friend is in a battle right now.' : 'Invite sent!' };
  }

  /** after loading another save (a different player): start again */
  restart() {
    this.list = EMPTY;
    this.loaded = false;
    this.retry = 0;
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* gone */ }
    this.start();
  }

  incomingCount() { return this.list.incoming.length; }
}
