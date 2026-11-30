// The player's progress on this device (coins, gems, cards, chests, trophies...).
// Rules live in @games/chaos-core (economy.ts / save.ts); this file only reads and
// writes localStorage. The old Phase 2 save (settings.v1: trophies, coins, deck)
// is migrated once.
import { load, serialize, type LoadResult, type Profile } from '@games/chaos-core';

const KEY = 'chaos-clash.profile.v2';
const V1_KEY = 'chaos-clash.settings.v1';

export function loadProfile(): LoadResult {
  const seed = (Math.random() * 0xffffffff) >>> 0;
  let stored: string | null = null, v1: Record<string, unknown> | null = null;
  try { stored = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  try { v1 = JSON.parse(localStorage.getItem(V1_KEY) ?? 'null'); } catch { /* none */ }
  const r = load(stored, v1, seed);
  if (r.status !== 'loaded') saveProfile(r.profile);
  return r;
}

export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, serialize(p)); } catch { /* private mode / full: progress lives for this session */ }
}
