import type { TournamentRoomConfig } from '@games/chaos-online';

/** Should joining this room re-check that the player owns the room's deck?
 *  Not in a Chaos-rule week: the ticket's decks and levels are fixed by the server (Mirror Match even
 *  deals both sides the same random event deck at EVENT_LEVEL), and the player's own deck was already
 *  checked when the round was started. Ordinary rooms and ordinary tournament rounds still check. */
export function checksDeckOwnership(tournament: Pick<TournamentRoomConfig, 'options'> | undefined): boolean {
  return !tournament?.options.event;
}
