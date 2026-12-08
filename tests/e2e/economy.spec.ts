// Step 2 economy in the real game (Chromium + WebKit): a new player's tutorial
// (first battle -> chest -> upgrade), chest timers in real time, the trophy
// road, quests and moving progress with a save code.
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

async function boot(page: Page) {
  page.on('dialog', (d) => d.accept());
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
  // Like a real player: the loading screen holds the menu until the detailed troops are in.
  // (Tests skip that wait to save time. Tapping Battle while the troops still stream in crashes
  // the Linux build of WebKit used by Playwright in its own drawing thread, ~3 runs in 5; with
  // the troops in first: 0 in 8. Real players never tap that early: see docs/audit.md, T3.)
  await page.waitForFunction(() => (window.__chaos.scansReady?.() ?? 0) > 0, null, { timeout: 120_000 });
}
const tap = async (page: Page, sel: Parameters<Page['locator']>[0] | ReturnType<Page['getByRole']>) => {
  const loc = typeof sel === 'string' ? page.locator(sel) : sel;
  await loc.first().click();
};

test('new player: tutorial battle -> first chest -> first upgrade', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await boot(page);
  const prof = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__chaos!.profile!())));
  expect((await prof()).tutorial).toBe('battle');
  await expect(page.getByRole('button', { name: /Guided practice/ })).toBeVisible();
  await tap(page, page.getByRole('button', { name: 'Battle vs Bot' }));
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  // the tutorial bot is easy and its cards are all level 1
  expect(new Set(Object.values(await page.evaluate(() => window.__chaos!.match()!.sim.players[1].levels)))).toEqual(new Set([1]));
  // win quickly
  await page.evaluate(() => { const sim = window.__chaos!.match()!.sim; const t = sim.entities.find((e) => e.kind === 'tower' && e.team === 1 && e.towerType === 'main')!; t.hp = 1; sim.debugSpawn(0, 'scrapBot', 14.5, 44.4); });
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
  // pretend 10 minutes passed while the game was closed (a wooden chest takes 5)
  await page.evaluate(() => { const c = window.__chaos!.profile!().chests[0]!; c.unlockStart! -= 3 * 3600e3; c.unlockEnd! -= 3 * 3600e3; window.__chaos!.refresh!(); });
  await page.getByRole('button', { name: 'Close' }).last().click().catch(() => undefined);
  await expect(page.locator('.cc-chestslot.wooden.ready')).toHaveCount(1);
  // open the silver chest with gems (30 min = 10 gems)
  await tap(page, '.cc-chestslot.silver');
  await tap(page, page.getByRole('button', { name: 'Open now for 10 gems' }));
  await expect(page.getByRole('dialog', { name: 'Silver Chest opening' })).toBeVisible();
  for (let i = 0; i < 15 && !(await page.locator('.cc-chestopen .sum').count()); i++) { await page.locator('.cc-chestopen').click(); await page.waitForTimeout(250); }
  await tap(page, '.cc-chestopen .cc-btn');
  // 10 gems paid (a silver chest gives back 1-3)
  expect(await page.evaluate(() => window.__chaos!.profile!().gems)).toBeLessThanOrEqual(100 - 10 + 3);
  // trophy road: 30 + 60 + 100 milestones reached at 120 trophies
  await tap(page, 'button.cc-road');
  await expect(page.getByRole('dialog', { name: 'Trophy road' })).toBeVisible();
  const coins = await page.evaluate(() => window.__chaos!.profile!().coins);
  await tap(page, page.getByRole('button', { name: 'Claim 100 coins' }));
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__chaos!.profile!().coins)).toBe(coins + 100);
  await page.locator('.cc-roadscreen .cc-modes-close').click();
  // quests page shows 3 daily quests
  await tap(page, page.getByRole('button', { name: 'Quests', exact: true }));
  await expect(page.locator('.cc-page.events .journal-period').first().locator('.journal-goal')).toHaveCount(3);
  // save code: export on this device, import on another
  await tap(page, page.getByRole('dialog', { name: 'Quests' }).getByRole('button', { name: 'Close', exact: true }));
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

test('verified login reward can be claimed once from the Quest Journal', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500, quality: 'medium' }));
  });
  const relay = process.env.CHAOS_RELAY ?? 'ws://127.0.0.1:8787';
  await page.goto(URL + '?relay=' + encodeURIComponent(relay));
  await page.waitForFunction(() => window.__chaos?.artReady() && Boolean(window.__chaos?.profile!()?.questJournal), null, { timeout: 120_000 });
  await tap(page, page.getByRole('button', { name: 'Quests', exact: true }));
  const journal = page.getByRole('region', { name: 'Verified Quest Journal' });
  await expect(journal).toContainText('Day 7: 1,200 coins + 30 gems');
  const before = await page.evaluate(() => window.__chaos!.profile!().coins);
  await journal.getByRole('button', { name: 'Claim today’s login reward' }).click();
  await expect(journal).toContainText('Today’s reward collected');
  await expect.poll(() => page.evaluate(() => window.__chaos!.profile!().coins)).toBe(before + 100);
  await expect(journal.getByRole('button', { name: 'Claim today’s login reward' })).toHaveCount(0);
});

test('secret code box and GOD card pipeline (?devgod stand-in)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  // a returning player (past the tutorial)
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500, deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'turret', 'plasmaBomb', 'freezePulse', 'raptorRider'] })); });
  await page.goto(URL + '?devgod');
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
  // secret codes: a wrong one is refused; a (made-up, test-only) right one shows what it gave, once
  await page.evaluate(() => window.__chaos!.addTestCode!('TEST-E2E-CODE', { type: 'bundle', rewards: [{ type: 'coins', amount: 50_000 }, { type: 'chests', kind: 'legendary', count: 1 }, { type: 'card', card: 'octoOverlord', count: 500 }, { type: 'card', card: 'dexter' }] }));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Secret code').fill('definitely not a code');
  await page.getByRole('button', { name: 'Redeem' }).click();
  await expect(page.locator('.cc-codemsg')).toHaveText('Invalid code.');
  const before = await page.evaluate(() => window.__chaos!.profile!().coins);
  await page.getByLabel('Secret code').fill('test e2e code');
  await page.getByRole('button', { name: 'Redeem' }).click();
  const pop = page.getByRole('dialog', { name: 'Code redeemed' });
  await expect(pop).toContainText('+50,000');
  await expect(pop).toContainText('Legendary Chest');
  await expect(pop).toContainText('Octo Overlord');
  await expect(pop).toContainText('Dexter is coming soon');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'screenshots/code-reward.png' });
  await pop.getByRole('button', { name: 'Collect!' }).click();
  await expect(pop).toBeHidden();
  const after = await page.evaluate(() => { const p = window.__chaos!.profile!(); return { coins: p.coins, octo: p.cards.octoOverlord?.count ?? -1, pending: p.pendingCards }; });
  expect(after.coins).toBe(before + 50_000);
  expect(after.octo).toBeGreaterThanOrEqual(500);
  expect(after.pending).toEqual([{ card: 'dexter', count: 0 }]);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Secret code').fill('TEST-E2E-CODE');
  await page.getByRole('button', { name: 'Redeem' }).click();
  await expect(page.locator('.cc-codemsg')).toHaveText('Already redeemed.');
  await page.getByRole('button', { name: 'Done' }).click();
  // the stand-in GOD card is in the deck with a GOD frame and a rendered picture
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  await expect(page.locator('.cc-deck [data-card="devGod"]')).toHaveClass(/r-god/);
  await expect(page.locator('.cc-deck [data-card="devGod"] img')).toBeVisible();
  // play it: the GOD moment shows and the model-file unit joins the battle
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.evaluate(() => { const sim = window.__chaos!.match()!.sim; sim.setEnergy(0, 10); const pl = sim.players[0]; if (!pl.hand.includes('devGod' as never)) pl.hand[0] = 'devGod' as never; sim.queue({ tick: sim.tick, team: 0, type: 'play', card: 'devGod' as never, x: 12.5, y: 14 }); });
  await page.waitForSelector('.cc-godmoment', { state: 'attached', timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => window.__chaos!.match()!.sim.entities.filter((e) => e.card === ('devGod' as never) && e.alive).length)).toBe(1);
  expect(errors).toEqual([]);
});

test.describe('daily shop (coins and gems only)', () => {
  test.use({ timezoneId: 'UTC' });
  for (const [giftType, day] of [['coins', '2026-12-07'], ['wooden chest', '2026-12-08']] as const) {
    test(`shop: free ${giftType}, a daily card deal, a chest for gems`, async ({ page }) => {
      test.setTimeout(240_000);
      page.on('dialog', (d) => d.accept());
      await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
      await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 600, coins: 3000, gems: 500, deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'turret', 'plasmaBomb', 'freezePulse', 'raptorRider'] })); });
      await page.goto(URL);
      await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
      const prof = () => page.evaluate(() => ({ coins: window.__chaos!.profile!().coins, gems: window.__chaos!.profile!().gems }));
      await page.getByRole('tab', { name: 'Shop tab' }).click();
      const before = await prof();
      const gift = page.getByRole('button', { name: 'Claim free gift' });
      await expect(gift.locator('.what')).toHaveText(giftType === 'coins' ? /^\+\d+ coins$/ : 'Wooden Chest');
      await gift.click();
      await expect(page.getByRole('button', { name: 'Free gift (claimed)' })).toBeVisible();
      expect((await prof()).coins).toBeGreaterThan(before.coins);
      const giftDialog = page.getByRole('dialog', { name: 'Wooden Chest opening' });
      if (giftType === 'wooden chest') {
        await expect(giftDialog).toBeVisible();
        await giftDialog.getByRole('button', { name: 'Open chest', exact: true }).click();
        // Wait for the visible reward controls, not an assumed animation length.
        const advance = giftDialog.getByRole('button', { name: /^(Next reward|OK)$/ });
        for (let i = 0; i < 12; i++) {
          await expect(advance).toBeVisible();
          if ((await advance.textContent())?.trim() === 'OK') break;
          await advance.click();
        }
        await expect(giftDialog.locator('.sum')).toBeVisible();
        await giftDialog.getByRole('button', { name: 'OK', exact: true }).click();
      }
      await expect(giftDialog).toBeHidden();
      // a card deal
      const deal = page.locator('button.cc-deal:not(.free)').first();
      await deal.click();
      await page.getByRole('button', { name: 'Buy!' }).click();
      for (let i = 0; i < 6 && !(await page.locator('.cc-chestopen .sum').count()); i++) { await page.locator('.cc-chestopen').click(); await page.waitForTimeout(250); }
      await page.locator('.cc-chestopen .cc-btn').click();
      await expect(page.locator('button.cc-deal.sold:not(.free)')).toHaveCount(1);
      // a Silver Chest for 60 gems
      const g = (await prof()).gems;
      await page.getByRole('button', { name: 'Buy Silver Chest for 60 gems' }).click();
      await page.getByRole('button', { name: 'Buy!' }).click();
      await expect(page.getByRole('dialog', { name: 'Silver Chest opening' })).toBeVisible();
      expect((await prof()).gems).toBeLessThanOrEqual(g - 60 + 3);
    });
  }
});
