import { expect,it } from 'vitest';
import { masteryPipGeometry, masteryUnitRank } from './masteryPips';

it('uses only the active unit’s verified owner and never repeats stars for copies',()=>{
  const brawler={card:'streetBrawler',owner:0,variant:'normal',kind:'unit'} as const;
  const loadout=[{},{streetBrawler:3}] as const;
  expect(masteryUnitRank(brawler,loadout)).toBeUndefined();
  expect(masteryUnitRank({...brawler,owner:1},loadout)).toBe(3);
  expect(masteryUnitRank({...brawler,owner:1,clone:true},loadout)).toBeUndefined();
  expect(masteryUnitRank({...brawler,owner:1,kind:'tower'},loadout)).toBeUndefined();
});

it('fits one outlined two-tone star into a 30-triangle flat mesh',()=>{
  const g=masteryPipGeometry();
  expect(g.getIndex()?.count).toBe(90);
  expect(g.attributes.position.count).toBe(21);
  const [gold,edge]=[g.attributes.color.getX(0),g.attributes.color.getX(11)];
  expect(gold/edge).toBeGreaterThan(3);
  g.dispose();
});
