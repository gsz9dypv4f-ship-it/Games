// M3: the 8 new cards render and play, Mythic ability button works, emotes work.
import { expect, test } from '@playwright/test';
import { expectPainted, waitForCardArt } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const NEW = ['ratPack', 'rocketKid', 'teslaCoil', 'meteorStrike', 'gravityWell', 'cyberYeti', 'octoOverlord', 'junkGolem'];

test('new cards, Mythic ability and emotes', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 3600, deck: ['ratPack', 'rocketKid', 'teslaCoil', 'meteorStrike', 'gravityWell', 'cyberYeti', 'octoOverlord', 'streetBrawler'] })); });
  await page.goto(URL);
  await waitForCardArt(page);
  // like a real player's loading screen: let the detailed troops arrive before battling
  // (WebKit can crash when Battle is tapped while they still stream in, audit T3)
  await page.waitForFunction(() => (window.__chaos.scansReady?.() ?? 0) > 0, null, { timeout: 120_000 });
  // every new card has a picture and a BETA-aware rarity frame
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  await Promise.all(NEW.map((c) => expectPainted(page.locator(`[data-card="${c}"] img`).first())));
  await expect(page.locator('.cc-deck [data-card="octoOverlord"]')).toHaveClass(/r-mythic/);
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  // spawn every new unit/building and cast both new spells: nothing crashes
  await page.evaluate(() => {
    const sim = window.__chaos!.match()!.sim;
    for (const [c, x, y] of [['ratPack', 5.6, 19.2], ['rocketKid', 11, 19.2], ['teslaCoil', 18, 15], ['cyberYeti', 22, 20.3], ['junkGolem', 8.2, 30]] as const) sim.debugSpawn(c === 'junkGolem' ? 1 : 0, c as never, x, y);
    sim.debugSpawn(0, 'gravityWell' as never, 12.4, 32.8); sim.debugSpawn(0, 'meteorStrike' as never, 20.8, 31.4);
  });
  await page.waitForTimeout(1500);
  // Mythic ability: the button appears once the Octo is on the field and works
  await expect(page.locator('.cc-ability:visible')).toHaveCount(0); // the HUD keeps two hidden ability buttons (Mythic + GOD)
  await page.evaluate(() => { const sim = window.__chaos!.match()!.sim; sim.debugSpawn(0, 'octoOverlord' as never, 14.5, 20.3); sim.setEnergy(0, 10); });
  const btn = page.getByRole('button', { name: /Ink Storm ability/ });
  await expect(btn).toBeVisible();
  await btn.click({ force: true });
  await expect.poll(() => page.evaluate(() => window.__chaos!.match()!.sim.players[0].abilitiesUsed)).toBe(1);
  await expect(page.getByRole('button', { name: /ready in/ })).toBeVisible();
  // emotes
  await page.getByRole('button', { name: 'Emotes' }).click();
  await page.getByRole('button', { name: 'Emote: Haha!' }).click();
  await page.waitForSelector('.cc-emote.me', { state: 'attached', timeout: 5000 });
  expect(errors).toEqual([]);
});
