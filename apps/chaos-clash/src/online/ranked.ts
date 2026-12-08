// Verified trophies for the global leaderboard. Before a bot battle the server picks the seed
// (and how strong the bot is); afterwards the game uploads the player's own moves and the server
// re-runs the match. Trophies on your own screen still change as always; only verified ones
// count on the leaderboard. Results that couldn't be sent (offline) wait and are sent later.
import { BOT_MATCH_VERSION, isEvolutionId, type EvolutionId, type BotMatchRecord, type MasteryStarLoadout, type Profile } from '@games/chaos-core';
import { api, isError } from './account';

export interface ServerMatch { match: string; seed: number; botTrophies: number; evolution?: EvolutionId; masteryStars?: MasteryStarLoadout }
export interface Verdict { verified: boolean; change: number; vtrophies: number; rank?: number | null; reason?: string }
export interface TopEntry { rank: number; id: string; name: string; tag: string; trophies: number; level: number }
export interface TopList { top: TopEntry[]; me: { rank: number | null; trophies: number } | null; total: number }

const QUEUE_KEY = 'chaos-clash.unsent-results';

/** ask the server for this battle's seed; null (play unverified) if it doesn't answer quickly */
export async function startRanked(p: Profile, timeoutMs = 2500): Promise<ServerMatch | null> {
  if (!p.account) return null;
  const r = await Promise.race([
    api<ServerMatch>(p, 'match', { trophies: p.trophies, deck:p.deck.slice() }),
    new Promise<null>((res) => setTimeout(() => res(null), timeoutMs)),
  ]);
  return r && !isError(r) ? r : null;
}

export function makeRecord(m: ServerMatch, deck: BotMatchRecord['deck'], levels: BotMatchRecord['levels'], towerLevel: number, sim: { log: BotMatchRecord['commands']; result: { winner: BotMatchRecord['result']['winner']; stars: [number, number]; tick: number } | null }): BotMatchRecord | null {
  if (!sim.result) return null;
  const evolution = isEvolutionId(m.evolution) && deck.includes(m.evolution) ? m.evolution : undefined;
  return {
    ...(evolution ? {evolution} : {}),
    v: BOT_MATCH_VERSION, seed: m.seed, botTrophies: m.botTrophies, deck: deck.slice(), levels: { ...levels }, towerLevel,
    commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })),
    result: { winner: sim.result.winner, stars: [sim.result.stars[0], sim.result.stars[1]], tick: sim.result.tick },
  };
}

function queue(): Array<{ match: string; record: BotMatchRecord }> {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]'); } catch { return []; }
}
function setQueue(q: Array<{ match: string; record: BotMatchRecord }>) {
  try { if (q.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-5))); else localStorage.removeItem(QUEUE_KEY); } catch { /* private mode */ }
}

function adopt(p: Profile, v: Verdict) {
  if (!p.account) return;
  p.account.vtrophies = v.vtrophies;
  if (v.rank !== undefined) p.account.rank = v.rank;
}

/** send the result; kept for later if the server can't be reached */
export async function reportRanked(p: Profile, m: ServerMatch, record: BotMatchRecord): Promise<Verdict | null> {
  const r = await api<Verdict>(p, 'result', { match: m.match, record });
  if (isError(r)) {
    if (r.error === 'offline') setQueue([...queue(), { match: m.match, record }]);
    return null;
  }
  adopt(p, r);
  return r;
}

/** results that were saved while offline */
export async function flushRanked(p: Profile) {
  const q = queue();
  if (!q.length) return;
  const left: typeof q = [];
  for (const item of q) {
    const r = await api<Verdict>(p, 'result', item);
    if (isError(r)) { if (r.error === 'offline') left.push(item); } else adopt(p, r);
  }
  setQueue(left);
}

export async function fetchTop(p: Profile): Promise<TopList | null> {
  const r = await api<TopList>(p, 'top');
  if (isError(r)) return null;
  if (p.account && r.me) { p.account.vtrophies = r.me.trophies; p.account.rank = r.me.rank; }
  return r;
}

/** left the battle early: a loss on the leaderboard too */
export function forfeitRanked(p: Profile, m: ServerMatch) {
  void api<Verdict>(p, 'result', { match: m.match, forfeit: true }).then((r) => { if (!isError(r)) adopt(p, r); });
}
