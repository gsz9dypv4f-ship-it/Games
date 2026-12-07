// The real relay Worker on the local Cloudflare runtime (wrangler dev / workerd):
// rooms over real WebSockets, a full bot-vs-bot match, errors, expiry, reconnect,
// forfeit and rate limits. Timers are shortened with --var for the test.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Bot, collectMasteryPlays, newProfile, progressOf, type CardId, type MasteryBattleCounts, type Team } from '@games/chaos-core';
import { LockstepClient, PROTOCOL_VERSION, type ClientMsg, type Hello, type MoveRequest, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

const DECK_A: CardId[] = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];
const DECK_B: CardId[] = ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'turret', 'alienSwarm', 'plasmaBomb', 'raptorRider'];

let relay: LocalRelay;
const seasonEpoch = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
beforeAll(async () => {
  relay = await startLocalRelay(8790, { ROOM_EXPIRE_MS: 2500, RECONNECT_MS: 2500, REPLAY_WAIT_MS: 4000, COUNTDOWN_MS: 100, CREATES_PER_DEVICE: 3, CREATES_PER_IP: 1000, JOINS_PER_DEVICE: 1000, MIGRATE_BEFORE: 9e15, SEASON_START_UTC: seasonEpoch, CARD_MASTERY: 1 });
}, 120_000);
afterAll(() => relay?.stop());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a phone: a real WebSocket + the lockstep client + (optionally) a bot */
class Phone {
  ws!: WebSocket;
  inbox: ServerMsg[] = [];
  client: LockstepClient | null = null;
  bot: Bot | null = null;
  code = '';
  token = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  replaySent = 0;
  readonly masterySeen: MasteryBattleCounts = {};
  constructor(readonly name: string, readonly deck: CardId[], readonly device = `dev-${Math.random().toString(36).slice(2)}`) {}

  async open(path: string, hello: Partial<Hello>) {
    this.ws = new WebSocket(`${relay.url.replace('http', 'ws')}${path}${path.includes('?') ? '&' : '?'}device=${this.device}`);
    this.ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)));
    await new Promise<void>((res, rej) => { this.ws.onopen = () => res(); this.ws.onerror = () => rej(new Error('socket error')); });
    this.send({ type: 'hello', v: PROTOCOL_VERSION, code: this.code, name: this.name, deck: this.deck, levels: {}, towerLevel: 2, mode: 'create', ...hello } as Hello);
  }

  send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  private receive(m: ServerMsg) {
    this.inbox.push(m);
    const send = (x: ClientMsg) => this.send(x);
    if (m.type === 'room') { this.code = m.code; this.token = m.token; }
    if (m.type === 'start') { this.client = new LockstepClient(m.match, m.options, m.you, send); this.bot = new Bot(m.you, 'strong', 5 + m.you); this.replaySent = 0; }
    if (m.type === 'resume') { this.client = LockstepClient.resume(m.match, m.options, m.you, send, m); this.bot = new Bot(m.you, 'strong', 5 + m.you); }
    if (m.type === 'frame') this.client?.onFrame(m);
  }

  /** play as fast as the confirmations allow */
  play() {
    this.timer = setInterval(() => {
      const c = this.client;
      if (!c || this.ws.readyState !== WebSocket.OPEN) return;
      if (c.sim.result) {
        if (this.replaySent !== c.match) { this.replaySent = c.match; this.send({ type: 'replay', match: c.match, data: c.replayText() }); }
        return;
      }
      for (const cmd of this.bot!.think(c.sim)) {
        if (cmd.type !== 'play' && c.inFlight().some((f) => f.type === cmd.type)) continue;
        const { tick: _t, team: _team, ...move } = cmd;
        c.issue(move as MoveRequest);
      }
      // fast-forward: a long input delay lets each round trip cover many ticks
      c.delay = 12;
      for (let i = 0; i < 12 && c.canStep(); i++) {
        c.step();
        collectMasteryPlays(c.sim.events,c.you,this.masterySeen);
      }
      c.flush();
    }, 20);
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  close() { this.stop(); this.ws.close(); }

  async waitFor<T extends ServerMsg['type']>(type: T, ms = 20_000, pred: (m: Extract<ServerMsg, { type: T }>) => boolean = () => true): Promise<Extract<ServerMsg, { type: T }>> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = this.inbox.find((x) => x.type === type && pred(x as Extract<ServerMsg, { type: T }>));
      if (m) return m as Extract<ServerMsg, { type: T }>;
      await sleep(20);
    }
    throw new Error(`no ${type} within ${ms} ms; got ${this.inbox.map((x) => x.type).slice(-12).join(',')}`);
  }
}

async function pair() {
  const a = new Phone('Ana', DECK_A), b = new Phone('Ben', DECK_B);
  await a.open('/ws/create', { mode: 'create' });
  const room = await a.waitFor('room');
  await b.open(`/ws/join/${room.code}`, { mode: 'join', code: room.code });
  await a.waitFor('start'); await b.waitFor('start');
  return [a, b] as const;
}

describe('relay on the local Cloudflare runtime', () => {
  it('health check', async () => {
    expect(await (await fetch(`${relay.url}/health`)).json()).toMatchObject({ ok: true });
  });

  it('creates a room with a readable 6-character code', async () => {
    const a = new Phone('Ana', DECK_A);
    await a.open('/ws/create', { mode: 'create' });
    const room = await a.waitFor('room');
    expect(room.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(room.you).toBe(0);
    expect(room.equal).toBe(true);
    a.close();
  });

  it('plays a full bot-vs-bot match: both copies agree and the server confirms the winner', async () => {
    const [a, b] = await pair();
    a.play(); b.play();
    const [ra, rb] = await Promise.all([a.waitFor('result', 60_000), b.waitFor('result', 60_000)]);
    expect(ra.verified).toBe(true);
    expect(ra.replays).toEqual(['ok', 'ok']);
    expect(rb.result).toEqual(ra.result);
    expect(a.client!.sim.hash()).toBe(b.client!.sim.hash());
    expect(a.inbox.some((m) => m.type === 'void') || b.inbox.some((m) => m.type === 'void')).toBe(false);
    a.close(); b.close();
  }, 90_000);

  it('refuses unknown codes, full rooms and expired rooms', async () => {
    const x = new Phone('X', DECK_B);
    await x.open('/ws/join/ZZZZZZ', { mode: 'join' });
    expect((await x.waitFor('error')).code).toBe('not_found');
    const [a, b] = await pair();
    const c = new Phone('Cat', DECK_B);
    await c.open(`/ws/join/${a.code}`, { mode: 'join' });
    expect((await c.waitFor('error')).code).toBe('full');
    a.close(); b.close();
    // nobody joins within ROOM_EXPIRE_MS
    const lone = new Phone('Lone', DECK_A);
    await lone.open('/ws/create', { mode: 'create' });
    const room = await lone.waitFor('room');
    expect((await lone.waitFor('closed', 10_000)).reason).toBe('expired');
    const late = new Phone('Late', DECK_B);
    await late.open(`/ws/join/${room.code}`, { mode: 'join' });
    expect((await late.waitFor('error')).code).toBe('expired');
  }, 60_000);

  it('a dropped player reconnects, catches up and the match ends in sync', async () => {
    const [a, b] = await pair();
    a.play(); b.play();
    await sleep(800);
    b.close();
    await a.waitFor('peer', 5000, (m) => !m.connected);
    const b2 = new Phone('Ben', DECK_B, b.device);
    b2.token = b.token;
    await b2.open(`/ws/rejoin/${a.code}`, { mode: 'rejoin', token: b.token, code: a.code });
    const resume = await b2.waitFor('resume');
    expect(resume.you).toBe(1 as Team);
    await a.waitFor('peer', 5000, (m) => m.connected);
    b2.play();
    const [ra] = await Promise.all([a.waitFor('result', 60_000), b2.waitFor('result', 60_000)]);
    expect(a.client!.sim.hash()).toBe(b2.client!.sim.hash());
    expect(ra.replays).toEqual(['ok', 'ok']);
    a.close(); b2.close();
  }, 90_000);

  it('a player who does not come back loses', async () => {
    const [a, b] = await pair();
    a.play(); b.play();
    await sleep(500);
    b.close();
    const r = await a.waitFor('result', 15_000);
    expect(r.result).toMatchObject({ winner: 0, reason: 'opponent left' });
    a.close();
  }, 30_000);

  it('online 1v1 counts verified trophies, mastery use and Season Pass crowns once for both players', async () => {
    const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const api = async (path: string, body: unknown) => (await (await fetch(`${relay.url}/api/${path}`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, ...(body as object) }) })).json()) as Record<string, any>;
    const ids = [{ id: hex(16), key: hex(32) }, { id: hex(16), key: hex(32) }];
    for (const [seat, acc] of ids.entries()) {
      const p = newProfile(7); p.tutorial = 'done'; p.trophies = p.bestTrophies = 1200;
      const deck = seat === 0 ? DECK_A : DECK_B;
      for (const card of deck) p.cards[card] ??= { level: 1, count: 0 };
      const synced = await api('sync', { ...acc, ops: [], migrate: progressOf(p) });
      expect(synced.migrated).toBe(true);
      expect(synced.progress.cards).toEqual(expect.objectContaining(
        Object.fromEntries(deck.map((card) => [card, expect.objectContaining({ level: 1 })])),
      ));
    }
    for (const acc of ids) {
      expect((await api('season-pass', { ...acc, action: 'read' })).current).toMatchObject({ crowns: 0, claimed: [] });
      const card=(acc===ids[0]?DECK_A:DECK_B)[0];
      expect(await api('card-mastery',{...acc,card,action:'read'})).toMatchObject({card,plays:0,wins:0,claimed:0,star:0});

    }
    const a = new Phone('Ana', DECK_A), b = new Phone('Ben', DECK_B);
    await a.open('/ws/create', { mode: 'create', account: ids[0] });
    const room = await a.waitFor('room');
    await b.open(`/ws/join/${room.code}`, { mode: 'join', code: room.code, account: ids[1] });
    await a.waitFor('start'); await b.waitFor('start');
    a.play(); b.play();
    const r = await a.waitFor('result', 60_000);
    expect(r.verified).toBe(true);
    expect(r.result.stars.some(crowns => crowns > 0)).toBe(true);
    const [ta, tb] = await Promise.all([a.waitFor('trophies', 15_000), b.waitFor('trophies', 15_000)]);
    const w = r.result.winner;
    const want = (seat: number) => (w === null ? 0 : w === seat ? 30 : -20);
    expect(ta.change).toBe(want(0));
    expect(tb.change).toBe(want(1));
    for (const [seat, acc] of ids.entries()) {
      const s = await api('sync', { ...acc, ops: [] });
      expect(s.progress.trophies).toBe(1200 + want(seat));
      expect(s.vtrophies).toBe(Math.max(0, want(seat)));
      const crowns = r.result.stars[seat];
      expect((await api('season-pass', { ...acc, action: 'read' })).current).toMatchObject({ crowns, claimed: [] });
      expect((await api('season-pass', { ...acc, action: 'read' })).current).toMatchObject({ crowns });
      const phone=seat===0?a:b;
      expect(Object.values(phone.masterySeen).reduce((sum,n)=>sum+n,0)).toBeGreaterThan(0);
      for(const card of phone.deck){
        const expected=phone.masterySeen[card]??0;
        const stats=await api('card-mastery',{...acc,card,action:'read'});
        expect(stats).toMatchObject({card,plays:expected,wins:(w===seat&&expected>0)?1:0,claimed:0,star:0});
        expect(await api('card-mastery',{...acc,card,action:'read'})).toEqual(stats);
      }

    }
    a.close(); b.close();
  }, 90_000);

  it('win-trading: an early leave wins nothing, and the same two players count at most 3 times a day (audit S5)', async () => {
    const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const api = async (path: string, body: Record<string, unknown>) => (await (await fetch(`${relay.url}/api/${path}`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, ...body }) })).json()) as Record<string, any>;
    const ids = [{ id: hex(16), key: hex(32) }, { id: hex(16), key: hex(32) }];
    for (const [seat, acc] of ids.entries()) {
      const p = newProfile(8); p.tutorial = 'done'; p.trophies = p.bestTrophies = 1200;
      for (const card of seat === 0 ? DECK_A : DECK_B) p.cards[card] ??= { level: 1, count: 0 };
      expect((await api('sync', { ...acc, ops: [], migrate: progressOf(p) })).migrated).toBe(true);
    }
    const trophies = async () => Promise.all(ids.map(async (acc) => (await api('sync', { ...acc, ops: [] })).progress.trophies as number));
    // B joins A's room and leaves straight away, four times
    const seen: number[][] = [];
    for (let round = 0; round < 4; round++) {
      const a = new Phone('Ana', DECK_A), b = new Phone('Ben', DECK_B);
      await a.open('/ws/create', { mode: 'create', account: ids[0] });
      const room = await a.waitFor('room');
      await b.open(`/ws/join/${room.code}`, { mode: 'join', code: room.code, account: ids[1] });
      await a.waitFor('start'); await b.waitFor('start');
      if(round===0) {
        // Establish real accepted plays before the test forfeit without reaching the payout threshold.
        for(const phone of [a,b]){
          const lock=phone.client!, y=lock.you===0?8:44,x=13;
          const card=lock.sim.players[lock.you].hand.find(id=>lock.sim.canPlay(lock.you,id,x,y).ok);
          expect(card).toBeTruthy();
          lock.issue({type:'play',card:card!,x,y});
        }
        a.play(); b.play();
        const deadline=Date.now()+7_000;
        while(Date.now()<deadline&&a.client!.sim.tick<300&&
          (!Object.keys(a.masterySeen).length||!Object.keys(b.masterySeen).length))await sleep(20);
        expect(Object.keys(a.masterySeen).length).toBeGreaterThan(0);
        expect(Object.keys(b.masterySeen).length).toBeGreaterThan(0);
        a.stop();b.stop();
      }
      b.send({ type: 'leave' });
      const r = await a.waitFor('result', 15_000);
      expect(r.result).toMatchObject({ winner: 0, reason: 'opponent left' });
      await sleep(600); // the directory counts it in the background
      seen.push(await trophies());
      a.close(); b.close();
    }
    // the leaver loses each counted time; the "winner" gains nothing; the 4th time doesn't count
    expect(seen).toEqual([[1200, 1180], [1200, 1160], [1200, 1140], [1200, 1140]]);
    for (const [seat,acc] of ids.entries()) {
      expect((await api('season-pass', { ...acc, action: 'read' })).current).toMatchObject({ crowns: 0, claimed: [] });
      for(const card of seat===0?DECK_A:DECK_B) {
        expect(await api('card-mastery',{...acc,card,action:'read'})).toMatchObject({card,plays:0,wins:0,claimed:0,star:0});
      }
    }
  }, 90_000);

  it('rate limits room creation per device', async () => {
    const codes: string[] = [];
    for (let i = 0; i < 4; i++) {
      const p = new Phone('Spam', DECK_A, 'spammy-device');
      await p.open('/ws/create', { mode: 'create' });
      const m = await Promise.race([p.waitFor('room').then((r) => r.code), p.waitFor('error').then((e) => `error:${e.code}`)]);
      codes.push(m);
      p.close();
    }
    expect(codes.slice(0, 3).every((c) => /^[A-Z2-9]{6}$/.test(c))).toBe(true);
    expect(codes[3]).toBe('error:rate_limited');
  }, 30_000);
});
