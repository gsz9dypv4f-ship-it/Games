import { afterAll, beforeAll, expect, it } from 'vitest';
import { STARTER_DECK } from '@games/chaos-core';
import { PROTOCOL_VERSION, type Hello, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8989, {
  JOINS_PER_IP: 1, JOINS_PER_DEVICE: 40, RECONNECT_MS: 8000, COUNTDOWN_MS: 100,
}); }, 120_000);
afterAll(() => relay?.stop());

const sockets: WebSocket[] = [];
async function joiner(path: string, device: string, hello: Partial<Hello>) {
  const ws = new WebSocket(relay.url.replace('http', 'ws') + path + '?device=' + device);
  sockets.push(ws);
  const messages: ServerMsg[] = [];
  ws.addEventListener('message', e => messages.push(JSON.parse(String(e.data)) as ServerMsg));
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('local socket failed')), { once: true });
  });
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({
    type: 'hello', v: PROTOCOL_VERSION, name: device, deck: STARTER_DECK, levels: {}, towerLevel: 1,
    mode: 'create', code: '', ...hello,
  } satisfies Hello));
  return { ws, messages };
}
async function received<K extends ServerMsg['type']>(peer: Awaited<ReturnType<typeof joiner>>, type: K) {
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const msg = peer.messages.find((m): m is Extract<ServerMsg, { type: K }> => m.type === type);
    if (msg) return msg;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('local room did not send ' + type);
}

it('shares a fresh-join budget for ordinary rooms, without blocking a seat reconnect', async () => {
  try {
    const hostA = await joiner('/ws/create', 'Host-A', {});
    const hostB = await joiner('/ws/create', 'Host-B', {});
    const [roomA, roomB] = await Promise.all([received(hostA, 'room'), received(hostB, 'room')]);

    const guest = await joiner('/ws/join/' + roomA.code, 'Guest-A', { mode: 'join', code: roomA.code });
    const seat = await received(guest, 'room');
    await Promise.all([received(hostA, 'start'), received(guest, 'start')]);

    const extra = await joiner('/ws/join/' + roomB.code, 'Guest-B', { mode: 'join', code: roomB.code });
    expect(await received(extra, 'error')).toMatchObject({ code: 'rate_limited' });

    const disconnected = new Promise<void>(resolve => guest.ws.addEventListener('close', () => resolve(), { once: true }));
    guest.ws.close();
    await disconnected;
    const back = await joiner('/ws/rejoin/' + roomA.code, 'Guest-A', { mode: 'rejoin', code: roomA.code, token: seat.token });
    expect(await received(back, 'resume')).toMatchObject({ you: seat.you });
  } finally {
    for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.close();
  }
}, 30_000);
