import { expect,it } from 'vitest';
import { CARDS, MOD_BY_ID, type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { magma, moon } from './expansionNextFixtures.testlib';
import { activateMagmaMoonFixture } from './magmaMoonChaosFixtures.testlib';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { Bot } from './bot';
import { Simulation } from './sim';

const deck=(c:CardId)=>[c,...STARTER_DECK.slice(0,7)];
const seedWith=(c:CardId)=>Array.from({length:64},(_,i)=>i+1).find(seed=>
 new Simulation({seed,decks:[deck(c),STARTER_DECK]}).players[0].hand.includes(c))!;
const stopped=(card:CardId)=>{
 const s=new Simulation({seed:seedWith(card),decks:[deck(card),STARTER_DECK]});
 for(const e of s.entities)e.disabled=3000;
 return s;
};
const target=(s:Simulation,card:CardId,x:number,y:number,r=.22,team:0|1=1)=>{
 const t=s.debugSpawn(team,card,x,y)[0]!;
 t.disabled=3000;t.speed=0;t.radius=r;t.hp=t.maxHp=2000;
 return t;
};

it('registers exactly four private modern tiers and unique upgrade IDs per candidate',()=>{
 for(const [key,id] of [['magmaMail',magma],['mutinyMoon',moon]] as const){
  const ids=activateMagmaMoonFixture(key);
  expect(new Set(ids).size).toBe(4);
  expect(ids.map(v=>MOD_BY_ID[v]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
  expect(CARDS[id].dev).toBe(true);
 }
});
it('Magma warns at the exact widened radius, leaves a capped strip and keeps direct, fringe and air damage apart',()=>{
 const s=stopped(magma);
 for(const id of activateMagmaMoonFixture('magmaMail'))s.grantMod(0,id);
 const head=target(s,'streetBrawler',8,20);
 const air=target(s,'laserDrone',8,20);
 const fringe=target(s,'streetBrawler',11.7,20);
 const strip=[12.25,13.35,14.45,15.55].map(y=>target(s,'streetBrawler',8,y));
 const heavy=target(s,'mechTitan',8.25,11.0,.86);
 const foil=target(s,'laserDrone',8,15);
 expect(s.canPlay(0,magma,8,20).ok).toBe(true);
 s.queue({type:'play',team:0,card:magma,tick:0,x:8,y:20});
 const cues:Array<[number,string,number]>=[],maximum=new Set<number>();
 for(let i=0;i<48;i++){
  s.step();
  for(const e of s.events)if(e.type==='magma-mail')cues.push([i,e.phase,Math.round(e.radius*100)]);
  for(const t of [...strip,heavy,foil])if(t.slowed)maximum.add(t.id);
 }
 expect(cues).toEqual([[0,'route',364],[21,'impact',364]]);
 expect([head.hp,air.hp,fringe.hp]).toEqual([1106,2000,1469]);
 expect([...maximum]).toEqual(strip.slice(0,3).map(e=>e.id));
 expect(strip.every(t=>t.hp===2000)).toBe(true);
 expect(strip.every(t=>t.slowed===0)).toBe(true);
});
it('Heatproof Seal terminates at the landing bank rather than scorching across the river',()=>{
 const s=stopped(magma);
 s.grantMod(0,activateMagmaMoonFixture('magmaMail')[1]!);
 const same=target(s,'streetBrawler',8,27.4),across=target(s,'streetBrawler',8,24);
 s.queue({type:'play',team:0,card:magma,tick:0,x:8,y:32});
 let mark, own=false, other=false;
 for(let i=0;i<48;i++){
  s.step();
  mark ||= s.events.find(e=>e.type==='magma-seal');
  own ||= same.slowed>0;
  other ||= across.slowed>0;
 }
 expect(mark).toMatchObject({y:27,ty:32,halfWidth:.44,endTick:40});
 expect([own,other]).toEqual([true,false]);
});
it('Magma keeps base tower reach and factor in the enlarged ring',()=>{
 for(const broadOnly of [false,true]){
  const s=stopped(magma), tower=s.towers(1).find(t=>t.x===5.8)!;
  for(const id of activateMagmaMoonFixture('magmaMail'))s.grantMod(0,id);
  const x=broadOnly?tower.x+tower.radius+3.40:tower.x+.5,y=tower.y;
  const before=tower.hp;
  s.queue({type:'play',team:0,card:magma,tick:0,x,y});
  for(let i=0;i<45;i++)s.step();
  expect(before-tower.hp).toBe(broadOnly?0:274);
 }
});
it('Moon keeps the third-beat warning, two early marked chips and no repeat damage on the main impact',()=>{
 const s=stopped(moon);
 for(const id of activateMagmaMoonFixture('mutinyMoon'))s.grantMod(0,id);
 const e=s.debugSpawn(0,moon,6.4,18)[0]!;
 e.speed=0;
 const primary=target(s,'mechTitan',6.4,20.30,.17);
 const chart=target(s,'streetBrawler',8.52,20.3,.15);
 const band=[target(s,'streetBrawler',8.88,20.3,.14),target(s,'streetBrawler',6.4,22.79,.14),target(s,'streetBrawler',8.95,20.87,.14)];
 const flyer=target(s,'laserDrone',6.4,22.86,.14);
 const out=target(s,'streetBrawler',9.4,20.30,.16);
 const hits:Record<number,number[]>={},cues:Array<{tick:number;phase:string;radius:number}>=[];
 let impactGain=0;
 const marks:Array<{seen:number;at:number;beat:number}>=[];
 for(let i=0;i<130;i++){
  const before=e.cooldown;
  s.step();
  for(const event of s.events){
   if(event.type==='moonfall'&&event.phase==='impact')impactGain=before-e.cooldown;
   if(event.type==='next-spell-mark'&&event.card===moon)marks.push({seen:i,at:event.impactTick,beat:event.beat});
   if(event.type==='moonfall')cues.push({tick:i,phase:event.phase,radius:event.radius});
   if(event.type==='hit')(hits[event.id]??=[]).push(event.amount);
   if(event.type==='spell'&&event.card===moon&&event.phase==='impact'){
    const last=marks.find(m=>m.at===i);
    expect(last).toBeTruthy();
    if(last!.beat===3)i=130;
   }
  }
 }
 expect(e.hitTicks).toBe(30);
 expect(impactGain).toBe(4);
 expect(marks.map(m=>[m.beat,m.at-m.seen])).toEqual([[0,5],[1,5],[3,22]]);
 expect(cues.map(c=>[c.phase,Math.round(c.radius*100)])).toEqual([['warning',207],['impact',207]]);
 expect(cues[1]!.tick-cues[0]!.tick).toBe(15);
 expect(hits[primary.id]?.toSorted((a,b)=>a-b)).toEqual([24,24,100,100,152]);
 expect(hits[chart.id]).toEqual([152]);
 expect(band.map(t=>hits[t.id]??[])).toEqual([[46],[46],[]]);
 expect([flyer.hp,out.hp]).toEqual([2000,2000]);
});
it('Moon does not increase its normal reduced tower damage or reach',()=>{
 for(const offBase of [false,true]){
  const s=stopped(moon),tower=s.towers(1).find(t=>t.x===5.8)!;
  for(const id of activateMagmaMoonFixture('mutinyMoon'))s.grantMod(0,id);
  const x=offBase?tower.x+tower.radius+1.94:tower.x+.65,y=tower.y;
  const e=s.debugSpawn(0,moon,x,y-2.4)[0]!;
  e.speed=0;
  // A real third attack into a disabled ground target marks its position.
  e.shots=2;
  const p=target(s,'streetBrawler',x,y,.14);p.radius=.14;
  const before=tower.hp;
  let finished=0;
  for(let i=0;i<125;i++){
   s.step();
   if(s.events.some(v=>v.type==='moonfall'&&v.phase==='impact'))finished=i;
   if(finished&&i>=finished+8)break;
  }
  expect(finished).toBeGreaterThan(0);
  expect(before-tower.hp).toBe(offBase?0:41);
 }
});
for(const [key,card] of [['magmaMail',magma],['mutinyMoon',moon]] as const)it(key+' takes a naturally offered upgrade, pays for its next play and verifies a replay',()=>{
 const ids=activateMagmaMoonFixture(key);
 const rec=new ReplayRecorder({seed:183,decks:[deck(card),STARTER_DECK]});
 const bots=[new Bot(0,'average',189),new Bot(1,'average',190)];
 let accepted=false,replayed=false,mark=-1,impact=false;
 for(let i=0;i<6400&&!rec.sim.result;i++){
  const sim=rec.sim,offer=sim.players[0].offer;
  const index=offer?.options.findIndex(id=>ids.includes(id))??-1;
  if(offer&&index>=0&&index<=2)sim.queue({tick:sim.tick,type:'pickMod',team:0,offerId:offer.id,choice:index as 0|1|2});
  const x=5.8,y=23.65,cast=accepted&&!replayed&&sim.canPlay(0,card,x,y).ok;
  if(cast)sim.queue({tick:sim.tick,type:'play',team:0,card,x,y});
  for(const b of bots)for(const cmd of b.think(sim)){
   if(cmd.team===0&&(cmd.type==='pickMod'&&index>=0||cast&&cmd.type==='play'))continue;
   sim.queue(cmd);
  }
  rec.step();
  accepted ||= sim.players[0].mods[card]?.some(id=>ids.includes(id))===true;
  if(cast&&sim.events.some(e=>e.type==='played'&&e.team===0&&e.card===card)){
   replayed=true;
   if(card===magma){for(const e of sim.events)if(e.type==='magma-mail'&&e.team===0&&e.phase==='route')mark=e.impactTick??-1;}
   else impact=sim.entities.some(e=>e.card===moon&&e.team===0&&e.mods.some(id=>ids.includes(id)));
  }
  if(mark===sim.tick-1)impact ||= sim.events.some(e=>e.type==='magma-mail'&&e.team===0&&e.phase==='impact'&&e.tx===x&&e.ty===y);
  if(impact&&sim.tick>1200)break;
 }
 expect([accepted,replayed,impact]).toEqual([true,true,true]);
 expect(playReplay(decodeReplay(encodeReplay(rec.finish()))).ok).toBe(true);
});
