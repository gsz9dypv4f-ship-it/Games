// Release rehearsal, step 1 (see docs/release.md, scripts/release/upgrade-check.sh).
// Copied into a checkout of the LIVE version (main) as a relay test and run there: it starts the
// live relay on a saved data folder and fills it the way real players do (names, friends,
// server-checked battles, leaderboard, server-stored progress), then writes what the server
// said to a JSON file. Step 2 (apps/chaos-relay/test/upgrade.test.ts) starts the NEW relay on
// the same folder and checks every bit of it survived.
//
// Only uses functions the live version already has; don't import anything newer here.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  Bot, BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, deckLevels, MAX_MATCH_TICKS, newProfile, profileFromProgress, progressOf, Simulation, towerLevel,
  type BotMatchRecord, type Profile, type ServerProgress,
} from '@games/chaos-core';

import { PROTOCOL_VERSION } from '@games/chaos-online';

const DIR = process.env.UPGRADE_DIR!, OUT = process.env.UPGRADE_OUT!, PORT = Number(process.env.UPGRADE_PORT ?? 8798);
const url = `http://127.0.0.1:${PORT}`;
let stop = () => {};

beforeAll(async () => {
  const cwd = fileURLToPath(new URL('..', import.meta.url));
  const args = ['wrangler', 'dev', '--local', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', DIR,
    '--var', 'API_PER_IP:1000', '--var', 'CREATES_PER_DEVICE:1000', '--var', 'CREATES_PER_IP:1000', '--var', 'MIGRATE_BEFORE:9000000000000000', '--var', 'BATTLE_PACE:0'];
  const child = spawn('npx', args, { cwd, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' }, stdio: 'ignore' });
  stop = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* gone */ } };
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${url}/health`)).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('live relay did not start');
}, 120_000);
afterAll(() => stop());

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function api(path: string, body: Record<string, unknown>) {
  const r = await fetch(`${url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cv: PROTOCOL_VERSION, ...body }) });
  return { status: r.status, body: (await r.json()) as Record<string, any> };
}
const DECK = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'turret', 'plasmaBomb', 'freezePulse', 'raptorRider'] as const;

function playBattle(p: Profile, seed: number, botTrophies: number): BotMatchRecord {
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

it('fills the live relay like real players do', async () => {
  const players: Array<Record<string, unknown>> = [];
  for (const [i, name] of ['Leo', 'Mia'].entries()) {
    const a = { id: hex(16), key: hex(32) };
    const named = await api('name', { ...a, name });
    expect(named.status).toBe(200);
    // a veteran's phone progress, migrated once
    const p = newProfile(4000 + i);
    p.tutorial = 'done'; p.level = 6; p.xp = 10; p.coins = 777 + i; p.gems = 55; p.trophies = p.bestTrophies = 300;
    p.deck = DECK.slice();
    for (const c of DECK) p.cards[c] = { level: 6, count: 3 };
    const first = await api('sync', { ...a, ops: [], migrate: progressOf(p) });
    expect(first.body.migrated).toBe(true);
    const prog = profileFromProgress(first.body.progress as ServerProgress);
    // two server-checked ranked battles (verified trophies + leaderboard)
    let vtrophies = 0;
    for (let k = 0; k < 2; k++) {
      const m = (await api('match', { ...a, trophies: 0 })).body;
      const r = (await api('result', { ...a, match: m.match, record: playBattle(prog, m.seed, m.botTrophies) })).body;
      expect(r.verified).toBe(true);
      vtrophies = r.vtrophies;
    }
    // a battle played offline on the old app and never sent (it'll arrive from the new app's queue)
    const unsent = playBattle(prog, 9000 + i, prog.trophies);
    const last = await api('sync', { ...a, ops: [] });
    players.push({ ...a, name, tag: named.body.tag, vtrophies, progress: last.body.progress, ver: last.body.ver, unsent });
  }
  // friends
  const [leo, mia] = players as Array<{ id: string; key: string; name: string; tag: string }>;
  expect((await api('friend', { id: leo.id, key: leo.key, op: 'add', who: `${mia.name}#${mia.tag}` })).status).toBe(200);
  expect((await api('friend', { id: mia.id, key: mia.key, op: 'accept', who: leo.id })).status).toBe(200);
  const top = (await api('top', { id: leo.id, key: leo.key })).body;
  writeFileSync(OUT, JSON.stringify({ players, top: top.top, protocol: PROTOCOL_VERSION, liveVersion: (await (await fetch(`${url}/health`)).json()) }, null, 1));
}, 300_000);
