// Verified trophies + the global leaderboard, against the local relay: a real battle (played
// by the autopilot) is re-run by the server and counts; a battle changed on the phone does not
// (your own trophies still move); the leaderboard shows the top list and your rank.
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';

async function named(page: Page, name: string) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 700, quality: 'low', deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] }));
  });
  await page.goto(`${URL}?relay=${encodeURIComponent(RELAY)}&askname`);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  const sheet = page.getByRole('dialog', { name: 'Choose your name' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await sheet.getByRole('textbox', { name: 'Your name' }).fill(name);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
}

const account = (page: Page) => page.evaluate(() => ({ ...window.__chaos!.profile().account!, local: window.__chaos!.profile().trophies }));

async function battle(page: Page, cheat: boolean) {
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match' && !!window.__chaos!.match(), null, { timeout: 30_000 });
  if (cheat) {
    // a changed game: the enemy main tower simply falls
    await page.evaluate(() => { const s = window.__chaos!.match()!.sim; const t = s.entities.find((e) => e.kind === 'tower' && e.team === 1 && e.towerType === 'main')!; t.hp = 1; s.debugSpawn(0, 'rocketKid', t.x, t.y - 3); });
  } else {
    // a real battle: a bot plays our side through the normal moves
    await page.evaluate(() => window.__chaos!.autopilot!('strong'));
    for (let i = 0; i < 40 && (await page.evaluate(() => window.__chaos!.screen())) === 'match'; i++) await page.evaluate(() => window.__chaos!.fastForward(10));
  }
  await page.waitForFunction(() => window.__chaos!.screen() === 'results', null, { timeout: 120_000 });
}

test('only server-checked battles count on the leaderboard; it shows the top and your rank', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const name = `Lea ${String(Date.now()).slice(-4)}`;
  await named(page, name);

  await battle(page, false);
  await page.waitForFunction(() => typeof window.__chaos!.profile().account!.vtrophies === 'number', null, { timeout: 30_000 });
  const a1 = await account(page);
  expect(a1.vtrophies).toBeGreaterThanOrEqual(0);

  // back to the menu, then a doctored battle: own trophies change, verified ones don't
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await battle(page, true);
  await page.waitForTimeout(3000);
  const a2 = await account(page);
  expect(a2.local).toBeGreaterThan(a1.local);
  expect(a2.vtrophies).toBe(a1.vtrophies);

  // the leaderboard on the Friends tab, and the full top 100 with my row
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('tab', { name: 'Friends tab' }).click();
  const board = page.locator('.cc-leader');
  await expect(board).toContainText('Leaderboard');
  await expect(board.locator('.row.lb.me')).toContainText(name, { timeout: 20_000 });
  await expect(board.locator('.row.lb.me .tro')).toContainText(String(a2.vtrophies));
  await board.getByRole('button', { name: 'See top 100' }).click();
  const sheet = page.getByRole('dialog', { name: 'Top 100' });
  await expect(sheet).toContainText('Only battles the server has checked count here');
  const rows = sheet.locator('.row.lb');
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await rows.count()).toBeLessThanOrEqual(101);
  await expect(sheet.locator('.row.lb.me')).toHaveCount(1);
  // sorted by trophies
  const t = await rows.locator('.tro b').allTextContents();
  const n = t.map((x) => Number(x.replace(/\D/g, '')));
  for (let i = 1; i < n.length; i++) if (!(await rows.nth(i).evaluate((e) => e.previousElementSibling?.classList.contains('sec')))) expect(n[i - 1]).toBeGreaterThanOrEqual(n[i]);
  expect(errors).toEqual([]);
});
