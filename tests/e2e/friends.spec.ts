// The 1v1 Friends screen when no online server is built in: everything is there,
// and it says "Online not switched on yet" instead of breaking.
import { expect, test } from '@playwright/test';
import { waitForGame } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('1v1 Friends: room code screen, join-code checking, invite link', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 500 })); });
  const preload = page.context().browser()?.browserType().name() === 'webkit';
  await page.goto(preload ? `${URL}?preload` : URL);
  await waitForGame(page);
  // from the Friends tab
  await page.getByRole('tab', { name: 'Social tab' }).click();
  await page.getByRole('button', { name: 'Invite a friend' }).click();
  const dlg = page.getByRole('dialog', { name: '1v1 Friends' });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Online not switched on yet');
  await expect(dlg.getByRole('checkbox', { name: 'Equal levels' })).toBeChecked();
  await expect(dlg.getByRole('button', { name: 'Create room (online not switched on yet)' })).toBeDisabled();
  await expect(dlg.getByRole('button', { name: 'Create room (online not switched on yet)' })).toHaveText('Online not switched on yet');
  await expect(dlg.getByRole('button', { name: 'Join room (online not switched on yet)' })).toBeDisabled();
  // typing a code: tidied as you type, checked
  const input = dlg.getByLabel('Room code', { exact: true });
  await input.fill('kx7p2q');
  await expect(input).toHaveValue('KX7-P2Q');
  await expect(dlg.locator('.cc-roomhint')).toHaveClass(/ok/);
  await input.fill('ab01cd');
  await expect(dlg.locator('.cc-roomhint')).toHaveClass(/bad/);
  // the screen fits the phone/desktop width (no sideways scroll)
  const over = await dlg.locator('.cc-duelbody').evaluate((b) => b.scrollWidth - b.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(dlg).toBeHidden();
  // from Game Modes
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Game modes' }).click();
  await page.getByRole('button', { name: '1v1 Friends (online not switched on yet)' }).click();
  await expect(dlg).toBeVisible();
  // an invite link opens the screen with the code filled in
  // Visit the real invite link without aborting old same-origin assets at nav.
  if (preload) await page.waitForLoadState('networkidle');
  await page.goto(`${URL}?room=KX7P2Q${preload ? '&preload' : ''}`);
  await waitForGame(page);
  await expect(page.getByRole('dialog', { name: '1v1 Friends' })).toBeVisible();
  await expect(page.getByLabel('Room code', { exact: true })).toHaveValue('KX7-P2Q');
  expect(errors).toEqual([]);
});
