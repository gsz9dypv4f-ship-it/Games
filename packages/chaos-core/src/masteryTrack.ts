import { CARDS, type CardId } from './balance';
import type { Seat, SimEvent } from './simTypes';

export const MASTERY_PLAYS = [20, 75, 200] as const;
export const MASTERY_WINS = [3, 12, 35] as const;
export const MASTERY_COINS = [100, 300, 750] as const;
export const MASTERY_MATCH_PLAY_CAP = 16;
export type MasteryRank = 1 | 2 | 3;
/** Cosmetic seat data only; never part of Simulation or its replay records. */
export type MasteryStarLoadout = Partial<Record<CardId, MasteryRank>>;
export function masteryStar(value: unknown): MasteryRank | undefined {
  return value === 1 || value === 2 || value === 3 ? value : undefined;
}
export type MasteryTally = { plays: number; wins: number; claimed: number; star: number };
export type MasteryBattleCounts = Partial<Record<CardId, number>>;
export const EMPTY_MASTERY: Readonly<MasteryTally> = Object.freeze({ plays: 0, wins: 0, claimed: 0, star: 0 });

export function isMasteryCard(value: unknown): value is CardId {
  return typeof value === 'string' && Object.hasOwn(CARDS, value) && !CARDS[value as CardId].dev;
}

/** Consume only accepted 'played' events emitted by the authoritative simulation; token spawns and
 * refused actions are not card plays. Collect each tick's events only once. */
export function collectMasteryPlays(events: readonly SimEvent[], seat: Seat, counts: MasteryBattleCounts = {}): MasteryBattleCounts {
  for (const event of events) {
    if (event.type !== 'played' || event.seat !== seat || !isMasteryCard(event.card)) continue;
    counts[event.card] = Math.min((counts[event.card] ?? 0) + 1, MASTERY_MATCH_PLAY_CAP);
  }
  return counts;
}

export function masteryRank(tally: Pick<MasteryTally, 'plays' | 'wins'>): number {
  return MASTERY_PLAYS.reduce((rank, plays, i) =>
    tally.plays >= plays && tally.wins >= MASTERY_WINS[i]! ? i + 1 : rank, 0);
}
