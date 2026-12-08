import { expect,it } from 'vitest';
import { CARDS,MOD_BY_ID,type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { ARENA } from './arena';
import { clippedBankStep } from './expansionNextRules';
import { nextExpansionUpgrades } from './expansionNextChaos';
import { lids,bell } from './expansionNextFixtures.testlib';
import { activateLidBellhopFixture,lidBellhopCards } from './lidBellhopFixtures.testlib';
import { ReplayRecorder,decodeReplay,encodeReplay,playReplay } from './replay';
import { Simulation,type Entity } from './sim';

const makeDeck=(card:CardId)=>[card,...STARTER_DECK.filter(c=>c!==card).slice(0,7)];
const stopped=(card:CardId,team:0|1=0)=>{
 const deck=makeDeck(card),opts=(seed:number)=>({seed,decks:team===0?[deck,STARTER_DECK]:[STARTER_DECK,deck]} as ConstructorParameters<typeof Simulation>[0]);
 const seed=Array.from({length:100},(_,i)=>i+1).find(i=>new Simulation(opts(i)).players[team].hand.includes(card))!;
 const s=new Simulation(opts(seed));s.setEnergy(team,10);
 for(const e of s.entities)e.disabled=9999;return s;
};
function dummy(s:Simulation,team:0|1,x:number,y:number,kind:'troop'|'air'|'heavy'|'building'='troop'){
 const id=kind==='air'?'laserDrone':kind==='heavy'?'mechTitan':kind==='building'?'turret':'streetBrawler';
 const e=s.debugSpawn(team,id,x,y)[0]!;
 e.disabled=9999;e.speed=0;e.radius=kind==='heavy'?1:.13;e.hp=e.maxHp=kind==='heavy'?2100:600;
 e.x=e.px=x;e.y=e.py=y;return e;
}
const grant=(s:Simulation,kind:'lidLarcenists'|'bellhopBehemoth',indices:number[],team:0|1=0)=>{
 const ids=activateLidBellhopFixture(kind);for(const i of indices)s.grantMod(team,ids[i]!);return ids;
};
const cast=(s:Simulation,card:CardId,x:number,y:number,team:0|1=0)=>{
 expect(s.canPlay(team,card,x,y).ok).toBe(true);s.queue({type:'play',tick:s.tick,team,card,x,y});s.step();
};
const hit=(s:Simulation,e:Entity,amount:number,team:0|1=1)=>s['damage'](e,amount,team,'streetBrawler',{});
function armed(s:Simulation,e:Entity,t:Entity,dirY=1){
 e.dirY=dirY;e.momentum={distance:2.4,last:s.tick,armedUntil:s.tick+24,x:e.x,y:e.y};
 s['attack'](e,t);
}

it('keeps every authored upgrade id, label and tier on private dev-only definitions',()=>{
 for(const [key,id] of Object.entries(lidBellhopCards) as [keyof typeof lidBellhopCards,CardId][]){
  const ids=activateLidBellhopFixture(key), authored=nextExpansionUpgrades(key);
  expect(ids).toEqual(authored.map(d=>d.id));expect(ids.map(k=>MOD_BY_ID[k]!.name)).toEqual(authored.map(d=>d.name));
  expect(ids.map(k=>MOD_BY_ID[k]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
  expect(CARDS[id].dev).toBe(true);
 }
});

it('absorbs one bounded latch hit and slows one nearby same-bank ground enemy, with deterministic ties',()=>{
 const s=stopped(lids);grant(s,'lidLarcenists',[0,2]);cast(s,lids,7.5,23);
 const source=s.entities.find(e=>e.card===lids)!;
 source.x=8;source.y=ARENA.riverMin;
 const closerAir=dummy(s,1,8.1,ARENA.riverMin,'air');
 const otherBank=dummy(s,1,8,ARENA.riverMax);
 const friendly=dummy(s,0,8,ARENA.riverMin);
 const building=dummy(s,1,7.9,ARENA.riverMin,'building');
 const expected=dummy(s,1,7.2,ARENA.riverMin-.2);
 const tied=dummy(s,1,8.8,ARENA.riverMin-.2);
 // Exact distances, no decimal half-float effects on ties.
 expected.x=7;expected.y=ARENA.riverMin;tied.x=9;tied.y=ARENA.riverMin;
 const before=source.hp;
 hit(s,source,110);
 expect(source.hp).toBe(before-11);expect(source.lidReady).toBe(false);
 expect([expected,tied,closerAir,otherBank,friendly,building].map(e=>e.slowed)).toEqual([6,0,0,0,0,0]);
 hit(s,source,17);expect(source.hp).toBe(before-28);
 expect(s.events.filter(e=>e.type==='lid-pop')).toHaveLength(1);
});

it('adds a bounded opening slide, stops extra motion at the bank or physical obstacle from either side',()=>{
 for(const team of [0,1] as const){
  const s=stopped(lids,team);grant(s,'lidLarcenists',[1],team);
  cast(s,lids,8,team?31:21,team);
  const u=s.entities.find(e=>e.card===lids)!;
  u.lidSlideLeft=.75;u.boost=13;u.speed=.01;u.boostSpeed=1;
  u.x=8;u.y=team?30:22;
  const dir=team?-1:1;const t=dummy(s,1-team as 0|1,8,u.y+dir*1.6);
  const before=u.y;
  for(let i=0;i<12;i++)s['moveTowards'](u,t);
  expect(Math.abs(u.y-before)).toBeCloseTo(.87,7);
  expect(u.lidSlideLeft).toBeCloseTo(0,7);
  const edge=team?ARENA.riverMax:ARENA.riverMin;
  u.y=edge-dir*.031;u.lidSlideLeft=.75;t.y=edge;
  s['moveTowards'](u,t);expect(dir*(u.y-edge)).toBeLessThanOrEqual(0);
 }
 expect(clippedBankStep({x:8,y:24},1,0,.87,.4,[{x:8.65,y:24,radius:.2}]).x).toBeCloseTo(8.03);
});

it('spawns one weaker extra only on paid deployment, never on debug or clone generation',()=>{
 const s=stopped(lids);grant(s,'lidLarcenists',[0,3]);const normal=s.debugSpawn(0,lids,9,17);
 expect(normal).toHaveLength(3);
 cast(s,lids,12,17);
 const swarm=s.entities.filter(e=>e.card===lids&&!normal.includes(e));expect(swarm).toHaveLength(4);
 const weak=swarm.filter(x=>x.lidWeak);expect(weak).toHaveLength(1);
 expect([weak[0]!.hp,weak[0]!.damage]).toEqual([81,20]);
 const b=weak[0]!.hp;hit(s,weak[0]!,70);expect(weak[0]!.hp).toBe(b-16);expect(weak[0]!.lidReady).toBe(false);
});

it('measures Express Service on actual prior motion, arming earlier without multiplying charge counts',()=>{
 const measure=(mod:boolean)=>{
  const s=stopped(bell);if(mod)grant(s,'bellhopBehemoth',[0]);
  cast(s,bell,8,10);const e=s.entities.find(x=>x.card===bell)!;
  dummy(s,1,8,17);
  for(let i=0;i<120;i++){
   s.step();
   if(s.events.some(v=>v.type==='momentum'&&v.phase==='armed'&&v.id===e.id))return {tick:s.tick,walk:e.momentum!.distance};
  }
  throw Error('no genuine arming event');
 };
 const base=measure(false),express=measure(true);
 expect(express.tick).toBeLessThan(base.tick);
 expect(express.walk).toBeGreaterThanOrEqual(1.85);expect(express.walk).toBeLessThan(2.4);
 expect(base.walk).toBeGreaterThanOrEqual(2.4);
});

it('Room Service follows a genuine eligible gong contact, absorbs once and expires cleanly',()=>{
 const s=stopped(bell);grant(s,'bellhopBehemoth',[1]);cast(s,bell,8,15);
 const e=s.entities.find(x=>x.card===bell)!;
 const t=dummy(s,1,e.x,e.y+1.1);
 armed(s,e,t,-1);expect(e.bellGuardOffered).toBeUndefined();
 armed(s,e,t);const b=e.hp;
 expect(e.bellGuardUntil).toBe(s.tick+14);
 hit(s,e,110);hit(s,e,110);
 expect(e.hp).toBe(b-130);expect(e.bellGuardUntil).toBeUndefined();
 armed(s,e,t);expect(e.bellGuardUntil).toBeUndefined();
 const s2=stopped(bell);grant(s2,'bellhopBehemoth',[1]);cast(s2,bell,8,15);
 const e2=s2.entities.find(x=>x.card===bell)!;const t2=dummy(s2,1,e2.x,e2.y+1.1);armed(s2,e2,t2);
 const b2=e2.hp;e2.disabled=999;
 for(let i=0;i<15;i++)s2.step();
 hit(s2,e2,110);expect(e2.hp).toBe(b2-110);
});

it('Lobby Bell interrupts one eligible nearby ground enemy; Grand displaces at most two without crossing river, pushing crowns, or hitting rear or air',()=>{
 const s=stopped(bell);grant(s,'bellhopBehemoth',[2,3]);cast(s,bell,8,22);
 const e=s.entities.find(x=>x.card===bell)!;
 e.x=8;e.y=ARENA.riverMin-1.35;
 const t=dummy(s,1,8,ARENA.riverMin-.49);
 const near=dummy(s,1,7.52,ARENA.riverMin-.33);
 const third=dummy(s,1,8.9,ARENA.riverMin-.12);
 const air=dummy(s,1,8.2,ARENA.riverMin-.35,'air');
 const rear=dummy(s,1,8,e.y-.8);
 const otherBank=dummy(s,1,8,ARENA.riverMax);
 const crown=s.towers(1)[0]!,cx=crown.x,cy=crown.y,ch=crown.hp;
 const initial=[t,near,third,air,rear,otherBank].map(u=>[u.x,u.y]);
 const tHp=t.hp;armed(s,e,t);
 expect(t.hp).toBe(tHp-e.damage);expect(near.stunned).toBe(5);
 expect([t,third,air,rear,otherBank].every(u=>u.stunned===0)).toBe(true);
 const after=[t,near,third,air,rear,otherBank].map((u,i)=>Math.hypot(u.x-initial[i]![0]!,u.y-initial[i]![1]!));
 expect(after.slice(0,2).every(n=>n>0&&n<=.871)).toBe(true);
 expect(after.slice(2)).toEqual([0,0,0,0]);
 expect([t,near].every(u=>u.y<=ARENA.riverMin)).toBe(true);
 expect([crown.x,crown.y,crown.hp]).toEqual([cx,cy,ch]);
});

/** Each candidate is genuinely offered by stock RNG, taken by pickMod, and consumed
 * by a paid legal placement with replay verification. No injected offer/energy/mods. */
for(const [key,card] of Object.entries(lidBellhopCards) as [keyof typeof lidBellhopCards,CardId][]){
 const tiers=['rare','epic','legendary','unstoppable'] as const;
 for (const [tier,rarity] of tiers.entries()) it(
  card+' buys after a naturally offered '+rarity+' choice and proves an exact replay round trip',()=>{
   const mod=activateLidBellhopFixture(key)[tier]!, team=(tier%2) as 0|1;
   const draft=makeDeck(card);
   const decks=[...(team===0?[draft,STARTER_DECK]:[STARTER_DECK,draft])] as [CardId[],CardId[]];
   const offerPlan=(()=>{
    for(let seed=1;seed<=512;seed++){
     const sim=new Simulation({seed,decks});
     if(!sim.players[team].hand.includes(card))continue;
     for(let i=0;i<=3603;i++){
      sim.step();
      if(sim.players[team].offer?.options.includes(mod))return {seed,at:sim.tick};
     }
    }
    throw Error('natural offer not found');
   })();
   const rec=new ReplayRecorder({seed:offerPlan.seed,decks});
   while(rec.sim.tick<offerPlan.at)rec.step();
   const sim=rec.sim,p=sim.players[team], offer=p.offer!;
   const choice=offer.options.indexOf(mod);expect(choice).toBeGreaterThanOrEqual(0);
   sim.queue({type:'pickMod',offerId:offer.id,choice:choice as 0|1|2,team,tick:sim.tick});
   rec.step();
   expect(sim.events.some(e=>e.type==='modPicked'&&e.team===team&&e.modId===mod&&!e.auto)).toBe(true);
   const x=7.6,y=team?37:15;
   expect(sim.canPlay(team,card,x,y).ok).toBe(true);
   const spent=p.energySpent;
   sim.queue({type:'play',team,card,tick:sim.tick,x,y});
   rec.step();
   expect(p.energySpent-spent).toBe(CARDS[card].cost);
   expect(sim.events.some(e=>e.type==='played'&&e.card===card&&e.seat===team)).toBe(true);
   const group=sim.entities.filter(e=>e.card===card&&e.owner===team);
   expect(group.length).toBe(key==='lidLarcenists'?(tier===3?4:3):1);
   expect(group.every(e=>e.mods.includes(mod))).toBe(true);
   for(let t=0;t<180&&!sim.result;t++)rec.step();
   const raw=decodeReplay(encodeReplay(rec.finish()));
   expect(playReplay(raw).ok).toBe(true);
   console.log(JSON.stringify({kind:key,rarity,mod,seat:team,...offerPlan,energyCost:CARDS[card].cost,replay:true}));
  },25_000);
}

it('does not grant new contact effects into a crown, flyer, enemy other-bank or a slowed charge',()=>{
 for(const condition of ['crown','air','bank','slow'] as const){
  const s=stopped(bell);grant(s,'bellhopBehemoth',[1,2,3]);cast(s,bell,8,22);
  const e=s.entities.find(x=>x.card===bell)!;
  e.x=8;e.y=ARENA.riverMin-.7;
  const t=condition==='crown'?s.towers(1)[0]!:dummy(s,1,8,
   condition==='bank'?ARENA.riverMax+.01:ARENA.riverMin-.1,condition==='air'?'air':'troop');
  const extras=dummy(s,1,7.6,ARENA.riverMin-.18);
  const xy=[extras.x,extras.y];
  if(condition==='slow')e.slowed=10;
  armed(s,e,t);
  expect(e.bellGuardOffered).toBeUndefined();expect(extras.stunned).toBe(0);
  expect([extras.x,extras.y]).toEqual(xy);
 }
});
