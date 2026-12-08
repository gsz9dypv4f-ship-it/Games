// Player identity: an existing player is asked once for a name, the filter blocks rude /
// reserved names, the server adds a #tag, the profile popup shows the stats, and the save
// code carries the identity to another device.
import { expect, test, type Page } from '@playwright/test';
import { waitForCardArt } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
const Q = `?relay=${encodeURIComponent(RELAY)}`;

async function boot(page: Page, extra = '') {
  // The production loader settles asset requests before we intentionally reload.
  const production = page.context().browser()?.browserType().name() === 'webkit' ? '&preload' : '';
  await page.goto(`${URL}${Q}${extra}${production}`);
  await waitForCardArt(page);
}

test('pick a name#tag once, see it on the profile, carry it with the save code', { tag: '@smoke' }, async ({ page, browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  // an existing player (old save: past the tutorial) who has never picked a name
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 1400, deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] })); });
  await boot(page, '&askname');

  const sheet = page.getByRole('dialog', { name: 'Choose your name' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  const input = sheet.getByRole('textbox', { name: 'Your name' });
  const save = sheet.getByRole('button', { name: 'Save' });
  // the filter, before anything is sent
  for (const bad of ['Admin', 'sh1t', 'xy']) {
    await input.fill(bad);
    await expect(save).toBeDisabled();
    await expect(sheet.locator('.cc-namemsg.bad')).not.toBeEmpty();
  }
  const name = `Milo ${String(Date.now()).slice(-4)}`;
  await input.fill(name);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  const tag = await page.evaluate(() => window.__chaos!.profile().account?.tag ?? '');
  expect(tag).toMatch(/^\d{4}$/);

  // Battle tab: name#tag; tapping it opens the profile popup
  const prof = page.getByRole('button', { name: 'My profile' });
  await expect(prof).toContainText(`${name}#${tag}`);
  await prof.click();
  const pop = page.getByRole('dialog', { name: `Profile of ${name}` });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('1,400'); // trophies
  for (const label of ['Trophies', 'Best', 'Wins', 'Favourite card', 'Level']) await expect(pop).toContainText(label);
  await expect(pop.getByRole('button', { name: 'Change name' })).toBeVisible();
  await pop.getByRole('button', { name: 'Close' }).click();

  // Settings shows it too; and a reload doesn't ask again
  // This is an intentional reload: allow in-flight arena and model requests
  // from this document to finish, rather than racing WebKit's teardown.
  await page.waitForLoadState('networkidle');
  await page.reload();
  await waitForCardArt(page);
  await expect(page.getByRole('dialog', { name: 'Choose your name' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.cc-whoami')).toContainText(`${name}#${tag}`);

  // the save code moves the identity: a new device that loads it is the same name#tag
  const code = await page.evaluate(() => window.__chaos!.saveCode!());
  const ctx2 = await browser.newContext();
  const page2 = await ctx2.newPage();
  page2.on('pageerror', (e) => errors.push(e.message));
  page2.on('dialog', (d) => d.accept());
  await boot(page2);
  await page2.evaluate((c) => window.__chaos!.loadSaveCode!(c), code);
  await page2.waitForLoadState('networkidle');
  await page2.reload();
  await waitForCardArt(page2);
  await expect(page2.getByRole('button', { name: 'My profile' })).toContainText(`${name}#${tag}`, { timeout: 20_000 });
  await page2.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
  await ctx2.close();
});

test('"Later" means the name question is not asked again', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 300 })); });
  await boot(page, '&askname');
  const sheet = page.getByRole('dialog', { name: 'Choose your name' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await sheet.getByRole('button', { name: 'Later' }).click();
  await page.reload();
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  await page.waitForTimeout(2000);
  await expect(page.getByRole('dialog', { name: 'Choose your name' })).toHaveCount(0);
  // still reachable from the profile
  await page.getByRole('button', { name: 'My profile' }).click();
  await expect(page.getByRole('button', { name: 'Choose a name' })).toBeVisible();
});
