// Real local Worker: ordinary prize actions fund an account-owned wallet.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@games/chaos-online';
import { newProfile, type ChestSlot } from '@games/chaos-core';
import { startLocalRelay, type LocalRelay } from './local';
let relay: LocalRelay;
beforeAll(async () => {
  relay = await startLocalRelay(8819, { API_PER_IP:1000, MIGRATE_BEFORE:9e15, EVOLUTION_PREVIEW:1 });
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
  expect((await wallet('equip',null)).body).toEqual({wallet:{shards:0,unlocked:['scrapBot']}});
},45000);
