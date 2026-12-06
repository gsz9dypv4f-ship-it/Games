// Chaos Clash smoke test: menu tabs -> cards -> match -> deploy -> chaos pick -> results.
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

async function shot(page: Page, project: string, name: string) {
  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({ path: `screenshots/chaos-${project}-${name}.png`, timeout: 60_000 });
}

/** Drag from a hand card to a point on the arena (mouse or real touch). */
async function dragCard(page: Page, cardId: string, to: { x: number; y: number }, touch: boolean) {
  const card = page.locator(`.cc-slot > .cc-card[data-card="${cardId}"]`);
  await expect(card).toBeVisible();
  const b = (await card.boundingBox())!;
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  if (!touch) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const pt = (x: number, y: number) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** Screen position of an arena tile (via the game's own camera). */
async function arenaPoint(page: Page, x: number, y: number) {
  return page.evaluate(([x, y]) => {
    const m = window.__chaos!.match()! as unknown as { hud: { view: { camera: { matrixWorldInverse: unknown } } } };
    void m;
    // project using a tiny helper exposed by the game
    return (window as unknown as { __chaosProject(x: number, y: number): { x: number; y: number } }).__chaosProject(x, y);
  }, [x, y]);
}

test('Chaos Clash: menu, deck, match, deploy, chaos upgrade, results', { tag: '@smoke' }, async ({ page }, info) => {
  test.setTimeout(240_000);
  const touch = info.project.name === 'iphone';
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  // an existing (Phase 2) player: their old save migrates to the new profile with
  // every card their arena drops (2000 trophies = Alien World, so Portal is owned)
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 2000, coins: 500, gems: 25, deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] }));
  });

  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && (window.__chaos.frames > 2 || window.__chaos.error), null, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__chaos!.error)).toBeUndefined();
  await expect(page.getByRole('button', { name: 'Battle vs Bot' })).toBeVisible();
  // top bar: level, coins, gems
  await expect(page.getByLabel('Coins', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Gems', { exact: true })).toBeVisible();
  // the card pictures are drawn on the CI machines' software GPU: same allowance as every other test
  await page.waitForFunction(() => window.__chaos!.artReady(), null, { timeout: 120_000 });
  await shot(page, info.project.name, '1-menu');

  // ---- Cards tab: swap Freeze Pulse for Portal ----
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  await expect(page.locator('.cc-deck .cc-card')).toHaveCount(8);
  await expect(page.locator('.cc-deck .cc-card img').first()).toBeVisible();
  await page.locator('.cc-collection [data-card="portal"]').click();
  await expect(page.getByRole('dialog', { name: 'Portal info' })).toBeVisible();
  await page.getByRole('button', { name: 'Use' }).click();
  await expect(page.locator('.cc-deck .wiggle')).toHaveCount(8);
  await page.locator('.cc-deck [data-card="freezePulse"]').click();
  await shot(page, info.project.name, '2-cards');
  const deck = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('chaos-clash.profile.v2')!).data).deck);
  expect(deck).toContain('portal');
  expect(deck).not.toContain('freezePulse');
  expect(deck).toHaveLength(8);

  // ---- back to Battle (swipe on desktop, tab tap on phone) and start ----
  if (touch) await page.getByRole('tab', { name: 'Battle tab' }).tap();
  else {
    const box = (await page.locator('.cc-pages').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up();
  }
  await expect(page.getByRole('tab', { name: 'Battle tab' })).toHaveAttribute('aria-selected', 'true');
  // finishing a swipe must not press whatever button is under the finger
  await expect(page.getByRole('dialog', { name: 'Trophy road' })).toBeHidden();
  // no difficulty to pick: the bot is matched to your arena (Game Modes says so)
  // (wait for the page slide to finish so the tap can't land on something sliding past)
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Game modes' }).click();
  await expect(page.getByRole('dialog', { name: 'Game modes' })).toBeVisible();
  await expect(page.getByLabel('1v1 Friends (online not switched on yet)')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Game modes' })).toContainText('Bots match your arena');
  await expect(page.getByRole('dialog', { name: 'Game modes' })).not.toContainText(/\b(Easy|Normal|Hard)\b/);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  // this test is about the battle screen, not the bot: at 2000 trophies the bot is strong (level 5-8
  // cards) against this level-1 test deck and could win before the steps below on a slow machine
  await page.evaluate(() => { (window.__chaos!.match() as unknown as { bot: { think: () => unknown[] } }).bot.think = () => []; });
  await expect(page.locator('.cc-slot > .cc-card')).toHaveCount(4);
  // the bot's name plate: a fun name, its level (= its tower level) and trophies
  await expect(page.locator('.cc-opp .cl')).toHaveText(/^Level \d+ · Bot$/);
  await expect(page.locator('.cc-opp .nm')).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  await page.waitForTimeout(800);

  // ---- deploy by dragging a card onto our side ----
  // an affordable unit/building card (the starting hand is random)
  const COSTS: Record<string, number> = { scrapBot: 2, laserDrone: 3, streetBrawler: 3, alienSwarm: 3, hacker: 4, mechTitan: 7, raptorRider: 4, gooMonster: 5, turret: 3 };
  const cheapest = await page.evaluate((costs) => {
    const s = window.__chaos!.match()!.sim;
    return s.players[0].hand.find((c: string) => c in costs && costs[c] <= s.energyOf(0)) ?? '';
  }, COSTS);
  expect(cheapest).not.toBe('');
  const spot = await arenaPoint(page, 12.2, 14.7);
  await dragCard(page, cheapest, spot, touch);
  await page.waitForFunction(() => window.__chaos!.match()!.sim.players[0].cardsPlayed >= 1, null, { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await shot(page, info.project.name, '3-deployed');

  // ---- deploy by tap-a-card then tap-the-arena ----
  await page.evaluate(() => window.__chaos!.fastForward(12)); // earn energy
  // an affordable unit/building card (not a spell)
  const idx = await page.evaluate(() => {
    const s = window.__chaos!.match()!.sim;
    const energy = s.energyOf(0);
    const costs: Record<string, number> = { scrapBot: 2, laserDrone: 3, streetBrawler: 3, alienSwarm: 3, hacker: 4, mechTitan: 7, raptorRider: 4, gooMonster: 5, turret: 3 };
    return s.players[0].hand.findIndex((c: string) => c in costs && costs[c] <= energy);
  });
  expect(idx).toBeGreaterThanOrEqual(0);
  const hand: string[] = await page.evaluate(() => window.__chaos!.match()!.sim.players[0].hand);
  const card = page.locator(`.cc-slot > .cc-card[data-card="${hand[idx]}"]`);
  await expect(card).toBeVisible();
  if (touch) await card.tap(); else await card.click();
  await expect(card).toHaveClass(/selected/);
  const spot2 = await arenaPoint(page, 5.8, 16.4);
  if (touch) await page.touchscreen.tap(spot2.x, spot2.y); else await page.mouse.click(spot2.x, spot2.y);
  await page.waitForFunction(() => window.__chaos!.match()!.sim.players[0].cardsPlayed >= 2, null, { timeout: 10_000 });

  // ---- chaos modifier pick at 45 s ----
  await page.evaluate(() => { const m = window.__chaos!.match()!; m.fastForward(45.5 - m.sim.tick / 20); });
  const offer = page.locator('.cc-offer');
  await expect(offer).toBeVisible();
  await expect(offer.locator('.cc-opt')).toHaveCount(3);
  await shot(page, info.project.name, '4-chaos-pick');
  const before = await page.evaluate(() => Object.values(window.__chaos!.match()!.sim.players[0].mods).flat().length);
  if (touch) await offer.locator('.cc-opt').first().tap(); else await offer.locator('.cc-opt').first().click();
  await page.waitForFunction((b) => Object.values(window.__chaos!.match()!.sim.players[0].mods).flat().length > b, before, { timeout: 10_000 });
  await expect(offer).toBeHidden();

  // ---- let the battle play out a little in real time, then skip to the end ----
  await page.evaluate(() => window.__chaos!.fastForward(40));
  await page.waitForTimeout(1500);
  await shot(page, info.project.name, '5-battle');
  // (no draws: overtime goes on until a main tower falls - the bot is switched off above, so our side plays itself to a win)
  await page.evaluate(() => window.__chaos!.autopilot!('strong'));
  for (let i = 0; i < 20 && (await page.evaluate(() => window.__chaos!.screen())) === 'match'; i++) await page.evaluate(() => window.__chaos!.fastForward(60));
  await expect(page.locator('.cc-results h2')).toHaveText(/Victory|Defeat|Draw/, { timeout: 20_000 });
  await expect(page.getByRole('button', { name: /Play again/ })).toBeVisible();
  await shot(page, info.project.name, '6-results');

  // ---- play again, then leave to the main menu ----
  await page.getByRole('button', { name: /Play again/ }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match' && window.__chaos!.match()!.sim.tick < 200);
  await page.getByRole('button', { name: 'Match options' }).click();
  await page.getByRole('button', { name: 'Leave match' }).click();
  await page.getByRole('alertdialog', { name: 'Leave this match?' }).getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Battle vs Bot' })).toBeVisible();

  expect(errors).toEqual([]);
});
