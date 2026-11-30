import { expect, test, type Page } from '@playwright/test';
import { serveFixtureScan, waitReady, watchErrors } from './helpers';

const loadingScreen = (page: Page) => page.locator('.eng-screen').first();
const camState = (page: Page) => page.evaluate(() => {
  const c = window.__room!.controller!;
  return { x: c.x, z: c.z, yaw: c.yaw, pitch: c.pitch };
});

/** Real touch input through Chrome DevTools Protocol (like a finger on a screen). */
async function touchDrag(page: Page, from: [number, number], to: [number, number], holdMs: number) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x: number, y: number) => [{ x, y, id: 1, radiusX: 5, radiusY: 5, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(...from) });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps, y = from[1] + ((to[1] - from[1]) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) });
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function framesPass(page: Page, n: number) {
  const f0 = await page.evaluate(() => window.__room!.frames!);
  await page.waitForFunction((t) => window.__room!.frames! >= t, f0 + n, { timeout: 120_000, polling: 100 });
}

test.describe('entering the room', () => {
  test('touch: a real tap enters, joystick walks, right-side drag looks', async ({ page }, info) => {
    test.skip(info.project.name !== 'iphone', 'touch test');
    const errors = watchErrors(page);
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    await expect(page.getByText('Tap to enter')).toBeVisible();
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height * 0.6);
    await page.waitForFunction(() => window.__room!.entered, null, { timeout: 15_000 });
    await expect(loadingScreen(page)).toHaveClass(/hidden/);
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();

    const before = await camState(page);
    await touchDrag(page, [80, vp.height - 150], [80, vp.height - 260], 1500); // joystick: push forward
    await framesPass(page, 2);
    const walked = await camState(page);
    expect(Math.hypot(walked.x - before.x, walked.z - before.z)).toBeGreaterThan(0.05);

    await touchDrag(page, [vp.width - 80, 300], [vp.width - 200, 300], 300); // look: drag left
    await framesPass(page, 2);
    const looked = await camState(page);
    const dy = looked.yaw - walked.yaw;
    expect(Math.abs(Math.atan2(Math.sin(dy), Math.cos(dy)))).toBeGreaterThan(0.1);
    expect(errors).toEqual([]);
  });

  test('touch: a quick double tap still enters', async ({ page }, info) => {
    test.skip(info.project.name !== 'iphone', 'touch test');
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height / 2);
    await page.touchscreen.tap(vp.width / 2, vp.height / 2);
    await page.waitForFunction(() => window.__room!.entered, null, { timeout: 15_000 });
    await expect(loadingScreen(page)).toHaveClass(/hidden/);
  });

  test('mouse: a real click enters, WASD walks, mouse looks', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse test');
    const errors = watchErrors(page);
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    await expect(page.getByText('Click to enter')).toBeVisible();
    await page.mouse.click(400, 500);
    await page.waitForFunction(() => window.__room!.entered, null, { timeout: 15_000 });
    await expect(loadingScreen(page)).toHaveClass(/hidden/);

    const before = await camState(page);
    await page.keyboard.down('KeyW');
    await framesPass(page, 4);
    await page.waitForTimeout(800);
    await page.keyboard.up('KeyW');
    const walked = await camState(page);
    expect(Math.hypot(walked.x - before.x, walked.z - before.z)).toBeGreaterThan(0.05);

    // Mouse captured (pointer lock): headless Chromium reports 0 movement for
    // simulated moves while locked, so send the movement a real mouse would.
    const y0 = (await camState(page)).yaw;
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 0, bubbles: true }));
    });
    await framesPass(page, 2);
    // moved right -> turned right (yaw decreases); compare as an angle so wrapping at 180 deg is fine
    const turned = Math.atan2(Math.sin((await camState(page)).yaw - y0), Math.cos((await camState(page)).yaw - y0));
    expect(turned).toBeLessThan(-0.1);
    expect(errors).toEqual([]);
  });

  test('mouse: click-and-drag looks when pointer lock is unavailable', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse test');
    await page.addInitScript(() => { delete (Element.prototype as { requestPointerLock?: unknown }).requestPointerLock; });
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    await page.mouse.click(640, 360);
    await page.waitForFunction(() => window.__room!.entered, null, { timeout: 15_000 });
    await expect(loadingScreen(page)).toHaveClass(/hidden/);
    const y0 = (await camState(page)).yaw;
    await page.mouse.move(640, 360);
    await page.mouse.down();
    await page.mouse.move(840, 360, { steps: 8 });
    await page.mouse.up();
    await framesPass(page, 2);
    const d = (await camState(page)).yaw - y0;
    expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))).toBeGreaterThan(0.1);
  });

  test('entering works even if pointer lock and motion permission fail', async ({ page }, info) => {
    await page.addInitScript(() => {
      Element.prototype.requestPointerLock = function () { throw new Error('pointer lock blocked'); } as never;
      (window as unknown as { DeviceOrientationEvent: unknown }).DeviceOrientationEvent = class {
        static requestPermission() { return Promise.reject(new Error('motion blocked')); }
      };
    });
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    const vp = page.viewportSize()!;
    if (info.project.name === 'iphone') {
      await page.touchscreen.tap(vp.width / 2, vp.height / 2);
    } else {
      await page.mouse.click(vp.width / 2, vp.height / 2);
    }
    await page.waitForFunction(() => window.__room!.entered, null, { timeout: 15_000 });
    await expect(loadingScreen(page)).toHaveClass(/hidden/);
    if (info.project.name === 'iphone') {
      // motion button: permission rejected -> friendly message, still playable
      await page.getByRole('button', { name: 'Look by moving your phone' }).tap();
      await expect(page.getByText('Motion access was not allowed')).toBeVisible();
    }
    expect(await page.evaluate(() => window.__room!.controller!.enabled)).toBe(true);
  });
});
