// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, chromium, devices } from '@playwright/test';
import { DECKS, host2v2, inBattle, join, mark, player, seatOf, tickPast, watchPeers, watchTeamPing } from './online-2v2-lib';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

// (four 3D browsers on one CI machine run at a few ticks a second, so this checks the first 10
// seconds of play in lockstep; whole 4-player matches with every replay verified by the server
// are covered by apps/chaos-relay/test/twovtwo.test.ts)
test('2v2: four players (Chromium + WebKit) in lockstep, teammate pings', { tag: ['@online', '@ci-exclusive', '@four-player'] }, async () => {
  test.setTimeout(1_200_000); // bounds startup and lockstep on four software-rendered clients
  const cb = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb = await webkit.launch({ args: [] });
  const ps = [
    await player(cb, { viewport: { width: 1280, height: 720 } }, 'Ana', DECKS[0]),
    await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECKS[1]),
    await player(wb, { ...devices['iPhone 14'] }, 'Cat', DECKS[2]),
    await player(cb, { viewport: { width: 1280, height: 720 } }, 'Dan', DECKS[3]),
  ];
  const watchdog = watchPeers(ps.map((p) => p.page), 'four-client');
  try {
    // This test covers mixed-engine lockstep and the actual HUD ping, not scan art.
    // Keep production's lightweight renderer option, as in the impaired-network fixture.
    const presentation = '&models=classic';
    const code = await host2v2(ps[0].page, presentation);
    mark('four real clients: host room ready');
    for (const [i, p] of ps.slice(1).entries()) {
      await join(p.page, code, presentation);
      mark(`four real clients: guest ${i + 1} joined`);
    }
    // The lobby fills up; the fourth player starts it.
    await test.step('Every client receives a real playable frame', async () => {
      await Promise.all(ps.map(async (p, i) => {
        await inBattle(p.page);
        mark(`four real clients: client ${i + 1} stepped lockstep`);
      }));
    });
    const seats = await Promise.all(ps.map((p) => seatOf(p.page)));
    expect([...seats].sort()).toEqual([0, 1, 2, 3]);
    // a team ping reaches the teammate only
    const host = ps[0].page, mateI = seats.indexOf(2), foeI = seats.indexOf(1);
    const sawEnemyPing = await watchTeamPing(ps[foeI].page);
    await test.step('Teammate receives a real ping', async () => {
      await host.getByRole('button', { name: 'Emotes' }).click();
      await host.getByRole('button', { name: 'Team ping: Push!' }).click();
      await expect(ps[mateI].page.locator('.cc-teamping')).toContainText('Push!', { timeout: 15_000 });
      await expect(ps[foeI].page.locator('.cc-teamping')).toHaveCount(0);
    });
    // everyone plays; all four phones must agree at the state checks (every 100 ticks)
    await Promise.all(ps.map((p) => p.page.evaluate(() => window.__chaos!.autopilot!('strong'))));
    await test.step('All four peers pass tick 210', () => Promise.all(ps.map((p) => tickPast(p.page, 210, 600_000))));
    expect(await sawEnemyPing()).toBe(false);
    const checks = await Promise.all(ps.map((p) => p.page.evaluate(() => window.__chaos!.online!().lock!.checkpoints.filter((c) => c.tick <= 200).map((c) => `${c.tick}:${c.hash}`).join(' '))));
    expect(checks[0]).toContain('200:');
    for (const c of checks) expect(c).toBe(checks[0]);
    for (const p of ps) expect(await p.page.evaluate(() => window.__chaos!.online!().screen)).toBe('battle');
    expect(ps.flatMap((p) => p.errors)).toEqual([]);
    await watchdog.sample('checkpoints verified');
  } catch (err) {
    await watchdog.sample('last authoritative/local state');
    throw err;
  } finally {
    watchdog.stop();
    for (const p of ps) await p.close().catch(() => undefined);
    await cb.close(); await wb.close();
  }
});

