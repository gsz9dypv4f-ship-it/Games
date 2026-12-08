// The scanned 3D models (the default; Settings > Units > Cartoon switches to the code-built ones) load and fight on desktop and real WebKit (iPhone):
// no errors, every scanned unit + both towers drawn, and few draw calls.
import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
/** the artist's rigged units (art-astra/units, selected in the roster review): keyframed clips, never the old models */
const ASTRA = ['mechTitan', 'scrapBot', 'laserDrone', 'streetBrawler', 'turret', 'teslaCoil', 'cyberYeti', 'junkGolem', 'voidColossus', 'ravenQueen',
  'mechaShark', 'ninjaFrog', 'boomBox', 'woollyMammoth', 'thunderRhino', 'mushroomMob', 'mirrorKnight', 'snowballRoller', 'lanternGhost',
  'riftjawLeviathan', 'pinballPunk', 'grudgeGorilla', 'wreckingDuchess', 'mimicMuncher', 'boomerangBakery'];
/** rigged models made in the repo's own Blender pipeline (GOD cards) */
const BLENDER = ['reactorRex'];
const SCANNED = [...ASTRA, 'alienSwarm', 'hacker', 'raptorRider', 'gooMonster', 'stormWyrm'];
/** draw-call budget for a busy board (owner decision P1, option A): desktop High has room for more
 *  (towers, shadows and post effects), phones keep a tighter limit */
const drawBudget = (project: string) => (project === 'desktop' ? 185 : 130);

test('scanned models in battle', { tag: '@smoke' }, async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /fell back|failed to load/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500 })); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  // The 30 troop/building scans plus the two stock tower scans all settle before the exact rig assertion.
  await page.waitForFunction((count) => (window.__chaos!.scansReady?.() ?? 0) >= count, SCANNED.length + 2, { timeout: 120_000 });
  // every selected unit loaded as its rigged model (none fell back to the built-in one)
  const skins = await page.evaluate(() => Object.keys(window.__chaos!.scanSkins?.() ?? {}).sort());
  expect(skins).toEqual([...ASTRA, ...BLENDER].sort());
  // starting a battle builds the arena and warms up every model, which can freeze a software-GPU test browser for
  // several seconds right after the tap; Playwright's click then fails its own after-checks, so dispatch the tap
  const battle = page.getByRole('button', { name: 'Battle vs Bot' });
  await expect(battle).toBeVisible({ timeout: 60_000 });
  await battle.dispatchEvent('click');
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.evaluate((cards) => {
    const sim = window.__chaos!.match()!.sim;
    cards.forEach((c, i) => { sim.debugSpawn(0, c as never, 3.5 + (i % 6) * 4.4, 10.5 + Math.floor(i / 6) * 3); sim.debugSpawn(1, c as never, 3.5 + (i % 6) * 4.4, 41.5 - Math.floor(i / 6) * 3); });
  }, SCANNED);
  await page.waitForTimeout(3000);
  const perf = await page.evaluate(() => window.__chaos!.perf!());
  // one instanced mesh per unit type: a busy board stays well under the old ~180-260 draw calls
  expect(perf.drawCalls).toBeLessThan(drawBudget(info.project.name));
  expect(perf.triangles).toBeGreaterThan(50_000);
  // the classic models are still there as a fallback
  expect(await page.evaluate(() => window.__chaos!.match()!.sim.entities.filter((e) => e.alive && e.kind !== 'tower').length)).toBeGreaterThan(18);
  console.log('models perf', info.project.name, JSON.stringify({ drawCalls: perf.drawCalls, triangles: perf.triangles }));
  expect(errors).toEqual([]);
});

test('busy Neon arena stays playable on Medium without baked scenery', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/\/arenas\/neon\/[^?]+/, route => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500, quality: 'medium' }));
  });
  await page.goto(URL);
  await page.waitForFunction(count => (window.__chaos?.scansReady?.() ?? 0) >= count, SCANNED.length + 2, { timeout: 120_000 });
  await page.getByRole('button', { name: 'Battle vs Bot' }).dispatchEvent('click');
  await page.waitForFunction(() => window.__chaos?.screen() === 'match' && window.__chaos?.scene?.()?.getObjectByName('procedural-arena-neon'));
  const sampleFrom = await page.evaluate(cards => {
    const sim = window.__chaos!.match()!.sim;
    cards.forEach((card, i) => {
      const x = 4 + i % 6 * 4.2, y = 9 + Math.floor(i / 6) * 3;
      sim.debugSpawn(0, card as never, x, y);
      sim.debugSpawn(1, card as never, x, 52 - y);
    });
    return window.__chaos!.frames;
  }, SCANNED.slice(0, 12));
  await page.waitForFunction(from => {
    const game = window.__chaos!;
    return game.frames > from + 2 && (game.perf?.().triangles ?? 0) > 50_000;
  }, sampleFrom, { timeout: 90_000 });
  const samples = await page.evaluate(async () => {
    const draws: number[] = [];
    while (draws.length < 6) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      draws.push(window.__chaos!.perf!().drawCalls);
    }
    return draws;
  });
  expect(Math.max(...samples)).toBeLessThan(drawBudget(info.project.name));
  expect(await page.evaluate(() => window.__chaos!.match()!.sim.entities.filter(e => e.alive && e.kind !== 'tower').length)).toBeGreaterThan(18);
  expect(errors).toEqual([]);
});
