// End-to-end with the local Worker and normal authenticated game operations.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@games/chaos-online';
import {
  Bot, Simulation, BOT_PRESETS, BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, MAX_MATCH_TICKS,
  deckLevels, newProfile, profileFromProgress, STARTER_DECK, towerLevel, type BotMatchRecord,
  type CardId, type Profile, type ServerProgress,
} from '@games/chaos-core';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async()=>{relay=await startLocalRelay(8828,{API_PER_IP:1000,BATTLE_PACE:0,MIGRATE_BEFORE:9e15,CARD_MASTERY:1});},120000);
afterAll(()=>relay?.stop());
const hex=(n:number)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const api=async(path:string,body:object)=>{
  const res=await fetch(relay.url+path,{method:'POST',body:JSON.stringify({cv:PROTOCOL_VERSION,...body})});
  return {status:res.status,body:await res.json() as Record<string,unknown>};
};

function match(p:Profile, seed:number, botTrophies:number){
  const base={v:BOT_MATCH_VERSION,seed,botTrophies,deck:p.deck,levels:deckLevels(p),towerLevel:towerLevel(p)};
  const {options,bot}=botMatchOptions(base), sim=new Simulation(options);
  const brains=[new Bot(0,BOT_PRESETS.strong,seed^123),new Bot(1,bot.skill,botBrainSeed(seed))];
  const plays:Partial<Record<CardId,number>>={};
  while(!sim.result&&sim.tick<MAX_MATCH_TICKS){
    for(const b of brains)for(const c of b.think(sim))sim.queue(c);
    sim.step();
    for(const e of sim.events)if(e.type==='played'&&e.seat===0)plays[e.card]=Math.min(16,(plays[e.card]??0)+1);
  }
  const r=sim.result!;
  const record:BotMatchRecord={...base,commands:sim.log.filter(c=>c.team===0).map(c=>({...c})),result:{winner:r.winner,stars:r.stars,tick:r.tick}};
  return {record,plays};
}

it('credits accepted deployments through direct and signed sync matches, and leaves offline plays untouched',async()=>{
  const a={id:hex(16),key:hex(32)}, p=newProfile(6);
  p.tutorial='done';p.level=14;p.deck=[...STARTER_DECK];
  for(const card of p.deck)p.cards[card]={level:10,count:0};
  expect((await api('/api/sync',{...a,ops:[],migrate:p})).status).toBe(200);
  const mastery=(card:CardId,action='read',star?:number)=>api('/api/card-mastery',{...a,card,action,star});
  expect((await mastery('scrapBot')).body).toMatchObject({card:'scrapBot',plays:0,wins:0,claimed:0,star:0});
  expect((await mastery('scrapBot','claim')).status).toBe(409);
  expect((await mastery('scrapBot','equip',1)).status).toBe(409);

  const offline=match(p,43191,0);
  expect((await api('/api/sync',{...a,ops:[{t:'battle',tz:0,at:Date.now(),record:offline.record}]})).body.rejected).toEqual([]);
  expect((await mastery('scrapBot')).body).toMatchObject({plays:0,wins:0});
  const tally:Partial<Record<CardId,{plays:number;wins:number}>>={};
  for (const viaSync of [false,true]){
    const before=await api('/api/sync',{...a,ops:[]});
    const signed=(await api('/api/match',a)).body as unknown as {match:string;seed:number;botTrophies:number};
    const battle=match(profileFromProgress(before.body.progress as ServerProgress),signed.seed,signed.botTrophies);
    if(viaSync) expect((await api('/api/sync',{...a,ops:[{t:'battle',tz:0,at:Date.now(),match:signed.match,record:battle.record}]})).body.rejected).toEqual([]);
    else expect((await api('/api/result',{...a,match:signed.match,record:battle.record})).body.verified).toBe(true);
    for(const [id,plays] of Object.entries(battle.plays)){
      const card=id as CardId,v=tally[card]??{plays:0,wins:0};
      v.plays+=plays;v.wins+=Number(battle.record.result.winner===0);tally[card]=v;
    }
    expect(Object.keys(battle.plays).length).toBeGreaterThan(0);
    expect((await api('/api/result',{...a,match:signed.match,record:battle.record})).status).toBe(404);
    for(const card of p.deck)expect((await mastery(card)).body).toMatchObject(tally[card]??{plays:0,wins:0});
  }
},120000);

it('projects only a legitimately earned equipped star into both ranked and friend loadouts',async()=>{
  const owner={id:hex(16),key:hex(32)}, guest={id:hex(16),key:hex(32)};
  const migrated=newProfile(42);migrated.tutorial='done';migrated.level=14;migrated.deck=[...STARTER_DECK];
  for(const card of migrated.deck)migrated.cards[card]={level:10,count:0};
  expect((await api('/api/sync',{...owner,ops:[],migrate:migrated})).status).toBe(200);
  const cards=STARTER_DECK.slice();
  const read=async(action='read',star?:number)=>api('/api/card-mastery',{...owner,card:'scrapBot',action,star,deck:cards});
  expect((await read('loadout')).body).toMatchObject({masteryStars:{}});
  expect((await read('equip',1)).status).toBe(409);
  let tally:Record<string,unknown>={};
  for(let i=0;i<25;i++){
    const synced=await api('/api/sync',{...owner,ops:[]});
    const signed=(await api('/api/match',{...owner,deck:cards})).body as unknown as {match:string;seed:number;botTrophies:number};
    const result=match(profileFromProgress(synced.body.progress as ServerProgress),signed.seed,signed.botTrophies);
    expect((await api('/api/result',{...owner,match:signed.match,record:result.record})).body.verified).toBe(true);
    tally=(await read()).body;
    if(Number(tally.plays)>=20&&Number(tally.wins)>=3)break;
  }
  expect(tally).toEqual(expect.objectContaining({plays:expect.any(Number),wins:expect.any(Number)}));
  expect(Number(tally.plays)).toBeGreaterThanOrEqual(20);
  expect(Number(tally.wins)).toBeGreaterThanOrEqual(3);
  expect((await read('claim')).body).toMatchObject({claimed:1,coins:100});
  expect((await read('equip',1)).body).toMatchObject({star:1});
  expect((await read('loadout')).body).toMatchObject({masteryStars:{scrapBot:1}});
  expect((await api('/api/match',{...owner,deck:cards})).body).toMatchObject({masteryStars:{scrapBot:1}});
  expect((await api('/api/sync',{...guest,ops:[],migrate:migrated})).status).toBe(200);
  expect((await api('/api/card-mastery',{...guest,action:'loadout',deck:cards})).body).toMatchObject({masteryStars:{}});

  const wire=(path:string, auth:typeof owner,name:string,mode:'create'|'join')=>{
    const socket=new WebSocket(relay.url.replace('http','ws')+path+'?device='+name);
    const queue:Array<Record<string,unknown>>=[];
    socket.onmessage=e=>queue.push(JSON.parse(String(e.data)) as Record<string,unknown>);
    socket.onopen=()=>socket.send(JSON.stringify({type:'hello',v:PROTOCOL_VERSION,mode,name,deck:cards,account:auth}));
    const wait=async(type:string)=>{
      const stop=Date.now()+15_000;
      while(Date.now()<stop){
        const entry=queue.find(m=>m.type===type);
        if(entry)return entry;
        await new Promise(r=>setTimeout(r,25));
      }
      throw Error('No relay '+type+'; last '+queue.map(m=>m.type).slice(-5).join(','));
    };
    return {socket,wait};
  };
  const a=wire('/ws/create',owner,'Master','create');
  try{
    const room=await a.wait('room');
    const b=wire('/ws/join/'+String(room.code),guest,'Visitor','join');
    try{
      const [startA,startB]=await Promise.all([a.wait('start'),b.wait('start')]);
      expect(startA.masteryStars).toEqual([{scrapBot:1},{}]);
      expect(startB.masteryStars).toEqual(startA.masteryStars);
      expect(startA.options).not.toHaveProperty('masteryStars');
      expect(startA.options).toEqual(startB.options);
    }finally{b.socket.close();}
  }finally{a.socket.close();}
},180000);
