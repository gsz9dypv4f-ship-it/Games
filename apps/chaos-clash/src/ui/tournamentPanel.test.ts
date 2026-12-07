import { describe, expect, it } from 'vitest';
import { tournamentAction, type TournamentEntry } from './tournamentPanel';

const run = (wins: number, losses: number, claimed: number[] = []): TournamentEntry =>
  ({ wins, losses, claimed, mode: 'regular', period: 1 });

describe('Tournament progress board', () => {
  it('leads with free entry or the next round, not secondary actions', () => {
    expect(tournamentAction(null)).toMatchObject({action:'enter'});
    expect(tournamentAction(run(2,1))).toMatchObject({action:'start'});
  });
  it('prioritises an unclaimed earned prize before the next round', () => {
    expect(tournamentAction(run(6,1))).toMatchObject({action:'claim',tier:3});
    expect(tournamentAction(run(9,2,[3,6]))).toMatchObject({action:'claim',tier:9});
  });
  it('keeps the final chest claimable and closes completed or exhausted runs', () => {
    expect(tournamentAction(run(12,0,[3,6,9]))).toMatchObject({action:'claim',tier:12});
    expect(tournamentAction(run(12,0,[3,6,9,12]))).toMatchObject({action:'done'});
    expect(tournamentAction(run(2,3))).toMatchObject({action:'done'});
  });
});
