// Real Worker/Directory route test: every crown and reward comes from server-checked matches.
import { afterAll,beforeAll,expect,it } from 'vitest';
import { PROTOCOL_VERSION } from '@games/chaos-online';
import { Bot,Simulation,BOT_PRESETS,BOT_MATCH_VERSION,botBrainSeed,botMatchOptions,MAX_MATCH_TICKS,deckLevels,
  newProfile,profileFromProgress,STARTER_DECK,towerLevel,type BotMatchRecord,type Profile,type ServerProgress,
} from '@games/chaos-core';
import { startLocalRelay,type LocalRelay } from './local';
let relay:LocalRelay;
const epoch=new Date(Date.now()-3*86_400_000).toISOString().slice(0,10);
beforeAll(async()=>{
  relay=await startLocalRelay(8808,{API_PER_IP:1000,BATTLE_PACE:0,MIGRATE_BEFORE:9e15,SEASON_START_UTC:epoch});
},120000);
afterAll(()=>relay?.stop());
const hex=(n:number)=>[...crypto.getRandomValues(new Uint8Array(n))].map(n=>n.toString(16).padStart(2,'0')).join('');
const account=()=>({id:hex(16),key:hex(32)});
async function api(path:string,body:object){
 const r=await fetch(relay.url+path,{method:'POST',body:JSON.stringify({cv:PROTOCOL_VERSION,...body})});
 return {status:r.status,body:await r.json() as Record<string,unknown>};
}
function actualRecord(p:Profile,seed:number,botTrophies:number):BotMatchRecord {
 const base={v:BOT_MATCH_VERSION,seed,botTrophies,deck:p.deck,levels:deckLevels(p),towerLevel:towerLevel(p)};
 const {options,bot}=botMatchOptions(base),s=new Simulation(options);
 const bots=[new Bot(0,BOT_PRESETS.strong,seed^0x0f42),new Bot(1,bot.skill,botBrainSeed(seed))];
 s.runToEnd(sim=>{for(const b of bots)for(const c of b.think(sim))sim.queue(c);},MAX_MATCH_TICKS);
 const result=s.result!;
 return {...base,commands:s.log.filter(c=>c.team===0).map(c=>({...c})),result:{winner:result.winner,stars:result.stars,tick:result.tick}};
}
it('authenticates season reads and claims, verifies seeded crowns once, and commits the earned first prize',async()=>{
 const health=(await (await fetch(relay.url+'/health')).json()) as {features?:{seasonPass?:boolean}};
 expect(health.features?.seasonPass).toBe(true);
 const events=(await (await fetch(relay.url+'/events')).json()) as {features?:{seasonPass?:boolean};rules?:unknown};
 expect(events.features?.seasonPass).toBe(true);
 expect(events.rules).toBeTruthy();
 const a=account(),src=newProfile(18);
 src.tutorial='done';src.level=14;src.deck=[...STARTER_DECK];
 for(const card of STARTER_DECK)src.cards[card]={level:10,count:0};
 expect((await api('/api/sync',{...a,migrate:src,ops:[]})).status).toBe(200);
 expect((await api('/api/season-pass',{...a,key:hex(32),action:'read'})).status).toBe(403);
 const before=await api('/api/season-pass',{...a,action:'read',crowns:90,tz:840});
 expect(before.body.current).toMatchObject({crowns:0,claimed:[]});
 const season=(before.body.window as {id:number}).id;
 expect((await api('/api/season-pass',{...a,action:'claim',season,milestone:2,crowns:90})).status).toBe(409);
 // An ordinary offline seed can still apply as ordinary gameplay, but gives no timed Season Pass crowns.
 const offline=actualRecord(src,488021,0);
 const result=await api('/api/sync',{...a,ops:[{t:'battle',tz:0,at:Date.now(),record:offline}]});
 expect(result.status).toBe(200);
 expect((await api('/api/season-pass',{...a,action:'read'})).body.current).toMatchObject({crowns:0});
 let verifiedCrowns=0;
 for(let n=0;n<4&&verifiedCrowns<2;n++){
   const syn=await api('/api/sync',{...a,ops:[]});
   const p=profileFromProgress(syn.body.progress as ServerProgress);
   const match=(await api('/api/match',{...a,trophies:0})).body as unknown as {match:string;seed:number;botTrophies:number};
   const record=actualRecord(p,match.seed,match.botTrophies);
   const valid=await api('/api/result',{...a,match:match.match,record,crowns:90});
   expect(valid.body.verified).toBe(true);
   expect((await api('/api/result',{...a,match:match.match,record})).status).toBe(404);
   verifiedCrowns+=record.result.stars[0];
 }
 expect(verifiedCrowns).toBeGreaterThanOrEqual(2);
 expect((await api('/api/season-pass',{...a,action:'read'})).body.current).toMatchObject({crowns:verifiedCrowns});
 const old=await api('/api/sync',{...a,ops:[]});
 const p=profileFromProgress(old.body.progress as ServerProgress);
 const next=(await api('/api/match',{...a})).body as unknown as {match:string;seed:number;botTrophies:number};
 const syncedRecord=actualRecord(p,next.seed,next.botTrophies);
 const synced=await api('/api/sync',{...a,ops:[{t:'battle',match:next.match,at:Date.now(),tz:0,record:syncedRecord}]});
 expect(synced.body.rejected).toEqual([]);
 expect((await api('/api/season-pass',{...a,action:'read'})).body.current).toMatchObject({crowns:verifiedCrowns+syncedRecord.result.stars[0]});
 const mid=await api('/api/sync',{...a,ops:[]});
 const won=await api('/api/season-pass',{...a,action:'claim',season,milestone:2});
 expect(won.status).toBe(200);
 expect((await api('/api/season-pass',{...a,action:'claim',season,milestone:2})).status).toBe(409);
 const actual=await api('/api/sync',{...a,ops:[]});
 expect((actual.body.progress as ServerProgress).coins-(mid.body.progress as ServerProgress).coins).toBe(150);
},120000);
