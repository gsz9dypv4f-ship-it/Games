// The game's connection to the online relay: create / join a room, rejoin after
// a dropped connection (automatically, for 30 s), measure the ping.
// Dev/test only: ?netsim=delay,jitter,reorder,loss fakes a bad network (loss: like TCP,
// a lost message is resent 300-500 ms later and everything behind it waits).
import { PROTOCOL_VERSION, type ClientMsg, type ErrorCode, type Hello, type ServerMsg } from '@games/chaos-online';
import type { CardId, ChaosEventRules } from '@games/chaos-core';

const SESSION_KEY = 'chaos-clash.online';
const DEVICE_KEY = 'chaos-clash.device';

/** the relay address: built in by the deploy (VITE_RELAY_URL); `?relay=local` for a local test server */
export function relayUrl(): string | null {
  const q = new URLSearchParams(location.search).get('relay');
  if (q === 'local') return 'ws://localhost:8787';
  if (q && /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/.test(q)) return q;
  const built = (import.meta.env.VITE_RELAY_URL as string | undefined)?.trim();
  return built ? built.replace(/^http/, 'ws').replace(/\/+$/, '') : null;
}

export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID?.() ?? `d${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return 'no-storage'; }
}

/** where to rejoin after a page reload (kept for this browser tab only) */
export interface SavedSession { url: string; code: string; token: string; at: number; tournament?: boolean }
export function savedSession(): SavedSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as SavedSession | null;
    return s && Date.now() - s.at < 10 * 60_000 ? s : null;
  } catch { return null; }
}
function saveSession(s: SavedSession | null) {
  try { if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); else sessionStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
}

export interface Me { name: string; deck: CardId[]; levels: Partial<Record<CardId, number>>; towerLevel: number; trophies?: number; account?: { id: string; key: string } }

interface NetSim { delay: number; jitter: number; reorder: number; loss: number }
function netsim(): NetSim | null {
  const q = new URLSearchParams(location.search).get('netsim');
  if (!q) return null;
  const [delay = 0, jitter = 0, reorder = 0, loss = 0] = q.split(',').map(Number);
  return { delay, jitter, reorder, loss };
}

export type ConnState = 'connecting' | 'open' | 'reconnecting' | 'closed';

export class Connection {
  state: ConnState = 'connecting';
  code = '';
  token = '';
  private tournament = false;
  /** round trip and its wobble, in ms (smoothed) */
  rtt = 0;
  jitter = 0;
  private ws: WebSocket | null = null;
  private listeners: Array<(m: ServerMsg) => void> = [];
  private stateListeners: Array<(s: ConnState) => void> = [];
  private pingTimer = 0;
  private retryTimer = 0;
  private retryUntil = 0;
  private closedOnPurpose = false;
  private sim = netsim();
  /** TEST HOOK: while true the connection stays down (simulated dead zone) */
  holdOffline = false;

  constructor(readonly url: string, private me: Me) {}

  on(fn: (m: ServerMsg) => void) { this.listeners.push(fn); }
  onState(fn: (s: ConnState) => void) { this.stateListeners.push(fn); }
  private setState(s: ConnState) { if (s !== this.state) { this.state = s; for (const f of this.stateListeners) f(s); } }

  create(equal: boolean, size: 2 | 4 = 2) { this.open('/ws/create', { mode: 'create', code: '', equal, size }); }
  createEvent(rules:ChaosEventRules,bot:boolean) {
    const query=new URLSearchParams({event:rules.id,rotation:String(rules.rotation),opponent:bot?'bot':'friend'});
    this.open(`/ws/create?${query}`,{mode:'create',code:'',equal:true,size:2});
  }
  /** `team` (2v2): the team to join (0 = the host's) */
  join(code: string, team?: 0 | 1) { this.code = code; this.open(`/ws/join/${code}`, { mode: 'join', code, ...(team !== undefined ? { team } : {}) }); }
  joinTournament(ticket: string) {
    this.tournament = true;
    this.code = ticket;
    this.open(`/ws/tournament/${encodeURIComponent(ticket)}`, { mode: 'create', code: ticket });
  }
  rejoin(code: string, token: string, tournament = this.tournament) {
    this.tournament = tournament;
    this.code = code; this.token = token;
    this.open(`/ws/rejoin/${encodeURIComponent(code)}`, { mode: 'rejoin', code, token });
  }

  private open(path: string, h: Pick<Hello, 'mode' | 'code' | 'token' | 'equal' | 'size' | 'team'>) {
    clearTimeout(this.retryTimer);
    let ws: WebSocket;
    try { ws = new WebSocket(`${this.url}${path}${path.includes('?')?'&':'?'}device=${encodeURIComponent(deviceId())}`); }
    catch { this.fail('not_switched_on', 'Could not reach the online server.'); return; }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.setState('open');
      const hello: Hello = { type: 'hello', v: PROTOCOL_VERSION, name: this.me.name, deck: this.me.deck, levels: this.me.levels, towerLevel: this.me.towerLevel, trophies: this.me.trophies, account: this.me.account, ...h };
      this.rawSend(hello);
      this.startPing();
    };
    ws.onmessage = (e) => {
      let m: ServerMsg;
      try { m = JSON.parse(String(e.data)) as ServerMsg; } catch { return; }
      this.deliver(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.pingTimer);
      this.ws = null;
      if (this.closedOnPurpose || this.state === 'closed') { this.setState('closed'); return; }
      if (!opened && !this.token) { this.fail('not_switched_on', 'Could not reach the online server.'); return; }
      this.scheduleRejoin();
    };
  }

  private deliver(m: ServerMsg) {
    const go = () => {
      if (m.type === 'room') { this.code = m.code; this.token = m.token; saveSession({ url: this.url, code: m.code, token: m.token, at: Date.now(), ...(this.tournament ? { tournament: true } : {}) }); }
      if (m.type === 'pong') {
        const r = performance.now() - m.t;
        this.jitter = this.rtt ? this.jitter * 0.75 + Math.abs(r - this.rtt) * 0.25 : 0;
        this.rtt = this.rtt ? this.rtt * 0.75 + r * 0.25 : r;
      }
      if (m.type === 'error') { this.closedOnPurpose = true; this.setState('closed'); saveSession(null); }
      if (m.type === 'closed') { this.closedOnPurpose = true; saveSession(null); }
      for (const f of this.listeners) f(m);
    };
    this.later(go);
  }

  /** fake network trouble (tests only): delay, wobble, and some messages overtaking others */
  private holdUntil = [0, 0];
  private later(fn: () => void, lane: 0 | 1 = 0) {
    const s = this.sim;
    if (!s) { fn(); return; }
    let d = s.delay / 2 + Math.random() * s.jitter / 2;
    if (Math.random() < s.reorder) d += Math.random() * 80;
    if (s.loss > 0) {
      if (Math.random() < s.loss) d += 300 + Math.random() * 200;
      const at = Math.max(performance.now() + d, this.holdUntil[lane]);
      this.holdUntil[lane] = at;
      d = at - performance.now();
    }
    setTimeout(fn, d);
  }

  send(m: ClientMsg) { this.later(() => this.rawSend(m), 1); }
  private rawSend(m: ClientMsg | Hello) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  private startPing() {
    clearInterval(this.pingTimer);
    const ping = () => this.send({ type: 'ping', t: performance.now() });
    ping();
    this.pingTimer = window.setInterval(ping, 2000);
  }

  private scheduleRejoin() {
    if (!this.token || !this.code) { this.setState('closed'); return; }
    if (this.state !== 'reconnecting') { this.retryUntil = Date.now() + 40_000; this.setState('reconnecting'); }
    if (Date.now() > this.retryUntil) { this.setState('closed'); return; }
    this.retryTimer = window.setTimeout(() => {
      if (this.holdOffline) { this.scheduleRejoin(); return; }
      this.open(`/ws/rejoin/${this.code}`, { mode: 'rejoin', code: this.code, token: this.token });
    }, 800);
  }

  private fail(code: ErrorCode, message: string) {
    this.setState('closed');
    for (const f of this.listeners) f({ type: 'error', code, message });
  }

  /** TEST HOOK: cut the connection like a dead zone would (it comes back by itself) */
  drop() { try { this.ws?.close(); } catch { /* gone */ } }

  /** leave the room for good */
  leave() {
    this.closedOnPurpose = true;
    this.rawSend({ type: 'leave' });
    saveSession(null);
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    setTimeout(() => { try { this.ws?.close(); } catch { /* gone */ } }, 50);
    this.setState('closed');
  }
}
