// Release rehearsal, step 3 (see scripts/release/upgrade-check.sh): the ROLLBACK. Copied into the
// live version's checkout and run there after step 2: it starts the OLD relay again on the data
// the new relay wrote and checks the old relay still serves everyone. It also writes down what a
// rollback would lose (cards and progress the old version doesn't know) to <UPGRADE_OUT>.rollback.json.
// Only uses functions the live version already has.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { PROTOCOL_VERSION } from '@games/chaos-online';

const DIR = process.env.UPGRADE_DIR!, OUT = process.env.UPGRADE_OUT!, PORT = Number(process.env.UPGRADE_PORT ?? 8798);
const url = `http://127.0.0.1:${PORT}`;
let stop = () => {};
beforeAll(async () => {
  const cwd = fileURLToPath(new URL('..', import.meta.url));
  const args = ['wrangler', 'dev', '--local', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', DIR,
    '--var', 'API_PER_IP:1000', '--var', 'CREATES_PER_DEVICE:1000', '--var', 'CREATES_PER_IP:1000', '--var', 'BATTLE_PACE:0'];
  const child = spawn('npx', args, { cwd, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' }, stdio: 'ignore' });
  stop = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* gone */ } };
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${url}/health`)).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('old relay did not start');
}, 120_000);
afterAll(() => stop());

async function api(path: string, body: Record<string, unknown>) {
  const r = await fetch(`${url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cv: PROTOCOL_VERSION, ...body }) });
  return { status: r.status, body: (await r.json()) as Record<string, any> };
}

it('the old relay still serves everyone after a rollback', async () => {
  const seed = JSON.parse(readFileSync(OUT, 'utf8'));
  const step2 = JSON.parse(readFileSync(`${OUT}.after.json`, 'utf8'));
  const lost: Record<string, string[]> = {};
  for (const [i, p] of (seed.players as Array<{ id: string; key: string; name: string }>).entries()) {
    const s = await api('sync', { id: p.id, key: p.key, ops: [] });
    expect(s.status).toBe(200);
    const was = step2.after[i];
    for (const k of ['coins', 'gems', 'xp', 'trophies']) expect(s.body.progress[k], k).toEqual(was[k]);
    lost[p.name] = Object.keys(was).filter((k) => !(k in s.body.progress));
  }
  const z = step2.zed;
  const s = await api('sync', { id: z.id, key: z.key, ops: [] });
  expect(s.status).toBe(200);
  // a write (an upgrade attempt / chest / battle) makes the old relay store what it understood
  const m = (await api('match', { id: z.id, key: z.key, trophies: 0 })).body;
  expect(m.match).toBeTruthy();
  const s2 = await api('sync', { id: z.id, key: z.key, ops: [] });
  const keptNewCard = !!s2.body.progress.cards?.[z.newCard];
  lost.Zed = [...Object.keys(z.progress).filter((k) => !(k in s2.body.progress)), ...(keptNewCard ? [] : [`card ${z.newCard}`])];
  writeFileSync(`${OUT}.rollback.json`, JSON.stringify({ lost }, null, 1));
  console.log('rollback would lose:', JSON.stringify(lost));
}, 300_000);
