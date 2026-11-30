// iPhone checks (runs on the Chromium "iphone" project AND real WebKit "webkit-iphone"):
//  1. menu pages scroll (real touch swipe on Chromium; on WebKit, Playwright can't
//     drive native touch scrolling, so we check that nothing cancels the touch,
//     that no element under the finger has touch-action:none, and that the page
//     really is scrollable down to the collection)
//  2. the battle hand shows 4 cards + Next, each with art or the fallback, fully on screen
//  3. no page scroll / zoom during a battle
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test.beforeEach(({}, info) => { test.skip(info.project.name === 'desktop', 'iPhone-only checks'); });

async function boot(page: Page) {
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && (window.__chaos.frames > 2 || window.__chaos.error), null, { timeout: 90_000 });
  expect(await page.evaluate(() => window.__chaos!.error)).toBeUndefined();
}

/** Synthetic touch: returns whether the page's own handlers cancelled the touchmove. */
async function touchmoveCancelled(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    // WebKit won't let scripts construct Touch objects, so send plain cancelable
    // events carrying a one-finger touch list (all our handler looks at)
    const fire = (type: string) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [{ identifier: 1, target: el }] });
      el.dispatchEvent(ev);
      return ev;
    };
    fire('touchstart');
    const mv = fire('touchmove');
    fire('touchend');
    return mv.defaultPrevented;
  }, selector);
}

/** touch-action from the element up to (and including) its scroll container: none of them may be 'none'. */
async function touchActionsUpTo(page: Page, selector: string, scroller: string) {
  return page.evaluate(([sel, sc]) => {
    const out: string[] = [];
    let e: Element | null = document.querySelector(sel);
    const stop = document.querySelector(sc);
    while (e) { out.push(getComputedStyle(e).touchAction); if (e === stop) break; e = e.parentElement; }
    return out;
  }, [selector, scroller] as const);
}

test('menu pages scroll on iPhone', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await boot(page);
  for (const [tab, cls] of [['Cards tab', 'cards'], ['Shop tab', 'shop'], ['Friends tab', 'friends']] as const) {
    await page.getByRole('tab', { name: tab }).tap();
    await page.waitForTimeout(500);
    const pageSel = `.cc-page.${cls}`;
    const first = `${pageSel} > *:nth-child(2)`;
    // nothing in our code cancels a vertical swipe in a menu
    expect(await touchmoveCancelled(page, first), `${tab}: touchmove must not be cancelled`).toBe(false);
    for (const ta of await touchActionsUpTo(page, first, pageSel)) expect(ta, `${tab}: touch-action`).not.toBe('none');
    if (cls === 'cards') for (const ta of await touchActionsUpTo(page, `${pageSel} .cc-deck .cc-card`, pageSel)) expect(ta).not.toBe('none');
    const scrollable = await page.evaluate((s) => { const p = document.querySelector(s)!; return { sh: p.scrollHeight, ch: p.clientHeight, oy: getComputedStyle(p).overflowY }; }, pageSel);
    expect(scrollable.oy).toBe('auto');
    if (cls === 'cards') {
      expect(scrollable.sh).toBeGreaterThan(scrollable.ch); // the collection is below the fold
      if (browserName === 'chromium') {
        // real touch swipe (CDP) - the page must actually scroll
        const box = (await page.locator(pageSel).boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        const x = box.x + box.width / 2, y0 = box.y + box.height * 0.75, y1 = box.y + box.height * 0.2;
        const pt = (y: number) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y0) });
        for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y0 + ((y1 - y0) * i) / 12) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
        await page.waitForTimeout(600);
        expect(await page.evaluate((s) => document.querySelector(s)!.scrollTop, pageSel)).toBeGreaterThan(20);
      } else {
        await page.evaluate((s) => document.querySelector(s)!.scrollTo(0, 99999), pageSel);
        await expect(page.locator(`${pageSel} .cc-collection`)).toBeInViewport();
      }
    }
  }
  // game modes sheet scrolls too
  await page.getByRole('tab', { name: 'Battle tab' }).tap();
  await page.getByRole('button', { name: 'Game modes' }).tap();
  expect(await touchmoveCancelled(page, '.cc-modes-list .cc-ticket')).toBe(false);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.cc-modes-list')!).overflowY)).toBe('auto');
  await page.getByRole('button', { name: 'Close' }).tap();
  // the page itself never scrolls
  expect(await page.evaluate(() => [window.scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0]);
});

test('battle hand shows 4 cards + Next, and the battle never scrolls', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  await page.getByRole('button', { name: 'Battle vs Bot' }).tap();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.waitForTimeout(1500);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.cc-slot > .cc-card, .cc-next > .cc-card')].map((c) => {
    const r = c.getBoundingClientRect(); const img = c.querySelector('img') as HTMLImageElement | null;
    return { card: (c as HTMLElement).dataset.card, h: r.height, w: r.width, top: r.top, bottom: r.bottom, art: !!img && img.naturalWidth > 0, fallback: c.classList.contains('noart') };
  }));
  const vh = await page.evaluate(() => innerHeight);
  expect(cards).toHaveLength(5);
  for (const c of cards) {
    expect(c.h, `${c.card} height`).toBeGreaterThan(40);
    expect(c.w, `${c.card} width`).toBeGreaterThan(30);
    expect(c.top).toBeGreaterThanOrEqual(0);
    expect(c.bottom).toBeLessThanOrEqual(vh);
    expect(c.art || c.fallback, `${c.card} shows art or the fallback`).toBe(true);
  }
  // touches on the battlefield are cancelled (no scroll, bounce or zoom)...
  expect(await touchmoveCancelled(page, '.cc-canvas')).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.cc-canvas')!).touchAction)).toBe('none');
  // ...and so are touches on the card panel
  expect(await touchmoveCancelled(page, '.cc-panel')).toBe(true);
  expect(await page.evaluate(() => [window.scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0]);
});

test('cards fall back to name + icon + cost when portraits are missing', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  // portraits load in the background after the menu shows: wait for them, then drop them
  await page.waitForFunction(() => window.__chaos!.artReady(), null, { timeout: 120_000 });
  await page.evaluate(() => window.__chaos!.dropCardArt!()); // as if iOS refused the portrait renderer
  await page.getByRole('button', { name: 'Battle vs Bot' }).tap();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  await page.waitForTimeout(1000);
  const cards = page.locator('.cc-slot > .cc-card');
  await expect(cards).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const c = cards.nth(i);
    await expect(c).toHaveClass(/noart/);
    await expect(c.locator('.nm')).toBeVisible();
    await expect(c.locator('.cost')).toBeVisible();
    expect((await c.boundingBox())!.height).toBeGreaterThan(40);
  }
});

test('adaptive quality steps down when the frame rate is low, never below 85% sharpness', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  await page.getByRole('button', { name: 'Battle vs Bot' }).tap();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  const start = await page.evaluate(() => window.__chaos!.perf!().pixelRatio);
  await page.evaluate(() => window.__chaos!.setAdaptive!(true)); // the test machine's software GPU is always slow
  await page.waitForFunction(() => window.__chaos!.perf!().adaptive.steps >= 2, null, { timeout: 120_000 });
  const r = await page.evaluate(() => window.__chaos!.perf!());
  expect(r.adaptive.level).toBeGreaterThan(0);
  expect(r.pixelRatio).toBeGreaterThanOrEqual(start * 0.85 - 0.01);
});
