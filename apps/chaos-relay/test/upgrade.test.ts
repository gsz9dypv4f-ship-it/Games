// Release rehearsal, step 2 (docs/release.md). Skipped unless scripts/release/upgrade-check.sh
// runs it: that script first starts the LIVE relay on a saved data folder and fills it like real
// players (scripts/release/upgrade-seed.ts), then runs this file, which starts THIS relay on the
// very same folder, the way a Cloudflare deploy keeps the stored data, and checks:
//  - names, tags, friends, verified trophies, the leaderboard and server-stored progress survive;
//  - a phone that reloaded into the new app syncs, plays and gets battles verified;
//  - a battle the old app queued but never sent is turned down politely, not crashed on;
//  - a phone still on the old app is told to reload, and nothing it sends is applied.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Bot, BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, deckLevels, MAX_MATCH_TICKS, newProfile, profileFromProgress, progressOf, Simulation, towerLevel,
  type BotMatchRecord, type CardId, type Profile, type ServerProgress,
} from '@games/chaos-core';
import { PROTOCOL_VERSION } from '@games/chaos-online';

const DIR = process.env.UPGRADE_DIR, SEED = process.env.UPGRADE_OUT, PORT = Number(process.env.UPGRADE_PORT ?? 8799);
const url = `http://127.0.0.1:${PORT}`;
type Seeded = { id: string; key: string; name: string; tag: string; vtrophies: number; progress: ServerProgress; unsent: BotMatchRecord };

describe.skipIf(!DIR || !SEED)('upgrade from the live relay (release rehearsal)', () => {
  let stop = () => {};
  const queued: Record<string, string> = {};
  let seed: { protocol: number; players: Seeded[]; top: Array<{ name: string; tag: string; trophies: number }> };
  beforeAll(async () => {
    seed = JSON.parse(readFileSync(SEED!, 'utf8'));
    const cwd = fileURLToPath(new URL('..', import.meta.url));
    const args = ['wrangler', 'dev', '--local', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', DIR!,
      '--var', 'API_PER_IP:1000', '--var', 'CREATES_PER_DEVICE:1000', '--var', 'CREATES_PER_IP:1000', '--var', 'BATTLE_PACE:0', '--var', 'MIGRATE_BEFORE:9000000000000000'];
    const child = spawn('npx', args, { cwd, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' }, stdio: 'ignore' });
    stop = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* gone */ } };
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`${url}/health`)).ok) return; } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('new relay did not start');
  }, 120_000);
  afterAll(() => stop());

  async function api(path: string, body: Record<string, unknown>, cv: number | null = PROTOCOL_VERSION) {
    const r = await fetch(`${url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(cv === null ? body : { cv, ...body }) });
    return { status: r.status, body: (await r.json()) as Record<string, any> };
  }
  function playBattle(p: Profile, seedNo: number, botTrophies: number): BotMatchRecord {
    const base = { v: BOT_MATCH_VERSION, seed: seedNo, botTrophies, deck: p.deck.slice(), levels: deckLevels(p), towerLevel: towerLevel(p) };
    const { options, bot } = botMatchOptions(base);
    const sim = new Simulation(options);
    const enemy = new Bot(1, bot.skill, botBrainSeed(seedNo)), me = new Bot(0, 'strong', seedNo ^ 0x55);
    while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
      for (const c of me.think(sim)) sim.queue(c);
      for (const c of enemy.think(sim)) sim.queue(c);
      sim.step();
    }
    const r = sim.result!;
    return { ...base, commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })), result: { winner: r.winner, stars: [r.stars[0], r.stars[1]], tick: r.tick } };
  }

  it('keeps names, friends, verified trophies, the leaderboard and server-stored progress', async () => {
    for (const p of seed.players) {
      const me = await api('me', { id: p.id, key: p.key });
      expect(me.status).toBe(200);
      expect(JSON.stringify(me.body)).toContain(p.tag);
      const s = await api('sync', { id: p.id, key: p.key, ops: [] });
      expect(s.status).toBe(200);
      expect(s.body.vtrophies).toBe(p.vtrophies);
      const now = s.body.progress as ServerProgress, before = p.progress;
      for (const k of ['coins', 'gems', 'xp', 'level', 'trophies', 'bestTrophies', 'cards', 'chests', 'stats', 'tutorial', 'codes'] as const) {
        expect(now[k], k).toEqual(before[k]);
      }
    }
    const [leo, mia] = seed.players;
    const friends = await api('friends', { id: leo.id, key: leo.key });
    expect(JSON.stringify(friends.body)).toContain(mia.id);
    const top = (await api('top', { id: leo.id, key: leo.key })).body as { top: Array<{ name: string; tag: string; trophies: number }> };
    for (const p of seed.players.filter((x) => x.vtrophies > 0)) {
      expect(top.top.find((t) => t.name === p.name && t.tag === p.tag)?.trophies).toBe(p.vtrophies);
    }
  });

  it('a phone still on the old app is told to reload; nothing it sends is applied', async () => {
    const p = seed.players[0];
    const old = await api('sync', { id: p.id, key: p.key, ops: [{ t: 'battle', record: p.unsent, at: Date.now(), tz: 0 }] }, seed.protocol);
    expect(old.status).toBe(426);
    expect(old.body.error).toBe('update_required');
    const s = await api('sync', { id: p.id, key: p.key, ops: [] });
    expect(s.body.progress.stats).toEqual(p.progress.stats);
  });

  it('after reloading: the old queued battle is turned down politely; new battles count', async () => {
    for (const p of seed.players) {
      const s = await api('sync', { id: p.id, key: p.key, ops: [{ t: 'battle', record: p.unsent, at: Date.now(), tz: 0 }] });
      expect(s.status).toBe(200);
      // either re-run and counted (rules unchanged for that deck) or refused with a reason; never a crash
      expect(s.body.applied).toBe(1); // handled once: counted, or refused with a reason
      for (const r of s.body.rejected) expect(typeof r.reason).toBe('string');
      queued[p.name] = s.body.rejected.length ? `refused (${s.body.rejected[0].reason})` : 'counted';
      const prog = profileFromProgress(s.body.progress as ServerProgress);
      const m = (await api('match', { id: p.id, key: p.key, trophies: 0 })).body;
      expect(m.match).toBeTruthy();
      const r = (await api('result', { id: p.id, key: p.key, match: m.match, record: playBattle(prog, m.seed, m.botTrophies) })).body;
      expect(r.verified).toBe(true);
    }
  }, 180_000);

  // for step 3 (rollback): a player who joined after the release and owns a card the live version doesn't have
  it('a new player with a new card (for the rollback check)', async () => {
    const a = { id: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), key: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('') };
    expect((await api('name', { ...a, name: 'Zed' })).status).toBe(200);
    const p = newProfile(4242);
    p.tutorial = 'done'; p.level = 6; p.coins = 500;
    const titan = 'titan' as CardId;
    p.cards[titan] = { level: 1, count: 2 };
    const s = await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    expect(s.body.migrated).toBe(true);
    expect(s.body.progress.cards[titan]).toBeTruthy();
    const after = (await Promise.all(seed.players.map((x) => api('sync', { id: x.id, key: x.key, ops: [] })))).map((r) => r.body.progress);
    writeFileSync(`${SEED}.after.json`, JSON.stringify({ zed: { ...a, newCard: titan, progress: s.body.progress }, after, queued }, null, 1));
  });
});
