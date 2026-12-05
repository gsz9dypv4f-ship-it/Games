// Card pictures are rendered from the 3D models (a few seconds on a phone). They are kept in
// IndexedDB so the next start shows them at once. The key includes this build's script file
// name (it has a content hash), so a new version of the game draws them afresh.
import type { CardId } from '@games/chaos-core';

import { IS_PREVIEW } from '../preview';

const DB = IS_PREVIEW ? 'chaos-clash-art-preview' : 'chaos-clash-art', STORE = 'art';
export interface CachedArt { key: string; scans: boolean; art: Partial<Record<CardId, string>> }

/** this build + graphics level (High and Low draw different models) */
export const artKey = (level: string) => `${new URL(import.meta.url).pathname.split('/').pop()}|${level}`;

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function loadCachedArt(key: string): Promise<CachedArt | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const g = db.transaction(STORE, 'readonly').objectStore(STORE).get('latest');
      g.onsuccess = () => { const v = g.result as CachedArt | undefined; resolve(v && v.key === key ? v : null); };
      g.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function saveCachedArt(v: CachedArt) {
  const db = await open();
  if (!db) return;
  try { db.transaction(STORE, 'readwrite').objectStore(STORE).put(v, 'latest'); } catch { /* full / private mode */ }
}

/** Update D: the 3D-lit UI icons (coins, gems, chests...) are kept the same way (data URLs),
 *  so a later start shows them without drawing them again. */
export async function loadCachedIcons<T>(key: string): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const g = db.transaction(STORE, 'readonly').objectStore(STORE).get('icons');
      g.onsuccess = () => { const v = g.result as { key: string; icons: T } | undefined; resolve(v && v.key === key ? v.icons : null); };
      g.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function saveCachedIcons<T>(key: string, icons: T) {
  const db = await open();
  if (!db) return;
  try { db.transaction(STORE, 'readwrite').objectStore(STORE).put({ key, icons }, 'icons'); } catch { /* full / private mode */ }
}
