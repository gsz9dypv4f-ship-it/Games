// The scanned 3D models (the default; Settings > Units > Cartoon switches to the code-built ones) load and fight on desktop and real WebKit (iPhone):
// no errors, every scanned unit + both towers drawn, and few draw calls.
import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const SCANNED = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'mechTitan', 'raptorRider', 'gooMonster', 'turret'];

test('scanned models in battle', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500 })); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  await page.waitForFunction(() => (window.__chaos!.scansReady?.() ?? 0) >= 11, null, { timeout: 120_000 });
  // starting a battle builds the arena and warms up every model, which can freeze a software-GPU test browser for
  // several seconds right after the tap; Playwright's click then fails its own after-checks, so dispatch the tap
  const battle = page.getByRole('button', { name: 'Battle vs Bot' });
  await expect(battle).toBeVisible({ timeout: 60_000 });
  await battle.dispatchEvent('click');
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.evaluate((cards) => {
    const sim = window.__chaos!.match()!.sim;
    cards.forEach((c, i) => { sim.debugSpawn(0, c as never, 3.5 + (i % 5) * 5.5, 13.5 + Math.floor(i / 5) * 4); sim.debugSpawn(1, c as never, 3.5 + (i % 5) * 5.5, 38.5 - Math.floor(i / 5) * 4); });
  }, SCANNED);
  await page.waitForTimeout(3000);
  // the Blender-rigged Street Brawler: its keyframed clips are baked into a bone texture (one row per frame)
  const skins = await page.evaluate(() => window.__chaos!.scanSkins!());
  expect(skins.streetBrawler.bones).toBeGreaterThanOrEqual(19);
  expect(skins.streetBrawler.clips).toEqual(expect.arrayContaining(['idle', 'walk', 'attack', 'hit', 'death', 'deploy']));
  expect(skins.streetBrawler.rows).toBeGreaterThan(200);
  expect(skins.streetBrawler.sample.every((v) => Number.isFinite(v))).toBe(true);
  // the stats are the last render's (a card-slot render in between reads as a tiny scene): take a battle frame's
  await expect.poll(async () => (await page.evaluate(() => window.__chaos!.perf!())).triangles, { timeout: 20_000 }).toBeGreaterThan(50_000);
  const perf = await page.evaluate(() => window.__chaos!.perf!());
  // one instanced mesh per unit type: a busy board stays well under the old ~180-260 draw calls
  expect(perf.drawCalls).toBeLessThan(150);
  // the classic models are still there as a fallback
  expect(await page.evaluate(() => window.__chaos!.match()!.sim.entities.filter((e) => e.alive && e.kind !== 'tower').length)).toBeGreaterThan(18);
  expect(errors).toEqual([]);
});
