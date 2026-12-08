// Every sheet and popup scrolls on a small iPhone: Settings (down to "Enter code"), the code
// reward popup, card info pages, chest rewards, shop dialogs, the install guide, results,
// the 1v1 Friends screen and the online room screen.
//
// For each one: the scrolling area must fit on the screen (not grow past it), a finger swipe
// inside it must not be cancelled by the page lock / tab swipe / backdrop, and it must scroll
// to its bottom so the last control is on screen and usable.
// - Chromium iPhone ('iphone' project): a real touch swipe (DevTools touch events), so the
//   browser itself scrolls the area.
// - Real WebKit iPhone ('webkit-iphone'): Playwright can't drive a native finger scroll in
//   WebKit, so the swipe is sent as touch events through the page (checks nothing cancels it)
//   and the area is then scrolled to its bottom.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { waitForCardArt } from './readiness';
import type { ModelCredit } from '../../apps/chaos-clash/src/models/modelCredits';
import { readFileSync } from 'node:fs';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';

test.use({ viewport: { width: 320, height: 568 } }); // iPhone SE: the smallest screen

/** Swipe up inside `area` until it's scrolled to the bottom; returns how many touch-moves were cancelled. */
async function swipeToBottom(page: Page, area: Locator, browser: string, name = ''): Promise<number> {
  const box = (await area.boundingBox())!;
  const vh = page.viewportSize()!.height;
  // the scrolling area itself fits on the screen
  expect(box.y + box.height, `${name}: fits on the screen`).toBeLessThanOrEqual(vh + 1);
  expect(box.y, `${name}: top on the screen`).toBeGreaterThanOrEqual(-1);
  const x = box.x + box.width / 2, y0 = box.y + box.height * 0.75, y1 = box.y + box.height * 0.2;
  // touch events through the page: does anything cancel the swipe?
  const cancelled = await area.evaluate((el, [x, y0, y1]) => {
    const target = (document.elementFromPoint(x, y0) as HTMLElement) ?? el;
    const mk = (type: string, y: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      const list = type === 'touchend' ? [] : [{ identifier: 7, target, clientX: x, clientY: y, pageX: x, pageY: y }];
      Object.defineProperty(ev, 'touches', { value: list });
      Object.defineProperty(ev, 'changedTouches', { value: list });
      return ev;
    };
    target.dispatchEvent(mk('touchstart', y0));
    let n = 0;
    for (let i = 1; i <= 6; i++) { const ev = mk('touchmove', y0 + ((y1 - y0) * i) / 6); target.dispatchEvent(ev); if (ev.defaultPrevented) n++; }
    target.dispatchEvent(mk('touchend', y1));
    return n;
  }, [x, y0, y1] as const);
  if (browser === 'chromium') {
    // a real finger: the browser scrolls the area itself
    const cdp = await page.context().newCDPSession(page);
    for (let k = 0; k < 12; k++) {
      const done = await area.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
      if (done) break;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0, id: 1 }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 8, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(250);
    }
    await cdp.detach();
  } else {
    await area.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  }
  await page.waitForTimeout(300);
  expect(await area.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2)).toBe(true);
  return cancelled;
}

/** the area scrolls to its bottom and `last` ends up on screen */
async function check(page: Page, name: string, area: Locator, last: Locator, browser: string) {
  await expect(area, name).toBeVisible();
  // let its slide-in / pop animation finish before measuring
  await area.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  await page.waitForTimeout(100);
  if (process.env.DBG) await page.screenshot({ path: `test-results/dbg-${browser}-${name.replace(/\W+/g, '-')}.png` });
  const scrolls = await area.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
  const cancelled = await swipeToBottom(page, area, browser, name);
  // (when everything fits there's nothing to scroll: the page lock may then keep the page still)
  if (scrolls) expect(cancelled, `${name}: touch-moves inside it must not be cancelled`).toBe(0);
  await expect(last, `${name}: its last control is on screen`).toBeInViewport();
}

async function boot(page: Page, extra = '') {
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 3600, coins: 9000, gems: 900, deck: ['stormWyrm', 'rocketKid', 'teslaCoil', 'meteorStrike', 'gravityWell', 'cyberYeti', 'ratPack', 'streetBrawler'] }));
  });
  // Match WebKit’s production asset loading before opening or reloading sheets.
  const preload = page.context().browser()?.browserType().name() === 'webkit' ? '&preload' : '';
  await page.goto(`${URL}?debug${extra}${preload}`);
  await waitForCardArt(page);
}
const closeSheet = (page: Page) => page.evaluate(() => document.querySelectorAll('.cc-sheet').forEach((e) => e.setAttribute('hidden', '')));

test('every sheet and popup scrolls to its bottom on a small iPhone', { tag: '@smoke' }, async ({ page, browserName }, testInfo) => {
  test.skip(!["iphone", "webkit-iphone"].includes(testInfo.project.name), "phones only");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await boot(page, `&relay=${encodeURIComponent(RELAY)}`);

  // Settings: down to "Enter code", which then works
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.locator('.cc-sheet:not([hidden]) .box');
  await check(page, 'Settings', settings, page.getByRole('textbox', { name: 'Secret code' }), browserName);

  // the code reward popup (a long one: every card)
  await page.evaluate(() => window.__chaos!.addTestCode!('SCROLL-TEST-1', { type: 'bundle', rewards: [
    { type: 'coins', amount: 1000 }, { type: 'gems', amount: 100 }, { type: 'chests', kind: 'gold', count: 2 },
    ...['scrapBot', 'laserDrone', 'turret'].map((card) => ({ type: 'card' as const, card, count: 5 })),
    { type: 'card', card: 'someFutureCard' }, { type: 'card', card: 'anotherFutureCard' }, { type: 'card', card: 'thirdFutureCard' },
  ] }));
  await page.getByRole('textbox', { name: 'Secret code' }).fill('scroll test 1');
  await page.getByRole('textbox', { name: 'Secret code' }).press('Enter');
  await page.waitForTimeout(500);
  if (process.env.DBG) { await page.screenshot({ path: 'test-results/dbg-code.png' }); console.log('MSG', await page.locator('.cc-codemsg').textContent().catch(() => '-')); }
  const rewards = page.locator('.cc-coderewards .box');
  await check(page, 'Code rewards', rewards, page.getByRole('button', { name: 'Collect!' }), browserName);
  await page.getByRole('button', { name: 'Collect!' }).click();
  await expect(rewards).toHaveCount(0, { timeout: 10_000 });
  await closeSheet(page);

  // the install guide (iPhone)
  if (browserName === 'webkit') {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Show me how' }).click();
    await check(page, 'Install guide', page.locator('.cc-install .box'), page.getByRole('button', { name: 'Got it' }), browserName);
    await page.getByRole('button', { name: 'Got it' }).click();
  }

  // a card info page (a Mythic: the longest)
  await page.getByRole('tab', { name: 'Cards tab' }).click();
  await page.waitForTimeout(700);
  await page.locator('.cc-deck [data-card="stormWyrm"]').first().click();
  const info = page.locator('.cc-sheet:not([hidden]) .box');
  await check(page, 'Card info', info, info.getByRole('button', { name: 'Close' }), browserName);
  await info.getByRole('button', { name: 'Close' }).click();

  // shop dialogs: buying a chest
  await page.getByRole('tab', { name: 'Shop tab' }).click();
  await page.waitForTimeout(700);
  await page.locator('.cc-shopitem').first().click();
  const buy = page.locator('.cc-sheet:not([hidden]) .box');
  await check(page, 'Shop dialog', buy, buy.getByRole('button').last(), browserName);
  await closeSheet(page);

  // a chest in a slot: its info sheet, then opening it and the rewards at the end
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.waitForTimeout(700);
  await page.evaluate(() => { const p = window.__chaos!.profile(); p.chests[0] = { kind: 'legendary', arena: 4, unlockStart: null, unlockEnd: null }; p.gems = 999; window.__chaos!.refresh!(); });
  await page.waitForTimeout(500);
  await page.locator('.cc-chestslot').first().click();
  const chestInfo = page.locator('.cc-sheet:not([hidden]) .box');
  await check(page, 'Chest info', chestInfo, page.getByRole('button', { name: /Open now/ }), browserName);
  await page.getByRole('button', { name: /Open now/ }).click();
  const open = page.locator('.cc-chestopen');
  await expect(open).toBeVisible();
  for (let i = 0; i < 20 && !(await page.getByRole('button', { name: 'OK' }).isVisible()); i++) { await open.click({ position: { x: 160, y: 200 } }); await page.waitForTimeout(350); }
  await expect(page.getByRole('button', { name: 'OK' }), 'chest rewards: OK on screen').toBeInViewport();
  await page.getByRole('button', { name: 'OK' }).click();

  // the 1v1 Friends screen, and the online room screen
  await page.getByRole('tab', { name: 'Social tab' }).click();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Invite a friend' }).click();
  const duel = page.locator('.cc-duelbody');
  await check(page, '1v1 Friends', duel, duel.locator('> *').last(), browserName);
  await page.getByRole('button', { name: 'Create room' }).click();
  const online = page.locator('.cc-online');
  await expect(online).toContainText('Waiting for a friend', { timeout: 20_000 });
  await check(page, 'Online room', online, online.getByRole('button').last(), browserName);
  await online.getByRole('button').last().click();
  await page.waitForTimeout(800);

  // results after a battle (a fresh load: straight back to the main menu)
  await page.reload();
  await waitForCardArt(page);
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await expect(page.locator('.cc-battle-warmup')).toBeHidden();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match', null, { timeout: 30_000 });
  // win for sure: the bot stops playing and the enemy towers hold fire, so nothing can stop the Rocket Kid
  // (with the bot still playing, its troops sometimes killed the Rocket Kid first and the battle never ended)
  await page.evaluate(() => {
    const m = window.__chaos!.match()!; const s = m.sim;
    m.bot.think = () => [];
    for (const e of s.entities) if (e.kind === 'tower' && e.team === 1) e.disabled = 1e9;
    const t = s.entities.find((e) => e.kind === 'tower' && e.team === 1 && e.towerType === 'main')!; t.hp = 1; s.debugSpawn(0, 'rocketKid', t.x, t.y - 3);
  });
  await page.waitForFunction(() => window.__chaos!.screen() === 'results', null, { timeout: 60_000 });
  const results = page.locator('.cc-results');
  await check(page, 'Results', results, results.getByRole('button').last(), browserName);
  expect(errors).toEqual([]);
});

test('Settings Credits is readable and returns focus to Settings', async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes('iphone') ? { width: 390, height: 845 } : { width: 1366, height: 768 });
  await boot(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const creditsButton = page.getByRole('button', { name: 'Credits', exact: true });
  await creditsButton.click();
  const credits = page.getByRole('region', { name: 'Credits' });
  await expect(credits.getByRole('heading', { name: 'Credits', exact: true })).toBeFocused();
  await expect(credits).toContainText('Third-party battle models');
  const rows: readonly ModelCredit[] = JSON.parse(readFileSync(new globalThis.URL('../../apps/chaos-clash/src/models/model-credits.json', import.meta.url), 'utf8'));
  if (rows.length === 0) {
    await expect(credits).toContainText('No third-party model credits in this build.');
  } else {
    const entries = credits.getByRole('listitem');
    await expect(entries).toHaveCount(rows.length);
    for (const [i, row] of rows.entries()) {
      const entry = entries.nth(i);
      await expect(entry).toContainText(`${row.assetTitle} (${row.kind}) by ${row.author}`);
      await expect(entry).toContainText(`Changes: ${row.changes}`);
      await expect(entry.getByRole('link', { name: `Source for ${row.assetTitle}` })).toHaveAttribute('href', row.sourceUrl);
      await expect(entry.getByRole('link', { name: `${row.license} licence for ${row.assetTitle}` })).toHaveAttribute('href', row.licenseUrl);
    }
  }
  expect(await credits.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeHidden();
  await credits.getByRole('button', { name: 'Back to settings' }).click();
  await expect(credits).toBeHidden();
  await expect(creditsButton).toBeFocused();
  await creditsButton.click();
  await page.keyboard.press('Escape');
  await expect(credits).toBeHidden();
  await expect(creditsButton).toBeFocused();
});

test('Settings shows the latest release without clipping on phone and Chromebook', async ({ page }, testInfo) => {
  const phone = testInfo.project.name.includes('iphone');
  await page.setViewportSize(phone ? { width: 390, height: 845 } : { width: 1366, height: 768 });
  await boot(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const release = page.locator('.cc-release-note');
  const toggle = release.locator('summary');
  await expect(toggle).toHaveText("What's new");
  await expect(release.getByRole('heading')).toBeHidden();
  await toggle.click();
  await expect(release.getByRole('heading')).toBeVisible();
  await expect(release.getByRole('listitem').first()).toBeVisible();
  expect(await release.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await toggle.click();
  await expect(release.getByRole('heading')).toBeHidden();
});
