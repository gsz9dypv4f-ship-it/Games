import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Bot, botController } from './bot';
import { SUNNY_WIDE_GEOMETRY } from './arenaSpec';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { Simulation, MAX_MATCH_TICKS, type SimOptions } from './sim';

const starter = ['scrapBot','alienSwarm','streetBrawler','laserDrone','turret','plasmaBomb','freezePulse','raptorRider'] satisfies SimOptions['decks'][number];
const ordinary = { seed: 22, decks: [starter, starter] } satisfies SimOptions;
const wide = () => new Simulation(ordinary, SUNNY_WIDE_GEOMETRY.geometryId);

describe('local Sunny Park geometry opt-in', () => {
  it('isolates authoritative deploy placement, movement, and card geometry', () => {
    const stock = new Simulation(ordinary), expanded = wide();
    expect([stock.entities.length, expanded.entities.length]).toEqual([6,6]);
    expect(expanded.entities.map(({x,y})=>[x,y])).toEqual([[16.5,5.5],[6.6,11.75],[26.4,11.75],[16.5,54.5],[6.6,48.25],[26.4,48.25]]);
    expect(stock.canDeployAnywhereAt(6.6,28.5)).toBe(true);
    expect(expanded.canDeployAnywhereAt(6.6,28.5)).toBe(false);
    expect(expanded.canDeployUnitAt(0,31,26)).toBe(true);
    expect(stock.canDeployUnitAt(0,31,26)).toBe(false);
    expect(expanded.cardGeometry.stampSlamMarks(0,{x:8,y:56},0)[0].y).toBeGreaterThan(52);
    expect(stock.cardGeometry.stampSlamMarks(0,{x:8,y:56},0)).toEqual([]);
    expect(expanded.cardGeometry.clippedBankStep({x:8,y:24},0,1,10,.5,[]).y).toBe(28);
    expect(stock.cardGeometry.clippedBankStep({x:8,y:24},0,1,10,.5,[]).y).toBe(25);
    let probes=0;
    for(const sim of [stock,expanded]) for(const team of [0,1] as const) for(const lane of [0,1] as const) {
      const s=new Simulation(ordinary,sim===expanded?SUNNY_WIDE_GEOMETRY.geometryId:undefined);
      const a=s.arena, b=a.spec.bridges[lane], home=a.towerSpots(team)[lane+1].y;
      const [e]=s.debugSpawn(team,'raptorRider',b+(lane===0?2:-2),home+(team===0?4:-4));
      let crossed=false;
      for(let tick=0;tick<600&&e.alive;tick++){
        s.step();
        if(a.inRiver(e.y))expect(a.onBridge(e.x)).toBe(true);
        if(team===0 ? e.y>a.spec.riverMax : e.y<a.spec.riverMin){crossed=true;break;}
      }
      expect(crossed).toBe(true);probes++;
    }
    expect(probes).toBe(8);
  });
  it('requires explicit opt-in and runs full reproducible wide bot matches interleaved with stock', () => {
    const named={...ordinary,geometryId:SUNNY_WIDE_GEOMETRY.geometryId};
    expect(new Simulation(named).arena.spec.width).toBe(29);
    expect(()=>new Simulation({...ordinary,tutorialPractice:true},SUNNY_WIDE_GEOMETRY.geometryId)).toThrow(/only explicit local/);
    expect(()=>new Simulation({...ordinary,decks:[starter,starter,starter,starter]},SUNNY_WIDE_GEOMETRY.geometryId)).toThrow(/only explicit local/);
    const sims=[wide(),new Simulation(ordinary),wide()];
    const bots=()=>botController([new Bot(0,'strong',11),new Bot(1,'strong',12)]);
    const controls=sims.map(bots);
    for(let t=0;t<MAX_MATCH_TICKS&&sims.some(s=>!s.result);t++) for(const [i,s] of sims.entries()) {
      if(s.result) continue;
      controls[i](s);s.step();
    }
    expect(sims.every(s=>s.result&&s.log.length>20)).toBe(true);
    expect(sims[0].hash()).toBe(sims[2].hash());
    expect(sims[0].log).toEqual(sims[2].log);
    expect(sims[0].hash()).not.toBe(sims[1].hash());
    const reused = new Bot(1,'strong',12);
    const bp = reused.snapshot();
    for(const sim of [sims[0],sims[1],wide(),new Simulation(ordinary)]){
      reused.restore(bp);
      const other = new Bot(1,'strong',12);
      expect(reused.think(sim)).toEqual(other.think(sim));
    }
    expect(sims.slice(0,2).map(s=>({width:s.arena.spec.width,tick:s.tick,hash:s.hash(),commands:s.log.length}))).toEqual([
      {width:33,tick:4074,hash:'149ee455',commands:79},
      {width:29,tick:4553,hash:'20773c7b',commands:92},
    ]);
  });
  it('preserves exact encoded stock v7 fixture and dispatches it onto stock', () => {
    const record=new ReplayRecorder({seed:20261201,decks:[
      ['octoOverlord','mechTitan','rocketKid','meteorStrike','ratPack','teslaCoil','freezePulse','hacker'],
      ['junkGolem','cyberYeti','gravityWell','gooMonster','turret','alienSwarm','plasmaBomb','raptorRider'],
    ],levels:[{octoOverlord:3,mechTitan:5,rocketKid:7},{junkGolem:2,cyberYeti:4,gooMonster:6}],towerLevels:[6,5]});
    const ctrl=botController([new Bot(0,'strong',11),new Bot(1,'strong',12)]);
    while(!record.sim.result&&record.sim.tick<MAX_MATCH_TICKS){ctrl(record.sim);record.step();}
    const encoded=encodeReplay(record.finish());
    expect(createHash('sha256').update(encoded).digest('hex')).toBe('fa6ae70047472beda142ab6801484bdd762aca8c69f76d33482546e4a93d0db1');
    const checked=playReplay(decodeReplay(encoded));
    expect(checked.ok).toBe(true);
    expect(checked.sim.arena.spec.width).toBe(29);
    expect(checked.sim.hash()).toBe('a2a3aad2');
  });
});
