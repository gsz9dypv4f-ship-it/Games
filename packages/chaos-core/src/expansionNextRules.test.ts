import { it, expect } from 'vitest';
import { CARD_IDS } from './balance';
import { dist2, towerSpots } from './arena';
import { NEXT_EXPANSION, bumperTargets, checkoutTargets, finaleWaves, sneakQuakeTarget, stampSlamMarks, predictStampAim } from './expansionNextRules';
const e=(id:number,x:number,y:number,overrides:Partial<Parameters<typeof bumperTargets>[2]>={})=>
  ({id,x,y,team:1 as const,kind:'unit' as const,flying:false,alive:true,radius:.4,...overrides});
it('defines twelve unique card identities across all ten arenas',()=>{
  expect(new Set(NEXT_EXPANSION.map(a=>a[0])).size).toBe(12);
  expect(new Set(NEXT_EXPANSION.map(a=>a[5])).size).toBe(10);
  expect(NEXT_EXPANSION.filter(a=>a[2]==='mythic')).toHaveLength(1);
  expect(NEXT_EXPANSION.every(a=>CARD_IDS.includes(a[0]))).toBe(true);
});
it('checkout moves only movable ground enemies on that bank, caps its group and is order-stable',()=>{
  const c=[e(4,6,23),e(2,6,23),e(1,5.8,22.7),e(12,5.8,24),e(14,5.1,24),e(8,6.2,22.2,{kind:'tower'}),e(9,6,23,{flying:true}),e(10,6,27.1)];
  const out=checkoutTargets(0,{x:5.8,y:23.7},c);
  expect(out).toEqual(checkoutTargets(0,{x:5.8,y:23.7},c.slice().reverse()));
  expect(out).toHaveLength(4);
  expect(out.every(e=>e.y<25 && ![8,9,10].includes(e.id))).toBe(true);
  expect(checkoutTargets(0,{x:5.8,y:26},c)).toEqual([]);
});
it('bumper yields only one deterministic collateral target and refuses an air or far primary',()=>{
  const origin={x:5.5,y:20}, primary=e(5,5.5,20), cards=[e(3,8,20.85),e(1,8,20.85),e(2,8,20.85,{flying:true})];
  expect(bumperTargets(0,origin,primary,cards)).toEqual({id:5,end:{x:8,y:20.85},hit:1});
  const near=e(12,6.2,20.24);
  expect(bumperTargets(0,origin,primary,[...cards,near])?.hit).toBe(12);
  expect(bumperTargets(0,origin,primary,[near,...cards.slice().reverse()])?.hit).toBe(12);
  expect(bumperTargets(0,origin,primary,[...cards,{...near,kind:'building'}])?.hit).toBe(1);
  expect(bumperTargets(0,origin,{...primary,flying:true},cards)).toBeNull();
  expect(bumperTargets(0,origin,e(49,9.3,20),cards)).toBeNull();
  expect(bumperTargets(1,{x:5.5,y:32},e(5,5.5,32,{team:0}),[])?.end.y).toBe(31.15);
});
it('Sneakquake chooses the near rear of the same lane and bank, never its first front blocker',()=>{
  expect(sneakQuakeTarget(0,{x:5.8,y:17},[e(10,5.8,19),e(4,5.8,20.35),e(1,5.8,20.35),e(2,5.8,20.35,{kind:'building'}),e(7,23.2,21)])?.id).toBe(1);
  expect(sneakQuakeTarget(0,{x:5.8,y:24},[e(3,5.8,27.1)])).toBeNull();
});
it('marks and crescendo keep fixed tick ordering and opposing team symmetric positions',()=>{
  expect(stampSlamMarks(0,{x:9,y:23},10).map(v=>v.tick)).toEqual([20,28,36]);
  expect(stampSlamMarks(0,{x:9,y:23},10).map(v=>v.y)).toEqual(stampSlamMarks(1,{x:9,y:29},10).map(v=>Number((52-v.y).toFixed(2))));
  expect(finaleWaves(5).map(v=>v.tick)).toEqual([19,32,49]);
  expect(finaleWaves(5).map(v=>v.interruptTicks)).toEqual([0,5,0]);
});

it('will not land inside a tower or flatten all impacts onto an edge position',()=>{
  const spots=checkoutTargets(0,{x:5.8,y:7.5},[e(3,5.8,7.5)]);
  expect(spots).toHaveLength(1);
  expect(towerSpots(0).every(a=>dist2(a.x,a.y,spots[0]!.x,spots[0]!.y)>=(1.45+.4)**2)).toBe(true);
  expect(new Set(stampSlamMarks(0,{x:5.8,y:52},0).map(v=>v.y)).size).toBe(3);
});

it('stages named, distinct four-tier plans and counterplay for all twelve cards',async()=>{
  const { nextExpansionUpgrades }=await import('./expansionNextChaos');
  const all=NEXT_EXPANSION.flatMap(([id])=> {
    const choices=nextExpansionUpgrades(id);
    expect(choices.map(u=>u.tier)).toEqual(['rare','epic','legendary','unstoppable']);
    for (const option of choices) expect(option.rules.length, option.id).toBeGreaterThan(25);
    return choices;
  });
  expect(new Set(all.map(u=>u.id)).size).toBe(48);
  expect(new Set(all.map(u=>u.name)).size).toBe(48);
});

it('aims a three-beat stamp at a real moving group, with the same mirrored plan',()=>{
  const targets=[
    {id:11,x:5.8,y:23.1,vx:0,vy:.10,radius:.38,value:3,hp:240},
    {id:12,x:6.0,y:23.3,vx:0,vy:.11,radius:.36,value:2.3,hp:225},
  ];
  const blue=predictStampAim(0,targets,1.15,180),red=predictStampAim(1,targets.map(t=>({...t,y:52-t.y,vy:-t.vy})),1.15,180);
  expect(blue!.value).toBeGreaterThanOrEqual(4.3);
  expect(red!.value).toEqual(blue!.value);
  expect(red!.x).toEqual(blue!.x);
  expect(red!.y+blue!.y).toBeCloseTo(52);
  expect(stampSlamMarks(0,blue!,0).some(m=>Math.abs(m.y-(targets[0].y+targets[0].vy*m.tick))<1.15)).toBe(true);
  expect(predictStampAim(0,[{...targets[0],hp:3000}],1.15,180)!.value).toBeLessThan(2.8);
  expect(predictStampAim(0,[],1.15,180)).toBeNull();
});
