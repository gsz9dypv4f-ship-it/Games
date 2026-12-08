import { EVENT_EPOCH, EVENT_IDS } from '@games/chaos-core';

/** Tournament state: UTC dates and receipts are assigned by the server. */
export type Mode = 'regular' | 'weekly';
export type Result = 'win' | 'loss' | 'draw';
export type Entry = { player: string; period: number; mode: Mode; wins: number; losses: number; claimed: number[] };
export type VerifiedResult = { player: string; entryPeriod: number; mode: Mode; room: string; receiptId: string; result: Result };
export const WINS = 12, LOSSES = 3;
export const DAY = 86_400_000, WEEK = 7 * DAY;
export const TOURNAMENT_EVENT_IDS = EVENT_IDS.filter(id => id !== 'draftChaos');
export const MONDAY = Date.UTC(2026, 0, 5);
export const bracket = [
  { wins: 3, prize: 'silver' }, { wins: 6, prize: 'gold' },
  { wins: 9, prize: 'legendary' }, { wins: 12, prize: 'chaos' },
] as const;
export const periodAt = (now: number) => Math.floor((now - MONDAY) / WEEK);
export const available = (entry: Entry) => entry.wins < WINS && entry.losses < LOSSES;
export function openEntry(player: string, mode: Mode, now: number): Entry {
  return {player, mode, period:periodAt(now), wins:0, losses:0, claimed:[]};
}

/** Call only inside the same transaction that consumes the authoritative receipt. */
export function advance(entry: Entry, receipt: VerifiedResult, seen: ReadonlySet<string>): Entry | null {
  if (!available(entry) || seen.has(receipt.receiptId) ||
      entry.player !== receipt.player || entry.period !== receipt.entryPeriod || entry.mode !== receipt.mode)
    return null;
  return { ...entry, wins:entry.wins + Number(receipt.result === 'win'), losses:entry.losses + Number(receipt.result === 'loss') };
}

/** This only approves the tier. Server storage must commit the grant alongside marking it claimed. */
export function claim(entry: Entry, tier: number) {
  const unlocked = bracket.find(b=>b.wins===tier);
  if (!unlocked || entry.wins < unlocked.wins || entry.claimed.includes(tier)) return null;
  return { entry:{...entry, claimed:[...entry.claimed,tier]}, grant:unlocked.prize };
}

/** Pick one existing Chaos mode for the whole UTC week, never rerolling on local day changes. */
export function weeklyRule<T>(modes: readonly T[], now: number) {
  if (modes.length === 0) return null;
  const slot = periodAt(now);
  const index = ((slot % modes.length) + modes.length) % modes.length;
  return { rule:modes[index], version:1 as const, startsAt:MONDAY+slot*WEEK, endsAt:MONDAY+(slot+1)*WEEK };
}

/** Select a representative daily rotation within this week to keep existing replay headers valid. */
export function pinnedRotation(now: number) {
  const window=weeklyRule(TOURNAMENT_EVENT_IDS,now);
  if (!window) return null;
  const first=Math.floor((window.startsAt-EVENT_EPOCH)/DAY);
  if(first<0) return null;
  const size = EVENT_IDS.length;
  const offset = (EVENT_IDS.indexOf(window.rule) - first % size + size) % size;
  const rotation = first + offset;
  return {id: window.rule, rotation, v: 1 as const, expiresAt: window.endsAt};
}
