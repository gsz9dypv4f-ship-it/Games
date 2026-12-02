// The player directory on the local Cloudflare runtime: register, pick a name#tag,
// the name rules, the weekly rename limit, profiles, and that a key can't be guessed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8791, { API_PER_IP: 1000 }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newPlayer = () => ({ id: hex(16), key: hex(32) });
async function api(path: string, body: unknown) {
  const r = await fetch(`${relay.url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown>, cors: r.headers.get('access-control-allow-origin') };
}

describe('player directory', () => {
  it('registers on first use, then names are name#tag and unique per tag', async () => {
    const a = newPlayer(), b = newPlayer();
    const me = await api('me', a);
    expect(me.status).toBe(200);
    expect(me.cors).toBe('*');
    expect(me.body).toMatchObject({ id: a.id, name: null, tag: null });
    const na = await api('name', { ...a, name: '  Milo  ' });
    const nb = await api('name', { ...b, name: 'milo' });
    expect(na.body.name).toBe('Milo');
    expect(nb.body.name).toBe('milo');
    expect(String(na.body.tag)).toMatch(/^\d{4}$/);
    expect(na.body.tag).not.toBe(nb.body.tag);
    // profiles by name#tag (any case, spaces round the #)
    await api('me', { ...a, stats: { trophies: 1234, best: 1500, level: 7, fav: 'stormWyrm', wins: 42 } });
    const p = await api('profile', { ...b, who: `MILO # ${na.body.tag}` });
    expect(p.body).toMatchObject({ id: a.id, name: 'Milo', tag: na.body.tag, trophies: 1234, best: 1500, level: 7, fav: 'stormWyrm', wins: 42 });
    expect(p.body.key).toBeUndefined();
    expect((await api('profile', { ...b, who: 'Nobody#0000' })).status).toBe(404);
  });

  it('refuses rude, reserved and badly formed names (server-side too)', async () => {
    const a = newPlayer();
    for (const bad of ['ADM1N', 'Chaos Clash', 'Sh1tHead', 'xx', 'way too long name here', 'Milo<script>']) {
      const r = await api('name', { ...a, name: bad });
      expect(r.status, bad).toBe(409);
      expect(r.body.error, bad).toBe('bad_name');
    }
  });

  it('name changes: first pick + one fix right away, then once a week; capitals any time', async () => {
    const a = newPlayer();
    expect((await api('name', { ...a, name: 'Firsty' })).body.renamedAt).toBeNull();
    const fix = await api('name', { ...a, name: 'Second' });
    expect(fix.status).toBe(200);
    expect(fix.body.nextRename).toBeGreaterThan(Date.now() + 6 * 24 * 3600_000);
    const tag = fix.body.tag;
    const caps = await api('name', { ...a, name: 'SECOND' });
    expect(caps.status).toBe(200);
    expect(caps.body).toMatchObject({ name: 'SECOND', tag });
    const soon = await api('name', { ...a, name: 'Third' });
    expect(soon.status).toBe(409);
    expect(soon.body.error).toBe('too_soon');
  });

  it("someone else's id needs its key", async () => {
    const a = newPlayer();
    await api('me', a);
    const r = await api('name', { id: a.id, key: hex(32), name: 'Thief' });
    expect(r.status).toBe(403);
    expect((await api('me', { id: 'nope', key: 'x' })).status).toBe(400);
  });
});
