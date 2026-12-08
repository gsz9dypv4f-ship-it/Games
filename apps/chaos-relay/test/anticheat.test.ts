// The three holes found in the audit (docs/audit.md S1-S3), on the local Cloudflare runtime:
// a brand-new account can't import a maxed-out profile on its first sync, switching time zones
// can't repeat the daily reward / free gift, and a bot battle can't be reported without the
// server's copy of your cards or sooner than it could have been played. Normal play still works.
import { PROTOCOL_VERSION } from '@games/chaos-online';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Bot, BOT_MATCH_VERSION, BOT_PRESETS, botBrainSeed, botMatchOptions, dayNumber, deckLevels, MAX_MATCH_TICKS, newProfile, profileFromProgress,
  progressOf, Simulation, towerLevel, trophyChange, type BotMatchRecord, type Profile, type ProgressOp, type ServerProgress,
} from '@games/chaos-core';
import { startLocalRelay, type LocalRelay } from './local';

// every account here counts as new (made after the cut-over). PACE 0.05: a 3-minute battle must
// take at least 9 s from start to result, so the test can show both sides without waiting minutes.
const PACE = 0.05;
let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8795, { API_PER_IP: 1000, MIGRATE_BEFORE: 1, BATTLE_PACE: PACE }); }, 120_000);
afterAll(() => relay?.stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newPlayer = () => ({ id: hex(16), key: hex(32) });
type Reply = { progress: ServerProgress; ver: number; applied: number; rejected: Array<{ i: number; reason: string }>; migrated: boolean; cut: string[] };
async function api(path: string, body: unknown, base = relay.url) {
  const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cv: PROTOCOL_VERSION, ...(body as object) }) });
  return { status: r.status, body: (await r.json()) as Reply & Record<string, unknown> };
}
const op = (o: ProgressOp, tz = 0, at = Date.now()) => ({ ...o, at, tz });

function playBattle(p: Profile, seed: number, botTrophies: number): BotMatchRecord {
  const base = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: p.deck.slice(), levels: deckLevels(p), towerLevel: towerLevel(p) };
  const { options, bot } = botMatchOptions(base);
  const sim = new Simulation(options);
  const enemy = new Bot(1, bot.skill, botBrainSeed(seed)), me = new Bot(0, BOT_PRESETS.strong, seed ^ 0x55);
  while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
    for (const c of me.think(sim)) sim.queue(c);
    for (const c of enemy.think(sim)) sim.queue(c);
    sim.step();
  }
  const r = sim.result!;
  return { ...base, commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })), result: { winner: r.winner, stars: [r.stars[0], r.stars[1]], tick: r.tick } };
}

describe('anti-cheat (live hotfix)', () => {
  it('a new account cannot import a maxed profile: it starts fresh and its ops are checked', async () => {
    const a = newPlayer();
    const fake = newProfile(1);
    fake.tutorial = 'done'; fake.coins = 9_999_999; fake.gems = 99_999; fake.level = 14; fake.xp = 999_999;
    for (const c of fake.deck) fake.cards[c] = { level: 14, count: 9999 };
    const r = await api('sync', { ...a, ops: [], migrate: { ...progressOf(fake), seed: 42 } });
    expect(r.status).toBe(200);
    expect(r.body.migrated).toBe(false);
    expect(r.body.cut).toContain('import ignored: new account');
    const fresh = newProfile(0);
    expect(r.body.progress.coins).toBe(fresh.coins);
    expect(r.body.progress.gems).toBe(fresh.gems);
    expect(r.body.progress.level).toBe(1);
    expect(Object.values(r.body.progress.cards).every((o) => o!.level === 1)).toBe(true);
    // ... and a second try changes nothing
    const again = await api('sync', { ...a, ops: [], migrate: progressOf(fake) });
    expect(again.body.progress.coins).toBe(fresh.coins);
    // a new player's normal first steps (the daily free gift) still apply
    const gift = await api('sync', { ...a, ops: [op({ t: 'buy', item: `gift:${dayNumber(Date.now(), 0)}` }, 0)] });
    expect(gift.body.rejected).toEqual([]);
  });

  it('switching time zones does not repeat the free gift (the login reward is the Quest Journal, on server UTC days)', async () => {
    const a = newPlayer();
    const now = Date.now();
    // a zone whose calendar day differs from UTC's right now (there always is one: zones span 26 h)
    const other = [840, -720, 600, -600, 300, -300].find((tz) => dayNumber(now, tz) !== dayNumber(now, 0))!;
    expect(other).toBeDefined();
    await api('sync', { ...a, ops: [] });
    const first = await api('sync', { ...a, ops: [op({ t: 'buy', item: `gift:${dayNumber(now, 0)}` }, 0)] });
    expect(first.body.rejected).toEqual([]);
    const coins = first.body.progress.coins, gems = first.body.progress.gems;
    const again = await api('sync', { ...a, ops: [op({ t: 'login' }, other), op({ t: 'buy', item: `gift:${dayNumber(now, other)}` }, other)] });
    // the old phone-side login op is refused outright; the gift for the other zone's day too
    expect(again.body.rejected.map((x) => x.reason)[0]).toBe('Use the verified Quest Journal');
    expect(again.body.rejected.length).toBe(2);
    expect(again.body.progress.coins).toBe(coins);
    expect(again.body.progress.gems).toBe(gems);
  });

  it('bot battle results: refused without server progress or when reported too soon; a real one counts', async () => {
    const a = newPlayer();
    // no progress on the server yet: any levels used to be accepted
    const m0 = (await api('match', { ...a, trophies: 0 })).body as unknown as { match: string; seed: number; botTrophies: number };
    const ghost = playBattle(newProfile(5), m0.seed, m0.botTrophies);
    const none = await api('result', { ...a, match: m0.match, record: ghost });
    expect(none.status).toBe(409);
    expect(none.body.verified).toBeUndefined();

    // a new player: the tutorial battle and its chest come first (the chest completes the starter deck)
    const synced = await api('sync', { ...a, ops: [op({ t: 'tutorial', summary: { result: 'win', crowns: 3, elixir: 0, chaosPicks: 0, deployed: {} } }), op({ t: 'open', slot: 0, gems: false })] });
    expect(synced.body.rejected).toEqual([]);
    const me = profileFromProgress(synced.body.progress);
    // reported straight away: faster than the battle could have been played
    const m1 = (await api('match', { ...a, trophies: 0 })).body as unknown as { match: string; seed: number; botTrophies: number };
    const t1 = Date.now();
    const quick = playBattle(me, m1.seed, m1.botTrophies);
    const need = (quick.result.tick / 20) * 1000 * PACE;
    expect(Date.now() - t1).toBeLessThan(need); // the test itself is fast enough to show it
    const fast = await api('result', { ...a, match: m1.match, record: quick });
    expect(fast.body).toMatchObject({ verified: false, reason: 'too fast', change: 0 });

    // the same via sync (an offline battle tied to a server match)
    const m2 = (await api('match', { ...a, trophies: 0 })).body as unknown as { match: string; seed: number; botTrophies: number };
    const rec2 = playBattle(me, m2.seed, m2.botTrophies);
    const viaSync = await api('sync', { ...a, ops: [{ ...op({ t: 'battle', record: rec2, match: m2.match }) }] });
    expect(viaSync.body.rejected.map((x) => x.reason)).toEqual(['too fast']);

    // two offline battles can't end closer together than the second one lasted
    const one = await api('sync', { ...a, ops: [op({ t: 'battle', record: playBattle(me, 9001, me.trophies) })] });
    expect(one.body.rejected).toEqual([]);
    const after = profileFromProgress(one.body.progress);
    const two = await api('sync', { ...a, ops: [op({ t: 'battle', record: playBattle(after, 9002, after.trophies) })] });
    expect(two.body.rejected.map((x) => x.reason)).toEqual(['too fast']);
    const latest = profileFromProgress(two.body.progress);

    // normal play: report once the battle's length has passed -> checked and counted
    const m3 = (await api('match', { ...a, trophies: 0 })).body as unknown as { match: string; seed: number; botTrophies: number };
    const t3 = Date.now();
    const rec3 = playBattle(latest, m3.seed, m3.botTrophies);
    const wait = (rec3.result.tick / 20) * 1000 * PACE - (Date.now() - t3) + 300;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const good = await api('result', { ...a, match: m3.match, record: rec3 });
    expect(good.status).toBe(200);
    expect(good.body).toMatchObject({ verified: true });
    expect(typeof good.body.vtrophies).toBe('number');
  }, 120_000);

  it('a lost battle can\'t be dodged by a broken record on /api/result or sync (audit S4)', async () => {
    // Pacing already has a separate acceptance test. Here remove its real-time
    // wait only on a private local relay so a random first deck/result cannot
    // decide whether the loss protections get tested.
    const fast = await startLocalRelay(8796, { API_PER_IP: 1000, MIGRATE_BEFORE: 1, BATTLE_PACE: 0 });
    const checked = (path:string,body:unknown)=>api(path,body,fast.url);
    try {
      const a = newPlayer();
      const synced = await checked('sync', { ...a, ops: [op({ t: 'tutorial', summary: { result: 'win', crowns: 3, elixir: 0, chaosPicks: 0, deployed: {} } }), op({ t: 'open', slot: 0, gems: false })] });
      expect(synced.body.rejected).toEqual([]);
      const me = profileFromProgress(synced.body.progress);
      // Use only a genuinely played and relay-verified ranked battle for the
      // precondition. No artificial trophies, test endpoint or skipped branch.
      let v=0;
      for(let attempt=0;attempt<32&&v===0;attempt++){
        const m=(await checked('match',{...a,trophies:0})).body as unknown as {match:string;seed:number;botTrophies:number};
        const rec=playBattle(me,m.seed,m.botTrophies);
        const r=await checked('result',{...a,match:m.match,record:rec});
        expect(r.body.verified).toBe(true);
        v=r.body.vtrophies as number;
      }
      expect(v).toBeGreaterThanOrEqual(30);
      const m1=(await checked('match',{...a,trophies:0})).body as unknown as {match:string};
      const dodge=await checked('result',{...a,match:m1.match,record:{v:0}});
      const afterResult=v+trophyChange(v,'loss');
      expect(dodge.body).toMatchObject({verified:false,outcome:'loss',vtrophies:afterResult});
      expect(afterResult).toBeGreaterThan(0);
      expect((await checked('result',{...a,match:m1.match,record:{v:0}})).status).toBe(404);

      const m2=(await checked('match',{...a,trophies:0})).body as unknown as {match:string;seed:number;botTrophies:number};
      const other=playBattle(me,(m2.seed+1)>>>0,m2.botTrophies);
      const s=await checked('sync',{...a,ops:[op({t:'battle',record:other,match:m2.match})]});
      expect(s.body.rejected).toHaveLength(1);
      expect(s.body.vtrophies).toBe(afterResult+trophyChange(afterResult,'loss'));
    }finally { fast.stop(); }
  }, 120_000);
});
