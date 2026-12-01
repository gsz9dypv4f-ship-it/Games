// Step 2 economy in the real game (Chromium + WebKit): a new player's tutorial
// (first battle -> chest -> upgrade), chest timers in real time, the trophy
// road, quests and moving progress with a save code.
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

async function boot(page: Page) {
  page.on('dialog', (d) => d.accept());
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
}
const tap = async (page: Page, sel: Parameters<Page['locator']>[0] | ReturnType<Page['getByRole']>) => {
  const loc = typeof sel === 'string' ? page.locator(sel) : sel;
  await loc.first().click();
};

test('new player: tutorial battle -> first chest -> first upgrade', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  const prof = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__chaos!.profile!())));
  expect((await prof()).tutorial).toBe('battle');
  await expect(page.locator('.cc-tutbubble')).toContainText('first match');
  await tap(page, page.getByRole('button', { name: 'Battle vs Bot' }));
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  // the tutorial bot is easy and decks are level 1
  expect(await page.evaluate(() => window.__chaos!.match()!.sim.players[1].levels)).toEqual({});
  // win quickly
  await page.evaluate(() => { const sim = window.__chaos!.match()!.sim; const t = sim.entities.find((e) => e.kind === 'tower' && e.team === 1 && e.towerType === 'main')!; t.hp = 1; sim.debugSpawn(0, 'scrapBot', 10.5, 31); });
  await page.waitForFunction(() => window.__chaos!.screen() === 'results', null, { timeout: 60_000 });
  await expect(page.locator('.cc-rewards .tro')).toContainText('+30');
  await expect(page.locator('.cc-rewards .chest')).toContainText('Wooden Chest');
  await tap(page, page.getByRole('button', { name: 'OK' }));
  // the tutorial chest is ready straight away
  await expect(page.locator('.cc-chestslot.ready')).toHaveCount(1);
  await tap(page, '.cc-chestslot.ready');
  await expect(page.getByRole('dialog', { name: 'Wooden Chest opening' })).toBeVisible();
  for (let i = 0; i < 15 && !(await page.locator('.cc-chestopen .sum').count()); i++) { await page.locator('.cc-chestopen').click(); await page.waitForTimeout(250); }
  await expect(page.locator('.cc-chestopen .sum')).toBeVisible();
  await tap(page, '.cc-chestopen .cc-btn');
  let p = await prof();
  expect(p.tutorial).toBe('upgrade');
  expect(p.cards.freezePulse).toBeTruthy();
  expect(p.cards.raptorRider).toBeTruthy();
  // first upgrade
  await tap(page, page.getByRole('tab', { name: 'Cards tab' }));
  await tap(page, '.cc-deck .cc-dcard.can-up .cc-card');
  await tap(page, '.cc-upbtn');
  await page.waitForTimeout(1600);
  p = await prof();
  expect(p.tutorial).toBe('done');
  expect(Object.values(p.cards as Record<string, { level: number }>).some((c) => c.level === 2)).toBe(true);
  expect(p.level).toBeGreaterThanOrEqual(1);
  // progress survives a reload
  await page.reload();
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  expect((await prof()).tutorial).toBe('done');
  expect(errors).toEqual([]);
});

test('chest timers run in real time; gems finish them; road + quests claim; save code moves progress', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await boot(page);
  // a player past the tutorial with two locked chests
  await page.evaluate(() => {
    const p = window.__chaos!.profile!();
    p.tutorial = 'done'; p.gems = 100; p.trophies = 120; p.bestTrophies = 120;
    p.chests = [{ kind: 'wooden', arena: 0, unlockStart: null, unlockEnd: null }, { kind: 'silver', arena: 0, unlockStart: null, unlockEnd: null }, null, null];
    window.__chaos!.refresh!();
  });
  await tap(page, '.cc-chestslot.wooden');
  await tap(page, page.getByRole('button', { name: /Start unlock/ }));
  await expect(page.locator('.cc-chestslot.wooden.unlocking')).toHaveCount(1);
  // only one chest unlocks at a time
  await tap(page, '.cc-chestslot.silver');
  await expect(page.getByRole('button', { name: /Another chest is unlocking/ })).toBeDisabled();
  // pretend 3 hours passed while the game was closed
  await page.evaluate(() => { const c = window.__chaos!.profile!().chests[0]!; c.unlockStart! -= 3 * 3600e3; c.unlockEnd! -= 3 * 3600e3; window.__chaos!.refresh!(); });
  await page.getByRole('button', { name: 'Close' }).last().click().catch(() => undefined);
  await expect(page.locator('.cc-chestslot.wooden.ready')).toHaveCount(1);
  // open the silver chest with gems (8h = 48 gems)
  await tap(page, '.cc-chestslot.silver');
  await tap(page, page.getByRole('button', { name: 'Open now for 48 gems' }));
  await expect(page.getByRole('dialog', { name: 'Silver Chest opening' })).toBeVisible();
  for (let i = 0; i < 15 && !(await page.locator('.cc-chestopen .sum').count()); i++) { await page.locator('.cc-chestopen').click(); await page.waitForTimeout(250); }
  await tap(page, '.cc-chestopen .cc-btn');
  // 48 gems paid (a silver chest gives back 1-3)
  expect(await page.evaluate(() => window.__chaos!.profile!().gems)).toBeLessThanOrEqual(100 - 48 + 3);
  // trophy road: 30 + 60 + 100 milestones reached at 120 trophies
  await tap(page, 'button.cc-road');
  await expect(page.getByRole('dialog', { name: 'Trophy road' })).toBeVisible();
  const coins = await page.evaluate(() => window.__chaos!.profile!().coins);
  await tap(page, page.getByRole('button', { name: 'Claim 100 coins' }));
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__chaos!.profile!().coins)).toBe(coins + 100);
  await page.locator('.cc-roadscreen .cc-modes-close').click();
  // quests page shows 3 daily quests
  await tap(page, page.getByRole('tab', { name: 'Quests tab' }));
  await expect(page.locator('.cc-page.events .cc-quests').first().locator('.cc-quest')).toHaveCount(3);
  // save code: export on this device, import on another
  await tap(page, page.getByRole('tab', { name: 'Battle tab' }));
  await tap(page, page.getByRole('button', { name: 'Settings' }));
  await tap(page, page.getByRole('button', { name: 'Show my code' }));
  const saved = await page.getByLabel('Your save code').inputValue();
  expect(saved).toMatch(/^CC2-/);
  const before = await page.evaluate(() => ({ coins: window.__chaos!.profile!().coins, gems: window.__chaos!.profile!().gems }));
  // a different device: fresh storage
  const ctx2 = await page.context().browser()!.newContext(browserName === 'webkit' ? { viewport: { width: 390, height: 844 } } : {});
  const page2 = await ctx2.newPage();
  await boot(page2);
  await tap(page2, page2.getByRole('button', { name: 'Settings' }));
  await page2.getByLabel('Paste a save code').fill(saved);
  await tap(page2, page2.getByRole('button', { name: 'Load code' }));
  await page2.waitForTimeout(500);
  expect(await page2.evaluate(() => ({ coins: window.__chaos!.profile!().coins, gems: window.__chaos!.profile!().gems }))).toEqual(before);
  // an edited code is refused
  await tap(page2, page2.getByRole('button', { name: 'Settings' }));
  await page2.getByLabel('Paste a save code').fill(saved.slice(0, -3) + 'abc');
  await tap(page2, page2.getByRole('button', { name: 'Load code' }));
  await expect(page2.locator('.cc-toast').last()).toContainText(/changed|mistyped|read/);
  await ctx2.close();
});
