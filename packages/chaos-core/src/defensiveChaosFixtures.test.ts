import { expect, it } from 'vitest';
import { CARDS, MOD_BY_ID, type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { Simulation } from './sim';
import { bumper, whistle } from './expansionNextFixtures.testlib';
import { Bot } from './bot';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { activateDefensiveUpgradeFixture } from './defensiveChaosFixtures.testlib';
import { bumperTargets } from './expansionNextRules';

const deck=(card:CardId)=>[card,...STARTER_DECK.slice(0,7)] as CardId[];
it('registers eight fixture-only upgrades, four modern tiers per card and ignores existing tiers',()=>{
  for (const [name,id] of [['bumperworks',bumper],['whistleworks',whistle]] as const) {
    const mods=activateDefensiveUpgradeFixture(name);
    expect(CARDS[id].dev).toBe(true);
    expect(mods.map(m=>MOD_BY_ID[m]!.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
    expect(new Set(mods).size).toBe(4);
  }
});
it('Bumperworks keeps throws on-bank, supports wider rails and can hit only two extra-safe ground targets',()=>{
  const mods=activateDefensiveUpgradeFixture('bumperworks');
  const sim=new Simulation({seed:72,decks:[deck(bumper),STARTER_DECK]});
  sim.grantMod(0,mods[0]!);sim.grantMod(0,mods[1]!);sim.grantMod(0,mods[2]!);sim.grantMod(0,mods[3]!);
  const b=sim.debugSpawn(0,bumper,5.5,20)[0]!;
  expect(b.shield).toBe(0);
  expect(b.fx).toMatchObject({bumperRecover:10,bumperCushion:160,bumperThrowAdd:.65,bumperExtra:true});
  const u=(id:number,x:number,y:number,flying=false)=>({id,x,y,flying,team:1 as const,kind:'unit' as const,radius:.4,alive:true});
  const h=bumperTargets(0,b,u(10,5.5,20),[u(1,6.1,20.1,true),u(2,6.3,20.2),u(3,7.3,20.45),u(4,8.2,20.71)],b.fx.bumperThrowAdd,b.fx.bumperExtra)!;
  expect(h).toMatchObject({hit:2,extra:3,end:{x:8.65,y:20.85}});
});
it('Corner Cushion pays only for the first successful melee rebound',()=>{
  const ids=activateDefensiveUpgradeFixture('bumperworks');
  const sim=new Simulation({seed:30,decks:[deck(bumper),STARTER_DECK]});
  for(const tower of sim.entities)tower.disabled=9999;
  sim.grantMod(0,ids[1]!);
  const b=sim.debugSpawn(0,bumper,5.5,20)[0]!;
  const attacker=sim.debugSpawn(1,'streetBrawler',6.29,20)[0]!;
  b.disabled=9999;
  attacker.disabled=999;
  for(let i=0;i<15;i++)sim.step();
  expect(b.shield).toBe(0);
  expect(b.bumperCushioned).toBeUndefined();
  const contact=()=>{
    for(let i=0;i<30;i++){
      sim.step();
      if(sim.events.some(e=>e.type==='bumperworks-rebound'&&e.id===b.id))return true;
    }
    return false;
  };
  attacker.disabled=0;
  expect(contact()).toBe(true);
  expect(b.shield).toBe(160);
  expect(b.bumperCushioned).toBe(true);
  attacker.disabled=999;
  while(sim.tick<b.bumperReadyAt!)sim.step();
  b.shield=0;
  attacker.x=attacker.px=6.29;attacker.y=attacker.py=20;attacker.disabled=0;attacker.cooldown=0;
  expect(contact()).toBe(true);
  expect(b.shield).toBe(0);
});
it('Whistleworks keeps the first three stronger puffs then one finishing chord, never hurting ground',()=>{
  const mods=activateDefensiveUpgradeFixture('whistleworks');
  const sim=new Simulation({seed:111,decks:[deck(whistle),STARTER_DECK]});
  for(const o of sim.entities)o.disabled=999;
  sim.grantMod(0,mods[0]!);sim.grantMod(0,mods[1]!);sim.grantMod(0,mods[2]!);sim.grantMod(0,mods[3]!);
  const w=sim.debugSpawn(0,whistle,5.5,20)[0]!;
  const air=sim.debugSpawn(1,'laserDrone',5.5,23.25)[0]!;
  const air2=sim.debugSpawn(1,'laserDrone',5.65,24)[0]!;
  const ground=sim.debugSpawn(1,'streetBrawler',5.5,24.5)[0]!;
  for(const e of [air,air2,ground]){e.disabled=999;e.speed=0;}
  air.hp=air.maxHp=4000;air2.hp=air2.maxHp=4000;
  const groundHp=ground.hp;let firstBeam=0;let count=0;const cadence:number[]=[];
  for(let i=0;i<110&&!firstBeam;i++){
    sim.step();
    const beams=sim.events.filter(e=>e.type==='beam');
    if(sim.events.some(e=>e.type==='whistleworks-shot'&&e.id===w.id))cadence.push(w.cooldown);
    if(beams.length){firstBeam=w.shots??0;count=beams.length;}
  }
  expect(w.fx).toMatchObject({whistleFresh:3,whistleWidthAdd:.15,whistleEcho:true,whistleChoir:true});
  expect(cadence).toEqual([w.hitTicks-3,w.hitTicks-3,w.hitTicks-3,w.hitTicks]);
  expect(firstBeam).toBe(4);expect(count).toBe(2);expect(ground.hp).toBe(groundHp);
});

for(const [key,card] of [['bumperworks',bumper],['whistleworks',whistle]] as const)it(key+' verifies an ordinary replay after accepting an on-screen upgrade',()=>{
  const ids=activateDefensiveUpgradeFixture(key);
  const recorder=new ReplayRecorder({seed:183,decks:[deck(card),STARTER_DECK]});
  const a=new Bot(0,'average',189),b=new Bot(1,'average',190);
  let accepted=false;
  for(let i=0;i<6400&&!recorder.sim.result;i++){
    const sim=recorder.sim,offer=sim.players[0].offer;
    const choice=offer?.options.findIndex(id=>ids.includes(id))??-1;
    if(offer&&choice>=0&&choice<=2){
      sim.queue({tick:sim.tick,type:'pickMod',team:0,offerId:offer.id,choice:choice as 0|1|2});
    }
    for(const cmd of a.think(sim))if(cmd.type!=='pickMod'||choice<0)sim.queue(cmd);
    for(const cmd of b.think(sim))sim.queue(cmd);
    recorder.step();
    accepted ||= sim.players[0].mods[card]?.some(id=>ids.includes(id))===true;
  }
  expect(accepted).toBe(true);
  expect(playReplay(decodeReplay(encodeReplay(recorder.finish()))).ok).toBe(true);
});
