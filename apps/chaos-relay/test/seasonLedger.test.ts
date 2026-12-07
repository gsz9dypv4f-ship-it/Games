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
