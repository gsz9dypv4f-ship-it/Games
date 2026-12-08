import {DatabaseSync} from 'node:sqlite';
import {expect, it} from 'vitest';
import {EVENT_DAY_MS, EVENT_EPOCH, isChaosEventRules, STARTER_DECK} from '@games/chaos-core';
import {MONDAY, TOURNAMENT_EVENT_IDS, WEEK, pinnedRotation} from '../src/tournament-ledger';
import {RESULT_GRACE_MS, TournamentStore, type Ticket} from '../src/tournament-store';

function fixture(prototype = false) {
  const db = new DatabaseSync(':memory:');
  if (prototype) db.exec('CREATE TABLE tournament_tickets (room TEXT PRIMARY KEY NOT NULL, ticket TEXT NOT NULL, expires INTEGER NOT NULL)');

  const sql = {exec<T extends Record<string, string | number | null>>(query: string, ...args: (string | number)[]) {
    const stmt = db.prepare(query);
    if (!query.startsWith('SELECT') && !query.startsWith('PRAGMA')) {stmt.run(...args); return {toArray: () => [] as T[]};}
    return {toArray: () => stmt.all(...args) as T[]};
  }};
  const store = new TournamentStore({sql, transactionSync<T>(body: () => T) {
    db.exec('BEGIN IMMEDIATE');
    try {const output = body(); db.exec('COMMIT'); return output;}
    catch (e) {db.exec('ROLLBACK'); throw e;}
  }});
  db.exec('CREATE TABLE prizes (prize TEXT NOT NULL)');
  const ticket = (room: string, issued = MONDAY): Ticket => ({room, mode: 'regular', period: 0, issued, expires: issued + 300, loadout: {
    seed: 22, botTrophies: 0, deck: [...STARTER_DECK], levels: {}, towerLevel: 1,
  }});
  return {store, sql, ticket};
}

it('consumes one receipt per ticket and atomically commits each earned chest', () => {
  const {store, sql, ticket} = fixture();
  const entered = store.enter('A', 'regular', MONDAY);
  expect(store.enter('A', 'regular', MONDAY + 10)).toEqual(entered);
  const grant = (prize: string) => {sql.exec('INSERT INTO prizes VALUES (?)', prize); return true;};
  expect(store.take('A', 'regular', 0, 3, grant)).toBeNull();
  for (let i = 0; i < 12; i++) {
    const id = String(i);
    const receipt = {player: 'A', entryPeriod: 0, mode: 'regular' as const, room: id, receiptId: id, result: 'win' as const};
    expect(store.makeTicket('A', ticket(id), MONDAY)).toEqual(ticket(id));
    expect(store.makeTicket('A', ticket('duplicate'), MONDAY)).toEqual(ticket(id));
    expect(store.settle(receipt, MONDAY + 100, MONDAY + 100)?.wins).toBe(i + 1);
    expect(store.settle(receipt, MONDAY + 101, MONDAY + 101)).toBeNull();
  }
  expect(store.makeTicket('A', ticket('done'), MONDAY)).toBeNull();
  expect(store.read('A', 'regular', 1, MONDAY + WEEK).earlier).toMatchObject([{wins: 12, period: 0, claimed: []}]);
  expect(store.take('A', 'regular', 0, 3, prize => {grant(prize); return false;})).toBeNull();
  expect(sql.exec('SELECT prize FROM prizes').toArray()).toEqual([]);
  for (const [tier, prize] of [[3, 'silver'], [6, 'gold'], [9, 'legendary'], [12, 'chaos']] as const) {
    expect(store.take('A', 'regular', 0, tier, grant)?.grant).toBe(prize);
    expect(store.take('A', 'regular', 0, tier, grant)).toBeNull();
  }
  expect(sql.exec('SELECT prize FROM prizes').toArray()).toHaveLength(4);
});

it('expires abandoned tickets as losses; next Monday starts a fresh run with its own rotating rule', () => {
  const {store, ticket} = fixture();
  store.enter('A', 'regular', MONDAY);
  for (let i = 0; i < 3; i++) {
    const time = MONDAY + i * (300 + RESULT_GRACE_MS), room = String(i);
    expect(store.makeTicket('A', ticket(room, time), time)).toBeDefined();
    expect(store.get('A', 'regular', 0)?.losses).toBe(i);
  }
  expect(store.makeTicket('A', ticket('fourth', MONDAY + 3 * (300 + RESULT_GRACE_MS)), MONDAY + 3 * (300 + RESULT_GRACE_MS))).toBeNull();
  expect(store.get('A', 'regular', 0)?.losses).toBe(3);
  expect(store.enter('A', 'regular', MONDAY + WEEK)).toMatchObject({period: 1, losses: 0});
});

it('pins each supported rule to a canonical Daily Chaos rotation for the whole UTC week', () => {
  const rules = TOURNAMENT_EVENT_IDS.map((expected, i) => {
    const start = MONDAY + i * WEEK;
    const rule = pinnedRotation(start)!;
    expect(rule.id).toBe(expected);
    expect(isChaosEventRules(rule)).toBe(true);
    expect(pinnedRotation(start + WEEK - 1)).toEqual(rule);
    expect(rule.expiresAt).toBe(start + WEEK);
    const day = EVENT_EPOCH + rule.rotation * EVENT_DAY_MS;
    expect(day).toBeGreaterThanOrEqual(start);
    expect(day).toBeLessThan(start + WEEK);
    return rule.id;
  });
  expect(rules).toEqual(['tripleElixir', 'mirrorMatch', 'allUnstoppable', 'suddenDeath']);
  expect(pinnedRotation(MONDAY + rules.length * WEEK)?.id).toBe(rules[0]);
});

it('accepts a trusted on-time result delivered just before its grace deadline', () => {
  const {store, ticket} = fixture();
  store.enter('A', 'regular', MONDAY);
  const t = ticket('delayed');
  store.makeTicket('A', t, MONDAY);
  store.markOpened(t.room);
  const withinGrace = t.expires + RESULT_GRACE_MS - 1;
  expect(store.read('A', 'regular', 0, withinGrace).active).toEqual(t);
  const receipt = {player: 'A', entryPeriod: 0, mode: 'regular' as const, room: t.room, receiptId: t.room, result: 'win' as const};
  expect(store.settle(receipt, t.expires + 1, withinGrace)).toBeNull();
  expect(store.settle(receipt, t.expires, withinGrace)?.wins).toBe(1);
  expect(store.read('A', 'regular', 0, withinGrace + 1)).toMatchObject({entry: {losses: 0}, active: null});
});

it('expires an opened round with no Room result exactly once and releases the slot', () => {
  const {store, ticket} = fixture();
  store.enter('A', 'regular', MONDAY);
  const t = ticket('missing');
  store.makeTicket('A', t, MONDAY);
  store.markOpened(t.room);
  const deadline = t.expires + RESULT_GRACE_MS;
  expect(store.read('A', 'regular', 0, deadline - 1)).toMatchObject({entry: {losses: 0}, active: t});
  expect(store.read('A', 'regular', 0, deadline)).toMatchObject({entry: {losses: 1}, active: null});
  expect(store.read('A', 'regular', 0, deadline + 1)).toMatchObject({entry: {losses: 1}, active: null});
  const next = ticket('next', deadline + 1);
  expect(store.makeTicket('A', next, next.issued)).toEqual(next);
});

it('does not accept a late arrival at the cutoff even when no expiry read has run', () => {
  const {store, ticket} = fixture();
  store.enter('A', 'regular', MONDAY);
  const t = ticket('late');
  store.makeTicket('A', t, MONDAY);
  store.markOpened(t.room);
  const deadline = t.expires + RESULT_GRACE_MS;
  const receipt = {player: 'A', entryPeriod: 0, mode: 'regular' as const, room: t.room, receiptId: t.room, result: 'win' as const};
  expect(store.settle({...receipt, player: 'B'}, t.expires, deadline)).toBeNull();
  expect(store.get('A', 'regular', 0)?.losses).toBe(0);
  expect(store.settle(receipt, t.expires, deadline)).toBeNull();
  expect(store.receiptCounted(t.room)).toBe(false);
  expect(store.receiptExpired(receipt)).toBe(true);
  expect(store.receiptExpired({...receipt, player: 'B'})).toBe(false);
  expect(store.read('A', 'regular', 0, deadline + 1)).toMatchObject({entry: {wins: 0, losses: 1}, active: null});
});

it('upgrades a local prototype ticket table before opening and settling a Room', () => {
  const {store, sql, ticket} = fixture(true);
  expect(sql.exec<{name: string}>('PRAGMA table_info(tournament_tickets)').toArray().some(c => c.name === 'room_open')).toBe(true);
  store.enter('A', 'regular', MONDAY);
  const t = ticket('upgraded');
  expect(store.makeTicket('A', t, MONDAY)).toEqual(t);
  store.markOpened(t.room);
  expect(sql.exec<{room_open: number}>('SELECT room_open FROM tournament_tickets WHERE room=?', t.room).toArray()).toEqual([{room_open: 1}]);
  expect(store.settle({player: 'A', entryPeriod: 0, mode: 'regular', room: t.room, receiptId: t.room, result: 'win'}, MONDAY + 1, MONDAY + 1)?.wins).toBe(1);
});

it('charges an opened-but-unjoined Room expiry once, then reserves the next round', () => {
  const {store, ticket} = fixture();
  store.enter('A', 'regular', MONDAY);
  const expired = ticket('unjoined');
  store.makeTicket('A', expired, MONDAY);
  store.markOpened(expired.room);
  const terminal = {room: expired.room, receiptId: expired.room, player: 'A', entryPeriod: 0, mode: 'regular' as const, result: 'loss' as const};
  expect(store.settle(terminal, expired.expires, expired.expires)?.losses).toBe(1);
  expect(store.settle(terminal, expired.expires, expired.expires)).toBeNull();
  const next = ticket('next', expired.expires + 1);
  expect(store.makeTicket('A', next, next.issued)).toEqual(next);
  expect(store.read('A', 'regular', 0, next.issued).entry?.losses).toBe(1);
});
