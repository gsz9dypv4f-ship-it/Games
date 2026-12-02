// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, chromium, devices } from '@playwright/test';
import { DECKS, finish, host2v2, inBattle, join, player, seatOf } from './online-2v2-lib';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

test('2v2 on a bad network: 3 players + 1 bot; a player drops and a bot takes their seat', { tag: ['@online'] }, async () => {
  test.setTimeout(600_000);
  const wb = await webkit.launch({ args: [] });
  const bad = '&netsim=140,100,0.2';
  const ps = [
    await player(wb, { ...devices['iPhone 14'] }, 'Ana', DECKS[0], bad),
    await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECKS[1], bad),
    await player(wb, { ...devices['iPhone 14'] }, 'Cat', DECKS[2], bad),
  ];
  try {
    const code = await host2v2(ps[0].page);
    for (const p of ps.slice(1)) await join(p.page, code, bad);
    await expect(ps[0].page.locator('.cc-lobby .seat.on')).toHaveCount(3, { timeout: 15_000 });
    await ps[0].page.getByRole('button', { name: 'Start 2v2' }).click();
    for (const p of ps) await inBattle(p.page);
    expect(await ps[0].page.evaluate(() => window.__chaos!.online!().start!.bots)).toEqual([false, false, false, true]);
    for (const p of ps) await p.page.evaluate(() => window.__chaos!.autopilot!('strong'));
    await ps[0].page.waitForFunction(() => window.__chaos!.online!().lock!.sim.tick > 300, null, { timeout: 120_000 });
    // Cat (seat 1) closes the game: a bot carries on for her
    await ps[2].close();
    // (a toast says so; the seat's name plate changes to "(bot)")
    await ps[0].page.waitForFunction(() => /\(bot\)$/.test(window.__chaos!.online!().start!.names[1]), null, { timeout: 30_000 });
    await finish([ps[0].page, ps[1].page]);
    expect([...ps[0].errors, ...ps[1].errors]).toEqual([]);
  } finally {
    for (const p of ps) await p.close().catch(() => undefined);
    await wb.close();
  }
});

