// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, devices } from '@playwright/test';
import { DECKS, finish, host2v2, inBattle, join, mark, player, start2v2, tickPast } from './online-2v2-lib';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

test('2v2 on a bad network: 3 players + 1 bot; a player drops and a bot takes their seat', { tag: ['@online', '@ci-exclusive', '@bad-network'] }, async () => {
  test.setTimeout(900_000); // a full match in real time (no draws: overtime until a main tower falls)
  const wb = await webkit.launch({ args: [] });
  // this test is about a bad network and a bot taking over a seat: the code-built models keep the
  // three software-rendered WebKit pages light (drawing every card picture from the scanned models
  // three times over is what made it slow on CI)
  const bad = '&netsim=140,100,0.2&models=classic';
  const ps = [
    await player(wb, { ...devices['iPhone 14'] }, 'Ana', DECKS[0]),
    await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECKS[1]),
    await player(wb, { ...devices['iPhone 14'] }, 'Cat', DECKS[2]),
  ];
  try {
    mark('drop: 3 isolated contexts prepared');
    const code = await host2v2(ps[0].page, bad);
    for (const p of ps.slice(1)) await join(p.page, code, bad);
    mark('drop: joined');
    await expect(ps[0].page.locator('.cc-lobby .seat.on')).toHaveCount(3, { timeout: 15_000 });
    await start2v2(ps[0].page);
    await Promise.all(ps.map((p) => inBattle(p.page)));
    mark('drop: in battle');
    expect(await ps[0].page.evaluate(() => window.__chaos!.online!().start!.bots)).toEqual([false, false, false, true]);
    await Promise.all(ps.map((p) => p.page.evaluate(() => window.__chaos!.autopilot!('strong'))));
    await test.step('Host advances beyond tick 300 on the impaired link', () => tickPast(ps[0].page, 300, 120_000));
    // Cat (seat 1) closes the game: a bot carries on for her
    mark('drop: Cat leaves');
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

