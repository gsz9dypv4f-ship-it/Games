import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { Simulation, STARTER_DECK, type CardId } from '@games/chaos-core';
import { collectMasteryPlays, MASTERY_MATCH_PLAY_CAP } from '../../../packages/chaos-core/src/masteryTrack';
import { MasteryWallet } from '../src/masteryWallet';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE wallet(coins INTEGER); INSERT INTO wallet VALUES(0)');
  const sql = { exec<T extends Record<string, string | number | null>>(query: string, ...args: (string | number)[]) {
    const stmt = db.prepare(query);
    if (query.startsWith('SELECT')) return { toArray: () => stmt.all(...args) as T[] };
    stmt.run(...args); return { toArray: () => [] as T[] };
  } };
  const tx = <T>(work: () => T) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = work(); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const wallet = new MasteryWallet({ sql, transactionSync: tx });
  const win = (match: string, overrides: Partial<Parameters<typeof wallet.recordInVerifiedResultTransaction>[0]> = {}) =>
    tx(() => wallet.recordInVerifiedResultTransaction({
      owner: 'milo', match, source: 'ranked-room', standardCompleted: true, win: true, plays: { scrapBot: 8 }, ...overrides,
    }));
  const grant = (coins: number) => Number(db.prepare('UPDATE wallet SET coins=coins+?').run(coins).changes)===1;
  const balance = () => db.prepare('SELECT coins FROM wallet').get()?.coins;
  return { win, wallet, grant, balance };
}

it('counts only accepted plays for this seat, never token spawns, with a per-match cap', () => {
  const s = new Simulation({ seed: 73, decks: [STARTER_DECK, STARTER_DECK] });
  const card = s.players[0].hand[0]! as CardId;
  s.setEnergy(0, 10);
  s.queue({ type: 'play', team: 0, card, tick: 0, x: 8, y: 7 });
  s.step();
  expect(collectMasteryPlays(s.events, 0)).toEqual({ [card]: 1 });
  expect(collectMasteryPlays(s.events, 1)).toEqual({});
  const repeated = Array.from({ length: 24 }, () => s.events).flat();
  expect(collectMasteryPlays(repeated, 0)).toEqual({ [card]: MASTERY_MATCH_PLAY_CAP });
});
it('requires distinct completed authenticated outcomes; thresholds, refunds and stars are authoritative', () => {
  const { win, wallet, grant, balance } = setup();
  expect(win('forfeit', { standardCompleted: false })).toBe(false);
  expect(win('impossible', { plays: { scrapBot: 400 } })).toBe(false);
  expect(win('1')).toBe(true);
  expect(win('1')).toBe(false);
  expect(win('2')).toBe(true);
  expect(win('3')).toBe(true);
  expect(wallet.read('milo', 'scrapBot')).toEqual({ plays: 24, wins: 3, claimed: 0, star: 0 });
  expect(wallet.read('other', 'scrapBot').plays).toBe(0);
  expect(() => wallet.claim('milo', 'scrapBot', () => true, n => { grant(n); throw Error('roll back'); })).toThrow('roll back');
  expect(balance()).toBe(0);
  expect(wallet.claim('milo', 'scrapBot', () => true, n => { grant(n); return false; })).toBeNull();
  expect(wallet.read('milo', 'scrapBot').claimed).toBe(0);
  expect(balance()).toBe(0);
  expect(wallet.claim('milo', 'scrapBot', () => false, grant)).toBeNull();
  expect(wallet.claim('milo', 'scrapBot', () => true, grant)).toBe(100);
  expect(wallet.claim('milo', 'scrapBot', () => true, grant)).toBeNull();
  expect(balance()).toBe(100);
  expect(wallet.equipStar('milo', 'scrapBot', 1, () => 9)).toBe(false);
  expect(wallet.equipStar('milo', 'scrapBot', 2, () => 10)).toBe(false);
  expect(wallet.equipStar('milo', 'scrapBot', 1, () => 10)).toBe(true);
  expect(wallet.read('milo', 'scrapBot').star).toBe(1);
  expect(wallet.equipStar('milo', 'scrapBot', 0, () => 10)).toBe(true);
});

it('projects only the account’s equipped, earned stars on still-maxed owned deck cards', () => {
  const {win,wallet,grant}=setup();
  for (const id of ['one','two','three']) expect(win(id)).toBe(true);
  expect(wallet.claim('milo','scrapBot',()=>true,grant)).toBe(100);
  expect(wallet.equipStar('milo','scrapBot',1,()=>10)).toBe(true);
  const equipped=()=>wallet.equippedStars('milo',['scrapBot','streetBrawler'],c=>c==='scrapBot'?10:undefined);
  expect(equipped()).toEqual({scrapBot:1});
  expect(wallet.equippedStars('milo',['scrapBot'],()=>9)).toEqual({});
  expect(wallet.equippedStars('milo',['streetBrawler'],()=>10)).toEqual({});
  expect(wallet.equippedStars('other',['scrapBot'],()=>10)).toEqual({});
  expect(wallet.equipStar('milo','scrapBot',0,()=>10)).toBe(true);
  expect(equipped()).toEqual({});
});
