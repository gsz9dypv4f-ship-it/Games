// Server-stored progress on the local Cloudflare runtime: the first sync keeps a phone's
// progress once (impossible numbers cut), later changes are checked (chests, upgrades, shop,
// codes, battles re-run), offline changes sent later count, a save code on a new phone gets
// the server's copy, and online rooms use the server's card levels, never the phone's.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Bot, BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, dayNumber, deckLevels, newProfile, MAX_MATCH_TICKS, PLAYER_MAX_LEVEL, LEVELS, profileFromProgress, progressOf,
  Simulation, towerLevel, TROPHY_ROAD, questDay, questWeek, type BotMatchRecord, type CardId, type Profile, type ProgressOp, type ServerProgress,
} from '@games/chaos-core';
import { PROTOCOL_VERSION, type Hello, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';
import { CARDS, makeBotOpponent, STARTER_DECK, ticks, tutorialPracticeRecord } from '@games/chaos-core';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8792, { API_PER_IP: 1000, CREATES_PER_DEVICE: 1000, CREATES_PER_IP: 1000, JOINS_PER_DEVICE: 1000, COUNTDOWN_MS: 100, MIGRATE_BEFORE: 9e15, BATTLE_PACE: 0 }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newPlayer = () => ({ id: hex(16), key: hex(32) });
type Reply = { progress: ServerProgress; ver: number; applied: number; rejected: Array<{ i: number; reason: string }>; now: number; migrated: boolean; cut: string[] };
async function api(path: string, body: unknown) {
  const r = await fetch(`${relay.url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cv: PROTOCOL_VERSION, ...(body as object) }) });
  return (await r.json()) as Reply & Record<string, unknown>;
}
const op = (o: ProgressOp, at = Date.now()) => ({ ...o, at, tz: 0 });
const GIFT = () => `gift:${dayNumber(Date.now())}`;

function veteran(): Profile {
  const p = newProfile(4321);
  p.tutorial = 'done';
  p.trophies = p.bestTrophies = 250;
  p.cards.freezePulse = { level: 1, count: 0 };
  p.cards.raptorRider = { level: 1, count: 0 };
  p.level = 3; p.xp = 10; // 80 XP: explains a few upgrades
  p.cards.scrapBot = { level: 4, count: 3 };
  p.coins = 500; p.gems = 40;
  return p;
}

function playBattle(p: Profile, seed: number, botTrophies = p.trophies): BotMatchRecord {
  const base = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: p.deck.slice(), levels: deckLevels(p), towerLevel: towerLevel(p) };
  const { options, bot } = botMatchOptions(base);
  const sim = new Simulation(options);
  const enemy = new Bot(1, bot.skill, botBrainSeed(seed)), me = new Bot(0, 'strong', seed ^ 0x55);
  while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
    for (const c of me.think(sim)) sim.queue(c);
    for (const c of enemy.think(sim)) sim.queue(c);
    sim.step();
  }
  const r = sim.result!;
  return { ...base, commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })), result: { winner: r.winner, stars: [r.stars[0], r.stars[1]], tick: r.tick } };
}

describe('server-stored progress', () => {
  it('migration: the first sync keeps the phone\'s progress once; later ones ignore it', async () => {
    const a = newPlayer(), p = veteran();
    const first = await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    expect(first.migrated).toBe(true);
    expect(first.cut).toEqual([]);
    expect(first.progress.cards.scrapBot).toEqual({ level: 4, count: 3 });
    expect(first.progress.coins).toBe(500);
    // a second "migration" (e.g. an edited phone) changes nothing
    const again = await api('sync', { ...a, ops: [], migrate: { ...progressOf(p), coins: 999_999, cards: { ...p.cards, scrapBot: { level: 10, count: 0 } } } });
    expect(again.migrated).toBe(false);
    expect(again.progress.coins).toBe(500);
    expect(again.progress.cards.scrapBot!.level).toBe(4);
    // trophies for the leaderboard still start at 0
    expect(again.vtrophies).toBe(0);
  });

  it('replays practice on the relay and keeps the starter chest and first-open tips on the account', async () => {
    const a = newPlayer(), p = newProfile(4321), seed = 81937;
    await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    const bot = makeBotOpponent(0, seed, { tutorial: true });
    const sim = new Simulation({ seed, decks: [STARTER_DECK, bot.deck], levels: [{}, bot.levels], towerLevels: [1, 1], tutorialPractice: true });
    const brain = new Bot(1, bot.skill, botBrainSeed(seed));
    const card = sim.players[0].hand.find((c) => CARDS[c].kind === 'unit' && CARDS[c].cost <= 5)!;
    const step = () => { for (const c of brain.think(sim)) sim.queue(c); sim.step(); };
    sim.queue({ team: 0, type: 'play', tick: 0, card, x: 5.8, y: 22 });
    for (let i = 0; i <= ticks(6); i++) step();
    const rejected = await api('sync', { ...a, ops: [op({ t: 'tutorialPractice', record: tutorialPracticeRecord(seed, sim.log) })] });
    expect(rejected.rejected).toEqual([{ i: 0, reason: 'practice drill incomplete' }]);
    expect(rejected.progress.tutorial).toBe('battle');
    sim.queue({ team: 0, type: 'pickMod', tick: sim.tick, offerId: sim.players[0].offer!.id, choice: 0 });
    step();
    const done = await api('sync', { ...a, ops: [op({ t: 'tutorialPractice', record: tutorialPracticeRecord(seed, sim.log) }), op({ t: 'tutorialTip', tip: 'cards' })] });
    expect(done.rejected).toEqual([]);
    expect(done.progress).toMatchObject({ tutorial: 'chest', onboardingTips: ['cards'], trophies: 0, xp: 0 });
    const anotherDevice = await api('sync', { ...a, ops: [] });
    expect(anotherDevice.progress).toMatchObject({ tutorial: 'chest', onboardingTips: ['cards'] });
    expect(anotherDevice.progress.chests[0]?.kind).toBe('wooden');
  });

  it('accepts frontier marks only from verified trophy claims, never from migration', async () => {
    const a=newPlayer(), profile=veteran();
    const frontier=TROPHY_ROAD.findIndex(m=>m.verified && m.reward.type==='arena');
    expect(frontier).toBeGreaterThan(0);
    profile.trophies=profile.bestTrophies=TROPHY_ROAD[frontier]!.trophies;
    profile.road.claimed.push(frontier);
    const first=await api('sync',{...a,ops:[],migrate:progressOf(profile)});
    expect(first.migrated).toBe(true);
    expect(first.progress.road.claimed).not.toContain(frontier);
    expect(first.vtrophies).toBe(0);
    const claim=await api('sync',{...a,ops:[op({t:'road',i:frontier})]});
    expect(claim.rejected).toEqual([{i:0,reason:'not ready'}]);
    expect(claim.progress.road.claimed).not.toContain(frontier);
  });

  it('keeps cosmetic unlocks and public badges authoritative across crafted migration and sync', async () => {
    const a = newPlayer(), p = veteran(), b = newPlayer();
    await api('name', { ...a, name: 'BadgeTester' });
    const i = TROPHY_ROAD.findIndex((m) => m.reward.type === 'cosmetic');
    p.trophies = p.bestTrophies = 5000;
    p.road.claimed.push(i);
    p.achievements.cosmeticChaos = { claimed: true };
    p.cosmetics.owned.push('badge.chaos', 'skin.lab.reactor', 'back.bolt');
    p.cosmetics.badge = 'badge.chaos';
    p.cosmetics.arenaSkins.lab = 'skin.lab.reactor';
    p.cosmetics.cardBack = 'back.bolt';
    const first = await api('sync', { ...a, migrate: progressOf(p), ops: [] });
    expect(first.progress.cosmeticsOwned).toEqual(['skin.classic', 'back.classic', 'badge.none']);
    expect(first.progress.road.claimed).not.toContain(i);
    expect(first.progress.achievements.cosmeticChaos).toBeUndefined();
    const attempt = await api('sync', { ...a, ops: [
      op({ t: 'cosmetic', id: 'badge.chaos' }),
      op({ t: 'cosmetic', id: 'back.bolt' }),
      op({ t: 'road', i }), op({ t: 'cosmetic', id: 'badge.none' }),
    ] });
    expect(attempt.rejected.map((m) => m.reason)).toEqual(['cosmetic not earned', 'cosmetic not earned', 'cosmetic needs verified trophies']);
    expect(attempt.progress.cosmeticsEquipped?.badge).toBe('badge.none');
    await api('me', { ...a, stats: { trophies: 9999, badge: 'badge.chaos' } });
    expect(await api('profile', { ...b, who: a.id })).not.toHaveProperty('badge');
  });

  it('unlocks cosmetics after real relay-replayed wins and syncs an equipped badge', async () => {
    const a = newPlayer(), b = newPlayer(), p = newProfile(42);
    p.tutorial = 'done';
    for (const c of p.deck) p.cards[c] ??= { level: 1, count: 0 };
    p.chests[0] = { kind: 'gold', arena: 0, unlockStart: Date.now() - 60_000, unlockEnd: Date.now() - 500 };
    const named = await api('name', { ...a, name: 'CupWinner' });
    expect(named).toHaveProperty('tag');
    const first = await api('sync', { ...a, migrate: progressOf(p), ops: [] });
    expect(first.progress.cosmeticsOwned).not.toContain('badge.rival');
    let verified = 0;
    for (let i = 0; i < 12 && verified < 40; i++) {
      const m = await api('match', a) as unknown as { match: string; seed: number; botTrophies: number };
      const r = await api('result', { ...a, match: m.match, record: playBattle(p, m.seed, m.botTrophies) });
      expect(r.verified).toBe(true);
      verified = Number(r.vtrophies);
    }
    expect(verified).toBeGreaterThanOrEqual(40);
    const road = (id: string) => TROPHY_ROAD.findIndex((m) => m.reward.type === 'cosmetic' && m.reward.id === id);
    const actual = await api('sync', { ...a, ops: [
      op({ t: 'road', i: road('badge.rival') }),
      op({ t: 'road', i: road('skin.sunny.kite') }),
      op({ t: 'open', slot: 0, gems: false }),
      op({ t: 'cosmetic', id: 'badge.rival' }),
      op({ t: 'cosmetic', id: 'skin.sunny.kite', arena: 'sunny' }),
    ] });
    expect(actual.rejected).toEqual([]);
    expect(actual.progress.cosmeticsOwned).toEqual(expect.arrayContaining(['badge.rival', 'skin.sunny.kite', 'back.rally']));
    expect(actual.progress.cosmeticsEquipped).toMatchObject({ badge: 'badge.rival', arenaSkins: { sunny: 'skin.sunny.kite' } });
    expect(await api('profile', { ...b, who: a.id })).toHaveProperty('badge', 'badge.rival');
    const reload = await api('sync', { ...a, ops: [] });
    expect(reload.progress.cosmeticsEquipped).toEqual(actual.progress.cosmeticsEquipped);
  }, 80_000);

  it('discards forged quest state, grants UTC login once, and only credits a replayed bot battle once', async () => {
    const a = newPlayer(), p = veteran();
    const day = questDay(Date.now());
    const fake = { key: day, claimed: [], counts: { wins: 999, matches: 999, deploys: 999, unstoppable: 999, onlineWins: 999 } };
    await api('sync', { ...a, migrate: { ...progressOf(p), questJournal: { daily: fake, weekly: { ...fake, key: questWeek(day) }, login: { day: day - 1, streak: 6 } } }, ops: [] });
    const initial = await api('quest-journal', { ...a, action: 'read' });
    expect(initial.journal).toMatchObject({ daily: { key: day, counts: { wins: 0, deploys: 0 } }, login: null });
    expect((await api('quest-journal', { ...a, action: 'quest', quest: 'daily-win', period: day })).error).toBe('quest_claim');
    const legacy = await api('sync', { ...a, ops: [op({ t: 'login' }), op({ t: 'quest', id: 'win2' })] });
    expect(legacy.rejected).toHaveLength(2);
    const login = await api('quest-journal', { ...a, action: 'login', period: day, streak: 7, now: Date.now() + 86_400_000 });
    expect(login.reward).toEqual({ coins: 100, gems: 0 });
    expect((await api('quest-journal', { ...a, action: 'login', period: day })).error).toBe('quest_claim');
    const offline = newPlayer();
    const offlineSaved = await api('sync', { ...offline, migrate: progressOf(p), ops: [] });
    const offlineRecord = playBattle(profileFromProgress(offlineSaved.progress), 438324, 250);
    const offlineAccepted = await api('sync', { ...offline, ops: [op({ t: 'battle', record: offlineRecord, match: 'not-issued' })] });
    expect(offlineAccepted.rejected).toEqual([]);
    expect(offlineAccepted.progress.questJournal?.daily.counts.matches).toBe(0);
    const ticket = await api('match', { ...a, trophies: p.trophies });
    const record = playBattle(profileFromProgress(legacy.progress), ticket.seed, ticket.botTrophies);
    const lying = { ...record, result: { ...record.result, tick: record.result.tick + 1 } };
    expect((await api('sync', { ...a, ops: [op({ t: 'battle', record: lying })] })).rejected).toHaveLength(1);
    const earned = await api('sync', { ...a, ops: [op({ t: 'battle', record, match: ticket.match })] });
    expect(earned.rejected).toEqual([]);
    expect(earned.progress.questJournal?.daily.counts).toMatchObject({ matches: 1, onlineWins: 0 });
    expect(earned.progress.questJournal!.daily.counts.deploys).toBeGreaterThan(0);
    const again = await api('sync', { ...a, ops: [op({ t: 'battle', record, match: ticket.match })] });
    expect(again.rejected).toHaveLength(1);
    expect(again.progress.questJournal).toEqual(earned.progress.questJournal);
  });

  it('migration cuts impossible jumps (levels the XP can\'t explain, huge piles)', async () => {
    const a = newPlayer(), p = veteran();
    p.level = 1; p.xp = 0; p.coins = 5e8;
    for (const o of Object.values(p.cards)) o!.level = 9;
    const r = await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    expect(r.cut).toEqual(expect.arrayContaining(['coins', 'levels']));
    expect(Object.values(r.progress.cards).every((o) => o!.level === 1)).toBe(true);
  });

  it('chests, upgrades, shop and codes are checked by the server', async () => {
    const a = newPlayer(), p = veteran();
    p.chests[0] = { kind: 'gold', arena: 0, unlockStart: null, unlockEnd: null };
    await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    const now = Date.now();
    const r = await api('sync', { ...a, ops: [
      op({ t: 'unlock', slot: 0 }, now),
      op({ t: 'open', slot: 0, gems: false }, now + 2 * 3600_000), // a phone clock pushed 2 h ahead: the server's clock wins
      op({ t: 'upgrade', card: 'octoOverlord' }), // not owned
      op({ t: 'upgrade', card: 'scrapBot' }), // only 3 copies, needs 10
      op({ t: 'buy', item: GIFT() }),
      op({ t: 'code', code: 'NOT-A-REAL-CODE' }),
    ] });
    expect(r.applied).toBe(6);
    expect(r.rejected.map((x) => x.reason)).toEqual(['still locked', 'not found yet', 'not enough cards']);
    expect(r.progress.chests[0]?.unlockEnd).toBeGreaterThan(Date.now() + 50 * 60_000);
    expect(r.progress.codeFails?.length).toBe(1);
    // the free gift was given once; buying it twice the same day is refused
    const twice = await api('sync', { ...a, ops: [op({ t: 'buy', item: GIFT() })] });
    expect(twice.rejected[0]?.reason).toMatch(/already/i);
    // opening with gems costs what the server says
    const gems = twice.progress.gems;
    const paid = await api('sync', { ...a, ops: [op({ t: 'open', slot: 0, gems: true })] });
    expect(paid.rejected).toEqual([]);
    expect(paid.progress.gems).toBeLessThan(gems);
    expect(paid.progress.chests[0]).toBeNull();
  });

  it('offline battles sent later are re-run; replays and tampered levels are refused (too-fast battles: anticheat.test.ts)', async () => {
    const a = newPlayer(), p = veteran();
    const first = await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    const server = profileFromProgress(first.progress);
    const rec = playBattle(server, 1001);
    const tampered = { ...playBattle(server, 1002), levels: { ...rec.levels, scrapBot: 10 } };
    const r = await api('sync', { ...a, ops: [
      op({ t: 'battle', record: rec }),
      op({ t: 'battle', record: rec }), // the same battle again
      op({ t: 'battle', record: tampered }),
    ] });
    expect(r.rejected.map((x) => x.reason)).toEqual(['already counted', 'wrong level: scrapBot']);
    expect(r.progress.stats.battles).toBe(1);
    const won = rec.result.winner === 0;
    expect(r.progress.trophies).toBe(250 + (won ? 30 : rec.result.winner === 1 ? -20 : 0));
  });

  it('a save code on another phone gets the server\'s copy (not the one in the code)', async () => {
    const a = newPlayer(), p = veteran();
    await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    await api('sync', { ...a, ops: [op({ t: 'buy', item: GIFT() })] });
    // the new phone loads an old (or edited) code with the same id + key, then syncs for the first time
    const fromCode = { ...progressOf(p), coins: 1, gems: 99_999 };
    const r = await api('sync', { ...a, ops: [], migrate: fromCode });
    expect(r.migrated).toBe(false);
    expect(r.progress.gems).not.toBe(99_999);
    expect(r.progress.shop?.bought).toContain(GIFT());
    // the wrong key can't read or change it
    const thief = await fetch(`${relay.url}/api/sync`, { method: 'POST', body: JSON.stringify({ cv: PROTOCOL_VERSION, id: a.id, key: hex(32), ops: [] }) });
    expect(thief.status).toBe(403);
  });

  it('online rooms use the server\'s card levels, whatever the phone sends', async () => {
    const a = newPlayer(), b = newPlayer(), p = veteran();
    await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    const deck: CardId[] = p.deck.slice();
    const open = async (path: string, hello: Partial<Hello>) => {
      const ws = new WebSocket(`${relay.url.replace('http', 'ws')}${path}?device=${hex(4)}`);
      const inbox: ServerMsg[] = [];
      ws.onmessage = (e) => inbox.push(JSON.parse(String(e.data)));
      await new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('socket')); });
      ws.send(JSON.stringify({ type: 'hello', v: PROTOCOL_VERSION, code: '', name: 'X', deck, towerLevel: 14, mode: 'create', ...hello }));
      return { ws, inbox };
    };
    const until = async <T extends ServerMsg['type']>(box: ServerMsg[], type: T) => {
      for (let i = 0; i < 300; i++) { const m = box.find((x) => x.type === type); if (m) return m as Extract<ServerMsg, { type: T }>; await new Promise((r) => setTimeout(r, 30)); }
      throw new Error(`no ${type}`);
    };
    // Ana says every card is level 10; Ben has no server progress at all
    const all10 = Object.fromEntries(deck.map((c) => [c, 10]));
    const A = await open('/ws/create', { mode: 'create', equal: false, levels: all10, account: a });
    const room = await until(A.inbox, 'room');
    const B = await open(`/ws/join/${room.code}`, { mode: 'join', code: room.code, levels: all10, account: b });
    const start = await until(A.inbox, 'start');
    const lv = start.options.levels!;
    expect(lv[0].scrapBot).toBe(4); // Ana's real level
    expect(lv[0].plasmaBomb).toBe(1);
    expect(start.options.towerLevels![0]).toBe(towerLevel(p));
    expect(Object.values(lv[1]).every((x) => x === 1)).toBe(true); // unknown player: level 1
    expect(start.options.towerLevels![1]).toBe(1);
    A.ws.close(); B.ws.close();
  });
  it('relays only authenticated equipped earned emotes, not a client Hello assertion', async () => {
    const owner = newPlayer(), guest = newPlayer(), p = newProfile(889);
    // This fixture tests emote ownership, not whether a level-one deck can win
    // three random ladder matches. Use an experienced local player with no
    // verified trophies; the emote still has to be earned through real replays.
    p.tutorial = 'done';
    p.level = PLAYER_MAX_LEVEL;
    for (const c of p.deck) p.cards[c] = { level: LEVELS.max, count: 0 };
    const first = await api('sync', { ...owner, migrate: progressOf(p), ops: [] });
    expect(first.cut).toEqual([]);
    expect(first.vtrophies).toBe(0);
    const profile = profileFromProgress(first.progress);
    const i = TROPHY_ROAD.findIndex((m) => m.reward.type === 'cosmetic' && m.reward.id === 'yeticheer');
    expect(first.progress.road.claimed).not.toContain(i);
    const required = TROPHY_ROAD[i]!.trophies;
    let verified = 0;
    for (let battle = 0; battle < 12 && verified < required; battle++) {
      const m = await api('match', owner) as unknown as { match: string; seed: number; botTrophies: number };
      const record = playBattle(profile, m.seed, m.botTrophies);
      const r = await api('result', { ...owner, match: m.match, record });
      expect(r.verified).toBe(true);
      if (record.result.winner === 0) {
        expect(r.outcome).toBe('win');
        expect(Number(r.vtrophies)).toBeGreaterThan(verified);
      }
      verified = Number(r.vtrophies);
    }
    expect(verified).toBeGreaterThanOrEqual(required);
    const equipped = await api('sync', { ...owner, ops: [op({ t: 'road', i }), op({ t: 'emoteSlots', ids: ['laugh', 'yeticheer'] })] });
    expect(equipped.rejected).toEqual([]);
    const sockets: WebSocket[] = [];
    const open = async (path: string, hello: object) => {
      const ws = new WebSocket(`${relay.url.replace('http', 'ws')}${path}?device=${hex(4)}`);
      sockets.push(ws);
      const messages: ServerMsg[] = [];
      ws.onmessage = (evt) => messages.push(JSON.parse(String(evt.data)));
      await new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('socket')); });
      ws.send(JSON.stringify({ type: 'hello', v: PROTOCOL_VERSION, code: '', deck: p.deck, name: 'Fixture', ...hello }));
      return { ws, messages };
    };
    const expectMessage = async <T extends ServerMsg['type']>(list: ServerMsg[], type: T) => {
      for (let i = 0; i < 150; i++) {
        const m = list.find((msg) => msg.type === type);
        if (m) return m as Extract<ServerMsg, { type: T }>;
        await new Promise((res) => setTimeout(res, 30));
      }
      throw Error(`No ${type}`);
    };
    try {
      const a = await open('/ws/create', { mode: 'create', account: owner });
      const { code } = await expectMessage(a.messages, 'room');
      const b = await open(`/ws/join/${code}`, { mode: 'join', code, account: guest, verifiedEmotes: ['yeticheer'] });
      await expectMessage(a.messages, 'start');
      b.ws.send(JSON.stringify({ type: 'emote', id: 'yeticheer' }));
      b.ws.send(JSON.stringify({ type: 'emote', id: 'wow' }));
      expect(await expectMessage(a.messages, 'emote')).toMatchObject({ id: 'wow', from: 1 });
      a.ws.send(JSON.stringify({ type: 'emote', id: 'yeticheer' }));
      expect(await expectMessage(b.messages, 'emote')).toMatchObject({ id: 'yeticheer', from: 0 });
    } finally {
      for (const ws of sockets) ws.close();
    }
  }, 80_000);

});
