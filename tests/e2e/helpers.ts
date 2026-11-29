import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'scans');

/** Serve the tiny test scan at /scans/e2e/ without deploying it. */
export async function serveFixtureScan(page: Page) {
  await page.route('**/scans/e2e/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    const body = readFileSync(join(FIXTURES, 'e2e', name));
    await route.fulfill({ body, contentType: name.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
  });
}

/** Collect console errors + uncaught exceptions. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

export async function waitReady(page: Page, timeout = 240_000) {
  await page.waitForFunction(() => window.__room && (window.__room.ready || window.__room.error), null, { timeout, polling: 500 });
  const err = await page.evaluate(() => window.__room?.error);
  if (err) throw new Error(`App reported an error: ${err}`);
}

/** Tap/click the enter screen and wait until we're in. */
export async function enter(page: Page, touch: boolean) {
  const vp = page.viewportSize()!;
  if (touch) await page.touchscreen.tap(vp.width / 2, vp.height / 2);
  else await page.mouse.click(vp.width / 2, vp.height / 2);
  await page.waitForFunction(() => window.__room?.entered, null, { timeout: 60_000 });
}

/**
 * Pause the render loop (so the slow software GPU can breathe), draw a few
 * frames and measure the canvas: share of non-black pixels and colour variety.
 */
export async function renderAndMeasure(page: Page, frames = 3) {
  await page.evaluate(() => window.__room!.pauseLoop!());
  for (let i = 0; i < frames; i++) {
    await page.evaluate(() => window.__room!.renderFrame!(0));
    await page.waitForTimeout(1500); // let Spark's background sort land
  }
  return page.evaluate(() => {
    const app = window.__room!;
    app.renderFrame!(0);
    const gl = app.renderer!.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let lit = 0;
    const colours = new Set<number>();
    for (let i = 0; i < px.length; i += 4 * 7) {
      if (px[i] + px[i + 1] + px[i + 2] > 45) lit++;
      colours.add(((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4));
    }
    return { litFraction: lit / (px.length / (4 * 7)), colours: colours.size, w, h };
  });
}
