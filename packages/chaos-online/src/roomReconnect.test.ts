import {describe,expect,it} from 'vitest';
import type {ServerMsg} from './protocol';
import {DEFAULT_TIMINGS,RoomCore} from './room';
import {DECK_A,DECK_B,hello} from './testkit';

const NOW = 1_000_000;
const WINDOW = 2500;

function botLobby(second = false) {
  const inbox: ServerMsg[] = [];
  let n = 0;
  const io = {send: (_seat: number, m: ServerMsg) => inbox.push(m), close: () => {}, rand32: () => 4, token: () => `token-${++n}`};
  const timings = {...DEFAULT_TIMINGS, reconnectMs: WINDOW, countdownMs: 0};
  const room = new RoomCore(io, timings);
  expect(room.claim('ABCDEF', NOW)).toBe(true);
  expect(room.hello(hello('create', DECK_A, {size: 4, accountId: 'local-host'}), NOW)).toEqual({ok: true, team: 0});
  if (second) expect(room.hello(hello('join', DECK_B, {team: 1, accountId: 'local-peer'}), NOW)).toEqual({ok: true, team: 1});
  room.message(0, {type: 'begin'}, NOW);
  expect(room.status).toBe('playing');
  return {room, inbox, io, timings};
}

describe('2v2 reconnect when the final human loses connection', () => {
  it('pauses with nobody playing and securely resumes at the same confirmed horizon', () => {
    const {room, inbox} = botLobby();
    const droppedAt = NOW + 10;
    room.message(0, {type: 'in', m: 1, seq: 0, h: 4}, NOW);
    expect(room.snapshot().match!.H).toBe(4);
    room.disconnected(0, droppedAt);
    expect(room.status).toBe('playing');
    expect(room.nextDeadline(droppedAt)).toBe(droppedAt + WINDOW);
    const before = droppedAt + WINDOW - 1;
    expect(room.tick(before)).toBe(true);
    expect(room.snapshot().match!.H).toBe(4);
    expect(room.hello(hello('rejoin', DECK_A, {token: 'token-1'}), before)).toEqual({ok: true, team: 0});
    expect(inbox.findLast(m => m.type === 'resume')).toMatchObject({match: 1, upto: 4, horizon: 4, ended: null});
    expect(room.nextDeadline(before)).toBeNull();
    room.message(0, {type: 'in', m: 1, seq: 0, h: 5}, before);
    expect(room.snapshot().match!.H).toBe(5);
  });

  it('retains the pause deadline and confirmed moves when restoring the room state', () => {
    const {room, io, inbox, timings} = botLobby();
    room.message(0, {type: 'in', m: 1, seq: 0, h: 4}, NOW);
    const droppedAt = NOW + 10;
    room.disconnected(0, droppedAt);
    const restored = RoomCore.restore(room.snapshot(), io, timings);
    const before = droppedAt + WINDOW - 1;
    expect(restored.nextDeadline(before)).toBe(droppedAt + WINDOW);
    expect(restored.tick(before)).toBe(true);
    expect(restored.snapshot().match!.H).toBe(4);
    expect(restored.hello(hello('rejoin', DECK_A, {token: 'token-1'}), before)).toEqual({ok: true, team: 0});
    expect(inbox.findLast(m => m.type === 'resume')).toMatchObject({upto: 4, ended: null});
  });

  it('rejects an expired resume even when the cleanup alarm has not fired yet', () => {
    const {room} = botLobby();
    room.disconnected(0, NOW + 10);
    const expiry = NOW + 10 + WINDOW;
    expect(room.nextDeadline(NOW + 10)).toBe(expiry);
    expect(room.hello(hello('rejoin', DECK_A, {token: 'token-1'}), expiry)).toMatchObject({ok: false, code: 'not_found'});
    expect(room.tick(expiry)).toBe(false);
    expect(room.status).toBe('closed');
  });

  it('still closes immediately when the last player explicitly leaves', () => {
    const {room} = botLobby();
    room.message(0, {type: 'leave'}, NOW + 10);
    expect(room.status).toBe('closed');
    expect(room.hello(hello('rejoin', DECK_A, {token: 'token-1'}), NOW + 11)).toMatchObject({ok: false, code: 'not_found'});
  });

  it('keeps the latest eligible deadline without allowing an earlier expired seat to rejoin', () => {
    const {room} = botLobby(true);
    room.disconnected(0, NOW + 10);
    room.disconnected(1, NOW + 50);
    const firstExpiry = NOW + 10 + WINDOW;
    expect(room.nextDeadline(NOW + 50)).toBe(NOW + 50 + WINDOW);
    expect(room.hello(hello('rejoin', DECK_A, {token: 'token-1'}), firstExpiry)).toMatchObject({ok: false, code: 'not_found'});
    expect(room.hello(hello('rejoin', DECK_B, {token: 'token-2'}), firstExpiry)).toEqual({ok: true, team: 1});
  });
});
