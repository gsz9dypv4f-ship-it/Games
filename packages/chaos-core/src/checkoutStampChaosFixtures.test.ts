import { expect,it } from 'vitest';
import { CARDS,MOD_BY_ID,type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { checkout,stamp } from './expansionNextFixtures.testlib';
import { activateCheckoutStampFixture } from './checkoutStampChaosFixtures.testlib';
import { checkoutBystander,checkoutTargets,checkoutWindow } from './expansionNextRules';
import { Bot } from './bot';
import { ReplayRecorder,decodeReplay,encodeReplay,playReplay } from './replay';
import { Simulation } from './sim';

const deck=(id:CardId)=>[id,...STARTER_DECK.slice(0,7)];
const seedWith=(card:CardId)=>Array.from({length:32},(_,i)=>i+1)
  .find(seed=>new Simulation({seed,decks:[deck(card),STARTER_DECK]}).players[0].hand.includes(card))!;
const scenario=(card:CardId)=>{
  const s=new Simulation({seed:seedWith(card),decks:[deck(card),STARTER_DECK]});
  for(const e of s.entities)e.disabled=999;
  return s;
};
const fixed=(s:Simulation,card:CardId,x:number,y:number)=>{
  const a=s.debugSpawn(1,card,x,y)[0]!;
  a.speed=0;a.disabled=999;
  return a;
};

it('registers eight fixture-only modifiers with the authored tier and unique art id',()=>{
  for(const [key,card] of [['checkoutChaos',checkout],['stampSlam',stamp]] as const){
    const ids=activateCheckoutStampFixture(key);
    expect(CARDS[card].dev).toBe(true);
    expect(new Set(ids).size).toBe(4);
    expect(ids.map(id=>MOD_BY_ID[id]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
  }
});
it('clamps Checkout warning and keeps expanded Conveyor on its lane and bank',()=>{
  expect([checkoutWindow(17),checkoutWindow(17,4),checkoutWindow(15,900)]).toEqual([17,13,12]);
  const u=(id:number,x:number,y:number,{flying=false,radius=.25,team=1,kind='unit'}:{flying?:boolean;radius?:number;team?:0|1;kind?:'unit'|'building'|'tower'}={})=>
    ({id,x,y,team,alive:true,flying,radius,kind});
  const aim={x:5.8,y:23.4};
  const options=[u(1,8.2,24),u(2,6.8,28),u(3,5.8,24,{flying:true}),u(4,6,24,{radius:.9}),u(5,23,24),u(6,5.8,25.3),u(7,6,23,{team:0}),u(8,6,22,{kind:'building'})];
  expect(checkoutTargets(0,aim,options)).toHaveLength(0);
  expect(checkoutTargets(0,aim,options,{laneAdd:.55}).map(m=>m.id)).toEqual([1]);
  const moved=[{id:1,x:5.8,y:24.65}];
  const bystanders=[u(1,5.8,24.3),u(4,5.75,24.65,{flying:true}),u(5,6.1,24.65),u(3,5.5,24.65),u(6,5.8,27.1)];
  expect(checkoutBystander(0,moved,bystanders)).toBe(3);
  expect(checkoutBystander(0,moved,bystanders.slice().reverse())).toBe(3);
});
it('Checkout moves six and hits just one non-carried ground bystander once',()=>{
  const s=scenario(checkout);
  for(const id of activateCheckoutStampFixture('checkoutChaos'))s.grantMod(0,id);
  const lane=[20,20.6,21.2,21.8,22.4].map(y=>fixed(s,'streetBrawler',5.8,y));
  lane.push(fixed(s,'streetBrawler',8.2,21));
  const dest=fixed(s,'streetBrawler',5.08,23.7);
  const fly=fixed(s,'laserDrone',5.15,23.7);
  const heavy=fixed(s,'mechTitan',7.15,23.6);
  for(const a of [...lane,dest])a.radius=.22;
  for(const a of [dest,fly,heavy])a.hp=a.maxHp=2000;
  const x=5.8,y=21;
  expect(s.canPlay(0,checkout,x,y).ok).toBe(true);
  s.queue({tick:0,team:0,type:'play',card:checkout,x,y});
  let marked=-1,actual=-1; const moved:number[]=[];
  for(let i=0;i<30;i++) {
    s.step();
    for(const e of s.events){
      if(e.type==='next-spell-mark'&&e.card===checkout){marked=e.impactTick;expect(e.laneHalfWidth).toBe(2.55);}
      if(e.type==='spell'&&e.card===checkout&&e.phase==='impact')actual=i;
      if(e.type==='teleport')moved.push(e.id);
    }
  }
  expect([marked,actual]).toEqual([13,13]);
  expect(moved.toSorted()).toEqual(lane.map(a=>a.id).toSorted());
  expect([dest.hp,fly.hp,heavy.hp]).toEqual([1920,2000,2000]);
});
it('Stamp shows all changed hit ticks, expands final rim, preserves air and tower distinctions',()=>{
  const ids=activateCheckoutStampFixture('stampSlam');
  const s=scenario(stamp);
  for(const id of ids)s.grantMod(0,id);
  const tower=s.towers(1).find(t=>t.x===5.8)!;const initial=tower.hp;
  const x=tower.x+tower.radius+1.11,y=tower.y-2.4;
  const inside=fixed(s,'streetBrawler',x,y+2.4),fly=fixed(s,'laserDrone',x,y+2.4);
  const outer=fixed(s,'streetBrawler',x+1.45,y+2.4);
  for(const a of [inside,fly,outer]){a.hp=a.maxHp=2000;a.radius=.23;}
  expect(s.canPlay(0,stamp,x,y).ok).toBe(true);
  s.queue({tick:0,team:0,type:'play',card:stamp,x,y});
  const marks:Array<[number,number,number]>=[],impacts:number[]=[];
  for(let i=0;i<42;i++){
    s.step();
    for(const e of s.events){
      if(e.type==='next-spell-mark'&&e.card===stamp)marks.push([e.beat,e.impactTick,Math.round(e.radius*100)]);
      if(e.type==='spell'&&e.card===stamp&&e.phase==='impact')impacts.push(i);
    }
  }
  expect(marks).toEqual([[0,10,120],[1,16,120],[2,24,157],[3,32,90]]);
  expect(impacts).toEqual([10,16,24,32]);
  expect([inside.hp,fly.hp,outer.hp]).toEqual([1799,1930,1825]);
  expect(tower.hp).toBe(initial);
});
it('Stamp preserves the original one-third tower hit and does not extend an upgrade rim across the lane',()=>{
  const ids=activateCheckoutStampFixture('stampSlam');
  const s=scenario(stamp);
  for(const id of ids)s.grantMod(0,id);
  const tower=s.towers(1).find(t=>t.x===14.5)!;
  const x=13.95,y=tower.y-2.4;
  const other=fixed(s,'streetBrawler',x+1.48,y+2.4);other.radius=.21;
  const before=other.hp,towerHP=tower.hp;
  s.queue({tick:0,team:0,type:'play',card:stamp,x,y});
  for(let i=0;i<41;i++)s.step();
  // Both 140 and 175 land; each keeps round(damage / 3).
  expect(towerHP-tower.hp).toBe(47+58);
  expect(other.hp).toBe(before);
});
for(const [key,card] of [['checkoutChaos',checkout],['stampSlam',stamp]] as const)it(key+' records an earned choice, then plays the upgraded spell and verifies the replay',()=>{
  const ids=activateCheckoutStampFixture(key);
  const rec=new ReplayRecorder({seed:183,decks:[deck(card),STARTER_DECK]});
  const bots=[new Bot(0,'average',189),new Bot(1,'average',190)];
  let accepted=false,impact=false;
  let firstMark:{x:number;y:number;impactTick:number}|undefined;
  for(let i=0;i<6400&&!rec.sim.result;i++){
    const sim=rec.sim,offer=sim.players[0].offer;
    const index=offer?.options.findIndex(id=>ids.includes(id))??-1;
    if(offer&&index>=0&&index<=2)sim.queue({tick:sim.tick,type:'pickMod',team:0,offerId:offer.id,choice:index as 0|1|2});
    const x=5.8,y=23.6,cast=accepted&&!firstMark&&sim.canPlay(0,card,x,y).ok;
    if(cast)sim.queue({tick:sim.tick,type:'play',team:0,card,x,y});
    for(const b of bots)for(const cmd of b.think(sim)){
      if(cmd.team===0&&(cmd.type==='pickMod'&&index>=0||cast&&cmd.type==='play'))continue;
      sim.queue(cmd);
    }
    rec.step();
    accepted ||= sim.players[0].mods[card]?.some(id=>ids.includes(id))===true;
    if(cast&&!firstMark) {
      for(const e of sim.events)if(e.type==='next-spell-mark'&&e.card===card&&e.team===0&&e.beat===0){
        firstMark=e;
        break;
      }
    }
    // Checkout spells report impact at the aim, Stamp reports the promised mark's centre.
    if(firstMark&&sim.tick-1===firstMark.impactTick)impact=sim.events.some(e=>e.type==='spell'&&e.card===card&&
      e.team===0&&e.phase==='impact'&&e.x===firstMark!.x&&e.y===firstMark!.y);
    if(impact&&sim.tick>1200)break;
  }
  expect([accepted,Boolean(firstMark),impact]).toEqual([true,true,true]);
  expect(playReplay(decodeReplay(encodeReplay(rec.finish()))).ok).toBe(true);
});
