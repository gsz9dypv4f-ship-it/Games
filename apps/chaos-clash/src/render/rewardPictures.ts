import type { ChestKind } from '@games/chaos-core';
import picturesUrl from './assets/reward-pictures.json?url';

export interface RewardPictures {
  coin?: string;
  gem?: string;
  trophy?: string;
  /** Art delivered for the forthcoming elixir refresh; HUD ownership is separate. */
  elixir?: string;
  crown: Partial<Record<'gold' | 'blue' | 'red', string>>;
  chest: Partial<Record<ChestKind, { closed: string; open: string[] }>>;
}

const chestKinds = ['wooden', 'silver', 'gold', 'legendary', 'chaos'] as const;
const crowns = ['gold', 'blue', 'red'] as const;
const rewards = ['coin', 'gem', 'trophy', 'elixir'] as const;
const image = (v: unknown): v is string =>
  typeof v === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseRewardPictures(v: unknown): RewardPictures | null {
  if (!record(v) || v.schema !== 1 || !record(v.crown) || !record(v.chest)) return null;
  const out: RewardPictures = { crown: {}, chest: {} };
  for (const key of rewards) {
    const url = v[key]; if (!image(url)) return null;
    out[key] = url;
  }
  for (const key of crowns) {
    const url = v.crown[key]; if (!image(url)) return null;
    out.crown[key] = url;
  }
  for (const kind of chestKinds) {
    const frames = v.chest[kind];
    if (!record(frames) || !image(frames.closed) || !Array.isArray(frames.open) ||
        frames.open.length !== 8 || !frames.open.every(image)) return null;
    out.chest[kind] = { closed: frames.closed, open: frames.open };
  }
  return out;
}

export async function loadRewardPictures(): Promise<RewardPictures | null> {
  // One hashed request for the small WebP pictures, instead of 9 GLBs and dozens
  // of borrowed-canvas render/readbacks on startup. Data URLs also work in the
  // existing IndexedDB icon cache and as SVG picture sources during the reveal.
  try {
    const r = await fetch(picturesUrl, { signal: AbortSignal.timeout(5000) });
    if (r.ok) return parseRewardPictures(await r.json());
  } catch { /* the existing original asset renderer remains a fallback */ }
  return null;
}
