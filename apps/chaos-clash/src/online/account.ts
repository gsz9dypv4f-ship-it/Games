// The player's online identity (no login): a random id + secret key made on this device and
// kept in the save (so the save code carries it), a name#tag confirmed by the relay's player
// directory, and the public profile others see.
import { CARDS, type CardId, type PlayerAccount, type Profile } from '@games/chaos-core';
import { relayUrl } from './connection';
import { PROTOCOL_VERSION } from '@games/chaos-online';

export interface PublicProfile { id: string; name: string; tag: string; trophies: number; best: number; level: number; fav: string | null; wins: number; badge?: string }
interface AccountReply { id: string; name: string | null; tag: string | null; renamedAt: number | null; nextRename: number | null }
export type ApiError = { error: string; message: string };

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** the relay's WebSocket address (null when online play isn't switched on) */
export const relayBase = () => relayUrl();

/** the relay's https address (null when online play isn't switched on) */
export function apiBase(): string | null {
  const ws = relayUrl();
  return ws ? ws.replace(/^ws/, 'http') : null;
}

/** make the device's id + key the first time (saved with the profile) */
export function ensureAccount(p: Profile): PlayerAccount {
  p.account ??= { id: hex(16), key: hex(32) };
  return p.account;
}

export const hasName = (p: Profile) => !!p.account?.tag;
export const fullNameOf = (p: Profile) => (p.account?.tag ? `${p.name}#${p.account.tag}` : p.name);

/** call the player directory; resolves to the reply or an {error, message} */
export async function api<T>(p: Profile, action: string, body: Record<string, unknown> = {}): Promise<T | ApiError> {
  const base = apiBase();
  if (!base) return { error: 'offline', message: 'Online play is not switched on yet.' };
  const a = ensureAccount(p);
  try {
    // text/plain keeps it a "simple" request: no CORS preflight round trip
    const r = await fetch(`${base}/api/${action}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ id: a.id, key: a.key, cv: PROTOCOL_VERSION, ...body }) });
    const j = (await r.json()) as T | ApiError;
    if (!r.ok && !(j as ApiError).error) return { error: 'server', message: 'The server had a problem. Try again.' };
    return j;
  } catch {
    return { error: 'offline', message: "Can't reach the server. Check your connection." };
  }
}

export const isError = (x: unknown): x is ApiError => !!x && typeof x === 'object' && typeof (x as ApiError).error === 'string';

/** the card the player has deployed most */
export function favouriteCard(p: Profile): CardId | null {
  let best: CardId | null = null, n = 0;
  for (const [k, v] of Object.entries(p.stats)) {
    if (!k.startsWith('deploy:')) continue;
    const c = k.slice(7);
    if (c in CARDS && v > n) { n = v; best = c as CardId; }
  }
  return best;
}

export function myStats(p: Profile) {
  return { trophies: p.trophies, best: p.bestTrophies, level: p.level, fav: favouriteCard(p), wins: p.stats.wins ?? 0 };
}

function adopt(p: Profile, r: AccountReply) {
  const a = ensureAccount(p);
  if (r.name && r.tag) { p.name = r.name; a.tag = r.tag; } else delete a.tag;
  a.nextRename = r.nextRename;
}

/** send my public stats and pick up my name#tag (e.g. after loading a save code on a new device) */
export async function syncMe(p: Profile): Promise<boolean> {
  const r = await api<AccountReply>(p, 'me', { stats: myStats(p) });
  if (isError(r)) return false;
  adopt(p, r);
  return true;
}

/** pick or change the name; the server adds the #tag */
export async function setName(p: Profile, name: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const r = await api<AccountReply | (ApiError & { account?: AccountReply })>(p, 'name', { name });
  if (isError(r)) {
    const acc = (r as ApiError & { account?: AccountReply }).account;
    if (acc) adopt(p, acc);
    return { ok: false, message: r.message };
  }
  adopt(p, r);
  return { ok: true };
}

export async function lookup(p: Profile, who: string): Promise<PublicProfile | ApiError> {
  return api<PublicProfile>(p, 'profile', { who });
}
