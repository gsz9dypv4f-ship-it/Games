import { describe, expect,it } from 'vitest';
import { encodeReplay, REPLAY_VERSION, Simulation, type SimOptions } from '@games/chaos-core';
import { localReplay, makeReplayRunner, readHistory, recordHistory, type HistoryEntry } from './matchHistory';

const store = () => {
  const map = new Map<string,string>();
  return { getItem: (k:string) => map.get(k) ?? null, setItem:(k:string,v:string)=>void map.set(k,v) };
};
const row = (n:number):HistoryEntry => ({id:'id-'+n,when:n,opponent:'Opponent',source:'local',verified:false,team:0,result:'win'});
describe('private history',()=>{
  it('keeps only the newest twenty entries and never crosses account scopes',()=>{
    const s=store();
    for(let i=1;i<=25;i++) recordHistory('alice',row(i),s);
    expect(readHistory('alice',s).map(e=>e.when)).toEqual(Array.from({length:20},(_,i)=>25-i));
    expect(readHistory('bob',s)).toEqual([]);
    expect(readHistory(undefined,s)).toEqual([]);
  });
  it('updates a single server result, but local rows never become server verified',()=>{
    const s=store();
    const e={...row(4),source:'online' as const};
    recordHistory('alice',{...e,verified:false},s);
    recordHistory('alice',{...e,when:17,verified:true,replay:'payload'},s);
    expect(readHistory('alice',s)).toEqual([{...e,verified:true,replay:'payload'}]);
    recordHistory('alice',{...row(7),verified:true},s);
    expect(readHistory('alice',s)[0].verified).toBe(false);
  });
  it('silently handles disabled storage and ignores malformed rows',()=>{
    const bad=()=>{throw new Error('blocked');};
    const s={getItem:bad,setItem:bad};
    expect(readHistory('alice',s)).toEqual([]);
    expect(()=>recordHistory('alice',row(7),s)).not.toThrow();
    expect(readHistory('alice',{getItem:()=>JSON.stringify(['broken',row(4)])})).toEqual([row(4)]);
  });
});
describe('replay adapter',()=>{
  const deck=['scrapBot','laserDrone','streetBrawler','alienSwarm','mechTitan','turret','plasmaBomb','freezePulse'] as SimOptions['decks'][0];
  it('preserves timeline and actual final checkpoint, playing in slices',()=>{
    const options:SimOptions={seed:91,decks:[deck,deck]};
    const sim=new Simulation(options);
    for(let i=0;i<60;i++)sim.step();
    const runner=makeReplayRunner(localReplay(sim,options));
    expect(runner.run(12)).toBeNull();
    expect(runner.sim.tick).toBe(12);
    const verdict=runner.run(48);
    expect(verdict?.ok).toBe(true);
    expect(runner.sim.hash()).toBe(sim.hash());
  });
  it('continues to watch a v4 local history replay without an evolution slot',()=>{
    const options:SimOptions={seed:91,decks:[deck,deck]};
    const sim=new Simulation(options);
    for(let i=0;i<80;i++)sim.step();
    const v4=encodeReplay({v:4,options,commands:sim.log,checkpoints:[{tick:sim.tick,hash:sim.hash()}],result:sim.result,ticks:sim.tick});
    const restored=makeReplayRunner(v4).run();
    expect(restored?.ok).toBe(true);
    expect(restored?.sim.hash()).toBe(sim.hash());
  });
  it('rejects unsupported rules versions and invalid timeline sizes',()=>{
    const options:SimOptions={seed:1,decks:[deck,deck]};
    expect(()=>makeReplayRunner(encodeReplay({v:REPLAY_VERSION-2,options,commands:[],checkpoints:[],result:null,ticks:20}))).toThrow(/version/i);
    expect(()=>makeReplayRunner(encodeReplay({v:REPLAY_VERSION,options,commands:[],checkpoints:[],result:null,ticks:0}))).toThrow(/timeline/i);
  });
});
