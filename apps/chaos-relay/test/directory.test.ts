// The player directory on the local Cloudflare runtime: register, pick a name#tag,
// the name rules, the weekly rename limit, profiles, and that a key can't be guessed.
import { PROTOCOL_VERSION } from '@games/chaos-online';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Bot, BOT_MATCH_VERSION, BOT_PRESETS, botBrainSeed, botMatchOptions, MAX_MATCH_TICKS, newProfile, profileFromProgress, progressOf, Simulation, towerLevel, type BotMatchRecord, type CardId, type Profile, type ServerProgress } from '@games/chaos-core';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8791, { API_PER_IP: 1000, BATTLE_PACE: 0, MIGRATE_BEFORE: 9e15 }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newPlayer = () => ({ id: hex(16), key: hex(32) });
async function api(path: string, body: unknown) {
  const r = await fetch(`${relay.url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cv: PROTOCOL_VERSION, ...(body as object) }) });
  return { status: r.status, body: (await r.json()) as Record<string, unknown>, cors: r.headers.get('access-control-allow-origin') };
}

describe('player directory', () => {
  it('registers on first use, then names are name#tag and unique per tag', async () => {
    const a = newPlayer(), b = newPlayer();
    const me = await api('me', a);
    expect(me.status).toBe(200);
    expect(me.cors).toBe('*');
    expect(me.body).toMatchObject({ id: a.id, name: null, tag: null });
    const na = await api('name', { ...a, name: '  Milo  ' });
    const nb = await api('name', { ...b, name: 'milo' });
    expect(na.body.name).toBe('Milo');
    expect(nb.body.name).toBe('milo');
    expect(String(na.body.tag)).toMatch(/^\d{4}$/);
    expect(na.body.tag).not.toBe(nb.body.tag);
    // profiles by name#tag (any case, spaces round the #)
    await api('me', { ...a, stats: { fav: 'stormWyrm' } });
    const p = await api('profile', { ...b, who: `MILO # ${na.body.tag}` });
    expect(p.body).toMatchObject({ id: a.id, name: 'Milo', tag: na.body.tag, trophies: 0, best: 0, level: 1, fav: 'stormWyrm', wins: 0 });
    expect(p.body.key).toBeUndefined();
    expect((await api('profile', { ...b, who: 'Nobody#0000' })).status).toBe(404);
  });

  it('refuses rude, reserved and badly formed names (server-side too)', async () => {
    const a = newPlayer();
    for (const bad of ['ADM1N', 'Chaos Clash', 'Sh1tHead', 'xx', 'way too long name here', 'Milo<script>']) {
      const r = await api('name', { ...a, name: bad });
      expect(r.status, bad).toBe(409);
      expect(r.body.error, bad).toBe('bad_name');
    }
  });

  it('name changes: first pick + one fix right away, then once a week; capitals any time', async () => {
    const a = newPlayer();
    expect((await api('name', { ...a, name: 'Firsty' })).body.renamedAt).toBeNull();
    const fix = await api('name', { ...a, name: 'Second' });
    expect(fix.status).toBe(200);
    expect(fix.body.nextRename).toBeGreaterThan(Date.now() + 6 * 24 * 3600_000);
    const tag = fix.body.tag;
    const caps = await api('name', { ...a, name: 'SECOND' });
    expect(caps.status).toBe(200);
    expect(caps.body).toMatchObject({ name: 'SECOND', tag });
    const soon = await api('name', { ...a, name: 'Third' });
    expect(soon.status).toBe(409);
    expect(soon.body.error).toBe('too_soon');
  });

  it("someone else's id needs its key", async () => {
    const a = newPlayer();
    await api('me', a);
    const r = await api('name', { id: a.id, key: hex(32), name: 'Thief' });
    expect(r.status).toBe(403);
    expect((await api('me', { id: 'nope', key: 'x' })).status).toBe(400);
  });
});

/** a named player */
async function named(name: string) {
  const p = newPlayer();
  const r = await api('name', { ...p, name });
  return { ...p, name, tag: String(r.body.tag), full: `${name}#${r.body.tag}` };
}
type Live = { ws: WebSocket; inbox: Array<Record<string, unknown>>; wait(type: string, ms?: number): Promise<Record<string, unknown>> };
async function social(p: { id: string; key: string }, status = 'online'): Promise<Live> {
  const ws = new WebSocket(`${relay.url.replace('http', 'ws')}/social?id=${p.id}&cv=${PROTOCOL_VERSION}`);
  const inbox: Array<Record<string, unknown>> = [];
  ws.onmessage = (e) => inbox.push(JSON.parse(String(e.data)));
  await new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('socket')); });
  ws.send(JSON.stringify({ type: 'auth', key: p.key, status }));
  const wait = async (type: string, ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      const i = inbox.findIndex((m) => m.type === type);
      if (i >= 0) return inbox.splice(i, 1)[0];
      if (Date.now() > end) throw new Error(`no ${type} (got ${JSON.stringify(inbox)})`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };
  await wait('ready');
  return { ws, inbox, wait };
}
const list = async (p: { id: string; key: string }) => (await api('friends', p)).body as { friends: Array<{ id: string; presence: string }>; incoming: Array<{ id: string }>; outgoing: Array<{ id: string }>; blocked: Array<{ id: string }> };

describe('friends', () => {
  it('request -> accept -> presence (online / in battle / offline) -> remove', async () => {
    const a = await named('Ann'), b = await named('Bob');
    const bLive = await social(b);
    const sent = await api('friend', { ...a, op: 'add', who: b.full.toLowerCase() });
    expect(sent.body.message).toBe('Friend request sent!');
    await bLive.wait('changed');
    expect((await list(b)).incoming.map((x) => x.id)).toEqual([a.id]);
    expect((await list(a)).outgoing.map((x) => x.id)).toEqual([b.id]);
    expect((await api('friend', { ...a, op: 'add', who: b.full })).body.error).toBe('already');
    const acc = await api('friend', { ...b, op: 'accept', who: a.id });
    expect(acc.body.message).toBe('You are now friends!');
    expect((await list(a)).friends).toMatchObject([{ id: b.id, presence: 'online', name: 'Bob' }]);
    // presence follows the live connection
    const aLive = await social(a);
    bLive.ws.send(JSON.stringify({ type: 'status', status: 'battle' }));
    await aLive.wait('changed');
    expect((await list(a)).friends[0].presence).toBe('battle');
    bLive.ws.close();
    await aLive.wait('changed');
    expect((await list(a)).friends[0].presence).toBe('offline');
    await api('friend', { ...a, op: 'remove', who: b.id });
    expect((await list(a)).friends).toEqual([]);
    expect((await list(b)).friends).toEqual([]);
    aLive.ws.close();
  });

  it('two players adding each other become friends; decline; you can\'t add yourself or a missing name', async () => {
    const a = await named('Cat'), b = await named('Dan'), c = await named('Eve');
    await api('friend', { ...a, op: 'add', who: b.full });
    expect((await api('friend', { ...b, op: 'add', who: a.full })).body.message).toBe('You are now friends!');
    await api('friend', { ...c, op: 'add', who: a.full });
    await api('friend', { ...a, op: 'decline', who: c.id });
    expect((await list(a)).incoming).toEqual([]);
    expect((await api('friend', { ...a, op: 'add', who: a.full })).body.error).toBe('self');
    expect((await api('friend', { ...a, op: 'add', who: 'Nobody#0001' })).status).toBe(404);
    // no name yet: can't add anyone
    const anon = newPlayer();
    expect((await api('friend', { ...anon, op: 'add', who: a.full })).body.error).toBe('no_name');
  });

  it('blocking ends the friendship and silently drops their requests and invites', async () => {
    const a = await named('Fay'), b = await named('Gus');
    await api('friend', { ...a, op: 'add', who: b.full });
    await api('friend', { ...b, op: 'accept', who: a.id });
    await api('friend', { ...b, op: 'block', who: a.id });
    expect((await list(b)).blocked.map((x) => x.id)).toEqual([a.id]);
    expect((await list(a)).friends).toEqual([]);
    expect((await api('friend', { ...a, op: 'add', who: b.full })).body.message).toBe('Friend request sent!');
    expect((await list(b)).incoming).toEqual([]);
    expect((await api('invite', { ...a, who: b.id, mode: '1v1', code: 'ABCDEF' })).body.error).toBe('not_friends');
    await api('friend', { ...b, op: 'unblock', who: a.id });
    expect((await list(b)).blocked).toEqual([]);
  });

  it('invites reach an online friend live, never an offline one', async () => {
    const a = await named('Hal'), b = await named('Ivy');
    await api('friend', { ...a, op: 'add', who: b.full });
    await api('friend', { ...b, op: 'accept', who: a.id });
    expect((await api('invite', { ...a, who: b.id, mode: '1v1', code: 'ABCDEF' })).body.error).toBe('offline');
    const bLive = await social(b);
    const r = await api('invite', { ...a, who: b.id, mode: '2v2', code: 'QWERTY' });
    expect(r.body).toMatchObject({ sent: true, busy: false });
    const inv = await bLive.wait('invite');
    expect(inv).toMatchObject({ mode: '2v2', code: 'QWERTY', from: { id: a.id, name: 'Hal', tag: a.tag } });
    bLive.ws.close();
  });

  it('a live connection needs the right key', async () => {
    const a = await named('Joy');
    const ws = new WebSocket(`${relay.url.replace('http', 'ws')}/social?id=${a.id}&cv=${PROTOCOL_VERSION}`);
    const msgs: string[] = [];
    ws.onmessage = (e) => msgs.push(String(e.data));
    await new Promise<void>((res) => { ws.onopen = () => res(); });
    ws.send(JSON.stringify({ type: 'auth', key: hex(32) }));
    await new Promise<void>((res) => { ws.onclose = () => res(); });
    expect(msgs.join()).toContain('forbidden');
  });
});

const DECK: CardId[] = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];
/** play the battle the server set up, the way the game does (the player's moves come from a bot here) */
function playBattle(p: Profile, seed: number, botTrophies: number, skill = BOT_PRESETS.strong): BotMatchRecord {
  const base = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: DECK, levels: Object.fromEntries(DECK.map((c) => [c, p.cards[c]?.level ?? 1])), towerLevel: towerLevel(p) };
  const { options, bot } = botMatchOptions(base);
  const sim = new Simulation(options);
  const brain = new Bot(1, bot.skill, botBrainSeed(seed));
  const me = new Bot(0, skill, seed + 1);
  while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
    for (const c of brain.think(sim)) sim.queue(c);
    for (const c of me.think(sim)) sim.queue(c);
    sim.step();
  }
  return { ...base, commands: sim.log.filter((c) => c.team === 0), result: { winner: sim.result!.winner, stars: sim.result!.stars, tick: sim.result!.tick } };
}

describe('verified trophies + leaderboard', () => {
  it('only battles the server re-ran count; the top 100 is by verified trophies; your rank shows', async () => {
    const a = await named('Leo');
    // results are checked against the server's copy of your cards, so put one there first
    const mine0 = newProfile(77); mine0.tutorial = 'done'; mine0.level = 6; mine0.deck = DECK.slice();
    for (const c of DECK) mine0.cards[c] = { level: 6, count: 0 };
    const synced = (await api('sync', { ...a, ops: [], migrate: progressOf(mine0) })).body as { progress: ServerProgress };
    const prog = profileFromProgress(synced.progress);
    let verified = 0, wins = 0;
    for (let i = 0; i < 4; i++) {
      const m = (await api('match', { ...a, trophies: 0 })).body as { match: string; seed: number; botTrophies: number };
      expect(m.botTrophies).toBe(verified);
      const rec = playBattle(prog, m.seed, m.botTrophies);
      const r = (await api('result', { ...a, match: m.match, record: rec })).body as { verified: boolean; vtrophies: number; change: number; rank: number };
      expect(r.verified).toBe(true);
      if (rec.result.winner === 0) { wins++; expect(r.change).toBeGreaterThan(0); }
      verified = r.vtrophies;
      // a result can be sent once
      expect((await api('result', { ...a, match: m.match, record: rec })).status).toBe(404);
    }
    expect(wins).toBeGreaterThan(0);
    // claiming a win that didn't happen: not counted
    // the server picks the bot from its own copy of your trophies (the 50 sent here is ignored), never below your verified ones
    const m = (await api('match', { ...a, trophies: 50 })).body as { match: string; seed: number; botTrophies: number };
    expect(m.botTrophies).toBeGreaterThanOrEqual(verified);
    const rec = playBattle(prog, m.seed, m.botTrophies, BOT_PRESETS.weak);
    const lie: BotMatchRecord = { ...rec, result: { winner: 0, stars: [3, 0], tick: rec.result.tick } };
    const bad = (await api('result', { ...a, match: m.match, record: rec.result.winner === 0 ? { ...rec, botTrophies: 0 } : lie })).body as { verified: boolean; vtrophies: number; outcome: string; change: number };
    expect(bad.verified).toBe(false);
    // ...and it counts as a loss, like a battle never reported (audit S4)
    expect(bad.outcome).toBe('loss');
    expect(bad.vtrophies).toBe(verified + bad.change);
    expect(bad.vtrophies).toBeLessThanOrEqual(verified);
    verified = bad.vtrophies;
    // the leaderboard
    const top = (await api('top', a)).body as { top: Array<{ rank: number; name: string; tag: string; trophies: number; level: number }>; me: { rank: number; trophies: number } };
    expect(top.me.trophies).toBe(verified);
    expect(top.top.length).toBeLessThanOrEqual(100);
    for (let i = 1; i < top.top.length; i++) expect(top.top[i - 1].trophies).toBeGreaterThanOrEqual(top.top[i].trophies);
    const mine = top.top.find((x) => x.name === 'Leo' && x.tag === a.tag);
    if (mine) expect(mine.rank).toBe(top.me.rank);
    expect(top.me.rank).toBeGreaterThanOrEqual(1);
  }, 120_000);
});

describe('public progress', () => {
  it('shows starter counters until a server save exists, then displays its progress without changing the verified rank', async () => {
    const a = await named('Hugo');
    const saved = newProfile();
    saved.trophies = 1234;
    saved.bestTrophies = 1500;
    saved.level = 7;
    saved.stats.wins = 42;
    // A returning phone can choose a favourite before its first sync.
    await api('me', { ...a, stats: { fav: 'stormWyrm' } });
    const read = () => api('profile', { ...a, who: a.full });
    const top = async () => (await api('top', a)).body as { top: Array<{ id: string; trophies: number; level: number }>; me: { trophies: number } };
    expect((await read()).body).toMatchObject({ trophies: 0, best: 0, level: 1, wins: 0, fav: 'stormWyrm' });
    const before = await top();
    expect(before.me.trophies).toBe(0);
    expect(before.top.find(e => e.id === a.id)).toMatchObject({ trophies: 0, level: 1 });

    // This local fixture uses the existing allowed legacy migration path.
    const sync = await api('sync', { ...a, migrate: saved, ops: [] });
    expect(sync.status).toBe(200);
    expect(sync.body.migrated).toBe(true);
    const progress = sync.body.progress as ServerProgress;
    expect(progress.level).toBeGreaterThan(1);
    expect((await read()).body).toMatchObject({
      trophies: progress.trophies, best: progress.bestTrophies,
      level: progress.level, wins: progress.stats.wins ?? 0, fav: 'stormWyrm',
    });
    const after = await top();
    expect(after.me.trophies).toBe(0);
    expect(after.top.find(e => e.id === a.id)).toMatchObject({ trophies: 0, level: progress.level });
  });
});
