import { describe, expect, it } from 'vitest';
import { addVerifiedSeasonCrowns, eligibleSeasonClaim, emptySeason, SEASON_LENGTH, SEASON_START, seasonAt, seasonTrack } from './seasonTrack';

describe('four-week Season Pass', () => {
  it('switches exactly once at the UTC boundary and rotates arena themes', () => {
    expect(seasonAt(SEASON_START-1)).toBeNull();
    expect(seasonAt(SEASON_START)).toMatchObject({ id:0, theme:'neon-afterdark' });
    expect(seasonAt(SEASON_START+SEASON_LENGTH-1)?.id).toBe(0);
    expect(seasonAt(SEASON_START+SEASON_LENGTH)).toMatchObject({ id:1, theme:'junkyard-jamboree' });
    expect(seasonAt(SEASON_START+SEASON_LENGTH*4)?.theme).toBe('neon-afterdark');
  });
  it('limits one confirmed battle to three crowns and applies them only to that battle season', () => {
    expect(addVerifiedSeasonCrowns(emptySeason(1),0,3)).toEqual(emptySeason(1));
    expect(addVerifiedSeasonCrowns(emptySeason(1),1,4)).toEqual(emptySeason(1));
    expect(addVerifiedSeasonCrowns(emptySeason(1),1,2.5)).toEqual(emptySeason(1));
    expect(addVerifiedSeasonCrowns(emptySeason(1),1,3).crowns).toBe(3);
    expect(addVerifiedSeasonCrowns({...emptySeason(1),crowns:89},1,3).crowns).toBe(90);
  });
  it('offers all earned previous-season items with their original theme, and no duplicates', () => {
    const window = seasonAt(SEASON_START+SEASON_LENGTH)!;
    const prev = {...emptySeason(0),crowns:80};
    const unlock = eligibleSeasonClaim(prev,window,77);
    expect(unlock?.reward).toEqual({kind:'tower-skin',theme:'neon-afterdark',edition:0});
    expect(eligibleSeasonClaim(unlock!.progress,window,77)).toBeNull();
    expect(eligibleSeasonClaim(prev,window,90)).toBeNull();
    expect(eligibleSeasonClaim(prev,seasonAt(window.endsAt)!,35)).toBeNull();
  });
  it('the free track has a rising curve and an exclusive emote plus tower skin', () => {
    const track=seasonTrack('lab-breakout',3);
    expect(track.map(tier=>tier.crowns)).toEqual([...new Set(track.map(tier=>tier.crowns))].sort((a,b)=>a-b));
    expect(track.map(tier=>tier.reward.kind)).toEqual(expect.arrayContaining(['gold','gems','chest','cards','emote','tower-skin']));
    expect(track.at(-1)?.reward).toEqual({kind:'chest',chest:'chaos'});
  });
});
