/** Map already-verified server results to season crown receipts, without accepting HTTP body evidence. */
import type { BotVerdict } from '@games/chaos-core';
import type { RankedCrownReceipt } from './seasonLedger';

type SignedBotTicket = { id: string; player: string; created: number };
type ConfirmedRankedRoom = {
  roomResultKey: string;
  /** Server-started time of this match, not the lobby creation time or browser clock. */
  startedAt: number;
  players: [string, string];
  /** Crown counts from Room simulation, only for a normal played-to-completion result. */
  completedCrownScore?: [number, number];
};

function crownCount(count: number) { return Number.isInteger(count) && count >= 0 && count <= 3; }

export function verifiedBotCrowns(ticket: SignedBotTicket, verdict: BotVerdict): RankedCrownReceipt | null {
  if (!verdict.ok || !crownCount(verdict.stars[0])) return null;
  return { owner:ticket.player, battle:ticket.id, startedAt:ticket.created, crowns:verdict.stars[0], source:'ranked-bot' };
}

/** Invoke only from the ranked Room's private verified result hook, excluding tournaments,
 * Chaos Events, 2v2, voids, and forfeits. A missing completed score never earns crowns. */
export function verifiedRoomCrowns(result: ConfirmedRankedRoom): RankedCrownReceipt[] {
  const score=result.completedCrownScore;
  if (!result.roomResultKey || !score?.every(crownCount) || result.players[0]===result.players[1]) return [];
  return result.players.map((owner,seat)=>({
    owner,battle:result.roomResultKey,startedAt:result.startedAt,crowns:score[seat],source:'ranked-room',
  }));
}

/** Unset until explicitly configured for a release. The server owns this date. */
export function configuredSeasonStart(value?: string): number | undefined {
  if (!value || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return;
  const utc=Date.parse(value+'T00:00:00.000Z');
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0,10)!==value) return;
  return utc;
}
