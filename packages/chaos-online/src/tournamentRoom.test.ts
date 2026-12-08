import {expect, it} from 'vitest';
import {STARTER_DECK, tournamentBotOptions} from '@games/chaos-core';
import {PROTOCOL_VERSION, type ServerMsg} from './protocol';
import {DEFAULT_TIMINGS, RoomCore, type TournamentRoomConfig} from './room';
import {hello} from './testkit';

function setup(pace = false) {
  const loadout = {seed: 0x8ac1, botTrophies: 0, deck: [...STARTER_DECK], levels: {}, towerLevel: 1};
  const {options, bot} = tournamentBotOptions(loadout);
  const owner = 'f'.repeat(32);
  const config: TournamentRoomConfig = {ticket: 'a'.repeat(24), owner, mode: 'regular', period: 45,
    expires: 900_000, options, opponent: {name: bot.name, skill: bot.skill}, pace};
  const outputs: ServerMsg[] = [], ranked: unknown[] = [];
  const io = {send: (_: number, msg: ServerMsg) => outputs.push(msg), close: () => undefined, rand32: () => 31, token: () => 'test-token', report: (r: unknown) => ranked.push(r)};
  const timing = {...DEFAULT_TIMINGS, countdownMs: 0};
  const room = new RoomCore(io, timing);
  expect(room.claimTournament(config, 0)).toBe(true);
  expect(room.hello(hello('create', [...STARTER_DECK], {accountId: owner, v: PROTOCOL_VERSION}), 100)).toMatchObject({ok: true});
  return {room, config, io, outputs, ranked, timing};
}

it('persists the confirmed simulation and controller state, resumes the same prefix, and isolates tournament results from ranked', () => {
  const {room, config, io, outputs, ranked, timing} = setup();
  for (let seq = 0; seq < 24; seq++) room.message(0, {type: 'in', m: 1, seq, h: 10 + seq * 6, cmds: []}, 110 + seq * 20);
  const before = room.snapshot();
  expect(before.players[1]?.botState).toBeTruthy();
  expect(before.match?.H).toBeGreaterThan(40);
  const restored = RoomCore.restore(before, io, timing);
  expect(restored.match?.sim.hash()).toBe(room.match?.sim.hash());
  expect(restored.players[1]?.bot?.snapshot()).toEqual(room.players[1]?.bot?.snapshot());
  expect(restored.players[1]?.pending).toEqual(room.players[1]?.pending);
  expect(restored.hello(hello('create', [...STARTER_DECK], {accountId: config.owner}), 950)).toMatchObject({ok: true});
  expect(outputs.at(-1)).toMatchObject({type: 'resume', upto: before.match?.H});
  restored.message(0, {type: 'leave'}, 960);
  expect(restored.terminalTournamentResult()).toMatchObject({owner: config.owner, ticket: config.ticket, result: 'loss', completedAt: 960});
  expect(ranked).toEqual([]);
});

it('owns the authoritative clock and closes an unfinished round at its deadline', () => {
  const {room, config} = setup(true);
  for (let seq = 0; seq < 10; seq++) room.message(0, {type: 'in', m: 1, seq, h: 200, cmds: []}, 100 + seq);
  expect(room.match?.H).toBeLessThanOrEqual(40);
  expect(room.terminalTournamentResult()).toBeNull();
  room.tick(config.expires);
  expect(room.terminalTournamentResult()).toMatchObject({result: 'loss', completedAt: config.expires});
});

it('automatically settles a prepared Room that never gets its first authenticated socket', () => {
  const {config, io, timing, ranked} = setup();
  const unjoined = new RoomCore(io, timing);
  expect(unjoined.claimTournament(config, 500)).toBe(true);
  expect(unjoined.nextDeadline(500)).toBe(config.expires);
  expect(unjoined.match).toBeNull();
  unjoined.tick(config.expires - 1);
  expect(unjoined.terminalTournamentResult()).toBeNull();
  expect(unjoined.tick(config.expires)).toBe(true); // Worker still has time to dispatch its outbox
  expect(unjoined.status).toBe('expired');
  expect(unjoined.match).toBeNull();
  const terminal = {ticket: config.ticket, owner: config.owner, mode: config.mode, period: config.period, result: 'loss', completedAt: config.expires};
  expect(unjoined.terminalTournamentResult()).toEqual(terminal);
  const restored = RoomCore.restore(unjoined.snapshot(), io, timing);
  restored.tick(config.expires + 10);
  expect(restored.terminalTournamentResult()).toEqual(terminal); // same receipt if an acknowledgement was lost
  expect(ranked).toEqual([]);
});

it('refuses provisional Classic options before accepting a new or retried tournament reservation', () => {
  const {room, config, io, timing} = setup();
  const preview = {...config, options: {...config.options, classicRuleset: 'classic-march-2026-preview-v1' as const}};
  const fresh = new RoomCore(io, timing);
  expect(fresh.claimTournament(preview, 200)).toBe(false);
  expect(fresh.status).toBe('new');
  expect(fresh.snapshot().tournament).toBeUndefined();
  expect(room.claimTournament(preview, 200)).toBe(false);
  expect(room.snapshot().tournament).toEqual(config);
});

it.each(['match', 'ticket'] as const)('fails closed on a Classic %s snapshot without frame resume or settlement', (where) => {
  const {room, config, io, outputs, ranked, timing} = setup();
  const snapshot = room.snapshot();
  const classic = 'classic-march-2026-preview-v1' as const;
  if (where === 'match') {
    snapshot.match = {...snapshot.match!, H: 120, options: {...snapshot.match!.options, classicRuleset: classic}};
  } else {
    snapshot.tournament = {...config, options: {...config.options, classicRuleset: classic}};
  }
  outputs.length = 0;
  const restored = RoomCore.restore(snapshot, io, timing);
  expect(restored.status).toBe('expired');
  expect(restored.match).toBeNull();
  expect(restored.terminalTournamentResult()).toBeNull();
  expect(restored.hello(hello('create', [...STARTER_DECK], {accountId: config.owner}), 400)).toMatchObject({ok: false});
  restored.tick(config.expires);
  expect(outputs.some(m => m.type === 'resume' || m.type === 'frame' || m.type === 'result')).toBe(false);
  expect(restored.terminalTournamentResult()).toBeNull();
  expect(ranked).toEqual([]);
});
