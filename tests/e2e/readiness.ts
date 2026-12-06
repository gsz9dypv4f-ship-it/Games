import { expect, type Locator, type Page } from '@playwright/test';

/** Stop on the production boot error rather than waiting out a generic frame timeout. */
export async function waitForGame(page: Page, timeout = 120_000) {
  await page.waitForFunction(() => {
    const app = window.__chaos;
    return !!app && (app.frames > 2 || !!app.error);
  }, null, { timeout, polling: 200 });
  expect(await page.evaluate(() => window.__chaos?.error), 'Chaos Clash boot error').toBeUndefined();
}

export async function waitForCardArt(page: Page, timeout = 120_000) {
  await waitForGame(page, timeout);
  await expect.poll(() => page.evaluate(() => window.__chaos?.artReady() ?? false), {
    message: 'Card art registry is complete', timeout, intervals: [200, 500, 1000],
  }).toBe(true);
}

/** Visible <img> nodes can still be pending or broken. Require actual decoded pixels. */
export async function expectPainted(card: Locator) {
  await expect(card).toBeVisible();
  await expect.poll(async () => {
    return await card.evaluate(async (img: HTMLImageElement) => {
      if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return false;
      try { await img.decode(); return true; } catch { return false; }
    });
  }, { message: 'Visible card image has intrinsic pixels', timeout: 30_000 }).toBe(true);
}
