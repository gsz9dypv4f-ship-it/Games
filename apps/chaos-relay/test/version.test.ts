// A phone still running an older version of the game after a release (open tab, home-screen
// app) talks to the new relay. Nothing it sends may be applied (its rules and battle replays
// differ), and every door it knocks on must answer "reload to update", never a confusing
// deck or server error. See docs/release.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProfile, progressOf } from '@games/chaos-core';
import { PROTOCOL_VERSION, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8797, { API_PER_IP: 1000, CREATES_PER_DEVICE: 1000, CREATES_PER_IP: 1000, JOINS_PER_DEVICE: 1000, MIGRATE_BEFORE: 9e15 }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const post = async (path: string, body: Record<string, unknown>) => {
  const r = await fetch(`${relay.url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

describe('phones on another version of the game', () => {
  it('the API refuses an old app with "reload to update" and applies nothing', async () => {
    const a = { id: hex(16), key: hex(32) };
    const p = newProfile(77);
    p.coins = 1234;
    // the old app's first sync (no cv): refused, nothing stored
    const old = await post('sync', { ...a, ops: [], migrate: progressOf(p) });
    expect(old.status).toBe(426);
    expect(old.body.error).toBe('update_required');
    expect(String(old.body.message)).toMatch(/Reload/);
    // a future app (cv too high) is refused the same way
    expect((await post('sync', { ...a, cv: PROTOCOL_VERSION + 1, ops: [] })).body.error).toBe('update_required');
    // the same phone after reloading into the new version: its progress migrates once, as normal
    const now = await post('sync', { ...a, cv: PROTOCOL_VERSION, ops: [], migrate: progressOf(p) });
    expect(now.status).toBe(200);
    expect(now.body.migrated).toBe(true);
    expect((now.body.progress as { coins: number }).coins).toBe(1234);
  });

  it('the friends socket refuses an old app (it has no version on its address)', async () => {
    const opens = (query: string) => new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`${relay.url.replace('http', 'ws')}/social?id=${hex(16)}${query}`);
      ws.onopen = () => { ws.close(); resolve(true); };
      ws.onerror = () => resolve(false);
      setTimeout(() => resolve(false), 10_000);
    });
    expect(await opens('')).toBe(false);
    expect(await opens(`&cv=${PROTOCOL_VERSION}`)).toBe(true);
  });

  it('a room answers an old hello with the version message, before looking at its deck', async () => {
    const ws = new WebSocket(`${relay.url.replace('http', 'ws')}/ws/create?device=${hex(8)}`);
    const msg = await new Promise<ServerMsg>((resolve, reject) => {
      ws.onopen = () => ws.send(JSON.stringify({
        // an old app (protocol 3) whose deck holds a card this account never owned
        type: 'hello', v: 3, mode: 'create', name: 'Old App', deck: ['reactorRex', 'scrapBot', 'laserDrone', 'turret', 'alienSwarm', 'plasmaBomb', 'freezePulse', 'streetBrawler'],
        levels: {}, towerLevel: 1, account: { id: hex(16), key: hex(32) },
      }));
      ws.onmessage = (e) => resolve(JSON.parse(String(e.data)) as ServerMsg);
      ws.onerror = () => reject(new Error('socket error'));
      setTimeout(() => reject(new Error('no answer')), 10_000);
    });
    ws.close();
    expect(msg).toMatchObject({ type: 'error', code: 'version' });
    expect((msg as { message: string }).message).toMatch(/Reload/);
  });
});
