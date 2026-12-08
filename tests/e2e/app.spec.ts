// "Add to Home Screen": manifest, icons, iOS launch images and the one-time guide.
import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('home-screen app: manifest, icons and splash screens are served', { tag: '@smoke' }, async ({ page, request }) => {
  await page.goto(URL);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const base = new globalThis.URL(href!, page.url());
  const m = await (await request.get(base.href)).json();
  expect(m.name).toBe('Chaos Clash');
  expect(['standalone', 'fullscreen']).toContain(m.display);
  expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  for (const i of m.icons) expect((await request.get(new globalThis.URL(i.src, base).href)).status()).toBe(200);
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await request.get(new globalThis.URL(touch!, page.url()).href)).status()).toBe(200);
  const splashes = await page.locator('link[rel="apple-touch-startup-image"]').evaluateAll((ls) => ls.map((l) => (l as HTMLLinkElement).href));
  expect(splashes.length).toBeGreaterThanOrEqual(12);
  for (const s of splashes.slice(0, 3)) expect((await request.get(s)).status()).toBe(200);
});

test('iPhone: Settings offers the Add to Home Screen guide; it never pops up by itself in tests', async ({ page }, info) => {
  test.skip(info.project.name !== 'webkit-iphone', 'iPhone Safari only');
  test.setTimeout(120_000);
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 90_000 });
  await expect(page.locator('.cc-install')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Show me how' }).click();
  const guide = page.getByRole('dialog', { name: 'Add Chaos Clash to your Home Screen' });
  await expect(guide).toBeVisible();
  await expect(guide.getByText('Add to Home Screen')).toBeVisible();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'screenshots/app-install-guide.png' });
  await guide.getByRole('button', { name: 'Got it' }).click();
  await expect(page.locator('.cc-install')).toHaveCount(0);
});

test('current arena and the original Trophy Road shortcut open the same view', { tag: '@smoke' }, async ({ page }, info) => {
  test.setTimeout(120_000);
  const phone = info.project.name.includes('iphone');
  await page.setViewportSize(phone ? { width: 390, height: 845 } : { width: 1366, height: 768 });
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 90_000 });
  const arena = page.getByRole('region', { name: 'Current arena' }).getByRole('heading').getByRole('button');
  await expect(arena).toHaveAccessibleName(/\S/);
  await expect(arena).toHaveAttribute('aria-haspopup', 'dialog');
  const bounds = await arena.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(44);
  expect(bounds?.height).toBeGreaterThanOrEqual(44);
  const road = page.getByRole('dialog', { name: 'Trophy road' });
  const close = road.getByRole('button', { name: 'Close' });
  if (phone) await arena.tap();
  else { await arena.focus(); await page.keyboard.press('Enter'); }
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(road).toBeHidden();
  await expect(arena).toBeFocused();
  const shortcut = page.getByRole('button', { name: /^Trophy road:/i });
  await shortcut.click();
  await expect(close).toBeFocused();
  await close.click();
  await expect(road).toBeHidden();
  await expect(shortcut).toBeFocused();
  await expect(page.getByRole('button', { name: 'Battle vs Bot' })).toBeVisible();
});
