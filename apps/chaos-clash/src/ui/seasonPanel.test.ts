import { emptySeason, seasonAt, SEASON_LENGTH, SEASON_START } from '@games/chaos-core';
import { describe, expect, it } from 'vitest';
import { seasonPanelState, type SeasonView } from './seasonPanel';

const current: SeasonView = {
  window: seasonAt(SEASON_START+SEASON_LENGTH)!,
  current: {...emptySeason(1),crowns:8,claimed:[2]},
  previous: {...emptySeason(0),crowns:77,claimed:[2,5,9,14,20,27,35,44,54,65]},
};

describe('Arena World Season Pass panel state', () => {
  it('presents one earned claim before sending the player back to Battle', () => {
    expect(seasonPanelState(current,'track')?.next?.crowns).toBe(5);
    expect(seasonPanelState({...current,current:{...current.current,claimed:[2,5]}},'track')?.next).toBeUndefined();
  });
  it('keeps the reward art and eligibility attached to the earned season', () => {
    expect(seasonPanelState(current,'catch-up')?.next?.reward).toEqual({kind:'tower-skin',theme:'neon-afterdark',edition:0});
    expect(seasonPanelState({...current,previous:null},'catch-up')).toBeNull();
    expect(seasonPanelState({...current,previous:emptySeason(2)},'catch-up')).toBeNull();
  });
});
