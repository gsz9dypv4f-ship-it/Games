import { expect, it } from 'vitest';
import { STARTER_DECK } from './economy';
import { CARDS, type CardId } from './balance';
import { TICK_RATE } from './simTypes';
import { checkout,stamp,bumper,whistle,brass,sneak,moon,lids,bell,jet,magma,zap } from './expansionNextFixtures.testlib';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { Simulation } from './sim';
const deck=(id:CardId)=>[id,...STARTER_DECK.slice(0,7)];
const force=(s:Simulation,id:CardId,team:0|1,x:number,y:number)=>{
  const p=s.players[team];
  if(!p.hand.includes(id)){const i=p.queue.indexOf(id);[p.hand[0],p.queue[i]]=[id,p.hand[0]!];}
  s.setEnergy(team,10);s.queue({type:'play',team,card:id,tick:s.tick,x,y});
};
it('plays a real timed checkout, moving only eligible ground enemy cards',()=>{
  const s=new Simulation({seed:22,decks:[deck(checkout),STARTER_DECK]});
  const [a]=s.debugSpawn(1,'streetBrawler',6,22),[b]=s.debugSpawn(1,'laserDrone',6.3,22),[c]=s.debugSpawn(1,'mechTitan',7.7,21.3);
  for(const u of [a,b,c]) { u!.disabled=9999;u!.speed=0; }
  force(s,checkout,0,5.8,23.7);
  const start={ax:a!.x,ay:a!.y,bx:b!.x,by:b!.y,cx:c!.x,cy:c!.y};
  let impacts=0; const teleports:number[]=[];
  for(let i=0;i<30;i++){
    s.step();
    if(i<12) expect(s.events.some(e=>e.type==='teleport')).toBe(false);
    impacts+=s.events.filter(e=>e.type==='spell' && e.card===checkout && e.phase==='impact').length;
    for (const e of s.events) if(e.type==='teleport') teleports.push(e.id);
  }
  expect(s.log.some(c=>c.type==='play'&&c.card===checkout)).toBe(true);
  expect({impacts,teleports}).toEqual({impacts:1,teleports:[a!.id]});
  expect([a!.x,a!.y]).not.toEqual([start.ax,start.ay]);
  expect(a!.y).toBeLessThan(25);
  expect([b!.x,b!.y]).toEqual([start.bx,start.by]);
  expect([c!.x,c!.y]).toEqual([start.cx,start.cy]);
});
it('runs three actual telegraphed stamp impacts and replays without state mutations',()=>{
  // A seed whose actual starting hand includes the prototype spell, no debug input needed.
  const seed=Array.from({length:35},(_,i)=>i+1).find(s=>new Simulation({seed:s,decks:[deck(stamp),STARTER_DECK]}).players[0].hand.includes(stamp))!;
  expect(seed).toBeTruthy();
  const rec=new ReplayRecorder({seed,decks:[deck(stamp),STARTER_DECK]});
  const impactTicks:number[]=[];
  const x=5.8,y=36.34;
  expect(rec.sim.canPlay(0,stamp,x,y).ok).toBe(true);
  rec.sim.queue({type:'play',team:0,card:stamp,tick:0,x,y});
  for(let i=0;i<90;i++){
    rec.step();
    for(const e of rec.sim.events)if(e.type==='spell'&&e.phase==='impact'&&e.card===stamp)impactTicks.push(rec.sim.tick);
  }
  expect(impactTicks).toHaveLength(3);
  expect(impactTicks.slice(1).map((t,i)=>t-impactTicks[i]!)).toEqual([8,8]);
  expect(playReplay(decodeReplay(encodeReplay(rec.finish()))).ok).toBe(true);
});
it('bumps only a real melee attacker, never the similarly placed flying bystander',()=>{
  const s=new Simulation({seed:30,decks:[deck(bumper),STARTER_DECK]});
  for(const o of s.entities)o.disabled=9999;
  const [b]=s.debugSpawn(0,bumper,5.5,20);
  const [a]=s.debugSpawn(1,'streetBrawler',6.29,20);
  const [air]=s.debugSpawn(1,'laserDrone',7.2,20);
  b!.disabled=9999;air!.disabled=9999;air!.speed=0;
  const pushed:number[]=[];
  for(let i=0;i<28;i++){
    s.step(); for(const e of s.events)if(e.type==='teleport')pushed.push(e.id);
  }
  expect(pushed).toEqual([a!.id]);
  expect(a!.x).toBeGreaterThan(7);
  expect(air!.x).toBe(7.2);
  expect(b!.bumperReadyAt).toBeGreaterThan(0);
});
it('Whistleworks reads as two puffs then an air-only wide chord',()=>{
  const s=new Simulation({seed:30,decks:[deck(whistle),STARTER_DECK]});
  for(const o of s.entities)o.disabled=9999;
  const [w]=s.debugSpawn(0,whistle,5.5,20);
  const [air]=s.debugSpawn(1,'laserDrone',5.5,23.5);
  const [g]=s.debugSpawn(1,'streetBrawler',5.5,24.5);
  for(const o of [air,g]){o!.disabled=9999;o!.speed=0;}
  const firstHp=air!.hp,ground=g!.hp;
  const hits:number[]=[];let beams=0;
  for(let i=0;i<50;i++){
    s.step();
    for(const e of s.events)if(e.type==='hit'&&e.id===air!.id)hits.push(e.amount);
    beams+=s.events.filter(e=>e.type==='beam').length;
  }
  expect(w!.shots).toBeGreaterThanOrEqual(3);
  expect(hits.slice(0,3)).toEqual([76,76,221]);
  expect(beams).toBe(1);
  expect(air!.hp).toBeLessThan(firstHp);
  expect(g!.hp).toBe(ground);
});
it('Grand Brass Finale plants the caster and plays its exact three beat cues, while the flank stays safe',()=>{
  const s=new Simulation({seed:65,decks:[deck(brass),STARTER_DECK]});
  for(const o of s.entities)o.disabled=1000;
  const [caster]=s.debugSpawn(0,brass,10,19),[target]=s.debugSpawn(1,'mechTitan',10,22.2),[flank]=s.debugSpawn(1,'mechTitan',16,22.2);
  for(const t of [target,flank]){t!.disabled=200;t!.speed=0;}
  s.setEnergy(0,10);
  const before=[target!.hp,flank!.hp];
  s.queue({type:'ability',team:0,card:brass,tick:0,x:10,y:23});
  const events:Array<{t:number;beat:number}>=[];
  for(let i=0;i<45;i++){
    s.step();
    for(const e of s.events)if(e.type==='finale'&&e.phase==='wave')events.push({t:s.tick,beat:e.beat});
    if(i<43)expect([caster!.x,caster!.y]).toEqual([10,19]);
  }
  expect(events.map(x=>x.beat)).toEqual([0,1,2]);
  expect(events[1]!.t-events[0]!.t).toBe(13);
  expect(events[2]!.t-events[1]!.t).toBe(17);
  expect(before[0]!-target!.hp).toBe(550);
  expect(flank!.hp).toBe(before[1]);
});
it('an interrupt after beat one cancels beat two and three and frees movement',()=>{
  const s=new Simulation({seed:65,decks:[deck(brass),STARTER_DECK]});
  for(const o of s.entities)o.disabled=1000;
  const [caster]=s.debugSpawn(0,brass,10,19),[target]=s.debugSpawn(1,'mechTitan',10,22.2);
  target!.disabled=200;target!.speed=0;s.setEnergy(0,10);
  s.queue({type:'ability',team:0,card:brass,tick:0,x:10,y:23});
  const before=target!.hp, events:string[]=[];
  let hpAtInterrupt=before;
  for(let i=0;i<50;i++){
    if(i===19)caster!.stunned=10;
    s.step();for(const e of s.events)if(e.type==='finale'){events.push(e.phase);if(e.phase==='interrupt')hpAtInterrupt=target!.hp;}
  }
  expect(events).toEqual(['charge','wave','interrupt']);
  expect(before-hpAtInterrupt).toBe(120);
  expect(caster!.finaleUntil).toBeUndefined();
});

it('records a naturally paid Finale through the ordinary replay round-trip',()=>{
  const seed=Array.from({length:35},(_,i)=>i+1).find(seed=>new Simulation({seed,decks:[deck(brass),STARTER_DECK]}).players[0].hand.includes(brass))!;
  const r=new ReplayRecorder({seed,decks:[deck(brass),STARTER_DECK]});
  let deployed=false,cast=false;const waves:number[]=[];
  for(let i=0;i<650;i++){
    if(!deployed && r.sim.canPlay(0,brass,5.8,6).ok){
      deployed=true;r.sim.queue({type:'play',team:0,card:brass,tick:r.sim.tick,x:5.8,y:6});
    }else if(deployed&&!cast&&r.sim.canUseAbility(0,brass).ok){
      cast=true;r.sim.queue({type:'ability',team:0,card:brass,tick:r.sim.tick,x:5.8,y:15});
    }
    r.step();
    for(const e of r.sim.events)if(e.type==='finale'&&e.phase==='wave')waves.push(e.beat);
    if(waves.length===3)break;
  }
  expect(waves).toEqual([0,1,2]);
  expect(playReplay(decodeReplay(encodeReplay(r.finish()))).ok).toBe(true);
});
it('Sneakquake leaves a visible windup, jumps only once and stays on the near bank',()=>{
 const s=new Simulation({seed:89,decks:[deck(sneak),STARTER_DECK]});
 for(const o of s.entities)o.disabled=1000;
 const [d]=s.debugSpawn(0,sneak,5.8,17);
 const [front]=s.debugSpawn(1,'streetBrawler',5.6,18.9);
 const [rear]=s.debugSpawn(1,'mechTitan',5.8,21);
 const [far]=s.debugSpawn(1,'mechTitan',5.8,28);
 for(const e of [front,rear,far]){e!.disabled=1000;e!.speed=0;}
 const result:Array<{phase:string;tick:number;x:number;y:number}>=[];
 for(let i=0;i<100;i++){
  s.step();for(const e of s.events)if(e.type==='sneakquake')result.push({phase:e.phase,tick:s.tick,x:e.tx,y:e.ty});
 }
 expect(d!.sneakUsed).toBe(true);
 expect(result.map(r=>r.phase)).toEqual(['windup','impact']);
 expect(result[1]!.tick-result[0]!.tick).toBe(15);
 expect(result.every(r=>r.y<25&&r.y>=20&&r.x<11)).toBe(true);
 expect(far!.hp).toBe(far!.maxHp);
 expect(rear!.hp).toBeLessThan(rear!.maxHp);
});
it('Mutiny Moon gives its third moonlet a fixed warning and only the late crash hits nearby ground',()=>{
 const s=new Simulation({seed:89,decks:[deck(moon),STARTER_DECK]});
 for(const o of s.entities)o.disabled=1000;
 const [m]=s.debugSpawn(0,moon,5.8,18);
 const [ground]=s.debugSpawn(1,'mechTitan',6.2,20.7);
 const [side]=s.debugSpawn(1,'mechTitan',7.55,20.6);
 for(const e of [ground,side]){e!.disabled=1000;e!.speed=0;}
 const cues:Array<{i:number;phase:string}>=[];
 for(let i=0;i<100;i++){
    s.step();for(const e of s.events)if(e.type==='moonfall')cues.push({i,phase:e.phase});
    if(cues.length===2)break;
 }
 expect(m!.shots).toBe(3);
 expect(cues.map(c=>c.phase)).toEqual(['warning','impact']);
 expect(cues[1]!.i-cues[0]!.i).toBeGreaterThanOrEqual(13);
 expect(side!.hp).toBeLessThan(side!.maxHp);
 expect(ground!.hp).toBeLessThan(side!.hp);
});
it('Lid Larcenists deploy three independent one-hit guards',()=>{
 const s=new Simulation({seed:39,decks:[deck(lids),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 force(s,lids,0,6.2,17);
 s.step();
 const pack=s.entities.filter(e=>e.card===lids);
 expect(pack).toHaveLength(3);
 expect(pack.every(e=>e.lidReady)).toBe(true);
 const [a]=s.debugSpawn(1,'laserDrone',6.2,18.8);
 a!.speed=0;
 const popped:number[]=[];
 for(let i=0;i<105;i++){
  s.step();for(const e of s.events)if(e.type==='lid-pop')popped.push(e.id);
 }
 expect(popped.length).toBeGreaterThan(0);
 expect(new Set(popped).size).toBe(popped.length);
 expect(popped.every(id=>pack.some(e=>e.id===id&&!e.lidReady))).toBe(true);
});
it('Bellhop builds a visible straight-run charge before its first directional gong',()=>{
 const s=new Simulation({seed:39,decks:[deck(bell),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 s.debugSpawn(0,bell,8.3,10);
 const [front]=s.debugSpawn(1,'mechTitan',8.3,15.5);
 const [side]=s.debugSpawn(1,'mechTitan',9.48,16.52);
 for(const d of [front,side]){d!.disabled=1000;d!.speed=0;}
 const hits:string[]=[];
 for(let i=0;i<165;i++){
  s.step();for(const ev of s.events)if(ev.type==='momentum'&&ev.card===bell)hits.push(ev.phase);
  if(hits.includes('impact'))break;
 }
 expect(hits).toEqual(['armed','impact']);
 expect(side!.hp).toBeLessThan(side!.maxHp);
});
it('Jet-Rink stores its turn only after travel and spends it on a subsequent hit',()=>{
 const s=new Simulation({seed:39,decks:[deck(jet),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 const [j]=s.debugSpawn(0,jet,8.3,10);
 const [t]=s.debugSpawn(1,'mechTitan',8.3,15.4);
 t!.disabled=9999;t!.speed=0;
 for(let i=0;i<80&&(j!.momentum?.distance??0)<1.66;i++)s.step();
 expect(j!.momentum!.distance).toBeGreaterThan(1.6);
 t!.x=j!.x+2.6;t!.y=j!.y;
 const phases:string[]=[];
 for(let i=0;i<140;i++){s.step();for(const ev of s.events)if(ev.type==='momentum'&&ev.card===jet)phases.push(ev.phase);}
 expect(phases.slice(0,2)).toEqual(['armed','impact']);
});
it('Magma Mail gives a full route warning before the ground-only endpoint strike',()=>{
 const s=new Simulation({seed:39,decks:[deck(magma),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 const [ground]=s.debugSpawn(1,'mechTitan',7,20),[air]=s.debugSpawn(1,'laserDrone',7,20);
 for(const e of [ground,air]){e!.disabled=9999;e!.speed=0;}
 force(s,magma,0,7,20);
 const t:Array<{i:number;p:string}>=[];
 for(let i=0;i<40;i++){s.step();for(const e of s.events)if(e.type==='magma-mail')t.push({i,p:e.phase});}
 expect(t.map(v=>v.p)).toEqual(['route','impact']);
 expect(t[1]!.i-t[0]!.i).toBe(Math.round(CARDS[magma].spell!.delay * TICK_RATE));
 expect(ground!.hp).toBeLessThan(ground!.maxHp);
 expect(air!.hp).toBe(air!.maxHp);
});
it('Zeppelin’s fourth burst hits one nearby secondary target',()=>{
 const s=new Simulation({seed:39,decks:[deck(zap),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 const [ship]=s.debugSpawn(0,zap,6.2,17);
 const [head]=s.debugSpawn(1,'mechTitan',6.2,19.8);
 const [next]=s.debugSpawn(1,'mechTitan',7.3,21);
 for(const e of [head,next]){e!.disabled=9999;e!.speed=0;}
 for(let i=0;i<180&&(ship!.shots??0)<4;i++)s.step();
 expect(ship!.shots).toBe(4);
 expect(next!.hp).toBeLessThan(next!.maxHp);
 expect(s.events.find(e=>e.type==='zeppelin-charge')).toMatchObject({id:ship!.id,primaryId:head!.id,chain:{id:next!.id}});
 expect(s.events.filter(e=>e.type==='beam'&&e.signature==='zeppelin-charge')).toHaveLength(1);
});

it('releases a charged cue without a branch when no troop is close enough',()=>{
 const s=new Simulation({seed:39,decks:[deck(zap),STARTER_DECK]});
 for(const o of s.entities)o.disabled=9999;
 const [ship]=s.debugSpawn(0,zap,6.2,17);
 const [head]=s.debugSpawn(1,'mechTitan',6.2,19.8);
 head!.disabled=9999;head!.speed=0;
 for(let i=0;i<180&&(ship!.shots??0)<4;i++)s.step();
 const cue=s.events.find(e=>e.type==='zeppelin-charge');
 expect(cue).toMatchObject({id:ship!.id,primaryId:head!.id});
 expect(cue).not.toHaveProperty('chain');
 expect(s.events.filter(e=>e.type==='beam'&&e.signature==='zeppelin-charge')).toHaveLength(0);
});
