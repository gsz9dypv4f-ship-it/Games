import { expect, it } from 'vitest';
import { Bot, type CardId } from '@games/chaos-core';
import { LockstepClient, PROTOCOL_VERSION, type ClientMsg, type MoveRequest, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay } from './local';

const deck: CardId[] = ['reactorRex', 'scrapBot', 'alienSwarm', 'hacker', 'ratPack', 'streetBrawler', 'teslaCoil', 'gooMonster'];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

class Peer {
  socket: WebSocket | null = null;
  client: LockstepClient | null = null;
  bot: Bot | null = null;
  messages: ServerMsg[] = [];
  fire = new Set<number>();
  sentReplay = false;

  async connect(url: string, seat: 0 | 1, code = '') {
    const path = seat === 0 ? 'create' : 'join/' + code;
    const socket = this.socket = new WebSocket(`${url.replace(/^http/, 'ws')}/ws/${path}?device=rex-test-${seat}`);
    socket.onmessage = event => {
      const msg = JSON.parse(String(event.data)) as ServerMsg;
      if (msg.type !== 'frame') this.messages.push(msg);
      if (msg.type === 'start') {
        this.client = new LockstepClient(msg.match, msg.options, msg.you, m => this.send(m));
        this.bot = new Bot(msg.you, 'strong', 15 + msg.you);
      } else if (msg.type === 'frame') this.client?.onFrame(msg);
    };
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error('Reactor relay socket failed'));
    });
    this.send({ type: 'hello', v: PROTOCOL_VERSION, mode: seat === 0 ? 'create' : 'join', code, name: `Rex peer ${seat}`, deck, levels: {}, towerLevel: 1 });
  }

  private send(message: ClientMsg) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  tick() {
    const c = this.client;
    if (!c) return;
    if (c.sim.result) {
      if (!this.sentReplay) {
        this.sentReplay = true;
        this.send({ type: 'replay', match: c.match, data: c.replayText() });
      }
      return;
    }
    c.delay = 14;
    for (const command of this.bot!.think(c.sim)) {
      if (c.inFlight().some(m => m.type === command.type)) continue;
      const { tick: _tick, team: _team, ...move } = command;
      c.issue(move as MoveRequest);
    }
    for (let i = 0; i < 14 && c.canStep(); i++) {
      c.step();
      for (const e of c.sim.events) if (e.type === 'atomicBreath' && e.phase === 'fire') this.fire.add(e.id);
    }
    c.flush();
  }
}

async function until<T extends ServerMsg['type']>(players: Peer[], type: T, ms: number) {
  const expiry = Date.now() + ms;
  while (Date.now() < expiry) {
    for (const p of players) p.tick();
    const called = players.map(p => p.messages.find((m): m is Extract<ServerMsg, { type: T }> => m.type === type));
    if (called.every((m): m is Extract<ServerMsg, { type: T }> => !!m)) return called;
    const rejected = players.flatMap(p => p.messages).find(m => m.type === 'error' || m.type === 'void');
    if (rejected) throw new Error(JSON.stringify(rejected));
    await sleep(20);
  }
  throw new Error(`Missing ${type}; peers at ${players.map(p => p.client?.sim.tick)}`);
}

it('validates a full real 1v1 with Reactor Rex and a confirmed Atomic Breath on both peers', async () => {
  const relay = await startLocalRelay(8920, { COUNTDOWN_MS: 100, REPLAY_WAIT_MS: 5000 });
  const a = new Peer(), b = new Peer();
  try {
    await a.connect(relay.url, 0);
    const [room] = await until([a], 'room', 10000);
    await b.connect(relay.url, 1, room.code);
    const [ra, rb] = await until([a, b], 'result', 75000);
    for (const r of [ra, rb]) {
      expect(r.verified).toBe(true);
      expect(r.replays).toEqual(['ok', 'ok']);
      expect(r.result.reason).not.toBe('opponent left');
    }
    expect(a.fire.size).toBeGreaterThan(0);
    expect(a.fire).toEqual(b.fire);
    expect(a.client!.sim.log.some(c => c.type === 'play' && c.card === 'reactorRex')).toBe(true);
    expect(a.client!.sim.log.some(c => c.type === 'ability' && c.card === 'reactorRex')).toBe(true);
    expect(a.client!.sim.hash()).toBe(b.client!.sim.hash());
    expect(ra.result).toEqual(rb.result);
  } finally {
    a.socket?.close(); b.socket?.close(); relay.stop();
  }
}, 120_000);
