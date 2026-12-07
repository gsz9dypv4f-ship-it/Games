import type { ArenaId } from './arenaThemes';
import type { PropName } from './props';

export type BakedArenaId = Exclude<ArenaId, 'sunny'>;
export const BAKED_ARENA_IDS = ['neon','junkyard','alien','lab','glacier-relay','sunken-foundry','crownfall-citadel','thunder-mesa','celestial-observatory'] as const satisfies readonly BakedArenaId[];
export function isBakedArena(arena: ArenaId): arena is BakedArenaId {
  return (BAKED_ARENA_IDS as readonly ArenaId[]).includes(arena);
}

export type ArenaBakeTier = 'low' | 'medium' | 'high';
export interface BakeTextureFiles { inner: string; outer: string }
const TIERS = ['low', 'medium', 'high'] as const;
type Triple = [number, number, number];
export interface BakeRegion { x0: number; x1: number; z0: number; z1: number }
export interface ArenaBakeLayout {
  source?: string;
  inner: BakeRegion;
  outer: BakeRegion;
  sun: { dir: Triple; color: Triple };
  world: Triple;
  /** Ordered column-major Three.js matrices; asset coordinates are already Y-up. */
  tripo: Partial<Record<PropName, number[][]>>;
  waterRipples?: boolean;
  tex?: Record<ArenaBakeTier, BakeTextureFiles>;
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finiteTuple = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
function region(v: unknown): v is BakeRegion {
  return record(v) && [v.x0, v.x1, v.z0, v.z1].every((x) => typeof x === 'number' && Number.isFinite(x))
    && Number(v.x0) < Number(v.x1) && Number(v.z0) < Number(v.z1);
}

export function parseArenaBakeLayout(v: unknown): ArenaBakeLayout {
  if (!record(v) || !region(v.inner) || !region(v.outer) || !record(v.sun)
    || !finiteTuple(v.sun.dir, 3) || !v.sun.dir.some((x) => x !== 0)
    || !finiteTuple(v.sun.color, 3) || v.sun.color.some((x) => x < 0)
    || !finiteTuple(v.world, 3) || v.world.some((x) => x < 0 || x > 1)
    || !record(v.tripo) || (v.waterRipples !== undefined && typeof v.waterRipples !== 'boolean')) {
    throw new Error('invalid arena bake layout');
  }
  const { inner, outer } = v;
  if (inner.x0 < outer.x0 || inner.x1 > outer.x1 || inner.z0 < outer.z0 || inner.z1 > outer.z1) {
    throw new Error('inner projection must be contained in the outer projection');
  }
  if (v.tex !== undefined) {
    if (!record(v.tex)) throw new Error('invalid arena texture tiers');
    const localKtx = (path: unknown) => typeof path === 'string' && /^[a-z0-9-]+\.ktx2$/.test(path);
    for (const tier of TIERS) {
      const pair = v.tex[tier];
      if (!record(pair) || !localKtx(pair.inner) || !localKtx(pair.outer)) throw new Error('invalid arena texture filenames');
    }
  }
  const allowed = new Set(['bridge', 'tree', 'rock-cluster', 'lamp-post', 'team-banner']);
  for (const [name, matrices] of Object.entries(v.tripo)) {
    if (!allowed.has(name) || !Array.isArray(matrices) || matrices.length > 256 || !matrices.every((m) => finiteTuple(m, 16))) {
      throw new Error('invalid arena prop instances');
    }
  }
  return v as unknown as ArenaBakeLayout;
}

/** One selected bake in memory; duplicate requests share work. Failures keep the procedural look. */
export function createArenaBakeCache<T>(
  read: (id: BakedArenaId) => Promise<T>,
  release: (data: T) => void,
  failed: (id: BakedArenaId, reason: unknown) => void = () => {},
  retryAfterMs = 15_000,
) {
  const ready = new Map<BakedArenaId, T>();
  const pending = new Map<BakedArenaId, Promise<T | null>>();
  const failures = new Map<BakedArenaId, number>();
  let wanted: BakedArenaId | null | undefined;
  function keep(arena: ArenaId) {
    wanted = isBakedArena(arena) ? arena : null;
    for (const [id, data] of ready) {
      if (id !== wanted) { ready.delete(id); release(data); }
    }
  }
  function load(arena: ArenaId): Promise<T | null> {
    if (!isBakedArena(arena)) return Promise.resolve(null);
    const cached = ready.get(arena);
    if (cached !== undefined) return Promise.resolve(cached);
    const loading = pending.get(arena);
    if (loading) return loading;
    if ((failures.get(arena) ?? -1) > Date.now()) return Promise.resolve(null);
    const promise = Promise.resolve().then(() => read(arena)).then((data) => {
      failures.delete(arena);
      if (wanted !== undefined && wanted !== arena) {
        release(data);
        return null;
      }
      ready.set(arena, data);
      return data;
    }).catch((reason: unknown) => {
      failures.set(arena, Date.now() + retryAfterMs);
      failed(arena, reason);
      return null;
    }).finally(() => pending.delete(arena));
    pending.set(arena, promise);
    return promise;
  }
  return {
    load, keep,
    get: (arena: ArenaId) => isBakedArena(arena) ? ready.get(arena) ?? null : null,
  };
}
