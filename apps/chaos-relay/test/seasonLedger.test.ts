import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { SEASON_LENGTH, SEASON_START } from '../../../packages/chaos-core/src/seasonTrack';
import { SeasonLedger, type RankedCrownReceipt } from '../src/seasonLedger';

function fixture() {
  const db = new DatabaseSync(':memory:');
  const sql = { exec<T extends Record<string, string|number|null>>(query: string, ...args: (string|number)[]) {
    const stmt = db.prepare(query);
    if (query.startsWith('SELECT')) return {toArray: () => stmt.all(...args) as T[]};
    stmt.run(...args);
    return {toArray: () => [] as T[]};
  }};
  const storage={ sql, transactionSync<T>(body: () => T) {
    db.exec('BEGIN IMMEDIATE');
    try { const value=body(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }};
  const season=new SeasonLedger(storage);
  db.exec('CREATE TABLE season_prizes (kind TEXT NOT NULL)');
  return {season, sql, storage};
}
const room = (owner: string, crowns=2): RankedCrownReceipt =>
  ({owner, source:'ranked-room', battle:'ranked-a', crowns, startedAt:SEASON_START+10});

it('counts verified crowns separately per player and only once per authoritative receipt', () => {
  const {season}=fixture(), now=SEASON_START+100;
  expect(season.recordVerifiedBattle(room('Ana'),now)?.crowns).toBe(2);
  expect(season.recordVerifiedBattle(room('Ana',3),now)).toBeNull();
  expect(season.recordVerifiedBattle(room('Ben'),now)?.crowns).toBe(2);
  expect(season.recordVerifiedBattle({...room('Ana'),battle:'ranked-b',crowns:4},now)).toBeNull();
  expect(season.read('Ana',now)?.current.crowns).toBe(2);
});

it('assigns a battle crossing reset to the old season and never changes the new track', () => {
  const {season}=fixture();
  const now=SEASON_START+SEASON_LENGTH;
  expect(season.recordVerifiedBattle({...room('Ana'),startedAt:now-1},now)?.season).toBe(0);
  expect(season.read('Ana',now)).toMatchObject({ current:{season:1,crowns:0},previous:{season:0,crowns:2} });
  expect(season.recordVerifiedBattle({...room('Ana'),battle:'too-old'},now+SEASON_LENGTH)).toBeNull();
});

it('prunes only receipts outside catch-up, retains earned progress, and does not reopen the period after a clock correction', () => {
  const {season, sql, storage}=fixture();
  const current=SEASON_START+2*SEASON_LENGTH+100;
  const one={...room('Ana'),battle:'previous',startedAt:current-SEASON_LENGTH};
  const two={...room('Ana'),battle:'current',startedAt:current};
  expect(season.recordVerifiedBattle(room('Ana'),SEASON_START+100)?.crowns).toBe(2);
  expect(season.recordVerifiedBattle(one,current-SEASON_LENGTH)?.crowns).toBe(2);
  expect(season.recordVerifiedBattle(two,current)?.crowns).toBe(2);
  expect(sql.exec('SELECT season,battle FROM season_receipts ORDER BY season').toArray()).toEqual([
    {season:1,battle:'previous'}, {season:2,battle:'current'},
  ]);
  expect(season.read('Ana',current)).toMatchObject({current:{crowns:2},previous:{crowns:2}});
  expect(season.read('Ana',SEASON_START+100)?.current.crowns).toBe(2);
  expect(season.recordVerifiedBattle(one,current)).toBeNull();
  expect(season.recordVerifiedBattle(two,current)).toBeNull();
  const restarted = new SeasonLedger(storage);
  expect(restarted.recordVerifiedBattle(room('Ana'),SEASON_START+100)).toBeNull();
});

it('bounds a backlog sweep and throttles further pruning without losing current receipts', () => {
  const {season,sql}=fixture(), now=SEASON_START+2*SEASON_LENGTH+100;
  for (let n=0;n<300;n++) sql.exec(
    'INSERT INTO season_receipts(owner,source,battle,season) VALUES(?,?,?,?)', 'Ana','ranked-room','old-'+n,0);
  const current = (battle: string) => ({...room('Ana'),battle,startedAt:now});
  const remaining = () => sql.exec<{ n: number }>('SELECT count(*) AS n FROM season_receipts WHERE season=0').toArray()[0].n;
  expect(season.recordVerifiedBattle(current('first'),now)?.crowns).toBe(2);
  expect(remaining()).toBe(44);
  expect(season.recordVerifiedBattle(current('second'),now+1)?.crowns).toBe(4);
  expect(remaining()).toBe(44);
  expect(season.recordVerifiedBattle(current('third'),now+15*60_000)?.crowns).toBe(6);
  expect(remaining()).toBe(0);
  expect(season.recordVerifiedBattle(current('first'),now+15*60_001)).toBeNull();
});

it('atomically grants once; insufficient crowns and rejected inventory writes stay unchanged', () => {
  const {season,sql}=fixture(), now=SEASON_START+SEASON_LENGTH;
  const grant=(s:string)=>{sql.exec('INSERT INTO season_prizes VALUES (?)',s); return true;};
  season.recordVerifiedBattle(room('Ana'),now);
  expect(season.claim('Ana',0,5,now,()=>grant('unearned'))).toBeNull();
  expect(season.claim('Ana',0,2,now,prize=>{grant(prize.kind);return false;})).toBeNull();
  expect(sql.exec('SELECT * FROM season_prizes').toArray()).toEqual([]);
  expect(season.claim('Ana',0,2,now,prize=>grant(prize.kind))?.reward).toEqual({kind:'gold',count:150});
  expect(season.claim('Ana',0,2,now,prize=>grant(prize.kind))).toBeNull();
  expect(sql.exec('SELECT * FROM season_prizes').toArray()).toEqual([{kind:'gold'}]);
});


it('preserves the initial server calendar across deployment configuration changes',()=>{
  const {storage}=fixture();
  const proposed=SEASON_START+14*24*60*60*1000;
  const reopened=new SeasonLedger(storage,proposed);
  expect(reopened.read('Ana',SEASON_START+1)?.window.startsAt).toBe(SEASON_START);
});
