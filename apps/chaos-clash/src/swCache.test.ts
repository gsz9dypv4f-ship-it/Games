import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const scope = 'https://game.example/chaos-clash-preview/';
const hashed = 'assets/boot-abcd1234.js';
const stable = 'models/troop.glb';
const install = (opts?: { network?: typeof fetch; failCache?: boolean }) => {
  const listeners = new Map<string, (event: any) => void>();
  const entries = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: string) => entries.get(key)?.clone()),
    put: vi.fn(async (key: string, res: Response) => {
      if (opts?.failCache) throw Error('CacheStorage quota');
      entries.set(key, res.clone());
    }),
  };
  const network = vi.fn(opts?.network ?? (async (_req: Request) => new Response('asset body')));
  const script = readFileSync(new URL('../sw/sw.js', import.meta.url), 'utf8')
    .replace('__VERSION__', 'worker123')
    .replace('__ASSETS__', JSON.stringify({ [hashed]: 'abc', [stable]: 'def' }))
    .replace('__IMMUTABLE__', JSON.stringify([hashed]));
  runInNewContext(script, {
    Request, Response, URL, fetch: network,
    caches: { open: vi.fn(async () => cache) },
    self: {
      location: new URL(scope + 'sw.js'),
      registration: { scope },
      addEventListener: (kind: string, fn: (event: any) => void) => listeners.set(kind, fn),
    },
  });
  return {
    network,
    entries,
    request(path: string, options: RequestInit = {}) {
      let response: Promise<Response> | undefined;
      const ready: Promise<unknown>[] = [];
      listeners.get('fetch')?.({
        request: new Request(scope + path, options),
        respondWith: (p: Promise<Response>) => { response = p; },
        waitUntil: (p: Promise<unknown>) => { ready.push(p); },
      });
      return { response, ready };
    },
  };
};

describe('offline cache keeps distinct update and immutable-asset behaviour', () => {
  it('uses one full HTTP lookup and returns independent readable clones', async () => {
    const { network, request } = install();
    const a = request(hashed), b = request(hashed);
    const bodies = await Promise.all([a.response, b.response].map(async (r) => (await r)!.text()));
    expect(bodies).toEqual(['asset body', 'asset body']);
    expect(network).toHaveBeenCalledTimes(1);
    expect((network.mock.calls[0][0] as Request).cache).toBe('force-cache');
    await Promise.all([...a.ready, ...b.ready]);
    expect(await (await request(hashed).response)!.text()).toBe('asset body');
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('revalidates stable paths and leaves ranged requests to the browser', async () => {
    const { network, request } = install();
    expect(await (await request(stable).response)!.text()).toBe('asset body');
    expect((network.mock.calls[0][0] as Request).cache).toBe('no-cache');
    expect(request(stable, { headers: { Range: 'bytes=0-4' } }).response).toBeUndefined();
    expect(request(stable + '?explicit').response).toBeUndefined();
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('recovers from offline network and cache-write failures', async () => {
    const { request, entries } = install({ network: async () => { throw Error('offline'); } });
    entries.set('index.html', new Response('cached game page'));
    expect(await (await request('index.html').response)!.text()).toBe('cached game page');
    const uncached = request(stable);
    await expect(uncached.response).rejects.toThrow('offline');
    await Promise.all(uncached.ready);
    const saveFails = install({ failCache: true });
    expect(await (await saveFails.request(stable).response)!.text()).toBe('asset body');
  });
});
