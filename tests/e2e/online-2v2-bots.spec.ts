// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, chromium, devices } from '@playwright/test';
import { DECKS, finish, host2v2, inBattle, join, player, seatOf } from './online-2v2-lib';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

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
    // starting builds the battle on three software-rendered pages at once; Playwright's click (which has no
    // time limit here) can then hang in its after-checks, so wait for the button and dispatch the tap
    const start = ps[0].page.getByRole('button', { name: 'Start 2v2' });
    await expect(start).toBeEnabled({ timeout: 60_000 });
    await start.dispatchEvent('click');
    for (const p of ps) await inBattle(p.page);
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
