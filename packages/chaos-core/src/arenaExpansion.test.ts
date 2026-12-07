import { expect, it } from 'vitest';
import { ARENAS, FRONTIER_TOWER_SKINS, arenaIndex, claimRoad, newProfile, trophyChange, TROPHY_ROAD } from './economy';
const oldFloors = [0,400,1000,2000,3500];
const frontierFloors = [5300,7400,9800,12500,15500];
it('keeps the original five and binds each expansion arena to the exact next floor',()=>{
  expect(ARENAS.map(x=>x.trophies)).toEqual([...oldFloors,...frontierFloors]);
  for (const [i,t] of frontierFloors.entries()) {
    expect(arenaIndex(t-1)).toBe(i+4);
    expect(arenaIndex(t)).toBe(i+5);
    expect(trophyChange(t+1,'loss')).toBe(-1);
    expect(trophyChange(t,'loss')).toBe(0);
  }
});
it('requires the server-verified floor and grants each frontier milestone at most once',()=>{
  const p=newProfile(310,'Trail');
  p.bestTrophies=20000;
  let passed=0;
  for (const [i,m] of TROPHY_ROAD.entries()) {
    if (!m.verified || m.reward.type!=='arena') continue;
    expect(claimRoad(p,i,42,m.trophies-1)).toBeNull();
    expect(claimRoad(p,i,42,m.trophies)).toEqual(m.reward);
    expect(claimRoad(p,i,42,m.trophies+1)).toBeNull();
    passed++;
  }
  expect(passed).toBe(5);
});

it('awards two faction-safe tower trims per frontier only at verified thresholds', () => {
  const p = newProfile(311, 'Outline');
  p.bestTrophies = 20000;
  const ids = ARENAS.slice(5).map(a => a.id);
  for (const id of ids) {
    const variants = FRONTIER_TOWER_SKINS.filter(trim => trim.arena === id);
    expect(variants).toHaveLength(2);
    for (const trim of variants) {
      const index = TROPHY_ROAD.findIndex(m => m.reward.type === 'cosmetic' && m.reward.id === trim.id);
      expect(index).toBeGreaterThan(25);
      expect(claimRoad(p,index,42,trim.verifiedTrophies!-1)).toBeNull();
      expect(claimRoad(p,index,42,trim.verifiedTrophies!)).toEqual(TROPHY_ROAD[index]!.reward);
      expect(claimRoad(p,index,42,trim.verifiedTrophies!)).toBeNull();
    }
  }
});
