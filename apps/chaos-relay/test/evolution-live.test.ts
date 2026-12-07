// Real local Worker: ordinary prize actions fund an account-owned wallet.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ServerMsg } from '@games/chaos-online';
import { Bot, Simulation, BOT_MATCH_VERSION, BOT_PRESETS, MAX_MATCH_TICKS, botBrainSeed,
  botMatchOptions, deckLevels, newProfile, profileFromProgress, STARTER_DECK, towerLevel,
  type BotMatchRecord, type ChestSlot, type ServerProgress } from '@games/chaos-core';
import { startLocalRelay, type LocalRelay } from './local';
let relay: LocalRelay;
beforeAll(async () => {
  relay = await startLocalRelay(8819, { API_PER_IP:1000, MIGRATE_BEFORE:9e15, BATTLE_PACE:0, COUNTDOWN_MS:100, EVOLUTION_PREVIEW:1, CARD_MASTERY:1,
    SEASON_START_UTC:new Date(Date.now()-2*86_400_000).toISOString().slice(0,10) });
}, 120000);
afterAll(() => relay?.stop());

const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), n => n.toString(16).padStart(2,'0')).join('');
const account = () => ({ id:hex(16), key:hex(32) });
async function post(route:string, body:object) {
  const response = await fetch(relay.url+'/api/'+route,{method:'POST',body:JSON.stringify({cv:PROTOCOL_VERSION,...body})});
  return {status:response.status,body:await response.json() as Record<string,unknown>};
}

it('opens eligible chests, spends earned shards, and syncs one owned evolution',async () => {
  const badge = await (await fetch(relay.url+'/health')).json();
  expect(badge).toMatchObject({features:{evolutions:true}});
  const player=account(), friend=account(), old=Date.now()-10*3600000;
  const registered=newProfile(72,'Ana');
  registered.tutorial='done';
  for(const card of STARTER_DECK)registered.cards[card]={level:1,count:0};
  const chest=(kind:ChestSlot['kind']):ChestSlot=>({kind,arena:0,unlockStart:old,unlockEnd:old+3600000});
  registered.chests=[chest('chaos'),chest('chaos'),chest('chaos'),chest('silver')];
  expect((await post('sync',{...player,migrate:registered,ops:[]})).status).toBe(200);
  const other=newProfile(73,'Ben'); other.tutorial='done';
  expect((await post('sync',{...friend,migrate:other,ops:[]})).status).toBe(200);
  const wallet=(action:string, card?:string|null)=>post('evolutions',{...player,action,card});
  const open=(slot:number)=>post('sync',{...player,ops:[{t:'open',slot,gems:false,tz:0,at:Date.now()}]});
  expect((await wallet('read')).body).toEqual({wallet:{shards:0,unlocked:[]}});
  expect((await open(3)).body.rejected).toEqual([]);
  expect((await wallet('read')).body).toEqual({wallet:{shards:0,unlocked:[]}});
  for(const [slot,shards] of [[0,2],[1,4],[2,6]] as const) {
    expect((await open(slot)).body.rejected).toEqual([]);
    expect((await wallet('read')).body).toEqual({wallet:{shards,unlocked:[]}});
  }
  expect((await open(2)).body.rejected).toHaveLength(1);
  expect((await wallet('read')).body).toEqual({wallet:{shards:6,unlocked:[]}});
  expect((await wallet('unlock','scrapBot')).body).toEqual({wallet:{shards:0,unlocked:['scrapBot']}});
  expect((await wallet('equip','scrapBot')).body).toEqual({wallet:{shards:0,unlocked:['scrapBot'],equipped:'scrapBot'}});
  expect((await post('evolutions',{...friend,action:'read'})).body).toEqual({wallet:{shards:0,unlocked:[]}});
  const sockets: WebSocket[] = [];
  const openRoom=(identity: typeof player, code?:string)=>{
    const ws = new WebSocket(relay.url.replace('http','ws')+(code ? '/ws/join/'+code : '/ws/create')+'?device=ev-'+hex(4));
    sockets.push(ws);
    const inbox:ServerMsg[]=[];
    ws.onopen=()=>ws.send(JSON.stringify({type:'hello',v:PROTOCOL_VERSION,name:'Relay Player',mode:code?'join':'create',code:code??'',deck:STARTER_DECK,levels:{},towerLevel:1,account:identity}));
    ws.onmessage=e=>inbox.push(JSON.parse(String(e.data)));
    return async <T extends ServerMsg['type']>(kind:T):Promise<Extract<ServerMsg,{type:T}>>=>{
      for(let i=0;i<250;i++){
        const m=inbox.find(x=>x.type===kind);
        if(m)return m as Extract<ServerMsg,{type:T}>;
        await new Promise(r=>setTimeout(r,20));
      }
      throw Error('Waiting for '+kind+': '+inbox.map(x=>x.type));
    };
  };
  try{
    const waitA=openRoom(player),room=await waitA('room');
    const waitB=openRoom(friend,room.code);
    const [startA,startB]=await Promise.all([waitA('start'),waitB('start')]);
    expect(startA.options.evolutions).toEqual(['scrapBot',null]);
    expect(startB.options.evolutions).toEqual(startA.options.evolutions);
    expect(new Simulation(startB.options).evolutionStatus(0)?.equipped).toBe('scrapBot');
  }finally{for(const ws of sockets)ws.close();}
  const recordFor=(t:{seed:number;botTrophies:number;evolution:'scrapBot'}, p:ServerProgress):BotMatchRecord=>{
    const local=profileFromProgress(p);
    const loadout={v:BOT_MATCH_VERSION,seed:t.seed,botTrophies:t.botTrophies,evolution:t.evolution,
      deck:local.deck,levels:deckLevels(local),towerLevel:towerLevel(local)};
    const {options,bot}=botMatchOptions(loadout);
    const sim=new Simulation(options);
    expect(sim.evolutionStatus(0)?.equipped).toBe('scrapBot');
    const bots=[new Bot(0,BOT_PRESETS.strong,t.seed^19),new Bot(1,bot.skill,botBrainSeed(t.seed))];
    sim.runToEnd(current=>{for(const b of bots)for(const c of b.think(current))current.queue(c);},MAX_MATCH_TICKS);
    const result=sim.result!;
    return {...loadout,commands:sim.log.filter(c=>c.team===0),result:{winner:result.winner,stars:result.stars,tick:result.tick}};
  };
  const ticketResponse=await post('match',player);
  expect(ticketResponse.status).toBe(200);
  const ticket=ticketResponse.body as unknown as {match:string;seed:number;botTrophies:number;evolution:'scrapBot'};
  expect(ticket.evolution).toBe('scrapBot');
  expect((await wallet('equip',null)).body).toEqual({wallet:{shards:0,unlocked:['scrapBot']}});
  // A change to the wallet affects later games, never an already issued ticket.
  expect((await post('match',player)).body).not.toHaveProperty('evolution');
  const saved=(await post('sync',{...player,ops:[]})).body.progress as ServerProgress;
  const record=recordFor(ticket,saved);
  const verified=await post('result',{...player,match:ticket.match,record});
  expect(verified.status).toBe(200);
  expect(verified.body,JSON.stringify(verified.body)).toMatchObject({verified:true});
  expect((await post('result',{...player,match:ticket.match,record})).status).toBe(404);

  const submit=(match:typeof ticket, value:BotMatchRecord)=>post('sync',{...player,ops:[
    {t:'battle',at:Date.now(),tz:0,match:match.match,record:value},
  ]});
  const timedProgress=async()=>{
    const results=await Promise.all([
      post('season-pass',{...player,action:'read'}),
      post('card-mastery',{...player,action:'read',card:'scrapBot'}),
      post('quest-journal',{...player,action:'read'}),
    ]);
    expect(results.map(r=>r.status)).toEqual([200,200,200]);
    return [results[0].body.current,results[1].body,results[2].body.journal];
  };
  // /result can settle ranked before the phone uploads ordinary progress.
  const beforeDirect=await timedProgress();
  const afterDirect=await submit(ticket,record);
  expect(afterDirect.body.rejected).toEqual([]);
  expect(afterDirect.body.progress).toMatchObject({stats:{battles:1}});
  expect(afterDirect.body.vtrophies).toBe(verified.body.vtrophies);
  expect(await timedProgress()).toEqual(beforeDirect);

  // The app uploads its authoritative result via progress sync. This path must
  // also preserve the ticket-selected evolution and apply the verified match.
  expect((await wallet('equip','scrapBot')).status).toBe(200);
  const ticket2=(await post('match',player)).body as unknown as typeof ticket;
  expect(ticket2.evolution).toBe('scrapBot');
  const synced=await post('sync',{...player,ops:[{t:'battle',at:Date.now(),tz:0,match:ticket2.match,record:recordFor(ticket2,afterDirect.body.progress as ServerProgress)}]});
  expect(synced.status).toBe(200);
  expect(synced.body.rejected).toEqual([]);
  expect(synced.body.progress).toMatchObject({stats:{battles:2}});
  // Starting new battles retires an older ticket from ranked settlement. A
  // completed battle queued on the phone still uses its originally equipped card.
  const ticket3=(await post('match',player)).body as unknown as typeof ticket;
  expect(ticket3.evolution).toBe('scrapBot');
  await wallet('equip',null);
  for(let i=0;i<3;i++) expect((await post('match',player)).status).toBe(200);
  const beforeLate=await post('sync',{...player,ops:[]});
  const lateRecord=recordFor(ticket3,beforeLate.body.progress as ServerProgress);
  expect((await post('result',{...player,match:ticket3.match,record:lateRecord})).status).toBe(404);
  const beforeTimed=await timedProgress();
  const late=await submit(ticket3,lateRecord);
  expect(late.body.rejected).toEqual([]);
  expect(late.body.progress).toMatchObject({stats:{battles:3}});
  expect(late.body.vtrophies).toBe(beforeLate.body.vtrophies);
  expect(await timedProgress()).toEqual(beforeTimed);
  const duplicate=await submit(ticket3,lateRecord);
  expect(duplicate.body.rejected).toHaveLength(1);
  expect(duplicate.body.progress).toMatchObject({stats:{battles:3}});
},45000);
