import { sanitizeQuestJournal } from './questJournal';
// Saving the player's progress: versioned JSON with migrations, a checksum, and
// a "save code" to move progress to another device. (No server: the checksum is
// a basic tamper check that stops casual edits, not a security feature.)
import { ONBOARDING_TIPS } from './economy';
import { CARDS, deckProblem, type CardId } from './balance';
import { ARENAS, arenaIndex, chestMs, CHEST_SLOTS, COSMETICS, equipCosmetic, equipEmoteSlots, isFreeEmote, newProfile, PROFILE_VERSION, STARTER_CARDS, STARTER_DECK, type ChestKind, type Profile } from './economy';

const SALT = 'chaos-clash/v2/no-real-money';

/** FNV-1a 32-bit hash (stable everywhere), as 8 hex digits */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  const s = SALT + text;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** the stored form: { v, data, sig } */
export function serialize(p: Profile): string {
  const data = JSON.stringify(p);
  return JSON.stringify({ v: p.v, data, sig: checksum(data) });
}

/** v1 = the Phase 2 "settings" save: trophies, coins, gems, name and a deck (all cards were usable) */
export interface V1Save { deck?: unknown; trophies?: unknown; coins?: unknown; gems?: unknown; name?: unknown }

const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? Math.floor(x) : d);

/** v1 -> v2: keep trophies / coins / gems / name; existing players keep every card
 *  in their deck plus everything their arena drops (at level 1), and skip the tutorial. */
export function migrateV1(v1: V1Save, seed: number): Profile {
  const p = newProfile(seed, typeof v1.name === 'string' && v1.name.length <= 20 ? v1.name : 'You');
  p.trophies = num(v1.trophies, 0, 1e6, 0);
  p.bestTrophies = p.trophies;
  p.coins = num(v1.coins, 0, 1e9, p.coins);
  p.gems = num(v1.gems, 0, 1e7, p.gems);
  const deck = Array.isArray(v1.deck) && v1.deck.length === 8 && v1.deck.every((c) => typeof c === 'string' && c in CARDS) && !deckProblem(v1.deck as string[]) ? (v1.deck as CardId[]) : STARTER_DECK.slice();
  const unlocked = new Set<CardId>([...STARTER_CARDS, ...deck, ...ARENAS.slice(0, arenaIndex(p.trophies) + 1).flatMap((a) => a.cards)]);
  for (const c of unlocked) p.cards[c] = { level: 1, count: 0 };
  p.deck = deck.slice();
  p.tutorial = 'done';
  return p;
}

/** v-by-v upgrades of the raw object (add new ones here when the format changes) */
const MIGRATIONS: Record<number, (o: Record<string, unknown>) => Record<string, unknown>> = {
  // 2 -> 3 would go here
};

/** Make a loaded object safe: clamp numbers, drop unknown cards, fix the deck. */
export function sanitize(o: Partial<Profile>, seed: number): Profile {
  const p = newProfile(typeof o.seed === 'number' ? o.seed : seed, typeof o.name === 'string' && o.name.length <= 20 ? o.name : 'You');
  p.coins = num(o.coins, 0, 1e9, p.coins);
  p.gems = num(o.gems, 0, 1e7, p.gems);
  p.xp = num(o.xp, 0, 1e7, 0);
  p.level = num(o.level, 1, 14, 1);
  p.trophies = num(o.trophies, 0, 1e6, 0);
  p.bestTrophies = Math.max(p.trophies, num(o.bestTrophies, 0, 1e6, 0));
  if (o.cards && typeof o.cards === 'object') {
    p.cards = {};
    for (const [c, v] of Object.entries(o.cards)) {
      if (!(c in CARDS) || !v || typeof v !== 'object') continue;
      p.cards[c as CardId] = { level: num((v as { level?: unknown }).level, 1, 10, 1), count: num((v as { count?: unknown }).count, 0, 1e7, 0) };
    }
    for (const c of STARTER_CARDS) p.cards[c] ??= { level: 1, count: 0 };
  }
  if (Array.isArray(o.deck) && !deckProblem(o.deck as string[])) p.deck = (o.deck as CardId[]).slice();
  if (Array.isArray(o.chests)) {
    p.chests = Array(CHEST_SLOTS).fill(null).map((_, i) => {
      const c = (o.chests as unknown[])[i] as { kind?: unknown; arena?: unknown; unlockStart?: unknown; unlockEnd?: unknown } | null;
      if (!c || typeof c.kind !== 'string' || !['wooden', 'silver', 'gold', 'legendary', 'chaos'].includes(c.kind)) return null;
      const t = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
      const kind = c.kind as ChestKind;
      const unlockStart = t(c.unlockStart);
      let unlockEnd = t(c.unlockEnd);
      // chest times got shorter (Update C): a chest already unlocking finishes by its new length
      if (unlockStart !== null && unlockEnd !== null) unlockEnd = Math.min(unlockEnd, unlockStart + chestMs(kind));
      return { kind, arena: num(c.arena, 0, ARENAS.length - 1, 0), unlockStart, unlockEnd };
    });
  }
  p.cycle = num(o.cycle, 0, 1e7, 0);
  if (o.road && Array.isArray(o.road.claimed)) p.road.claimed = o.road.claimed.filter((x) => typeof x === 'number');
  if (o.cosmetics && Array.isArray(o.cosmetics.owned)) {
    const ids = new Set(COSMETICS.map((c) => c.id));
    p.cosmetics.owned = [...new Set([...p.cosmetics.owned, ...o.cosmetics.owned.filter((x) => ids.has(x))])];
    const fallback = o.cosmetics;
    equipEmoteSlots(p, fallback.emoteSlots);
    for (const kind of ['towerSkin', 'cardBack', 'badge'] as const) {
      const c = COSMETICS.find((x) => x.id === fallback[kind] && x.kind === kind);
      if (c) equipCosmetic(p, c.id);
    }
    for (const { id } of ARENAS) {
      const skin = fallback.arenaSkins?.[id];
      if (COSMETICS.some((c) => c.id === skin && c.kind === 'towerSkin')) equipCosmetic(p, skin, id);
    }
  }
  if (o.quests && typeof o.quests.day === 'number' && Array.isArray(o.quests.list)) p.quests = { day: o.quests.day, list: o.quests.list.filter((q) => q && typeof q.id === 'string').map((q) => ({ id: q.id, base: num(q.base, 0, 1e9, 0), claimed: !!q.claimed })) };
  p.questJournal = sanitizeQuestJournal(o.questJournal);
  if (o.achievements && typeof o.achievements === 'object') for (const [k, v] of Object.entries(o.achievements)) if (v && (v as { claimed?: unknown }).claimed === true) p.achievements[k] = { claimed: true };
  if (o.stats && typeof o.stats === 'object') for (const [k, v] of Object.entries(o.stats)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) p.stats[k] = Math.floor(v);
  if (Array.isArray(o.codes)) p.codes = o.codes.filter((x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x));
  if (Array.isArray(o.pendingCards)) p.pendingCards = o.pendingCards.filter((x) => x && typeof x.card === 'string' && /^[a-zA-Z0-9]{1,40}$/.test(x.card)).map((x) => ({ card: x.card, count: num(x.count, 0, 1e6, 0) })).slice(0, 50);
  if (Array.isArray(o.codeFails)) p.codeFails = o.codeFails.filter((x) => typeof x === 'number' && Number.isFinite(x)).slice(-10);
  if (o.login && typeof o.login.day === 'number' && typeof o.login.streak === 'number') p.login = { day: Math.floor(o.login.day), streak: Math.max(1, Math.min(7, Math.floor(o.login.streak))) };
  if (o.shop && typeof o.shop.day === 'number' && Array.isArray(o.shop.bought)) p.shop = { day: Math.floor(o.shop.day), bought: o.shop.bought.filter((x) => typeof x === 'string').slice(0, 50) };
  if (Array.isArray(o.emotes)) p.emotes = [...new Set(o.emotes.filter(isFreeEmote))].slice(0, 4);
  if (o.account && typeof o.account === 'object') {
    const a = o.account as unknown as Record<string, unknown>;
    if (typeof a.id === 'string' && /^[0-9a-f]{32}$/.test(a.id) && typeof a.key === 'string' && /^[0-9a-f]{64}$/.test(a.key)) {
      p.account = { id: a.id, key: a.key };
      if (typeof a.tag === 'string' && /^\d{4}$/.test(a.tag)) p.account.tag = a.tag;
      if (typeof a.nextRename === 'number' && Number.isFinite(a.nextRename)) p.account.nextRename = a.nextRename;
      if (a.asked === true) p.account.asked = true;
      if (typeof a.vtrophies === 'number' && Number.isFinite(a.vtrophies)) p.account.vtrophies = Math.max(0, Math.floor(a.vtrophies));
      if (typeof a.rank === 'number' && Number.isFinite(a.rank)) p.account.rank = Math.max(1, Math.floor(a.rank));
    }
  }
  if (Array.isArray(o.onboardingTips)) p.onboardingTips = ONBOARDING_TIPS.filter((tip) => o.onboardingTips!.includes(tip));
  if (o.tutorial === 'battle' || o.tutorial === 'chest' || o.tutorial === 'upgrade' || o.tutorial === 'done') p.tutorial = o.tutorial;
  return p;
}

export type LoadResult = { profile: Profile; status: 'new' | 'loaded' | 'migrated' | 'tampered' | 'corrupt' };

/** Load a stored profile (or migrate the old v1 settings, or start fresh). */
export function load(stored: string | null, v1: V1Save | null, seed: number): LoadResult {
  if (stored) {
    try {
      const w = JSON.parse(stored) as { v?: number; data?: string; sig?: string };
      if (typeof w.data !== 'string') throw new Error('bad');
      const tampered = w.sig !== checksum(w.data);
      let o = JSON.parse(w.data) as Record<string, unknown>;
      for (let v = typeof o.v === 'number' ? o.v : 2; v < PROFILE_VERSION; v++) if (MIGRATIONS[v]) o = MIGRATIONS[v](o);
      const profile = sanitize(o as Partial<Profile>, seed);
      return { profile, status: tampered ? 'tampered' : 'loaded' };
    } catch { /* fall through */ }
    return { profile: newProfile(seed), status: 'corrupt' };
  }
  if (v1 && (v1.trophies !== undefined || v1.deck !== undefined)) return { profile: migrateV1(v1, seed), status: 'migrated' };
  return { profile: newProfile(seed), status: 'new' };
}

// ---- save codes ----

const b64 = {
  enc: (s: string) => (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s: string) => {
    const t = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = t + '='.repeat((4 - (t.length % 4)) % 4);
    return typeof atob === 'function' ? decodeURIComponent(escape(atob(pad))) : Buffer.from(pad, 'base64').toString('utf8');
  },
};

/** A code to copy to another device: "CC2-<data>-<checksum>" */
export function exportCode(p: Profile): string {
  const data = b64.enc(JSON.stringify(p));
  return `CC${p.v}-${data}-${checksum(data)}`;
}

export function importCode(code: string, seed: number): { ok: true; profile: Profile } | { ok: false; reason: string } {
  const m = /^CC(\d+)-([A-Za-z0-9_-]+)-([0-9a-f]{8})$/.exec(code.trim().replace(/\s+/g, ''));
  if (!m) return { ok: false, reason: "That doesn't look like a Chaos Clash save code." };
  if (checksum(m[2]) !== m[3]) return { ok: false, reason: 'This code was changed or mistyped.' };
  try {
    let o = JSON.parse(b64.dec(m[2])) as Record<string, unknown>;
    for (let v = Number(m[1]); v < PROFILE_VERSION; v++) if (MIGRATIONS[v]) o = MIGRATIONS[v](o);
    return { ok: true, profile: sanitize(o as Partial<Profile>, seed) };
  } catch {
    return { ok: false, reason: 'This code could not be read.' };
  }
}
