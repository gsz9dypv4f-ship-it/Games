// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, chromium, devices } from '@playwright/test';
import { DECKS, FAST, URL, finish, host2v2, inBattle, join, player, start2v2 } from './online-2v2-lib';
import { waitForGame } from './readiness';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

test('Arena World: solo 2v2 fills both teams from Game Modes', { tag: '@online' }, async ({ browser }) => {
  const p = await player(browser, { viewport: { width: 390, height: 845 }, deviceScaleFactor: 1 }, 'Ana', DECKS[0], 'medium');
  try {
    await p.page.goto(`${URL}?${FAST}`, { waitUntil: 'domcontentloaded' });
    await waitForGame(p.page);
    expect(await p.page.evaluate(() => window.__chaos!.quality())).toBe('medium');
    await p.page.getByRole('button', { name: 'Game modes', exact: true }).click();
    await p.page.getByRole('button', { name: '2v2 Team Battle', exact: true }).click();
    const lobby = p.page.locator('.cc-lobby');
    await expect(lobby.getByRole('heading', { name: '2v2 Team Battle' })).toBeVisible();
    await expect(lobby.locator('.team.blue .seat.free')).toHaveCount(1);
    await expect(lobby.locator('.team.red .seat.free')).toHaveCount(2);
    await expect(lobby.getByRole('button', { name: 'Start 2v2 with 3 bots', exact: true })).toBeEnabled();
    await p.page.screenshot({ path: 'screenshots/solo-2v2-lobby-iphone.png' });
    await start2v2(p.page);
    await inBattle(p.page);
    expect(await p.page.evaluate(() => window.__chaos!.online!().start!.bots)).toEqual([false, true, true, true]);
    expect(p.errors).toEqual([]);
  } finally {
    await p.close();
  }
});

test('2v2: me + friend vs 2 bots', { tag: ['@online', '@smoke'] }, async () => {
  // a full match played in real time on software rendering: 3 minutes plus overtime (no draws: it goes on
  // until a main tower falls) took 7-8 minutes on CI with the old 1-minute overtime, so allow 15
  test.setTimeout(900_000);
  const cb = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb = await webkit.launch({ args: [] });
  const ps = [
    await player(cb, { viewport: { width: 1280, height: 720 } }, 'Ana', DECKS[0]),
    await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECKS[1]),
  ];
  try {
    const code = await host2v2(ps[0].page);
    await join(ps[1].page, code);
    await expect(ps[1].page.locator('.cc-online')).toContainText('Waiting for the host to start');
    await expect(ps[0].page.locator('.cc-lobby .team.blue .seat.on')).toHaveCount(2, { timeout: 15_000 });
    await start2v2(ps[0].page);
    await Promise.all(ps.map((p) => inBattle(p.page)));
    expect(await ps[0].page.evaluate(() => window.__chaos!.online!().start!.bots)).toEqual([false, true, false, true]);
    // the teammate's cards show their name plate in the teammate colour
    await ps[1].page.evaluate(() => window.__chaos!.autopilot!('strong'));
    await expect(ps[0].page.locator('.cc-deploy.mate .who').first()).toContainText('Ben', { timeout: 60_000 });
    await finish(ps.map((p) => p.page));
    expect(ps.flatMap((p) => p.errors)).toEqual([]);
  } finally {
    for (const p of ps) await p.close().catch(() => undefined);
    await cb.close(); await wb.close();
  }
});
