// Storm Wyrm: the Mythic's Tempest Dive is aimed with a tap on the arena.
import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('Storm Wyrm: tap to aim the Tempest Dive', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 3600, deck: ['stormWyrm', 'rocketKid', 'teslaCoil', 'meteorStrike', 'gravityWell', 'cyberYeti', 'ratPack', 'streetBrawler'] })); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  await expect(page.locator('.cc-deck [data-card="stormWyrm"]')).toHaveClass(/r-mythic/);
  await expect(page.locator('.cc-deck [data-card="stormWyrm"] img').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.evaluate(() => { const m = window.__chaos!.match()!; m.bot.think = () => []; m.sim.debugSpawn(0, 'stormWyrm' as never, 12.5, 16); m.sim.setEnergy(0, 10); });
  const btn = page.getByRole('button', { name: /Tempest Dive ability/ });
  await expect(btn).toBeVisible();
  // first press arms aiming, a tap on the arena sends the dive there
  await btn.click({ force: true });
  await expect(page.locator('.cc-ability.aiming')).toBeVisible();
  await expect(page.getByText('Tap where to dive')).toBeVisible();
  const box = (await page.locator('canvas').first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.33);
  await expect.poll(() => page.evaluate(() => window.__chaos!.match()!.sim.players[0].abilitiesUsed)).toBe(1);
  const dive = await page.evaluate(() => { const w = window.__chaos!.match()!.sim.entities.find((e) => e.card === 'stormWyrm' && e.team === 0)!; return { diving: w.diving ?? 0, y: w.diveY ?? 0 }; });
  expect(dive.diving).toBeGreaterThan(0);
  expect(dive.y).toBeGreaterThan(23); // aimed into the enemy half, where the tap was
  await expect(page.locator('.cc-ability.aiming')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__chaos!.match()!.sim.zones.some((z) => z.kind === 'storm')), { timeout: 15_000 }).toBe(true);
  expect(errors).toEqual([]);
});
