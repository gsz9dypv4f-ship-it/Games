// Server-stored progress against the local relay: the first launch hands the phone's progress
// to the server once; a battle against a bot played offline waits in a queue and counts once
// the phone is back online; card levels edited on the phone are put back by the server; and a
// save code loaded on another phone brings the server's copy.
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
const Q = `relay=${encodeURIComponent(RELAY)}`;

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only'); });

type Info = { status: string; waiting: number };
const info = (page: Page) => page.evaluate(() => window.__chaos!.syncInfo!() as Info);
const synced = (page: Page) => page.waitForFunction(() => (window.__chaos!.syncInfo!() as Info).status === 'synced', null, { timeout: 30_000 });
const prog = (page: Page) => page.evaluate(() => { const p = window.__chaos!.profile(); return { battles: p.stats.battles ?? 0, trophies: p.trophies, scrap: p.cards.scrapBot?.level ?? 0, coins: p.coins }; });

async function launch(page: Page) {
  await page.goto(`${URL}?${Q}`);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
}

async function botBattle(page: Page) {
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match' && !!window.__chaos!.match(), null, { timeout: 30_000 });
  await page.evaluate(() => window.__chaos!.autopilot!('strong'));
  // (no draws: a match goes on in overtime until a main tower falls, so allow up to 20 minutes)
  for (let i = 0; i < 120 && (await page.evaluate(() => window.__chaos!.screen())) === 'match'; i++) await page.evaluate(() => window.__chaos!.fastForward(10));
  await page.waitForFunction(() => window.__chaos!.screen() === 'results', null, { timeout: 120_000 });
  await page.getByRole('button', { name: 'OK', exact: true }).click();
}

test('progress lives on the server: offline queue, tampered levels, save code on a new phone', { tag: ['@online', '@smoke'] }, async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // an existing player (old save: 900 trophies, past the tutorial)
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 900, coins: 700, quality: 'low', deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] }));
  });
  await launch(page);
  // first launch: the phone's progress becomes the server's copy (once)
  await synced(page);
  const start = await prog(page);
  expect(start.trophies).toBe(900);
  expect(start.coins).toBe(700);

  // offline: a battle against a bot still works and waits in the queue
  await page.context().setOffline(true);
  await botBattle(page);
  const off = await prog(page);
  expect(off.battles).toBe(1);
  expect((await info(page)).waiting).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect((await info(page)).status).toBe('waiting');

  // back online: the server re-runs the battle and keeps it
  await page.context().setOffline(false);
  await page.evaluate(() => window.__chaos!.sync!());
  await synced(page);
  expect(await info(page)).toMatchObject({ waiting: 0 });
  const on = await prog(page);
  expect(on.battles).toBe(1);
  expect(on.trophies).toBe(off.trophies);

  // a level edited on the phone (no upgrade the server saw) is put back by the next sync
  await page.evaluate(() => { window.__chaos!.profile().cards.scrapBot!.level = 10; });
  await page.evaluate(() => window.__chaos!.sync!());
  await synced(page);
  expect((await prog(page)).scrap).toBe(on.scrap);

  // the save code on another phone (fresh storage): it gets the server's copy
  const code = await page.evaluate(() => window.__chaos!.saveCode!());
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page2 = await ctx2.newPage();
  page2.on('pageerror', (e) => errors.push(`phone 2: ${e.message}`));
  await launch(page2);
  await page2.evaluate((c) => window.__chaos!.loadSaveCode!(c), code);
  await synced(page2);
  const there = await prog(page2);
  expect(there).toMatchObject({ battles: 1, trophies: on.trophies, scrap: on.scrap });
  expect(await page2.evaluate(() => window.__chaos!.profile().account!.id)).toBe(await page.evaluate(() => window.__chaos!.profile().account!.id));
  await ctx2.close();
  expect(errors).toEqual([]);
});
