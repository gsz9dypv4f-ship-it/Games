// 2v2 online against the local relay (helpers: online-2v2-lib.ts).
import { expect, test, webkit, chromium, devices } from '@playwright/test';
import { DECKS, host2v2, inBattle, join, player, seatOf } from './online-2v2-lib';

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

// (four 3D browsers on one CI machine run at a few ticks a second, so this checks the first 10
// seconds of play in lockstep; whole 4-player matches with every replay verified by the server
// are covered by apps/chaos-relay/test/twovtwo.test.ts)
test('2v2: four players (Chromium + WebKit) in lockstep, teammate pings', { tag: ['@online'] }, async () => {
  test.setTimeout(1_200_000); // full matches in real time (no draws: overtime until a main tower falls)
  const cb = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb = await webkit.launch({ args: [] });
  const ps = [
    await player(cb, { viewport: { width: 1280, height: 720 } }, 'Ana', DECKS[0]),
    await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECKS[1]),
    await player(wb, { ...devices['iPhone 14'] }, 'Cat', DECKS[2]),
    await player(cb, { viewport: { width: 1280, height: 720 } }, 'Dan', DECKS[3]),
  ];
  try {
    const code = await host2v2(ps[0].page);
    for (const p of ps.slice(1)) await join(p.page, code);
    // the lobby fills up; the fourth player starts it
    for (const p of ps) await inBattle(p.page);
    const seats = await Promise.all(ps.map((p) => seatOf(p.page)));
    expect([...seats].sort()).toEqual([0, 1, 2, 3]);
    // a team ping reaches the teammate only
    const host = ps[0].page, mateI = seats.indexOf(2), foeI = seats.indexOf(1);
    await host.getByRole('button', { name: 'Emotes' }).click();
    await host.getByRole('button', { name: 'Team ping: Push!' }).click();
    await expect(ps[mateI].page.locator('.cc-teamping')).toContainText('Push!', { timeout: 15_000 });
    await ps[foeI].page.waitForTimeout(500);
    await expect(ps[foeI].page.locator('.cc-teamping')).toHaveCount(0);
    // everyone plays; all four phones must agree at the state checks (every 100 ticks)
    for (const p of ps) await p.page.evaluate(() => window.__chaos!.autopilot!('strong'));
    for (const p of ps) await p.page.waitForFunction(() => window.__chaos!.online!().lock!.sim.tick > 210, null, { timeout: 600_000 });
    const checks = await Promise.all(ps.map((p) => p.page.evaluate(() => window.__chaos!.online!().lock!.checkpoints.filter((c) => c.tick <= 200).map((c) => `${c.tick}:${c.hash}`).join(' '))));
    expect(checks[0]).toContain('200:');
    for (const c of checks) expect(c).toBe(checks[0]);
    for (const p of ps) expect(await p.page.evaluate(() => window.__chaos!.online!().screen)).toBe('battle');
    expect(ps.flatMap((p) => p.errors)).toEqual([]);
  } finally {
    for (const p of ps) await p.close().catch(() => undefined);
    await cb.close(); await wb.close();
  }
});

