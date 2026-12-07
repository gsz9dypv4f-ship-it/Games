import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { EvolutionWallet } from '../src/evolutionWallet';

function setup(){
  const db=new DatabaseSync(':memory:');
  const sql={exec<T extends Record<string,string|number|null>>(query:string,...args:(string|number)[]){
    const s=db.prepare(query);
    if(query.startsWith('SELECT'))return{toArray:()=>s.all(...args) as T[]};
    s.run(...args);return{toArray:()=>[] as T[]};
  }};
  const storage={sql,transactionSync<T>(work:()=>T){
    db.exec('BEGIN IMMEDIATE');
    try{const r=work();db.exec('COMMIT');return r;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }};
  return {storage,wallet:new EvolutionWallet(storage)};
}

it('accepts exactly once from each authoritative prize type and equips only an earned evolution',()=>{
  const {storage,wallet}=setup(), owner='ana';
  const record=(receipt:Parameters<typeof wallet.recordInPrizeTransaction>[0])=>storage.transactionSync(()=>wallet.recordInPrizeTransaction(receipt));
  expect(wallet.equip(owner,'scrapBot')).toBeNull();
  expect(record({owner,source:'chest',tier:'chaos',receipt:'a'})?.shards).toBe(2);
  expect(record({owner,source:'chest',tier:'chaos',receipt:'a'})).toBeNull();
  expect(record({owner,source:'season',tier:90,receipt:'b'})?.shards).toBe(4);
  expect(record({owner,source:'tournament',tier:12,receipt:'c'})?.shards).toBe(6);
  expect(wallet.unlock(owner,'scrapBot',()=>false)).toBeNull();
  expect(wallet.unlock(owner,'scrapBot',()=>true)).toEqual({shards:0,unlocked:['scrapBot']});
  expect(wallet.unlock(owner,'scrapBot',()=>true)).toBeNull();
  expect(wallet.equip(owner,'scrapBot')).toEqual({shards:0,unlocked:['scrapBot'],equipped:'scrapBot'});
  expect(wallet.equip(owner,'freezePulse')).toBeNull();
  expect(wallet.read('other')).toEqual({shards:0,unlocked:[]});
});

it('does not leave a shard or duplicate stamp when its original chest transaction is rolled back',()=>{
  const {storage,wallet}=setup();
  const receipt={owner:'ana',source:'chest' as const,tier:'legendary' as const,receipt:'from-server'};
  expect(()=>storage.transactionSync(()=>{
    wallet.recordInPrizeTransaction(receipt);
    throw Error('parent reward rolled back');
  })).toThrow('parent reward rolled back');
  expect(wallet.read('ana').shards).toBe(0);
  expect(storage.transactionSync(()=>wallet.recordInPrizeTransaction(receipt))?.shards).toBe(1);
});
