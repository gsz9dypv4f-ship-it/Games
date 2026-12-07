import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAKED_ARENA_IDS, createArenaBakeCache, isBakedArena, parseArenaBakeLayout } from './arenaBakedAssets';

const base = {
  source: '02-neon-rooftop.blend',
  inner: { x0: -23, x1: 23, z0: -44, z1: 34 },
  outer: { x0: -72, x1: 72, z0: -104, z1: 64 },
  sun: { dir: [-0.6, 0.6, -0.4], color: [1.0, 0.75, 0.44] },
  world: [0.14, 0.19, 0.42],
  tripo: {},
};
const high = { inner: 'ground-inner-1024x2048.ktx2', outer: 'ground-outer-1024.ktx2' };
const low = { inner: 'ground-inner-512x1024.ktx2', outer: 'ground-outer-512.ktx2' };
const tex = { low, medium: high, high };
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

describe('arena bake contract', () => {
  it('covers only the four new runtime IDs; Sunny remains its own renderer', () => {
    expect(BAKED_ARENA_IDS).toEqual(['neon','junkyard','alien','lab','glacier-relay','sunken-foundry','crownfall-citadel','thunder-mesa','celestial-observatory']);
    expect(isBakedArena('sunny')).toBe(false);
    expect(isBakedArena('junkyard')).toBe(true);
  });

  it('supports Sunny-compatible KTX2 tiers and the authoring WebP format', () => {
    expect(parseArenaBakeLayout(base)).toEqual(base);
    expect(parseArenaBakeLayout({ ...base, tex, waterRipples: false }).tex).toEqual(tex);
  });

  it('rejects invalid projection windows, invalid assets, and bad instance matrices', () => {
    expect(() => parseArenaBakeLayout({ ...base, inner: { ...base.inner, z1: 150 } })).toThrow('contained');
    expect(() => parseArenaBakeLayout({ ...base, inner: { ...base.inner, x1: -24 } })).toThrow('layout');
    expect(() => parseArenaBakeLayout({ ...base, tex: { ...tex, medium: { ...high, inner: '../outside.ktx2' } } })).toThrow('filenames');
    expect(() => parseArenaBakeLayout({ ...base, tripo: { bridge: [[0, 0]] } })).toThrow('instances');
    expect(() => parseArenaBakeLayout({ ...base, sun: { ...base.sun, dir: [0, 0, 0] } })).toThrow('layout');
  });
});

describe('lazy arena bake cache', () => {
  afterEach(() => vi.useRealTimers());

  it('coalesces active requests and releases the previous bake after changing arena', async () => {
    const read = vi.fn(async (id) => ({ id }));
    const free = vi.fn();
    const cache = createArenaBakeCache(read, free);
    cache.keep('neon');
    expect(await cache.load('sunny')).toBeNull();
    const p = cache.load('neon');
    expect(cache.load('neon')).toBe(p);
    expect(await p).toEqual({ id: 'neon' });
    expect(read).toHaveBeenCalledTimes(1);

    cache.keep('lab');
    expect(free).toHaveBeenCalledWith({ id: 'neon' });
    expect(cache.get('neon')).toBeNull();
    expect(await cache.load('lab')).toEqual({ id: 'lab' });
  });

  it('does not retain a load that finishes after leaving its arena', async () => {
    const d = deferred<{ id: string }>();
    const dispose = vi.fn();
    const cache = createArenaBakeCache(() => d.promise, dispose);
    cache.keep('alien');
    const request = cache.load('alien');
    cache.keep('sunny');
    d.resolve({ id: 'alien' });
    await expect(request).resolves.toBeNull();
    expect(dispose).toHaveBeenCalledWith({ id: 'alien' });
    expect(cache.get('alien')).toBeNull();
  });

  it('returns the procedural fallback on a missing or malformed bake, then permits retry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(100);
    const read = vi.fn<() => Promise<{ id: string }>>()
      .mockRejectedValueOnce(Error('404')).mockResolvedValueOnce({ id: 'junkyard' });
    const warn = vi.fn();
    const cache = createArenaBakeCache(read, () => {}, warn, 1000);
    cache.keep('junkyard');
    await expect(cache.load('junkyard')).resolves.toBeNull();
    await expect(cache.load('junkyard')).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('junkyard', expect.any(Error));

    vi.setSystemTime(1200);
    await expect(cache.load('junkyard')).resolves.toEqual({ id: 'junkyard' });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
