import { expect,it } from 'vitest';
import { CARDS,MOD_BY_ID,type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { sneak,zap } from './expansionNextFixtures.testlib';
import { activateSneakZapFixture } from './sneakZapChaosFixtures.testlib';
import { sneakQuakeShove, sneakQuakeTarget } from './expansionNextRules';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { Bot } from './bot';
import { Simulation } from './sim';

const deck=(card:CardId)=>[card,...STARTER_DECK.slice(0,7)];
function sandbox(c:CardId){
 const s=new Simulation({seed:39,decks:[deck(c),STARTER_DECK]});
 for(const e of s.entities)e.disabled=2000;
 return s;
}
function fixed(s:Simulation,id:CardId,x:number,y:number,r=.20){
 const e=s.debugSpawn(1,id,x,y)[0]!;
 e.disabled=1000;e.speed=0;e.radius=r;e.hp=e.maxHp=2000;
 return e;
}
it('registers only fixture cards with unique modern tier definitions',()=>{
 for(const [key,id] of [['sneakquake',sneak],['zeppelinZapper',zap]] as const){
  const ids=activateSneakZapFixture(key);
  expect(new Set(ids).size).toBe(4);
  expect(CARDS[id].dev).toBe(true);
  expect(ids.map(m=>MOD_BY_ID[m]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
 }
});
it('Burrow Compass extends search slightly without crossing water or changing its rear-target rule',()=>{
 const o={x:5.8,y:17}, target=(id:number,x:number,y:number)=>({id,x,y,kind:'unit' as const,team:1 as const,alive:true,flying:false,radius:.23});
 const a=[target(1,5.8,19),target(2,5.8,23.31),target(3,5.8,28),target(4,16,22)];
 expect(sneakQuakeTarget(0,o,a)).toBeNull();
 expect(sneakQuakeTarget(0,o,a,.5)?.id).toBe(2);
 expect(sneakQuakeTarget(0,o,a.slice().reverse(),.5)?.id).toBe(2);
 const y=24.8;
 expect(sneakQuakeShove(0,{x:5.8,y:24.4},target(5,5.8,y))).toBeNull();
 expect(sneakQuakeShove(0,{x:5.8,y:24.4},target(5,5.8,27.4))).toBeNull();
});
it('uses the real warning once, then chips one rim and shoves two legal ground troops without clipping water',()=>{
 const s=sandbox(sneak);
 for(const id of activateSneakZapFixture('sneakquake'))s.grantMod(0,id);
 const dig=s.debugSpawn(0,sneak,5.8,17)[0]!;
 dig.speed=0;
 fixed(s,'streetBrawler',5.72,18.92);
 const rear=fixed(s,'mechTitan',5.8,23.31,.87);
 for(let i=0;i<45&&!dig.sneakTravel;i++)s.step();
 expect(dig.sneakUsed).toBe(true);
 const warn=s.events.find(v=>v.type==='sneakquake'&&v.phase==='windup');
 expect(warn).toMatchObject({id:dig.id,tx:5.8,ty:23.76});
 const wind=s.tick-1, x=5.8,y=23.76;
 const left=fixed(s,'streetBrawler',x-.78,y+.37),right=fixed(s,'streetBrawler',x+.81,y+.42);
 const third=fixed(s,'streetBrawler',x+.7,y-1.19);
 const chip=fixed(s,'streetBrawler',x+1.63,y),untouched=fixed(s,'streetBrawler',x-1.78,y);
 const fly=fixed(s,'laserDrone',x+.83,y+.59);
 const other=fixed(s,'streetBrawler',x,27.30);
 const before=[...s.entities.map(t=>[t.id,t.hp])];
 for(let i=0;i<28&&dig.sneakTravel;i++)s.step();
 expect(s.tick-1-wind).toBe(14);
 expect(dig.boost).toBe(10);
 expect(dig.boostSpeed).toBe(1.23);
 const shocks=s.events.flatMap(v=>v.type==='knock'?[v.id]:[]);
 expect(shocks).toEqual([left.id,right.id]);
 expect([left,right].every(v=>v.y<25)).toBe(true);
 const got=(id:number)=>s.events.flatMap(v=>v.type==='hit'&&v.id===id?[v.amount]:[]);
 expect(got(chip.id)).toEqual([Math.round(dig.damage*.45)]);
 expect(got(rear.id)).toEqual([Math.round(dig.damage*1.15)]);
 expect(got(third.id)).toEqual([Math.round(dig.damage*1.15)]);
 for(const e of [untouched,fly,other])expect(e.hp).toBe(before.find(x=>x[0]===e.id)?.[1]);
 expect(s.events.filter(e=>e.type==='sneakquake'&&e.phase==='impact')).toHaveLength(1);
});
it('Zeppelin augments exactly one accepted troop endpoint, never a tower or hidden troop, and has a 25-tick ward',()=>{
 const s=sandbox(zap);
 for(const id of activateSneakZapFixture('zeppelinZapper'))s.grantMod(0,id);
 const e=s.debugSpawn(0,zap,6.2,36.5)[0]!;
 e.speed=0;
 const head=fixed(s,'mechTitan',6.2,39,.55);
 const chosen=fixed(s,'laserDrone',9.44,39);
 const extra=fixed(s,'streetBrawler',3.1,40.12);
 const hidden=fixed(s,'streetBrawler',7.35,39.0);hidden.hidden=999;
 const tower=s.towers(1).find(t=>t.x===5.8)!;const towerHP=tower.hp;
 for(let i=0;i<180&&(e.shots??0)<4;i++)s.step();
 expect(e.shots).toBe(4);
 const evt=s.events.find(c=>c.type==='zeppelin-charge');
 expect(evt).toMatchObject({id:e.id,primaryId:head.id,chain:{id:chosen.id,x:chosen.x,y:chosen.y}});
 expect(s.events.filter(c=>c.type==='beam'&&c.signature==='zeppelin-charge')).toHaveLength(1);
 expect([chosen.hp,extra.hp,hidden.hp,tower.hp]).toEqual([2000-Math.round(e.damage*.65),2000,2000,towerHP]);
 expect(chosen.stunned).toBeGreaterThanOrEqual(3);
 expect(head.stunned).toBe(0);
 expect(e.zapWard).toEqual({hp:72,until:s.tick+24});
 expect(s.events.find(c=>c.type==='zeppelin-ward')).toMatchObject({id:e.id,hp:72});
 const hp=e.hp;
 s['damage'](e,45,1,'freezePulse',{});
 expect(e.hp).toBe(hp);expect(e.zapWard?.hp).toBe(27);
 for(let i=0;i<27;i++)s.step();
 expect(e.zapWard).toBeUndefined();
});
it('Zeppelin with no eligible secondary still sends the primary-only cue and no shield',()=>{
 const s=sandbox(zap);
 for(const id of activateSneakZapFixture('zeppelinZapper'))s.grantMod(0,id);
 const e=s.debugSpawn(0,zap,6.2,36.5)[0]!;e.speed=0;
 const head=fixed(s,'mechTitan',6.2,39,.55);
 for(let i=0;i<180&&(e.shots??0)<4;i++)s.step();
 const evt=s.events.find(c=>c.type==='zeppelin-charge');
 expect(evt).toMatchObject({id:e.id,primaryId:head.id});
 expect(evt).not.toHaveProperty('chain');
 expect(e.zapWard).toBeUndefined();
 expect(s.events.some(c=>c.type==='zeppelin-ward')).toBe(false);
});
for(const [key,id] of [['sneakquake',sneak],['zeppelinZapper',zap]] as const)it(key+' takes a real offer, pays for an upgraded spawn, and verifies the encoded replay',()=>{
 const ids=activateSneakZapFixture(key),rec=new ReplayRecorder({seed:183,decks:[deck(id),STARTER_DECK]});
 const bots=[new Bot(0,'average',189),new Bot(1,'average',190)];
 let selected=false,upgraded=false;
 for(let i=0;i<6400&&!rec.sim.result;i++){
  const s=rec.sim,o=s.players[0].offer,k=o?.options.findIndex(v=>ids.includes(v))??-1;
  if(o&&k>=0&&k<=2)s.queue({type:'pickMod',tick:s.tick,team:0,offerId:o.id,choice:k as 0|1|2});
  const x=5.8,y=23.65,want=selected&&!upgraded&&s.canPlay(0,id,x,y).ok;
  if(want)s.queue({type:'play',tick:s.tick,team:0,card:id,x,y});
  for(const b of bots)for(const c of b.think(s)){
   if(c.team===0&&(c.type==='pickMod'&&k>=0||want&&c.type==='play'))continue;
   s.queue(c);
  }
  rec.step();
  selected ||= s.players[0].mods[id]?.some(v=>ids.includes(v))===true;
  if(want&&s.events.some(v=>v.type==='played'&&v.team===0&&v.card===id))upgraded ||= s.entities.some(e=>e.team===0&&e.card===id&&e.mods.some(v=>ids.includes(v)));
  if(upgraded&&s.tick>1200)break;
 }
 expect([selected,upgraded]).toEqual([true,true]);
 expect(playReplay(decodeReplay(encodeReplay(rec.finish()))).ok).toBe(true);
});
