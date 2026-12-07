// Exercise server-owned tournament rounds through the local Cloudflare Worker and real WebSockets.
import {afterAll, beforeAll, expect, it} from 'vitest';
import {LockstepClient, PROTOCOL_VERSION, type ClientMsg, type Hello, type MoveRequest, type ServerMsg} from '@games/chaos-online';
import {ARENA, Bot, BOT_PRESETS, CARDS, newProfile, STARTER_DECK, type CardId, type ChestReward, type ServerProgress} from '@games/chaos-core';
import type {Ticket} from '../src/tournament-store';
import {startLocalRelay, type LocalRelay} from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8795, {
  API_PER_IP: 1000, JOINS_PER_DEVICE: 1000, COUNTDOWN_MS: 0, RECONNECT_MS: 2500, REPLAY_WAIT_MS: 300, BATTLE_PACE: 0, MIGRATE_BEFORE: 9e15,
}); }, 120_000);
afterAll(() => relay?.stop());
const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), n => n.toString(16).padStart(2, '0')).join('');
const user = () => ({id: hex(16), key: hex(32)});
type User = ReturnType<typeof user>;
type PublicTicket = Omit<Ticket, 'loadout'>;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function api(path: string, body: object) {
  const response = await fetch(`${relay.url}/api/${path}`, {method: 'POST', body: JSON.stringify({cv: PROTOCOL_VERSION, ...body})});
  return {status: response.status, body: await response.json() as Record<string, unknown>};
}
async function player(strong = false, deck = STARTER_DECK) {
  const a = user(), p = newProfile();
  p.tutorial = 'done';
  if (strong) p.level = 14;
  for (const c of deck) p.cards[c] = {level: strong ? 10 : 1, count: 0};
  p.deck = [...deck];
  expect((await api('sync', {...a, migrate: p, ops: []})).status).toBe(200);
  return a;
}

class Phone {
  ws!: WebSocket;
  inbox: ServerMsg[] = [];
  lock?: LockstepClient;
  bot?: Bot;
  timer?: ReturnType<typeof setInterval>;
  last = 0;
  lastAttackAt = -Infinity;
  sent = false;
  async open(account: User, room: string, token?: string, deck = STARTER_DECK) {
    const path = '/ws/' + (token ? 'rejoin' : 'tournament') + '/' + room;
    this.ws = new WebSocket(relay.url.replace('http', 'ws') + path + '?device=' + account.id);
    this.ws.onmessage = ev => {
      const m = JSON.parse(String(ev.data)) as ServerMsg;
      this.inbox.push(m);
      if (m.type === 'start' || m.type === 'resume') {
        this.lock = m.type === 'resume'
          ? LockstepClient.resume(m.match, m.options, m.you, msg => this.send(msg), m)
          : new LockstepClient(m.match, m.options, m.you, msg => this.send(msg));
        this.bot = new Bot(0, BOT_PRESETS.strong, m.options.seed ^ 0x71815);
      }
      if (m.type === 'frame') this.lock?.onFrame(m);
    };
    await new Promise<void>((resolve, reject) => {this.ws.onopen = () => resolve(); this.ws.onerror = reject;});
    this.send({type: 'hello', mode: token ? 'rejoin' : 'create', token, v: PROTOCOL_VERSION, code: room,
      name: 'Tester', deck, levels: {}, towerLevel: 1, account} satisfies Hello);
  }
  send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private pressure(): MoveRequest | undefined {
    const sim = this.lock!.sim;
    const towers = sim.entities.filter(e => e.alive && e.kind === 'tower' && e.team === 1);
    const turret = sim.overtime ? towers.find(e => e.towerType === 'main') :
      towers.filter(e => e.towerType === 'side').sort((a,b) => a.hp-b.hp || a.x-b.x)[0] ?? towers[0];
    if (!turret) return;
    const hand = sim.players[0].hand;
    const chip = (card: CardId) => (CARDS[card].spell?.damage ?? 0) * (CARDS[card].spell?.towerFactor ?? 0);
    for (const card of hand.filter(c => chip(c) >= 50).sort((a,b) => chip(b)-chip(a))) {
      if (sim.canPlay(0, card, turret.x, turret.y).ok) return {type:'play', card, x:turret.x, y:turret.y};
    }
    // Mirror Match owns the actual deck. Cycle offensive units from whichever
    // hand the server dealt, keeping pressure on the same lane as the spells.
    const x = turret.x < ARENA.width / 2 ? ARENA.width / 5 : ARENA.width * 4 / 5;
    const y = ARENA.riverMin - 2;
    for (const card of hand) {
      if (CARDS[card].kind === 'unit' && sim.canPlay(0, card, x, y).ok) return {type:'play', card, x, y};
    }
  }
  play(fight = false, weeklyPressure = false) {
    this.timer = setInterval(() => {
      const lock = this.lock;
      if (!lock) return;
      if (lock.sim.result) {
        if (!this.sent) {this.sent = true; this.send({type: 'replay', match: lock.match, data: lock.replayText()});}
        return;
      }
      lock.delay = 12;
      let proposed: MoveRequest | undefined;
      const canAttack = weeklyPressure && performance.now() - this.lastAttackAt >= 180;
      for (let i = 0; i < 12 && lock.canStep(); i++) {
        if (canAttack && !proposed) proposed = this.pressure();
        if (fight && !weeklyPressure) for (const {tick: _tick, team: _team, ...move} of this.bot!.think(lock.sim)) {
          if (proposed || lock.sim.tick - this.last < 5) continue;
          this.last = lock.sim.tick;
          proposed = move as MoveRequest;
        }
        lock.step();
      }
      // Send at most one sequenced input per burst. The 12x simulation clock keeps the test
      // fast, but two or three inputs per 25 ms would exceed the real 60 messages/sec limit.
      if (proposed) {
        if (weeklyPressure) this.lastAttackAt = performance.now();
        lock.issue(proposed);
      } else lock.flush();
    }, 25);
  }
  async until<T extends ServerMsg['type']>(type: T, ms = 25_000): Promise<Extract<ServerMsg, {type: T}>> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = this.inbox.find((v): v is Extract<ServerMsg, {type: T}> => v.type === type);
      if (m) return m;
      if (type !== 'error' && this.inbox.some(v => v.type === 'error')) break;
      await sleep(25);
    }
    throw new Error(`${type} not received; tick ${this.lock?.sim.tick}; ${JSON.stringify({
      event:this.lock?.sim.event?.id, terminal:this.lock?.sim.result, sentReplay:this.sent,
      played:this.lock?.sim.log.filter(move=>move.team===0&&move.type==='play').length, tail:this.inbox.slice(-2),
    })}`);
  }
  close() {clearInterval(this.timer); this.ws?.close();}
}
const calls = (a: User, mode: 'regular' | 'weekly' = 'regular') => (action: string, more: object = {}) => api('tournament', {...a, mode, action, ...more});
async function readSettled(t: ReturnType<typeof calls>, room: string) {
  let state: Awaited<ReturnType<typeof t>>;
  const end = Date.now() + 5000;
  do {
    state = await t('read');
    if ((state.body.active as PublicTicket | null)?.room !== room) return state;
    await sleep(50);
  } while (Date.now() < end);
  throw new Error('Room result was not settled in the Directory');
}

it('uses one owner-only Room and resumes the accepted round from exactly the same match', async () => {
  const a = await player(), other = await player(), t = calls(a), first = new Phone(), resumed = new Phone(), visitor = new Phone();
  const initial = await api('sync', {...a, ops: []});
  expect(await (await fetch(relay.url + '/health')).json()).toMatchObject({features: {tournaments: true}});
  await t('enter');
  const opened = (await t('start', {deck: STARTER_DECK})).body.ticket as PublicTicket;
  expect(opened).not.toHaveProperty('loadout');
  expect((await t('start', {deck: STARTER_DECK})).body.ticket).toEqual(opened);
  try {
    await visitor.open(other, opened.room);
    expect((await visitor.until('error')).code).toBe('not_found');
    await first.open(a, opened.room);
    const start = await first.until('start'), welcome = await first.until('room');
    expect(start.bots).toEqual([false, true]);
    first.play();
    const firstFrame = await first.until('frame');
    first.close();
    await resumed.open(a, opened.room, welcome.token);
    const resume = await resumed.until('resume');
    expect(resume.options).toEqual(start.options);
    expect(resume.match).toBe(start.match);
    expect(resume.upto).toBeGreaterThanOrEqual(firstFrame.upto);
    expect(resumed.inbox.some(m => m.type === 'start')).toBe(false);
    resumed.send({type: 'leave'});
    expect((await readSettled(t, opened.room)).body.entry).toMatchObject({losses: 1});
    expect((await t('enter')).body.entry).toMatchObject({losses: 1, wins: 0});
    const after = await api('sync', {...a, ops: []});
    expect(after.body.progress).toEqual(initial.body.progress);
    expect(after.body.vtrophies).toEqual(initial.body.vtrophies);
  } finally {visitor.close(); first.close(); resumed.close();}
}, 30_000);

it('locks the weekly rule and independently settles a complete simulated result with an accepted replay', async () => {
  const deck = STARTER_DECK.map(c => c === 'turret' ? 'meteorStrike' as const : c);
  const a = await player(true, deck), phone = new Phone(), t = calls(a, 'weekly');
  const entered = await t('enter');
  const ticket = (await t('start', {deck})).body.ticket as PublicTicket;
  try {
    await phone.open(a, ticket.room, undefined, deck);
    const match = await phone.until('start');
    expect(match.options.event).toEqual(entered.body.event);
    // Use a legal fixed attacking plan, paced below the relay's wall-clock
    // command rate. A generic accelerated bot can mostly defend (or lose
    // commands to the limiter), leaving a random weekly seed in long overtime.
    phone.play(true, true);
    const result = await phone.until('result', 150_000);
    expect(result.verified).toBe(true);
    expect(result.replays).toEqual(['ok', 'missing']);
    expect(phone.lock!.sim.log.some(move => move.team === 0 && move.type === 'play')).toBe(true);
    expect(phone.inbox.some(m => m.type === 'trophies')).toBe(false);
    expect((await readSettled(t, ticket.room)).body.entry).toMatchObject({
      losses: Number(result.result.winner === 1), wins: Number(result.result.winner === 0),
    });
    expect((await calls(a)('read')).body.entry).toBeNull();
  } finally {phone.close();}
}, 165_000);

it('commits the first earned chest once after three genuine Room wins', async () => {
  const a = await player(true), t = calls(a);
  const initial = await api('sync', {...a, ops: []});
  const view = await t('enter');
  for (let i = 1; i <= 3; i++) {
    const r = await t('start', {deck: STARTER_DECK});
    const ticket = r.body.ticket as PublicTicket, phone = new Phone();
    try {
      await phone.open(a, ticket.room);
      await phone.until('start');
      phone.play(true);
      const result = await phone.until('result', 60_000);
      expect(result.result.winner).toBe(0);
      expect((await readSettled(t, ticket.room)).body.entry).toMatchObject({wins: i});
    } finally {phone.close();}
  }
  const claim = {period: view.body.period, tier: 3};
  const prize = await t('claim', claim);
  expect(prize.status).toBe(200);
  expect(prize.body.entry).toMatchObject({claimed: [3]});
  expect((await t('claim', claim)).status).toBe(409);
  const after = await api('sync', {...a, ops: []});
  const beforeProgress = initial.body.progress as ServerProgress, afterProgress = after.body.progress as ServerProgress;
  const reward = prize.body.reward as ChestReward;
  expect(afterProgress.coins - beforeProgress.coins).toBe(reward.coins);
  expect(afterProgress.gems - beforeProgress.gems).toBe(reward.gems);
  expect((afterProgress.stats.chestsOpened ?? 0) - (beforeProgress.stats.chestsOpened ?? 0)).toBe(1);
  expect(after.body.vtrophies).toEqual(initial.body.vtrophies);
}, 80_000);
