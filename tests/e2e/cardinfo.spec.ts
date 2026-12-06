// Card info pages: open from the deck, the collection and the shop; spinning model,
// stats with the next level, Chaos upgrades, Mythic ability, where it's found, close.
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectPainted, waitForCardArt } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('card info page: model, stats + next level, upgrades, ability, found in; from deck, collection and shop', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 3600, coins: 5000, deck: ['stormWyrm', 'rocketKid', 'teslaCoil', 'meteorStrike', 'gravityWell', 'cyberYeti', 'ratPack', 'streetBrawler'] })); });
  await page.goto(URL);
  await waitForCardArt(page);
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  // a Mythic in the deck
  await page.locator('.cc-deck [data-card="stormWyrm"]').first().click();
  const dlg = page.getByRole('dialog', { name: 'Storm Wyrm info' });
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('h2')).toHaveText('Storm Wyrm');
  await expect(dlg.locator('.ci-cost b')).toHaveText('7');
  await expect(dlg.getByText('Hitpoints')).toBeVisible();
  await expect(dlg.getByText('Damage per second')).toBeVisible();
  await expect(dlg.locator('.st i.up').first()).toBeVisible(); // next-level preview
  await expect(dlg.getByText('Air & ground')).toBeVisible();
  await expect(dlg.locator('.ci-ability')).toContainText('Tempest Dive');
  await expect(dlg.locator('.ci-mods .md')).toHaveCount(4);
  await expect(dlg.locator('.ci-found')).toContainText('Alien World');
  await expect(dlg.getByRole('button', { name: /Upgrade Storm Wyrm/ })).toBeVisible();
  // the model turns (frames rendered with the game's own 3D engine)
  const spin = dlg.locator('.ci-stage img.spun');
  await expectPainted(spin);
  const first = await spin.getAttribute('src');
  await expect.poll(async () => {
    const src = await spin.getAttribute('src');
    return !!src && src !== first;
  }, { message: 'Card info advances to a different rendered 3D frame', timeout: 30_000 }).toBe(true);
  await expectPainted(spin);
  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({ path: `screenshots/cardinfo-${info.project.name}.png` });
  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(dlg).toBeHidden();
  // a spell from the collection: no "Use" when... it's owned and not in the deck, so Use shows
  const spell = page.locator('.cc-collection .cc-card[data-card="plasmaBomb"]').first();
  if (await spell.count()) {
    await spell.click();
    const d2 = page.getByRole('dialog', { name: 'Plasma Bomb info' });
    await expect(d2.getByText('Radius', { exact: true })).toBeVisible();
    await expect(d2.getByRole('button', { name: 'Use' })).toBeVisible();
    await d2.getByRole('button', { name: 'Close' }).click();
  }
  // the shop's card deals have an info button that opens the page without buying
  await page.getByRole('tab', { name: 'Shop tab' }).click();
  const coins = await page.evaluate(() => window.__chaos!.profile().coins);
  const infoButton = page.locator('.cc-shop-deal-slot > button.cc-shop-card-info').first();
  await infoButton.focus();
  await expect(infoButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.cc-sheet .cc-cardinfo')).toBeVisible();
  expect(await page.evaluate(() => window.__chaos!.profile().coins)).toBe(coins);
  await page.locator('.cc-sheet .cc-cardinfo').getByRole('button', { name: 'Close' }).click();
  expect(errors).toEqual([]);
});
