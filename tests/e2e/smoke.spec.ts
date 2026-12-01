import { expect, test } from '@playwright/test';
import { enter, renderAndMeasure, serveFixtureScan, waitReady, watchErrors } from './helpers';

test.describe('smoke (tiny test scan)', () => {
  test('loads, enters, draws a non-black picture, no console errors', { tag: '@smoke' }, async ({ page }, info) => {
    const errors = watchErrors(page);
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await expect(page.locator('canvas')).toBeVisible();
    await waitReady(page);
    await expect(page.getByText(/to enter/)).toBeVisible();
    await enter(page, info.project.name === 'iphone');
    const m = await renderAndMeasure(page);
    expect(m.litFraction).toBeGreaterThan(0.5);
    expect(m.colours).toBeGreaterThan(40);
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
    // stand-ins for unscanned areas are built from scan.json
    const cover = await page.evaluate(() => {
      const c = window.__room!.cover;
      const b = c?.getObjectByName('backdrop');
      return c ? { backdrop: !!b && b.visible, backdropParts: b?.children.length ?? 0, ceiling: !!c.getObjectByName('ceiling'), floor: !!c.getObjectByName('floor') } : null;
    });
    // closed, colour-matched backdrop: 4 walls + floor + ceiling (+ skirting/cornice trims)
    expect(cover).toMatchObject({ backdrop: true, ceiling: true, floor: true });
    expect(cover!.backdropParts).toBeGreaterThanOrEqual(6);
    expect(errors).toEqual([]);
  });

  test('picks the right file for the device', async ({ page }, info) => {
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    const mobile = await page.evaluate(() => window.__room!.usingMobileAsset);
    expect(mobile).toBe(info.project.name === 'iphone');
  });

  test('keeps the camera inside the room when walking into a wall', async ({ page }, info) => {
    test.skip(info.project.name === 'iphone', 'keyboard test');
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    await enter(page, false);
    // Simulate 20 seconds of holding W + Shift directly through the controller.
    const pos = await page.evaluate(() => {
      const app = window.__room!;
      app.pauseLoop!();
      const c = app.controller!;
      const sprint = { update(s: { forward: number; sprint: boolean }) { s.forward = 1; s.sprint = true; }, dispose() {} };
      c.addSource(sprint as never);
      for (let i = 0; i < 1200; i++) c.update(1 / 60);
      return { x: c.x, z: c.z, y: app.camera!.position.y, room: app.scan!.room, inset: app.scan!.camera.inset };
    });
    expect(pos.y).toBeCloseTo(1.6, 5);
    expect(pos.x).toBeGreaterThanOrEqual(pos.room.min[0] + pos.inset - 1e-6);
    expect(pos.x).toBeLessThanOrEqual(pos.room.max[0] - pos.inset + 1e-6);
    expect(pos.z).toBeGreaterThanOrEqual(pos.room.min[2] + pos.inset - 1e-6);
    expect(pos.z).toBeLessThanOrEqual(pos.room.max[2] - pos.inset + 1e-6);
  });

  test('settings menu opens and changes are remembered', async ({ page }, info) => {
    await serveFixtureScan(page);
    await page.goto('./?scan=e2e');
    await waitReady(page);
    await enter(page, info.project.name === 'iphone');
    await page.evaluate(() => window.__room!.pauseLoop!());
    // Desktop: the mouse is captured after entering; Esc (here: exitPointerLock) frees it.
    await page.evaluate(() => document.exitPointerLock());
    await page.getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Invert Y').check();
    await dialog.getByLabel('Effects (bloom, vignette)').uncheck();
    expect(await page.evaluate(() => [window.__room!.controller!.invertY, window.__room!.post!.enabled])).toEqual([true, false]);
    const saved = await page.evaluate(() => localStorage.getItem('room-scan.settings.v1'));
    expect(JSON.parse(saved!)).toMatchObject({ invertY: true, effects: false });
  });

  test('shows a friendly error when the scan is missing', async ({ page }) => {
    await page.goto('./?scan=does-not-exist');
    await expect(page.getByRole('alert')).toContainText('didn’t load');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('shows a friendly error without WebGL2', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === 'webgl2') return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof orig;
    });
    await page.goto('./?scan=e2e');
    await expect(page.getByRole('alert')).toContainText('can’t show this');
  });
});
