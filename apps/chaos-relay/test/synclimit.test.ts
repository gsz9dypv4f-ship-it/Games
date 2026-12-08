// /api/sync re-runs up to 10 battles per call on the one shared Directory, so it has its own
// per-address limit (audit S6). A refused phone keeps its queue and tries again later.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8793, { API_PER_IP: 1000, SYNC_PER_IP: 3 }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

it('sync is rate-limited per address; other calls are not affected', async () => {
  const a = { id: hex(16), key: hex(32) };
  const sync = async () => (await fetch(`${relay.url}/api/sync`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, ...a, ops: [] }) }));
  const codes: number[] = [];
  for (let i = 0; i < 4; i++) codes.push((await sync()).status);
  expect(codes).toEqual([200, 200, 200, 429]);
  const r = await sync();
  expect(await r.json()).toMatchObject({ error: 'rate_limited' });
  // reading your own account still works
  expect((await fetch(`${relay.url}/api/me`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, ...a }) })).status).toBe(200);
});
