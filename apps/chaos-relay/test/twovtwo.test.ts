// 2v2 on the real relay (local Cloudflare runtime): four phones in sync, bots filling empty
// seats (me + friend vs 2 bots), a dropped player replaced by a bot, team pings, and the
// server checking every player's replay.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Bot, CARDS, newProfile, progressOf, seatTeam, type CardId, type Command, type Seat, type Simulation } from '@games/chaos-core';
import { LockstepClient, PROTOCOL_VERSION, type ClientMsg, type Hello, type MoveRequest, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

const DECKS: CardId[][] = [
  ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'],
  ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'turret', 'alienSwarm', 'plasmaBomb', 'raptorRider'],
  ['stormWyrm', 'scrapBot', 'laserDrone', 'streetBrawler', 'portal', 'plasmaBomb', 'freezePulse', 'turret'],
  ['ravenQueen', 'mechaShark', 'graffitiKid', 'skateGoblins', 'bubbleCannon', 'fireflyDrones', 'pogoBot', 'meteorStrike'],
];

let relay: LocalRelay;
beforeAll(async () => {
  relay = await startLocalRelay(8792, { ROOM_EXPIRE_MS: 60_000, RECONNECT_MS: 2500, REPLAY_WAIT_MS: 6000, COUNTDOWN_MS: 100, CREATES_PER_DEVICE: 100, CREATES_PER_IP: 1000, JOINS_PER_DEVICE: 1000, MIGRATE_BEFORE: 9e15 });
}, 120_000);
afterAll(() => relay?.stop());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Phone {
  ws!: WebSocket;
  inbox: ServerMsg[] = [];
  client: LockstepClient | null = null;
  bot: Bot | null = null;
  code = '';
  seat = -1;
  replaySent = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastMove = 0;
  constructor(readonly name: string, readonly deck: CardId[]) {}

  async open(path: string, hello: Partial<Hello>) {
    this.ws = new WebSocket(`${relay.url.replace('http', 'ws')}${path}?device=d-${Math.random().toString(36).slice(2)}`);
    this.ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)));
    await new Promise<void>((res, rej) => { this.ws.onopen = () => res(); this.ws.onerror = () => rej(new Error('socket error')); });
    this.send({ type: 'hello', v: PROTOCOL_VERSION, code: '', name: this.name, deck: this.deck, levels: {}, towerLevel: 3, trophies: 1500, mode: 'create', ...hello } as Hello);
  }
  send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private receive(m: ServerMsg) {
    this.inbox.push(m);
    const send = (x: ClientMsg) => this.send(x);
    if (m.type === 'room') { this.code = m.code; this.seat = m.you; }
    if (m.type === 'start') { this.client = new LockstepClient(m.match, m.options, m.you, send); this.bot = new Bot(m.you, 'strong', 5 + m.you); }
    if (m.type === 'frame') this.client?.onFrame(m);
  }
  play(controller?: (s:Simulation) => Command[] | null) {
    this.timer = setInterval(() => {
      const c = this.client;
      if (!c || this.ws.readyState !== WebSocket.OPEN) return;
      if (c.sim.result) {
        if (this.replaySent !== c.match) { this.replaySent = c.match; this.send({ type: 'replay', match: c.match, data: c.replayText() }); }
        return;
      }
      for (const cmd of controller?.(c.sim) ?? this.bot!.think(c.sim)) {
        if (cmd.type !== 'play' && c.inFlight().some((f) => f.type === cmd.type)) continue;
        // the test runs the game far faster than real time: stay under the server's real-time move limit (6 a second)
        if (Date.now() - this.lastMove < 250) continue;
        this.lastMove = Date.now();
        const { tick: _t, team: _team, ...move } = cmd;
        c.issue(move as MoveRequest);
      }
      c.delay = 12;
      for (let i = 0; i < 12 && c.canStep(); i++) c.step();
      c.flush();
    }, 20);
  }
  close() { if (this.timer) clearInterval(this.timer); this.ws.close(); }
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

type Acc = { id: string; key: string };
async function room2v2(n: number, teams: Array<0 | 1 | undefined> = [], accounts: Acc[] = [], decks = DECKS) {
  const host = new Phone('Ana', decks[0]);
  await host.open('/ws/create', { mode: 'create', size: 4, ...(accounts[0] ? { account: accounts[0] } : {}) });
  const room = await host.waitFor('room');
  expect(room.size).toBe(4);
  const others: Phone[] = [];
  for (let i = 1; i < n; i++) {
    const p = new Phone(['Ben', 'Cat', 'Dan'][i - 1], decks[i]);
    await p.open(`/ws/join/${room.code}`, { mode: 'join', code: room.code, ...(teams[i] !== undefined ? { team: teams[i] } : {}), ...(accounts[i] ? { account: accounts[i] } : {}) });
    await p.waitFor('room');
    others.push(p);
  }
  return [host, ...others];
}

describe('2v2 on the relay', () => {
  it('public queue pairs two players only after both confirm, then verifies a no-reward match', async () => {
    const hex = (k: number) => [...crypto.getRandomValues(new Uint8Array(k))].map(x => x.toString(16).padStart(2, '0')).join('');
    const accs = Array.from({length:2}, () => ({id:hex(16),key:hex(32)}));
    const call = async (path: string, i: number, b: object) => {
      const r = await fetch(`${relay.url}/api/${path}`, {method:'POST', body: JSON.stringify({...accs[i], cv: PROTOCOL_VERSION, ...b})});
      expect(r.status).toBe(200);
      return await r.json() as {state?:string; ticket?:string; code?:string; vtrophies?:number; progress?:{trophies:number}};
    };
    for (const [i] of accs.entries()) {
      const p = newProfile(3);
      p.tutorial = 'done'; p.trophies = p.bestTrophies = 1200;
      for (const card of DECKS[i]) p.cards[card] ??= {level:1,count:0};
      await call('sync', i, {ops:[], migrate:progressOf(p)});
    }
    const q = (i: number, op: string, ticket?: string) => call('public-2v2', i, {op, ticket});
    const a = await q(0, 'enter');
    expect(a.state).toBe('searching');
    expect((await q(0, 'enter')).ticket).toBe(a.ticket);
    const b = await q(1, 'enter');
    expect(b.state).toBe('confirming');
    expect((await q(1, 'poll', a.ticket)).state).toBe('expired');
    expect((await q(0, 'poll', a.ticket)).code).toBeUndefined();
    expect((await q(1, 'poll', b.ticket)).code).toBeUndefined();
    const joined = await Promise.all([q(0, 'poll', a.ticket),q(1, 'poll', b.ticket)]);
    expect(joined[0].code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(joined[1].code).toBe(joined[0].code);
    const code = joined[0].code!;
    const ps = [new Phone('Ana',DECKS[0]),new Phone('Ben',DECKS[1])];
    try {
      await ps[1].open(`/ws/join/${code}`, {mode:'join', code, account:accs[1]});
      expect((await ps[1].waitFor('room')).you).toBe(1);
      await ps[0].open(`/ws/join/${code}`, {mode:'join', code, account:accs[0]});
      const starts = await Promise.all(ps.map(p=>p.waitFor('start')));
      expect(starts[0].bots).toEqual([false,false,true,true]);
      expect(starts.map(m=>m.you)).toEqual([0,1]);
      expect(starts[0].options.seed).toBe(starts[1].options.seed);
      ps.forEach(p=>p.play());
      const results = await Promise.all(ps.map(p=>p.waitFor('result',100_000)));
      expect(results[0].replays).toEqual(['ok','ok','missing','missing']);
      expect(results[0].verified).toBe(true);
      expect(results[0].result).toEqual(results[1].result);
      for (let i=0;i<2;i++) {
        const after = await call('sync',i,{ops:[]});
        expect(after.vtrophies).toBe(0);
        expect(after.progress?.trophies).toBe(1200);
        expect(ps[i].inbox.some(m=>m.type==='trophies')).toBe(false);
      }
    } finally { ps.forEach(p => p.close()); }
  }, 125_000);

  it('solo host can start with a bot teammate against two server bots', async () => {
    const [host] = await room2v2(1);
    try {
      const lobby = await host.waitFor('lobby');
      expect(lobby.seats.map((s) => s.human)).toEqual([true, false, false, false]);
      host.send({ type: 'begin' });
      const start = await host.waitFor('start');
      expect(start.you).toBe(0);
      expect(start.bots).toEqual([false, true, true, true]);
      expect(start.options.decks).toHaveLength(4);
      host.play();
      await host.waitFor('frame');
    } finally {
      host.close();
    }
  }, 20_000);

  it('two friends can take opposite teams with a bot partner each', async () => {
    const [host, foe] = await room2v2(2, [undefined, 1]);
    try {
      expect([host.seat, foe.seat]).toEqual([0, 1]);
      host.send({ type: 'begin' });
      const [a, b] = await Promise.all([host.waitFor('start'), foe.waitFor('start')]);
      expect(a.bots).toEqual([false, false, true, true]);
      expect(b.bots).toEqual(a.bots);
      expect([seatTeam(a.you), seatTeam(b.you)]).toEqual([0, 1]);
      expect(b.options.seed).toBe(a.options.seed);
    } finally {
      host.close();
      foe.close();
    }
  }, 20_000);

  it('four players: seats 0 + 2 vs 1 + 3, every phone in sync, all replays checked; 2v2 never changes trophies', async () => {
    // four known players (server progress at 1200 trophies)
    const hex = (k: number) => [...crypto.getRandomValues(new Uint8Array(k))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const api = async (path: string, body: unknown) => (await (await fetch(`${relay.url}/api/${path}`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, ...(body as object) }) })).json()) as Record<string, any>;
    const accs: Acc[] = [0, 1, 2, 3].map(() => ({ id: hex(16), key: hex(32) }));
    for (const [i, acc] of accs.entries()) {
      const p = newProfile(3); p.tutorial = 'done'; p.trophies = p.bestTrophies = 1200;
      for (const card of DECKS[i]) p.cards[card] ??= { level: 1, count: 0 };
      await api('sync', { ...acc, ops: [], migrate: progressOf(p) });
    }
    const ps = await room2v2(4, [], accs);
    // the fourth player starts it
    for (const p of ps) await p.waitFor('start');
    expect(ps.map((p) => p.seat).sort()).toEqual([0, 1, 2, 3]);
    const start = await ps[0].waitFor('start');
    expect(start.names).toHaveLength(4);
    expect(start.bots).toEqual([false, false, false, false]);
    // a team ping only reaches the teammate
    const mate = ps.find((p) => p.seat === 2)!, foe = ps.find((p) => p.seat === 1)!;
    ps[0].send({ type: 'team', id: 'push' });
    expect((await mate.waitFor('team')).from).toBe(0);
    await sleep(300);
    expect(foe.inbox.some((m) => m.type === 'team')).toBe(false);
    for (const p of ps) p.play();
    const results = await Promise.all(ps.map((p) => p.waitFor('result', 120_000)));
    expect(results[0].verified).toBe(true);
    expect(results[0].replays).toEqual(['ok', 'ok', 'ok', 'ok']);
    for (const r of results) expect(r.result).toEqual(results[0].result);
    const h = ps[0].client!.sim.hash();
    for (const p of ps) expect(p.client!.sim.hash()).toBe(h);
    // friendly: nobody is told of a trophy change and the server's numbers don't move
    await sleep(1500);
    for (const p of ps) expect(p.inbox.some((m) => m.type === 'trophies')).toBe(false);
    for (const acc of accs) { const s = await api('sync', { ...acc, ops: [] }); expect(s.progress.trophies).toBe(1200); expect(s.vtrophies).toBe(0); }
    for (const p of ps) p.close();
  }, 150_000);

  it('me + friend vs 2 bots: the host starts, the room plays the bots, the server confirms it', async () => {
    const [a, b] = await room2v2(2, [undefined, 0]);
    expect(b.seat).toBe(2); // the teammate seat
    const lobby = await a.waitFor('lobby', 5000, (m) => m.seats.filter((s) => s.human).length === 2);
    expect(lobby.seats.map((s) => s.human)).toEqual([true, false, true, false]);
    // only the host can start
    b.send({ type: 'begin' });
    await sleep(400);
    expect(a.inbox.some((m) => m.type === 'start')).toBe(false);
    a.send({ type: 'begin' });
    const s = await a.waitFor('start');
    expect(s.bots).toEqual([false, true, false, true]);
    expect(s.names[1]).toMatch(/Bot$/);
    await b.waitFor('start');
    a.play(); b.play();
    const [ra, rb] = await Promise.all([a.waitFor('result', 120_000), b.waitFor('result', 120_000)]);
    expect(ra.verified).toBe(true);
    expect(ra.replays.filter((v) => v === 'ok')).toHaveLength(2);
    expect(rb.result).toEqual(ra.result);
    // the bots really played
    const sim = a.client!.sim;
    expect(sim.players[1].cardsPlayed + sim.players[3].cardsPlayed).toBeGreaterThan(4);
    a.close(); b.close();
  }, 150_000);

  it('verifies both signed 2v2 replays after Titan’s real hand deployment and Snap', async () => {
    const titan='titan' as CardId;
    const decks=[[titan,...DECKS[0].slice(0,7)],DECKS[1]];
    const hex=(n:number)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const accounts=decks.map(()=>({id:hex(16),key:hex(32)}));
    for(const [i, deck] of decks.entries()){
      const p=newProfile(3);p.tutorial='done';
      for(const card of deck)p.cards[card]??={level:1,count:0};
      const r=await fetch(`${relay.url}/api/sync`,{method:'POST',body:JSON.stringify({...accounts[i],cv:PROTOCOL_VERSION,ops:[],migrate:progressOf(p)})});
      expect(r.status).toBe(200);
    }
    const [host,mate]=await room2v2(2,[undefined,0],accounts,decks);
    try {
      host.send({type:'begin'});
      const [a,b]=await Promise.all([host.waitFor('start'),mate.waitFor('start')]);
      expect(a.options.decks[0]).toContain(titan);
      expect(a.bots).toEqual([false,true,false,true]);
      expect(b.you).toBe(2);
      host.play(sim=>{
        if(sim.log.some(c=>c.team===0&&c.type==='ability'&&c.card===titan))return null;
        if(host.client!.inFlight().length)return [];
        const [x,y]=[7.5,8];
        const next=(type:'play'|'ability',card:CardId):Command=>type==='play'
          ? {tick:sim.tick,team:0,type,card,x,y}
          : {tick:sim.tick,team:0,type,card};
        if(sim.canUseAbility(0,titan).ok)return [next('ability',titan)];
        if(sim.entities.some(e=>e.alive&&e.card===titan&&e.owner===0))return [];
        if(sim.players[0].hand.includes(titan))return sim.canPlay(0,titan,x,y).ok?[next('play',titan)]:[];
        const cheap=sim.players[0].hand.filter(c=>CARDS[c].kind!=='spell').sort((a,b)=>CARDS[a].cost-CARDS[b].cost)
          .find(c=>sim.canPlay(0,c,x,y).ok);
        return cheap?[next('play',cheap)]:[];
      });
      mate.play();
      const results=await Promise.all([host.waitFor('result',120_000),mate.waitFor('result',120_000)]);
      expect(results[0]).toMatchObject({verified:true,replays:['ok','missing','ok','missing']});
      expect(results[1].result).toEqual(results[0].result);
      expect(host.client!.sim.players[0].abilitiesUsed).toBeGreaterThan(0);
      expect(host.client!.sim.hash()).toBe(mate.client!.sim.hash());
    } finally {host.close();mate.close();}
  },150_000);

  it('a player who drops is replaced by a bot and the match goes on for everyone else', async () => {
    const ps = await room2v2(3, [undefined, 0, 1]);
    ps[0].send({ type: 'begin' });
    for (const p of ps) await p.waitFor('start');
    for (const p of ps) p.play();
    const leaver = ps.find((p) => p.seat === 1)!;
    const stay = ps.filter((p) => p !== leaver);
    await stay[0].waitFor('frame', 20_000, (f) => f.upto > 200);
    leaver.close();
    const ev = await stay[0].waitFor('seat', 10_000);
    expect(ev).toMatchObject({ seat: 1, bot: true, name: 'Cat' });
    const tickAtDrop = stay[0].client!.sim.tick;
    const results = await Promise.all(stay.map((p) => p.waitFor('result', 120_000)));
    expect(results[0].result).toEqual(results[1].result);
    expect(stay[0].client!.sim.tick).toBeGreaterThan(tickAtDrop + 200);
    // seat 1 kept playing after the drop (the bot)
    expect(stay[0].client!.sim.log.some((c) => c.team === 1 && c.tick > tickAtDrop)).toBe(true);
    expect(stay[0].client!.sim.hash()).toBe(stay[1].client!.sim.hash());
    for (const p of stay) p.close();
    void seatTeam(0 as Seat);
  }, 150_000);
});
