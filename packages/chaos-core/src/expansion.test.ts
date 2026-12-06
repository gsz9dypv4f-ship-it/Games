import { describe, expect, it } from 'vitest';
import { ARENA, onBridge } from './arena';
import { CARD_IDS, CARDS, EXPANSION_CARD_IDS, type CardId } from './balance';
import { ARENAS, newProfile } from './economy';
import { hashCode, redeemCode } from './codes';
import { Simulation, type Entity, type SimEvent } from './sim';
import { ReplayRecorder, playReplay, decodeReplay, encodeReplay } from './replay';

const deck=(c:CardId)=>[c,...CARD_IDS.filter(x=>x!==c&&CARDS[x].rarity!=='mythic'&&CARDS[x].rarity!=='god').slice(0,7)];
const match=(card:CardId)=>{const s=new Simulation({seed:3,decks:[deck(card),deck('mechTitan')]});for(const t of s.entities)t.disabled=9999;return s;};
const scan=(s:Simulation,steps:number)=>{const events:SimEvent[]=[];for(let i=0;i<steps;i++){s.step();events.push(...s.events);}return events.filter(e=>e.type==='expansionFx');};
const spawn=(s:Simulation,team:0|1,card:CardId,x:number,y:number)=>s.debugSpawn(team,card,x,y)[0];
const hold=(t:Entity)=>{ t.disabled=9999;t.speed=0;return t; };
const grant=(s:Simulation,c:CardId)=>{for(const m of CARDS[c].modifiers)s.grantMod(0,m.id);};

describe('selected expansion cards',()=>{
 it('unlocks each in exactly one arena and all 32 real upgrades are unique',()=>{
   const p=newProfile(3);
   expect(redeemCode(p,'test-all',[{hash:hashCode('test-all'),reward:{type:'allCards'},repeatable:true}],1000).ok).toBe(true);
   for(const c of EXPANSION_CARD_IDS){
     expect(ARENAS.filter(a=>a.cards.includes(c))).toHaveLength(1);
     expect(p.cards[c]?.level).toBe(1);
     expect(CARDS[c].modifiers.map(m=>m.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
   }
   expect(new Set(EXPANSION_CARD_IDS.flatMap(c=>CARDS[c].modifiers.map(m=>m.id))).size).toBe(32);
 });
 it('Worldsplitter telegraphs, travels, shoves a smaller troop and ignores air',()=>{
    const s=match('riftjawLeviathan');
    const r=spawn(s,0,'riftjawLeviathan',8,10), small=hold(spawn(s,1,'streetBrawler',8,13)), ground=hold(spawn(s,1,'mechTitan',9,15)), air=hold(spawn(s,1,'laserDrone',8,15)); r.disabled=0;
    s.setEnergy(0,10);
    s.queue({type:'ability',team:0,card:'riftjawLeviathan',tick:0,x:8,y:15});
    const early=scan(s,9);
    expect(r.y).toBe(10);
    expect(early.some(e=>e.cue==='windup')).toBe(true);
    const after=scan(s,12);
    expect(after.find(e=>e.cue==='impact')?.y).toBe(15);
    expect(ground.hp).toBeLessThan(ground.maxHp);
    expect(small.x).not.toBe(8);
    expect(air.hp).toBe(air.maxHp);
 });
 it('Pinball uses distinct targets with faster successive bounces',()=>{
    const s=match('pinballPunk');grant(s,'pinballPunk');const p=spawn(s,0,'pinballPunk',8,10);
    const foes=[11,12.75,14.5,16.25,18].map(y=>hold(spawn(s,1,'streetBrawler',8,y)));
    const air=hold(spawn(s,1,'laserDrone',8.3,13));
    const fx=scan(s,55).filter(e=>e.cue==='bounce');
    expect(fx.slice(0,4).map(e=>e.targetId)).toEqual(foes.slice(1).map(t=>t.id));expect(air.hp).toBe(air.maxHp);expect(p.y).toBeGreaterThan(10);
 });
 it('Gorilla catches and returns a projectile but not every shot',()=>{
    const s=match('grudgeGorilla');const g=spawn(s,0,'grudgeGorilla',8,11), shooter=spawn(s,1,'laserDrone',10.8,13);
    g.speed=0;shooter.speed=0;shooter.range=5;
    const fx=scan(s,95);
    expect(fx.filter(e=>e.cue==='catch')).toHaveLength(1);
    expect(fx.some(e=>e.cue==='return'&&e.targetId===shooter.id)).toBe(true);
    expect(shooter.hp).toBeLessThan(shooter.maxHp);
    expect(g.hp).toBeLessThan(g.maxHp);
 });
 it('Duchess charges toward a building and clips its front line',()=>{
   const s=match('wreckingDuchess');grant(s,'wreckingDuchess');
   const d=spawn(s,0,'wreckingDuchess',8,11);
   const b=hold(spawn(s,1,'turret',8,17)), other=hold(spawn(s,1,'streetBrawler',9.5,17));
   const hits=scan(s,155).filter(e=>e.cue==='impact');
   expect(hits.some(e=>e.targetId===b.id)).toBe(true);
   expect(other.hp).toBeLessThan(other.maxHp);
   expect(d.y).toBeGreaterThan(11);
 });
 it('Mimic copies weakened basic attack stats and then restores its own',()=>{
    const s=match('mimicMuncher');
    const e=spawn(s,0,'mimicMuncher',8,11),t=hold(spawn(s,1,'hacker',8,12.2));e.speed=0;t.hp=Math.round(t.maxHp*.4);
    const base=[e.damage,e.range,e.hitTicks];const fx=scan(s,25);
    expect(fx.some(e=>e.cue==='borrow'&&e.targetId===t.id)).toBe(true);
    expect(e.range).toBeGreaterThan(base[1]);expect(e.fx.mindHackMaxHp).toBeUndefined();t.alive=false;
    scan(s,90);expect([e.damage,e.range,e.hitTicks]).toEqual(base);
 });
 it('Bakery hits on both passes but only clips flyers outbound',()=>{
   const s=match('boomerangBakery');const b=spawn(s,0,'boomerangBakery',8,10), ground=hold(spawn(s,1,'mechTitan',8.3,15)), air=hold(spawn(s,1,'laserDrone',7.85,14.6));b.cooldown=0;
   const e=scan(s,32);
   expect(e.some(x=>x.cue==='impact'&&x.targetId===ground.id&&x.step===0)).toBe(true);
   expect(e.some(x=>x.cue==='impact'&&x.targetId===ground.id&&x.step===1)).toBe(true);
   expect(e.filter(x=>x.cue==='impact'&&x.targetId===air.id).map(x=>x.step)).toEqual([0]);
 });
 it('Caldera makes five marks, catches a ground target once and never catches airborne',()=>{
   const s=match('floorIsLava');const caldera=CARDS.floorIsLava.modifiers.at(-1)!;s.grantMod(0,caldera.id);
   const t=hold(spawn(s,1,'mechTitan',8,15)), air=hold(spawn(s,1,'laserDrone',8.8,15));
   s.debugSpawn(0,'floorIsLava',8,15);
   expect(scan(s,48).filter(e=>e.cue==='erupt')).toHaveLength(5);
   expect(t.maxHp-t.hp).toBe(CARDS.floorIsLava.spell!.damage);
   expect(air.hp).toBe(air.maxHp);
 });
 it('Siren chooses three closest eligible foes and actually turns their movement',()=>{
   const s=match('uTurnSiren');
   const ground=[6.6,8,9.4,11].map(x=>spawn(s,1,'streetBrawler',x,15));
   const ally=hold(spawn(s,0,'mechTitan',5.7,16.7)), air=hold(spawn(s,1,'laserDrone',10.8,13)), building=hold(spawn(s,1,'turret',9.5,13));
   for (const t of ground) {t.dirX=0;t.dirY=-1;}
   s.debugSpawn(0,'uTurnSiren',8,15);
   expect(ground.map(t=>!!t.sirenTurn)).toEqual([true,true,true,false]);
   const ys=ground.slice(0,3).map(t=>t.y);scan(s,5);
   expect(ground.slice(0,3).every((t,i)=>t.y>ys[i])).toBe(true);
   expect([ally,air,building].every(t=>!t.sirenTurn&&t.hp===t.maxHp)).toBe(true);
 });
 it('a reversed troop finds the bridge rather than crossing open water or staying stuck',()=>{
   const s=match('uTurnSiren');
   const bx=ARENA.bridges[0], x=bx+ARENA.bridgeHalfWidth+1.2, y=ARENA.riverMax+.3;
   const foe=spawn(s,1,'streetBrawler',x,y);
   foe.dirX=0;foe.dirY=1;
   s.debugSpawn(0,'uTurnSiren',x,y);
   expect(foe.sirenTurn).toBeTruthy();
   scan(s,13);
   expect(foe.x).toBeLessThan(x);
   scan(s,8);
   expect(foe.y).toBeLessThan(ARENA.riverMax);
   expect(onBridge(foe.x)).toBe(true);
   scan(s,30);
   expect(foe.sirenTurn).toBeUndefined();
 });
 it('replays deterministic new-card moves in the compact representation',()=>{
   const opts={seed:3,decks:[deck('floorIsLava'),deck('uTurnSiren')]};
   const rec=new ReplayRecorder(opts);
   let cast=false;
   for(let i=0;i<750;i++){
     const sim=rec.sim;
     if(!cast && sim.players[0].hand.includes('floorIsLava') && sim.canPlay(0,'floorIsLava',8,10).ok){
       sim.queue({type:'play',team:0,card:'floorIsLava',tick:i,x:8,y:10});
       cast=true;
     }else if(!cast){
       const card=sim.players[0].hand.find(c=>sim.canPlay(0,c,8,10).ok);
       if(card) sim.queue({type:'play',team:0,card,tick:i,x:8,y:10});
     }
     rec.step();
   }
   expect(cast).toBe(true);
   const replay=decodeReplay(encodeReplay(rec.finish()));
   expect(replay.commands.some(c=>c.type==='play'&&c.card==='floorIsLava')).toBe(true);
   expect(playReplay(replay).ok).toBe(true);
 });
});
