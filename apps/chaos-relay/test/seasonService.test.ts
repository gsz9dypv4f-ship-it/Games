import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { newProfile, SEASON_LENGTH, SEASON_START, type Profile } from '@games/chaos-core';
import { SeasonLedger } from '../src/seasonLedger';
import { seasonRequest } from '../src/seasonService';

function fixture() {
  const db=new DatabaseSync(':memory:');
  const sql={exec<T extends Record<string,string|number|null>>(sql:string,...args:(string|number)[]){
    const stmt=db.prepare(sql);
    if (sql.startsWith('SELECT')) return {toArray:()=>stmt.all(...args) as T[]};
    stmt.run(...args); return {toArray:()=>[] as T[]};
  }};
  const ledger=new SeasonLedger({sql,transactionSync<T>(work:()=>T){
    db.exec('BEGIN IMMEDIATE');
    try{const result=work();db.exec('COMMIT');return result;}
    catch(err){db.exec('ROLLBACK');throw err;}
  }});
  sql.exec('CREATE TABLE inventory(owner TEXT PRIMARY KEY,p TEXT NOT NULL)');
  const inventory={
    load(owner:string){const row=sql.exec<{p:string}>('SELECT p FROM inventory WHERE owner=?',owner).toArray()[0];
      return row?JSON.parse(row.p) as Profile:null;},
    save(owner:string,profile:Profile){sql.exec('INSERT OR REPLACE INTO inventory VALUES (?,?)',owner,JSON.stringify(profile));return true;},
  };
  const player=(owner:string)=>{const p=newProfile(88,owner);p.tutorial='done';inventory.save(owner,p);};
  player('Ana');player('Ben');
  return {ledger,inventory};
}

it('returns only the signed-in season track and keeps unrelated players isolated',()=>{
  const {ledger,inventory}=fixture();
  const now=SEASON_START+1;
  const request={action:'claim',season:0,milestone:2};
  const before=inventory.load('Ana')!.coins;
  expect(seasonRequest(ledger,inventory,'Ana',request,now).status).toBe(409);
  ledger.recordVerifiedBattle({owner:'Ana',battle:'trusted-room',source:'ranked-room',startedAt:SEASON_START,crowns:2},now);
  expect(seasonRequest(ledger,inventory,'Ben',request,now).status).toBe(409);
  expect(seasonRequest(ledger,inventory,'Ana',request,now)).toMatchObject({status:200,body:{award:{kind:'gold',count:150}}});
  expect(inventory.load('Ana')!.coins).toBe(before+150);
  expect(inventory.load('Ben')!.coins).toBe(before);
  expect(seasonRequest(ledger,inventory,'Ana',request,now).status).toBe(409);
});

it('rolls the profile back with the stamp on failure and accepts earned catch-up after rollover',()=>{
  const {ledger,inventory}=fixture();
  const rollover=SEASON_START+SEASON_LENGTH;
  ledger.recordVerifiedBattle({owner:'Ana',battle:'release-boundary',source:'ranked-room',startedAt:rollover-1,crowns:2},rollover);
  const q={action:'claim',season:0,milestone:2};
  const initial=inventory.load('Ana')!.coins;
  const rejected={...inventory,save(owner:string,p:Profile){inventory.save(owner,p);return false;}};
  expect(seasonRequest(ledger,rejected,'Ana',q,rollover).status).toBe(409);
  expect(inventory.load('Ana')!.coins).toBe(initial);
  expect(seasonRequest(ledger,inventory,'Ana',q,rollover)).toMatchObject({status:200,body:{current:{season:1,crowns:0},previous:{season:0,claimed:[2]},award:{kind:'gold',count:150}}});
});
