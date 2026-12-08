// Update D: the Clash-style loading screen loads everything up front, and the offline cache
// (sw.js) makes the next start load from the phone, while still checking for a new version.
import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test.describe('loading screen + offline cache', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'service worker checks run in Chromium');
  test.setTimeout(420_000);

  test('loads everything behind the loading screen, then the next start comes from the cache @smoke', async ({ page, context }) => {
    await context.route(/workers\.dev/, (r) => r.abort());
    await page.goto(URL + '?preload&sw');
    const boot = page.locator('#cc-boot');
    // a full-screen loading screen with the logo, a progress bar with a percentage and a tip
    await expect(boot.locator('.logo')).toContainText('CHAOS');
    await expect(boot.locator('.bar b')).toHaveText(/\d+%/);
    await expect(boot.locator('.tip span')).not.toBeEmpty();
    // it stays up until the scenery, card pictures and sounds are all in
    await page.waitForFunction(() => !document.getElementById('cc-boot'), null, { timeout: 300_000 });
    const st = await page.evaluate(() => ({ scans: window.__chaos.scansReady(), art: window.__chaos.artReady(), portraits: window.__chaos.scanPortraits() }));
    expect(st.art).toBe(true);
    // the scanned 3D models are the default and are loaded. Every card has Astra's painted picture,
    // so no card pictures are drawn from the models any more
    expect(st.scans).toBeGreaterThan(0);
    expect(st.portraits).toBe(false);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });

    // second start: every game file comes from the offline cache; only the page itself is asked
    // for over the network (that is the "is there a new version?" check)
    const network: string[] = [];
    page.on('response', (r) => { if (!r.fromServiceWorker() && new URL(r.url()).origin === new URL(page.url()).origin) network.push(new URL(r.url()).pathname); });
    const pageFetches: string[] = [];
    page.on('request', (r) => { if (r.isNavigationRequest()) pageFetches.push(r.url()); });
    const t0 = Date.now();
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('cc-boot'), null, { timeout: 120_000 });
    const second = Date.now() - t0;
    console.log(`second start: ${second} ms, network: ${network.join(', ') || 'none'}`);
    expect(network.filter((p) => /\.(js|css|glb|webp|png|mp3|json)$/.test(p) && !p.endsWith('sw.js'))).toEqual([]);
    expect(pageFetches.length).toBeGreaterThan(0);
  });
});
