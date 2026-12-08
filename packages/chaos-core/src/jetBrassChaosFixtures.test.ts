import { expect,it } from 'vitest';
import { Bot } from './bot';
import { CARDS, MOD_BY_ID, type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { jet, brass } from './expansionNextFixtures.testlib';
import { activateJetBrassFixture } from './jetBrassChaosFixtures.testlib';
import { jetRailLanding, jetSkateThreshold } from './expansionNextRules';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { Simulation } from './sim';

const deck=(card:CardId)=>[card,...STARTER_DECK.slice(0,7)];
function sandbox(card:CardId){
 const s=new Simulation({seed:39,decks:[deck(card),STARTER_DECK]});
 for(const t of s.entities)t.disabled=1000;
 return s;
}
function target(s:Simulation,id:CardId,x:number,y:number,r=.15){
 const e=s.debugSpawn(1,id,x,y)[0]!;
 e.disabled=1000;e.speed=0;e.radius=r;e.hp=e.maxHp=2400;
 return e;
}

it('keeps eight exact modern tiers staged on fixture-only cards',()=>{
 for(const [k,c] of [['jetRinkCourier',jet],['theGrandBrass',brass]] as const){
  const ids=activateJetBrassFixture(k);
  expect(CARDS[c].dev).toBe(true);expect(new Set(ids).size).toBe(4);
  expect(ids.map(id=>MOD_BY_ID[id]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
 }
});
it('Jet reaches waxed turn threshold and only absorbs a single hit while skating straight',()=>{
 expect([jetSkateThreshold(),jetSkateThreshold(true)]).toEqual([1.6,1.2]);
 const s=sandbox(jet);
 for(const id of activateJetBrassFixture('jetRinkCourier'))s.grantMod(0,id);
 const courier=s.debugSpawn(0,jet,8.3,10)[0]!;
 const main=target(s,'mechTitan',8.3,15.4,.28);
 for(let i=0;i<70&&(courier.momentum?.distance??0)<1.22;i++)s.step();
 expect(courier.momentum!.distance).toBeGreaterThanOrEqual(1.2);
 expect(courier.momentum!.distance).toBeLessThan(1.6);
 const hp=courier.hp;
 s['damage'](courier,45,1,'freezePulse',{});
 expect(courier.hp).toBe(hp);
 expect(courier.jetLacesSpent).toBe(true);
 s['damage'](courier,45,1,'freezePulse',{});
 expect(courier.hp).toBe(hp-45);
 main.x=courier.x+2.7;main.y=courier.y;
 s.step();
 expect(s.events.filter(e=>e.type==='momentum'&&e.phase==='armed')).toHaveLength(1);
 const original={x:main.x,y:main.y};
 const next=target(s,'streetBrawler',main.x+.35,main.y+.38);
 const other=target(s,'streetBrawler',main.x+.71,main.y+.46);
 const old=(e:{hp:number})=>e.hp;
 const hpMain=old(main),hpNext=old(next),hpOther=old(other);
 s.events.length=0;
 s['attack'](courier,main);
 expect(hpMain-main.hp).toBe(Math.round(courier.damage*1.58));
 expect([hpNext-next.hp,hpOther-other.hp]).toEqual([Math.round(courier.damage*.45),0]);
 const impacts=s.events.filter(e=>e.type==='momentum');
 expect(impacts).toHaveLength(1);
 expect(impacts[0]).toMatchObject({phase:'impact',id:courier.id,radius:.95,skid:{id:main.id}});
 expect(courier.jetNoBrakesSpent).toBe(true);expect(courier.momentum).toBeUndefined();
 expect(main.x).toBeCloseTo(original.x);
 expect(Math.abs(main.y-original.y)).toBeCloseTo(.7);
 expect(main.y).toBeLessThan(25);
 // Renew a test credit to isolate the once-per-unit extra. No extra circle
 // or secondary chip on the subsequent normally rewarded banked turn.
 courier.momentum={distance:0,last:s.tick,armedUntil:s.tick+28,x:courier.x,y:courier.y};
 s.events.length=0;
 const later=main.hp;
 s['attack'](courier,main);
 expect(later-main.hp).toBe(Math.round(courier.damage*1.42));
 expect(s.events.filter(e=>e.type==='momentum')).toHaveLength(1);
 expect(s.events.find(e=>e.type==='momentum')).not.toHaveProperty('radius');
 expect(next.hp).toBe(hpNext-Math.round(courier.damage*.45));
});
it('Jet’s lateral rail declines an unsafe bank-edge or cross-bank landing',()=>{
 const point=(x:number,y:number)=>({x,y,id:4,alive:true,flying:false,team:1 as const,kind:'unit' as const,radius:.2});
 expect(jetRailLanding(0,{x:5.8,y:24.4},{x:1,y:0},point(6.1,24.9))).toBeNull();
 expect(jetRailLanding(0,{x:5.8,y:24.4},{x:1,y:0},point(6.1,27.15))).toBeNull();
 expect(jetRailLanding(0,{x:5.8,y:18},{x:1,y:0},point(6.1,18.2))).toEqual({x:6.1,y:18.9});
});
it('Brass plays exactly 14/27/44 with widened troop ranges and just one seven-tick stun',()=>{
 const s=sandbox(brass);
 for(const id of activateJetBrassFixture('theGrandBrass'))s.grantMod(0,id);
 const c=s.debugSpawn(0,brass,10,17)[0]!;
 c.cooldown=28;
 const first=target(s,'streetBrawler',10,20),other=target(s,'streetBrawler',10.75,20.8);
 const reach=target(s,'streetBrawler',10,21.45,.14),width=target(s,'streetBrawler',12.52,23.61,.13);
 s.setEnergy(0,10);
 s.queue({type:'ability',team:0,card:brass,tick:0,x:10,y:28});
 const beats:Array<[number,number,number|undefined,number|undefined]>=[];
 const reachBeat:number[]=[],widthBeat:number[]=[];
 for(let i=0;i<=44;i++){
  s.step();
  for(const ev of s.events)if(ev.type==='finale'&&ev.phase==='wave'){
   beats.push([i,ev.beat,ev.troopReach,ev.troopWidth]);
   if(s.events.some(e=>e.type==='hit'&&e.id===reach.id))reachBeat.push(ev.beat);
   if(s.events.some(e=>e.type==='hit'&&e.id===width.id))widthBeat.push(ev.beat);
   if(ev.beat===1)expect([first.stunned,other.stunned]).toEqual([6,4]);
  }
 }
 expect(beats).toEqual([[14,0,4.55,undefined],[27,1,undefined,undefined],[44,2,undefined,2.6]]);
 expect(reachBeat).toEqual([0,1,2]);expect(widthBeat).toEqual([2]);
 expect(c.finaleUntil).toBe(45);expect(c.cooldown).toBeLessThanOrEqual(8);
});
it('Brass troop extras never extend either tower footprint, and an interruption still cancels remaining beats',()=>{
 for(const test of ['mute','ovation','interrupt'] as const){
  const s=sandbox(brass);
  for(const id of activateJetBrassFixture('theGrandBrass'))s.grantMod(0,id);
  const tower=s.towers(1).find(e=>e.x===5.8)!;
  const along=test==='ovation'?6.55:4.2+tower.radius+.16;
  const across=test==='ovation'?2.2*(along/6.8)+tower.radius+.16:0;
  const x=tower.x-across,y=tower.y-along;
  const c=s.debugSpawn(0,brass,x,y)[0]!;
  c.cooldown=30;
  s.setEnergy(0,10);
  s.queue({type:'ability',team:0,card:brass,tick:0,x,y:y+10});
  const phases:string[]=[];
  for(let i=0;i<=44;i++){
   if(test==='interrupt'&&i===19)c.stunned=9;
   s.step();
   for(const e of s.events)if(e.type==='finale'){
    phases.push(e.phase);
    if(e.phase==='wave'&&(e.beat===0&&test==='mute'||e.beat===2&&test==='ovation'))
      expect(s.events.some(v=>v.type==='hit'&&v.id===tower.id)).toBe(false);
    if(e.phase==='interrupt')expect(c.cooldown).toBeGreaterThan(8);
   }
  }
  expect(phases).toEqual(test==='interrupt'?['charge','wave','interrupt']:['charge','wave','wave','wave']);
 }
});
for(const [key,id] of [['jetRinkCourier',jet],['theGrandBrass',brass]] as const)it(key+' earns a normal choice and records the paid upgrade play in a verified replay',()=>{
 const ids=activateJetBrassFixture(key),rec=new ReplayRecorder({seed:183,decks:[deck(id),STARTER_DECK]});
 const bots=[new Bot(0,'average',189),new Bot(1,'average',190)];
 let selected=false,spawned=false,cast=false;const beats:number[]=[];
 for(let i=0;i<6400&&!rec.sim.result;i++){
  const s=rec.sim,o=s.players[0].offer,k=o?.options.findIndex(v=>ids.includes(v))??-1;
  if(o&&k>=0&&k<=2)s.queue({type:'pickMod',tick:s.tick,team:0,offerId:o.id,choice:k as 0|1|2});
  const x=5.8,y=id===brass?6:23.6;
  const want=selected&&!spawned&&s.canPlay(0,id,x,y).ok;
  const finale=id===brass&&spawned&&!cast&&s.canUseAbility(0,id).ok;
  if(want)s.queue({type:'play',tick:s.tick,team:0,card:id,x,y});
  if(finale)s.queue({type:'ability',tick:s.tick,team:0,card:id,x,y:16});
  for(const b of bots)for(const c of b.think(s)){
   if(c.team===0&&(c.type==='pickMod'&&k>=0||want&&c.type==='play'||id===brass&&c.type==='ability'))continue;
   s.queue(c);
  }
  rec.step();
  selected ||= s.players[0].mods[id]?.some(v=>ids.includes(v))===true;
  if(want&&s.events.some(v=>v.type==='played'&&v.team===0&&v.card===id))spawned ||= s.entities.some(e=>e.team===0&&e.card===id&&e.mods.some(v=>ids.includes(v)));
  if(finale&&s.events.some(v=>v.type==='finale'&&v.phase==='charge'&&v.team===0))cast=true;
  if(cast)for(const v of s.events)if(v.type==='finale'&&v.phase==='wave'&&v.team===0)beats.push(v.beat);
  if(spawned&&(id!==brass||beats.length===3)&&s.tick>1200)break;
 }
 expect([selected,spawned]).toEqual([true,true]);
 if(id===brass)expect(beats).toEqual([0,1,2]);
 expect(playReplay(decodeReplay(encodeReplay(rec.finish()))).ok).toBe(true);
});
