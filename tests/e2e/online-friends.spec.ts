// Friends against the local relay: two players (Chromium desktop + real WebKit iPhone) pick
// names, send / accept a request, see each other's presence (online / in battle / offline),
// and one invites the other straight into a 1v1 from the friends list.
import { expect, test, webkit, chromium, devices, type Browser, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
const Q = `relay=${encodeURIComponent(RELAY)}&simspeed=8&inputdelay=30&askname`;

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

async function player(browser: Browser, opts: Parameters<Browser['newContext']>[0], name: string) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    // WebKit reports an asset download the game cancelled (screen change, window close) as an
    // "access control" page error even though the loader catches it; only those are ignored.
    if (/\.(glb|ktx2|webp|png) due to access control checks\.$/.test(e.message)) return;
    errors.push(`${name}: ${e.message}`);
  });
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 1800, quality: 'low', deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] }));
  });
  await page.goto(`${URL}?${Q}`);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  // first launch: pick a name
  const sheet = page.getByRole('dialog', { name: 'Choose your name' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await sheet.getByRole('textbox', { name: 'Your name' }).fill(name);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });
  const tag = await page.evaluate(() => window.__chaos!.profile().account!.tag!);
  return { page, errors, full: `${name}#${tag}`, close: () => ctx.close() };
}

const friendsTab = async (p: Page) => { await p.getByRole('tab', { name: 'Friends tab' }).click(); await p.waitForTimeout(700); };

test('friends: request, accept, presence, invite to a 1v1', { tag: ['@online', '@smoke'] }, async () => {
  test.setTimeout(300_000);
  const n = String(Date.now()).slice(-4);
  const cb: Browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb: Browser = await webkit.launch({ args: [] });
  const A = await player(cb, { viewport: { width: 1280, height: 720 } }, `Ana ${n}`);
  const B = await player(wb, { ...devices['iPhone 14'] }, `Ben ${n}`);
  try {
    // Ana adds Ben by name#tag
    await friendsTab(A.page);
    await A.page.getByRole('button', { name: 'Add Friends' }).click();
    const add = A.page.getByRole('dialog', { name: 'Add a friend' });
    await add.getByRole('textbox', { name: 'Friend name and tag' }).fill(B.full.toLowerCase());
    await add.getByRole('button', { name: 'Send request' }).click();
    await expect(add.locator('.cc-namemsg')).toHaveText('Friend request sent!');
    await add.getByRole('button', { name: 'Close' }).click();
    await expect(A.page.locator('.cc-social:not(.cc-leader)')).toContainText('Waiting for an answer');

    // Ben sees it live (badge on the Friends tab) and accepts
    await expect(B.page.getByRole('tab', { name: 'Friends tab' }).locator('.cc-badge')).toHaveCount(1, { timeout: 15_000 });
    await friendsTab(B.page);
    await B.page.getByRole('button', { name: `Accept ${A.full}` }).click();

    // both are friends and online
    const benOnA = A.page.getByRole('button', { name: `${B.full}, Online` });
    await expect(benOnA).toBeVisible({ timeout: 15_000 });
    await expect(B.page.getByRole('button', { name: `${A.full}, Online` })).toBeVisible({ timeout: 15_000 });

    // Ben starts a bot battle -> "In battle" for Ana; back to the menu (reload) -> online again
    await B.page.getByRole('tab', { name: 'Battle tab' }).click();
    await B.page.getByRole('button', { name: 'Battle vs Bot' }).click();
    await expect(A.page.getByRole('button', { name: `${B.full}, In battle` })).toBeVisible({ timeout: 20_000 });
    await B.page.reload();
    await B.page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
    await expect(benOnA).toBeVisible({ timeout: 20_000 });

    // Ana's profile popup for Ben has the invite buttons; the swords button invites to a 1v1
    await benOnA.click();
    const prof = A.page.getByRole('dialog', { name: `Profile of Ben ${n}` });
    await expect(prof.getByRole('button', { name: 'Invite 1v1' })).toBeEnabled();
    await expect(prof.getByRole('button', { name: 'Block' })).toBeVisible();
    await prof.getByRole('button', { name: 'Close' }).click();
    await A.page.getByRole('button', { name: `Invite ${B.full} to battle` }).click();
    await expect(A.page.locator('.cc-online')).toContainText('Waiting for a friend', { timeout: 15_000 });

    // Ben gets the popup and joins: both are in the same online battle
    const pop = B.page.getByRole('alertdialog', { name: 'Battle invite' });
    await expect(pop).toContainText(A.full.split('#')[0], { timeout: 15_000 });
    await expect(pop).toContainText('1v1');
    await pop.getByRole('button', { name: 'Join' }).click();
    for (const p of [A.page, B.page]) await p.waitForFunction(() => window.__chaos!.online!().screen === 'battle', null, { timeout: 40_000 });
    // ... and see each other as "In battle"
    for (const p of [A.page, B.page]) await p.waitForFunction(() => window.__chaos!.friends!().friends[0]?.presence === 'battle', null, { timeout: 20_000 });

    // Ben closes the game: offline for Ana
    // (Ben's errors are read before his window closes: WebKit reports the downloads the close
    // itself cancels as "access control" errors, which are not faults in the game)
    const benErrors = [...B.errors];
    await B.close();
    await A.page.waitForFunction(() => window.__chaos!.friends!().friends[0]?.presence === 'offline', null, { timeout: 30_000 });
    expect([...A.errors, ...benErrors]).toEqual([]);
  } catch (e) { console.log('ERRORS', JSON.stringify([...A.errors, ...B.errors])); await A.page.screenshot({ path: 'test-results/friends-fail.png' }); throw e;
  } finally {
    await A.close().catch(() => undefined);
    await B.close().catch(() => undefined);
    await cb.close();
    await wb.close();
  }
});
