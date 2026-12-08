import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newProfile, progressOf, TROPHY_ROAD } from '@games/chaos-core';
import { api } from './account';
import { ProgressSync } from './progressSync';

vi.mock('./account',()=>({api:vi.fn(),apiBase:()=>'/local-test',isError:(data:unknown)=>!!(data as {error?:string})?.error}));

const frontier=TROPHY_ROAD.findIndex(m=>m.verified && m.reward.type==='arena');
const target=TROPHY_ROAD[frontier]!.trophies;
function setup(){
  const p=newProfile(42,'Road Runner');
  p.account={id:'0'.repeat(32),key:'1'.repeat(64),vtrophies:target};
  const sync=new ProgressSync();
  sync.init(p,()=>{});
  const reply=(claimed:boolean,n=0,trophies=target)=>{
    const progress=structuredClone(progressOf(p));
    progress.road.claimed=claimed?[frontier]:[];
    return {progress,ver:2,applied:n,rejected:[],now:0,migrated:false,cut:[],vtrophies:trophies,rank:null};
  };
  return {p,sync,reply};
}
beforeEach(()=>{
  vi.useFakeTimers();
  const store=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)});
  vi.stubGlobal('addEventListener',vi.fn());
  vi.mocked(api).mockReset();
});
afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('waits for the relay before showing a verified arena unlock',async()=>{
  const {p,sync,reply}=setup();
  let answer!:(v:ReturnType<typeof reply>)=>void;
  vi.mocked(api).mockResolvedValueOnce(reply(false)).mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
  const pending=sync.confirmRoadReward(frontier);
  for(let i=0;i<8&&!answer;i++)await Promise.resolve();
  expect(vi.mocked(api)).toHaveBeenCalledTimes(2);
  expect(vi.mocked(api).mock.calls[1]![2]).toMatchObject({ops:[{t:'road',i:frontier}]});
  expect(p.road.claimed).not.toContain(frontier);
  answer(reply(true,1));
  expect(await pending).toBe('confirmed');
  expect(p.road.claimed).toContain(frontier);
});
it('drops a refused verified claim without showing success on high device trophies',async()=>{
  const {p,sync,reply}=setup();
  p.trophies=p.bestTrophies=target+100;
  vi.mocked(api).mockResolvedValueOnce(reply(false)).mockResolvedValueOnce({...reply(false,1,target-1),rejected:[{i:0,reason:'not ready'}]});
  expect(await sync.confirmRoadReward(frontier)).toBe('locked');
  expect(p.road.claimed).not.toContain(frontier);
  expect(p.account?.vtrophies).toBe(target-1);
  expect(sync.info().waiting).toBe(0);
});
it('retains an offline claim without locally granting it on retry',async()=>{
  const {p,sync,reply}=setup();
  vi.mocked(api).mockResolvedValueOnce(reply(false)).mockResolvedValueOnce({error:'local test offline'});
  expect(await sync.confirmRoadReward(frontier)).toBe('waiting');
  expect(p.road.claimed).not.toContain(frontier);
  expect(sync.info().waiting).toBe(1);
  vi.mocked(api).mockResolvedValueOnce(reply(false));
  await sync.sync();
  expect(p.road.claimed).not.toContain(frontier);
  expect(sync.info().waiting).toBe(1);
  vi.mocked(api).mockResolvedValueOnce(reply(true,1));
  await sync.sync();
  expect(p.road.claimed).toContain(frontier);
  expect(sync.info().waiting).toBe(0);
});
