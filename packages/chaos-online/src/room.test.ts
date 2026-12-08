import type { CardId } from '@games/chaos-core';
// The relay room's rules, without Cloudflare: codes, expiry, joining, move
// checking, rate limits, desync detection, replay checking, reconnects, rematch.
import { describe, expect, it } from 'vitest';
import { ARENA, CARDS, makeRoomCode, ROOM_ALPHABET, type Team } from '@games/chaos-core';
import { TokenBucket, WindowLimiter, LIMITS } from './limits';
import { EQUAL_LEVEL, PROTOCOL_VERSION, type MoveRequest, type ServerMsg } from './protocol';
import { cleanCommand, DEFAULT_TIMINGS, RoomCore } from './room';
import { DECK_A, DECK_B, hello, PERFECT, World } from './testkit';

const last = <T extends ServerMsg['type']>(inbox: ServerMsg[], type: T) => [...inbox].reverse().find((m) => m.type === type) as Extract<ServerMsg, { type: T }> | undefined;
const all = <T extends ServerMsg['type']>(inbox: ServerMsg[], type: T) => inbox.filter((m) => m.type === type) as Array<Extract<ServerMsg, { type: T }>>;
const MIN = 60_000;

describe('room codes', () => {
  it('are 6 characters with no O/0/I/1/L', () => {
    expect(ROOM_ALPHABET).not.toMatch(/[O0I1L]/);
    for (let i = 0; i < 300; i++) expect(makeRoomCode(i * 2654435761)).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
  it('a code can only be claimed once', () => {
    const w = new World();
    expect(w.room.claim('ABCDEF', w.now)).toBe(true);
    expect(w.room.claim('ABCDEF', w.now)).toBe(false);
  });
});

describe('joining', () => {
  it('create -> join starts a match with a server-picked seed, equal levels by default', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.start();
    const s0 = last(w.phones[0].inbox, 'start')!, s1 = last(w.phones[1].inbox, 'start')!;
    expect(s0.you).toBe(0);
    expect(s1.you).toBe(1);
    expect(s0.options).toEqual(s1.options);
    expect(s0.names).toEqual(['Ana', 'Ben']);
    expect(Object.values(s0.options.levels![0])).toEqual(Array(8).fill(EQUAL_LEVEL));
    expect(s0.options.towerLevels).toEqual([EQUAL_LEVEL, EQUAL_LEVEL]);
    expect(w.room.status).toBe('playing');
  });
  it('"Equal levels" off uses each player\'s own levels (clamped)', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.room.claim('ABCDEF', w.now);
    w.connect(0, hello('create', DECK_A, { equal: false, levels: { octoOverlord: 99, mechTitan: 4 } }));
    w.connect(1, hello('join', DECK_B));
    w.run(50);
    const o = last(w.phones[0].inbox, 'start')!.options;
    expect(o.levels![0].octoOverlord).toBe(10);
    expect(o.levels![0].mechTitan).toBe(4);
    expect(o.towerLevels).toEqual([3, 3]);
  });
  it('unknown code, full room, expired room and bad decks are refused', () => {
    const w = new World();
    expect(w.room.hello(hello('join', DECK_B), w.now)).toMatchObject({ ok: false, code: 'not_found' });
    w.start();
    expect(w.room.hello(hello('join', DECK_B), w.now)).toMatchObject({ ok: false, code: 'full' });
    const w2 = new World();
    w2.room.claim('ABCDEF', w2.now);
    expect(w2.room.hello(hello('create', ['scrapBot'] as never), w2.now)).toMatchObject({ ok: false, code: 'bad_deck' });
    expect(w2.room.hello(hello('create', DECK_A, { v: 99 }), w2.now)).toMatchObject({ ok: false, code: 'version' });
    // two Mythics in one deck breaks the deck rules
    expect(w2.room.hello(hello('create', [...DECK_A.slice(0, 7), 'junkGolem']), w2.now)).toMatchObject({ ok: false, code: 'bad_deck' });
  });
  it('a room nobody joins expires after 10 minutes', () => {
    const w = new World();
    w.room.claim('ABCDEF', w.now);
    w.connect(0, hello('create', DECK_A));
    expect(w.room.nextDeadline(w.now)).toBe(w.now + 10 * MIN);
    w.run(9 * MIN);
    expect(w.room.status).toBe('waiting');
    w.run(MIN + 100);
    expect(w.room.status).toBe('expired');
    expect(last(w.phones[0].inbox, 'closed')?.reason).toBe('expired');
    expect(w.room.hello(hello('join', DECK_B), w.now)).toMatchObject({ ok: false, code: 'expired' });
  });
  it('an expired / finished room is deleted after 30 quiet minutes', () => {
    const w = new World();
    w.room.claim('ABCDEF', w.now);
    w.connect(0, hello('create', DECK_A));
    w.disconnect(0);
    w.run(10 * MIN + 100);
    expect(w.room.status).toBe('expired');
    expect(w.room.tick(w.now + 31 * MIN)).toBe(false);
  });
});

describe('earned emote presentation', () => {
  it('rejects client assertions and preserves trusted equipment through a room restart', () => {
    const sent: Array<{ to: number; msg: ServerMsg }> = [];
    let n = 0;
    const io = { send: (to: number, msg: ServerMsg) => sent.push({ to, msg }), close: () => {}, rand32: () => 4, token: () => `token-${++n}` };
    const room = new RoomCore(io);
    room.claim('ABCDEF', 0);
    expect(room.hello({ ...hello('create', DECK_A), verifiedEmotes: ['yeticheer'] }, 0)).toMatchObject({ ok: true, team: 0 });
    expect(room.hello(hello('join', DECK_B), 0, ['overload'])).toMatchObject({ ok: true, team: 1 });
    const restored = RoomCore.restore(room.snapshot(), io);
    restored.message(0, { type: 'emote', id: 'yeticheer' }, 1);
    restored.message(0, { type: 'emote', id: 'laugh' }, 2);
    restored.message(1, { type: 'emote', id: 'overload' }, 3);
    expect(sent.filter(({ msg }) => msg.type === 'emote')).toEqual([
      { to: 1, msg: { type: 'emote', id: 'laugh', from: 0 } },
      { to: 0, msg: { type: 'emote', id: 'overload', from: 1 } },
    ]);
  });
});

describe('bot teammate quick pings', () => {
  it('gives the connected ally one defense ping for accepted plays and never tells the enemy', () => {
    const sent: Array<{ to: number; msg: ServerMsg }> = [];
    const room = new RoomCore({
      send: (to, msg) => sent.push({ to, msg }), close() {},
      rand32: () => 17, token: () => 'test-room-token',
    }, { ...DEFAULT_TIMINGS, countdownMs: 0 });
    room.claim('ABCDEF', 0);
    expect(room.hello(hello('create', DECK_A, { size: 4 }), 0)).toMatchObject({ ok: true, team: 0 });
    expect(room.hello(hello('join', DECK_B, { team: 1 }), 0)).toMatchObject({ ok: true, team: 1 });
    room.message(0, { type: 'begin' }, 0);
    const m = room.match!;
    m.sim.debugSpawn(1, 'raptorRider', 5.8, 13);
    m.sim.setEnergy(2, 10);
    m.sim.players[2].hand = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm'];
    expect(m.sim.canPlay(2, 'scrapBot', 8.5, 11)).toEqual({ ok: true });
    room.players[2]!.bot!.think = (sim) => sim.tick < 2 ? [{
      type: 'play', tick: sim.tick, team: 2, card: sim.tick ? 'laserDrone' : 'scrapBot', x: 8.5, y: 11,
    }] : [];
    room.players[3]!.bot!.think = () => [];
    for (const seat of [0, 1] as const) room.message(seat, { type: 'in', m: m.n, seq: 0, h: 3 }, 1);
    expect(m.log.filter((cmd) => cmd.team === 2 && cmd.type === 'play')).toHaveLength(2);
    expect(sent.filter(({ msg }) => msg.type === 'team')).toEqual([
      { to: 0, msg: { type: 'team', id: 'defend', from: 2 } },
    ]);
  });
});

describe('moves', () => {
  it('negotiates new rules, accepts the selected IDs, and never resumes old in-progress matches',()=>{
    expect(PROTOCOL_VERSION).toBe(8);
    expect(cleanCommand({tick:8,type:'ability',card:'riftjawLeviathan',x:18.522,y:31.17})).toEqual({tick:8,type:'ability',card:'riftjawLeviathan',x:18.52,y:31.17});
    expect(cleanCommand({tick:9,type:'play',card:'floorIsLava',x:17,y:30})).not.toBeNull();
    expect(cleanCommand({tick:9,type:'play',card:'checkoutChaos',x:17,y:30})).not.toBeNull();
    const w=new World();w.start();
    const snapshot=w.room.snapshot();
    const io={send:()=>{},close:()=>{},rand32:()=>3,token:()=>''};
    for (const protocol of [3, 4, 5, 6, 7]) expect(RoomCore.restore({...snapshot, protocol},io).status).toBe('expired');
    expect(RoomCore.restore(snapshot,io).match?.sim.hash()).toBe(w.room.match?.sim.hash());
  });

  it('cleans move shapes', () => {
    expect(cleanCommand({ tick: 5, type: 'play', card: 'scrapBot', x: 3.14159, y: 7 })).toEqual({ tick: 5, type: 'play', card: 'scrapBot', x: 3.14, y: 7 });
    expect(cleanCommand({ tick: 5, type: 'play', card: 'notACard', x: 1, y: 1 })).toBeNull();
    expect(cleanCommand({ tick: -1, type: 'ability', card: 'octoOverlord' })).toBeNull();
    expect(cleanCommand({ tick: 5, type: 'pickMod', offerId: 1, choice: 3 })).toBeNull();
    expect(cleanCommand({ tick: 5, type: 'play', card: 'scrapBot', x: NaN, y: 1 })).toBeNull();
    expect(cleanCommand('rm -rf')).toBeNull();
  });

  it('legal moves are relayed to both; illegal ones are dropped (not in hand, wrong side, late, no elixir)', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.start();
    w.run(3200); // countdown
    const c0 = w.phones[0].client!;
    const hand = c0.sim.players[0].hand;
    const notInHand = DECK_A.find((c) => !hand.includes(c))!;
    const cheap = hand.find((c) => c !== 'octoOverlord' && c !== 'mechTitan' && c !== 'meteorStrike')!;
    w.run(4000); // some elixir
    c0.issue({ type: 'play', card: cheap, x: 5, y: 8 }); // legal (own side)
    c0.issue({ type: 'play', card: notInHand, x: 6, y: 8 }); // not in hand
    c0.issue({ type: 'play', card: hand.find((c) => c !== cheap)!, x: 5, y: ARENA.height - 3 }); // enemy side
    // a move for a tick that's already confirmed (a cheating / broken phone)
    w.toRoom(0, { type: 'in', m: 1, seq: 9999, h: 0, cmds: [{ tick: 1, type: 'play', card: cheap, x: 5, y: 8 }] });
    w.run(1500);
    const relayed = all(w.phones[1].inbox, 'frame').flatMap((f) => f.cmds);
    expect(relayed.filter((c) => c.team === 0 && c.type === 'play').map((c) => c.type === 'play' && c.card)).toEqual([cheap]);
    const moves = c0.moves.map((m) => m.status);
    expect(moves).toEqual(['ok', 'dropped', 'dropped']);
    // both phones and the server agree
    w.run(2000);
    const [a, b] = [w.phones[0].client!.sim, w.phones[1].client!.sim];
    expect(a.tick).toBeGreaterThan(100);
    const t = Math.min(a.tick, b.tick);
    expect(t).toBeGreaterThan(0);
    expect(a.log).toEqual(b.log);
  });

  it('snapped drops (enemy half / river -> nearest legal spot) are accepted for both players', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.start();
    w.run(3200);
    w.run(6000); // elixir
    for (const team of [0, 1] as const) {
      const c = w.phones[team].client!;
      const card = c.sim.players[team].hand.find((k) => CARDS[k].kind !== 'spell' && CARDS[k].cost <= 4)!;
      // the finger is deep in the enemy half (red's enemy half is the bottom)
      const spot = c.sim.dropSpot(team, card, 6.3, team === 0 ? ARENA.height - 6 : 6)!;
      c.issue({ type: 'play', card, x: spot.x, y: spot.y });
    }
    w.run(1500);
    for (const team of [0, 1] as const) expect(w.phones[team].client!.moves.map((m) => m.status)).toEqual(['ok']);
    const [a, b] = [w.phones[0].client!.sim, w.phones[1].client!.sim];
    expect(a.log).toEqual(b.log);
  });

  it('rate limits: moves, emotes, and a flooding player is disconnected', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.start();
    w.run(3200);
    for (let i = 0; i < 6; i++) w.toRoom(0, { type: 'emote', id: 'laugh' });
    w.run(100);
    expect(w.phones[1].emotes.length).toBe(LIMITS.emotes.capacity);
    // 60 moves in one burst: only the bucket's worth (10) get through the door
    const c0 = w.phones[0].client!;
    for (let i = 0; i < 60; i++) c0.issue({ type: 'ability', card: 'octoOverlord' });
    w.run(50);
    const room = w.room as unknown as { players: Array<{ drops: number }> };
    expect(room.players[0].drops).toBeGreaterThanOrEqual(60 - LIMITS.commands.capacity - 1);
    // flood: hundreds of messages in the same instant
    for (let i = 0; i < 1000; i++) w.room.message(1, { type: 'ping', t: i }, w.now);
    expect(w.phones[1].closed).toContain('rate_limited');
  });

  it('device / IP limits for creating rooms', () => {
    const lim = new WindowLimiter(3, 10 * MIN);
    expect([1, 2, 3, 4].map(() => lim.hit(0))).toEqual([true, true, true, false]);
    expect(lim.hit(10 * MIN + 1)).toBe(true);
    const b = new TokenBucket(2, 1);
    expect([b.take(0), b.take(0), b.take(0)]).toEqual([true, true, false]);
    expect(b.take(1000)).toBe(true);
  });
});

describe('a full match', () => {
  it('bots on both phones: every copy agrees, replays are re-run and the winner is confirmed', () => {
    const w = new World();
    w.start();
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    const [p0, p1] = w.phones;
    expect(p0.voided || p1.voided).toBe(false);
    const res = p0.results[0];
    expect(res.verified).toBe(true);
    expect(res.replays).toEqual(['ok', 'ok']);
    expect(p1.results[0].result).toEqual(res.result);
    const a = p0.client!.sim, b = p1.client!.sim, s = w.room.match!.sim;
    expect(a.hash()).toBe(s.hash());
    expect(b.hash()).toBe(s.hash());
    expect(res.result.winner).toBe(s.result!.winner);
    // the match used cards, chaos picks and Mythic abilities
    const kinds = new Set(w.room.match!.log.map((c) => c.type));
    expect(kinds.has('play') && kinds.has('pickMod')).toBe(true);
  }, 60_000);

  it('a changed replay is caught and marks only its sender; the server\'s own result still stands (audit O1)', () => {
    const w = new World();
    // player 1's replay claims a different state at the 5-second checkpoint
    w.tamper = (team, data) => (team === 1 ? data.replace(/("k":\[\[100,")([0-9a-f]{8})/, (_, a) => `${a}deadbeef`) : data);
    w.start();
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    const r = w.phones[0].results[0];
    expect(r.replays[0]).toBe('ok');
    expect(r.replays[1]).toBe('mismatch');
    expect(r.verified).toBe(true);
    expect(r.result.winner).toBe(w.room.match!.sim.result!.winner);
  }, 60_000);

  it('the server confirms the result even if nobody sends a replay', () => {
    const w = new World();
    w.autoReplay = false;
    w.start();
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    expect(w.phones[0].results[0].replays).toEqual(['missing', 'missing']);
    expect(w.phones[0].results[0].verified).toBe(true);
  }, 60_000);

  it('two moves on the same tick: honest replays still match (audit O2)', () => {
    const w = new World();
    w.start();
    // phone 0 sends a card and a chaos pick for the same tick, card first: the sim applies the pick first
    let done = false;
    w.run(4 * MIN, () => {
      const c = w.phones[0].client;
      const me = c?.sim.players[0];
      if (done || !c || !me?.offer || c.inFlight().length) return done;
      for (const card of me.hand) {
        for (let y = 2; y < 30 && !done; y += 2) for (let x = 2; x < 18 && !done; x += 2) {
          if (!c.sim.canPlay(0, card, x, y).ok) continue;
          // one message, one tick (like the 2v2 room bot, which emits several moves per tick)
          (c as unknown as { outbox: MoveRequest[] }).outbox.push({ type: 'play', card, x, y }, { type: 'pickMod', offerId: me.offer.id, choice: 0 });
          c.flush();
          done = true;
        }
        if (done) break;
      }
      return false;
    });
    expect(done).toBe(true);
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    const m = w.room.match!;
    // the room received them card-first, the sim applied them pick-first
    expect(JSON.stringify(m.log)).not.toBe(JSON.stringify(m.sim.log));
    expect(w.phones[0].results[0].replays).toEqual(['ok', 'ok']);
  }, 60_000);

  it('a state hash sent after the end can\'t void the finished match (audit O1)', () => {
    const w = new World();
    w.autoReplay = false;
    w.start();
    w.run(5 * MIN, () => w.room.status === 'ended');
    w.toRoom(1, { type: 'hash', m: 1, tick: 100, hash: 'deadbeef' });
    w.run(100);
    expect(w.room.status).not.toBe('void');
    expect(w.phones[0].voided || w.phones[1].voided).toBe(false);
  }, 60_000);

  it('online 1v1 trophies: a verified result between two known players is reported once; unverified or anonymous ones are not', () => {
    const A = 'a'.repeat(32), B = 'b'.repeat(32);
    const w = new World();
    w.start(true, [A, B]);
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    expect(w.phones[0].results[0].verified).toBe(true);
    expect(w.reports).toHaveLength(1);
    expect(w.reports[0]).toMatchObject({ players: [A, B], winner: w.phones[0].results[0].result.winner, match: 1 });
    expect(w.reports[0].quest?.map(e => e.deploys)).toEqual([expect.any(Number), expect.any(Number)]);
    expect(w.reports[0].quest!.reduce((n, e) => n + e.deploys, 0)).toBeGreaterThan(0);
    const mastery=w.reports[0].masteryPlays!;
    for(const [seat, deck] of [DECK_A,DECK_B].entries()){
      expect(Object.keys(mastery[seat]!).every(k=>deck.some(card=>card===k))).toBe(true);
      const counts=Object.values(mastery[seat]!);
      expect(counts.reduce((total,count)=>total+count,0)).toBeGreaterThan(0);
      const troops=deck.filter(card=>CARDS[card].kind!=='spell').reduce((total,card)=>total+(mastery[seat]![card]??0),0);
      expect(troops).toBeLessThanOrEqual(w.reports[0].quest![seat]!.deploys);
    }
    // garbage replays from both players can't cancel the result: it's still counted, once (audit O1)
    const t = new World();
    t.tamper = (_team, data) => data.replace(/("k":\[\[100,")([0-9a-f]{8})/, (_, x) => `${x}deadbeef`);
    t.start(true, [A, B]);
    t.run(5 * MIN, () => t.phones.every((p) => p.results.length > 0));
    expect(t.phones[0].results[0].replays).toEqual(['mismatch', 'mismatch']);
    expect(t.reports).toHaveLength(1);
    expect(t.reports[0].winner).toBe(t.room.match!.sim.result!.winner);
    // a player without an account: a friendly battle, nothing reported
    const n = new World();
    n.start(true, [A, undefined]);
    n.run(5 * MIN, () => n.phones.every((p) => p.results.length > 0));
    expect(n.phones[0].results[0].verified).toBe(true);
    expect(n.reports).toHaveLength(0);
    // leaving early: the leaver loses (decided by the server itself)
    const l = new World();
    l.start(true, [A, B]);
    l.run(5000);
    l.toRoom(0, { type: 'leave' });
    l.run(100);
    expect(l.reports).toEqual([expect.objectContaining({ players: [A, B], winner: 1 })]);
    expect(l.reports[0].quest).toBeUndefined();
    expect(l.reports[0].masteryPlays).toBeUndefined();
  }, 120_000);

  it('a state hash that disagrees voids the match for both', () => {
    const w = new World(PERFECT, DEFAULT_TIMINGS, false);
    w.start();
    w.run(3200 + 6000); // past tick 100
    w.toRoom(0, { type: 'hash', m: 1, tick: 100, hash: 'deadbeef' });
    w.run(100);
    expect(w.phones[0].voided && w.phones[1].voided).toBe(true);
    expect(w.room.status).toBe('void');
  });

  it('rematch: both press it, a new match starts with a new seed', () => {
    const w = new World();
    w.start();
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    const seed1 = w.room.match!.options.seed;
    w.toRoom(0, { type: 'rematch' });
    w.run(100);
    expect(w.room.status).toBe('ended');
    expect(last(w.phones[1].inbox, 'rematch')!.want).toEqual([true, false]);
    w.toRoom(1, { type: 'rematch' });
    w.run(100);
    expect(w.room.status).toBe('playing');
    expect(w.room.match!.n).toBe(2);
    expect(w.room.match!.options.seed).not.toBe(seed1);
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 1));
    expect(w.phones[0].results[1].match).toBe(2);
    expect(w.phones[0].client!.sim.hash()).toBe(w.phones[1].client!.sim.hash());
  }, 90_000);
});

describe('disconnects', () => {
  it('a dropped player rejoins within 30 s and the match carries on in sync', () => {
    const w = new World();
    w.start();
    w.run(3200 + 20_000);
    const before = w.room.match!.H;
    w.disconnect(1);
    w.run(10_000);
    expect(last(w.phones[0].inbox, 'peer')).toMatchObject({ connected: false, reconnectWithin: 30_000 });
    // the game waits for the missing player (lockstep)
    expect(w.room.match!.H - before).toBeLessThan(15);
    expect(w.connect(1, hello('rejoin', DECK_B, { token: w.phones[1].token }))).toMatchObject({ ok: true, team: 1 });
    w.run(100);
    expect(last(w.phones[0].inbox, 'peer')).toMatchObject({ connected: true });
    expect(last(w.phones[1].inbox, 'resume')).toBeTruthy();
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    expect(w.phones[0].client!.sim.hash()).toBe(w.phones[1].client!.sim.hash());
    expect(w.phones[0].results[0].replays).toEqual(['ok', 'ok']);
  }, 60_000);

  it('rejoining on the same page (keeping the match) also carries on in sync', () => {
    const w = new World({ delayMs: 30, jitterMs: 20, reorder: 0.1, seed: 5 });
    w.rejoinInPlace = true;
    w.start();
    w.run(3200 + 15_000);
    w.disconnect(1);
    // the phone keeps playing for a moment while its messages go nowhere
    w.run(3000);
    expect(w.connect(1, hello('rejoin', DECK_B, { token: w.phones[1].token }))).toMatchObject({ ok: true });
    w.run(5 * MIN, () => w.phones.every((p) => p.results.length > 0));
    expect(w.phones[0].results[0]?.result.reason).not.toBe('opponent left');
    expect(w.phones[0].client!.sim.hash()).toBe(w.phones[1].client!.sim.hash());
  }, 60_000);

  it('a player gone for more than 30 s loses; a wrong token cannot take their seat', () => {
    const w = new World();
    w.start();
    w.run(3200 + 10_000);
    w.disconnect(1);
    expect(w.room.hello(hello('rejoin', DECK_B, { token: 'guess' }), w.now)).toMatchObject({ ok: false, code: 'not_found' });
    w.run(31_000);
    const r = w.phones[0].results[0];
    expect(r.result).toMatchObject({ winner: 0, reason: 'opponent left' });
    expect(w.room.status).toBe('ended');
  });

  it('leaving on purpose ends the match straight away', () => {
    const w = new World();
    w.start();
    w.run(5000);
    w.toRoom(0, { type: 'leave' });
    w.run(100);
    expect(w.phones[1].results[0].result).toMatchObject({ winner: 1, reason: 'opponent left' });
  });

  it('the room survives a server restart mid-match (saved snapshot -> rebuilt, same state)', () => {
    const w = new World();
    w.start(true, ['a'.repeat(32),'b'.repeat(32)]);
    w.run(3200 + 30_000);
    const snap = JSON.parse(JSON.stringify(w.room.snapshot()));
    const restored = RoomCore.restore(snap, { send() {}, close() {}, rand32: () => 1, token: () => 'x' });
    expect(restored.match!.sim.hash()).toBe(w.room.match!.sim.hash());
    expect(restored.match!.H).toBe(w.room.match!.H);
    expect(Object.values(w.room.match!.masteryPlays![0]).length).toBeGreaterThan(0);
    expect(restored.match!.masteryPlays).toEqual(w.room.match!.masteryPlays);
  });
});

describe('bad network', () => {
  for (const net of [
    { name: '120 ms + 100 ms jitter + 20% reordered', delayMs: 120, jitterMs: 100, reorder: 0.2, seed: 7 },
    { name: '40 ms + heavy reordering (50%)', delayMs: 40, jitterMs: 60, reorder: 0.5, seed: 11 },
  ]) {
    it(`stays in sync: ${net.name}`, () => {
      const w = new World(net);
      w.start();
      w.run(8 * MIN, () => w.phones.every((p) => p.results.length > 0));
      const [p0, p1] = w.phones;
      expect(p0.voided || p1.voided).toBe(false);
      expect(p0.results[0]?.verified).toBe(true);
      expect(p0.client!.sim.hash()).toBe(p1.client!.sim.hash());
      expect(p0.client!.sim.hash()).toBe(w.room.match!.sim.hash());
      // the adaptive input delay grew with the ping
      expect(p0.client!.delay).toBeGreaterThan(3);
      const team: Team = 0;
      expect(w.room.match!.log.some((c) => c.team === team)).toBe(true);
    }, 90_000);
  }
});

describe('server-authorized star cosmetics',()=>{
  it('projects per-seat cosmetics separately from the deterministic match and retains them on rejoin',()=>{
    const sent: Array<{to:number;msg:ServerMsg}>=[];
    let n=0;
    const io={send:(to:number,msg:ServerMsg)=>sent.push({to,msg}), close:()=>{},rand32:()=>12345,token:()=>`token-${++n}`};
    const room=new RoomCore(io);
    expect(room.claim('ABCDEF',0)).toBe(true);
    // Only the verified Directory argument can set a cosmetic. It cannot name a card outside this deck.
    const untrusted={...hello('create',DECK_A),masteryStars:{octoOverlord:3}};
    expect(room.hello(untrusted,0)).toEqual({ok:true,team:0});
    expect(room.hello(hello('join',DECK_B),0,[],undefined,{junkGolem:2,octoOverlord:3})).toEqual({ok:true,team:1});
    const first=sent.find(m=>m.to===0&&m.msg.type==='start')?.msg as Extract<ServerMsg,{type:'start'}>;
    expect(first.masteryStars).toEqual([{}, {junkGolem:2}]);
    expect(Object.hasOwn(first.options,'masteryStars')).toBe(false);
    const before=room.match!.sim.hash();
    const restored=RoomCore.restore(room.snapshot(),io);
    expect(restored.match!.sim.hash()).toBe(before);
    expect(restored.hello(hello('rejoin',DECK_B,{token:'token-2'}),1)).toEqual({ok:true,team:1});
    const resume=sent.findLast(m=>m.to===1&&m.msg.type==='resume')?.msg as Extract<ServerMsg,{type:'resume'}>;
    expect(resume.masteryStars).toEqual(first.masteryStars);
  });
});

it('keeps a single owner’s verified evolution and mastery independent across restore',()=>{
  const sent: Array<{to:number;msg:ServerMsg}>=[];
  let seq=0;
  const io={send:(to:number,msg:ServerMsg)=>sent.push({to,msg}),close:()=>{},rand32:()=>20261,token:()=>`tag-${++seq}`};
  const room=new RoomCore(io);
  expect(room.claim('JKL234',0)).toBe(true);
  const own:CardId[]=['scrapBot',...DECK_B.filter(c=>c!=='scrapBot').slice(0,7)];
  expect(room.hello({...hello('create',DECK_A),masteryStars:{scrapBot:3},verifiedEvolution:'scrapBot'},0)).toEqual({ok:true,team:0});
  const authenticated={...hello('join',own),accountId:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'};
  expect(room.hello(authenticated,0,[],'scrapBot',{scrapBot:2})).toEqual({ok:true,team:1});
  const first=sent.find(m=>m.to===1&&m.msg.type==='start')?.msg as Extract<ServerMsg,{type:'start'}>;
  expect(first.options.evolutions).toEqual([null,'scrapBot']);
  expect(first.masteryStars).toEqual([{}, {scrapBot:2}]);
  expect(first.options).not.toHaveProperty('masteryStars');
  const original=room.match!.sim.hash();
  const recovered=RoomCore.restore(room.snapshot(),io);
  expect(recovered.match!.sim.hash()).toBe(original);
  expect(recovered.hello(hello('rejoin',own,{token:'tag-2'}),1,[],undefined,{scrapBot:1})).toEqual({ok:true,team:1});
  const resume=sent.findLast(m=>m.to===1&&m.msg.type==='resume')?.msg as Extract<ServerMsg,{type:'resume'}>;
  expect(resume.options.evolutions).toEqual(first.options.evolutions);
  expect(resume.masteryStars).toEqual(first.masteryStars);
});

it('relays Titan’s accepted Snap command and verifies both players’ replays', () => {
  const titan = 'titan' as CardId;
  const w = new World({ ...PERFECT, seed: 2 });
  w.room.claim('ABCDEF', w.now);
  expect(w.connect(0, hello('create', [titan, ...DECK_A.slice(0, 7)]))).toMatchObject({ ok: true });
  expect(w.connect(1, hello('join', DECK_B))).toMatchObject({ ok: true });
  w.run(8 * MIN);
  const first = w.phones[0].client!, second = w.phones[1].client!;
  expect(first.sim.log.some(c=>c.team===0&&c.type==='ability'&&c.card===titan)).toBe(true);
  expect(first.sim.hash()).toBe(second.sim.hash());
  expect(w.phones[0].results[0]).toMatchObject({ verified: true, replays:['ok','ok'] });
});
