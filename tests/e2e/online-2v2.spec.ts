// 2v2 online against the local relay: real browsers (Chromium desktop + WebKit iPhones) in one
// 4-seat room. The host opens 2v2 from the Friends tab, friends join with the code, the host
// starts (bots fill empty seats), teammates ping each other, a player who drops is replaced by
// a bot, and every screen ends with the same result, confirmed by the server.
import { expect, test, webkit, chromium, devices, type Browser, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
const FAST = `relay=${encodeURIComponent(RELAY)}&simspeed=8&inputdelay=30`;
const DECKS = [
  ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'],
  ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'scrapBot', 'alienSwarm', 'plasmaBomb', 'raptorRider'],
  ['stormWyrm', 'scrapBot', 'laserDrone', 'streetBrawler', 'portal', 'plasmaBomb', 'freezePulse', 'turret'],
  ['ravenQueen', 'mechaShark', 'graffitiKid', 'skateGoblins', 'bubbleCannon', 'fireflyDrones', 'pogoBot', 'meteorStrike'],
];

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only (opens its own browsers)'); });

type P = { page: Page; errors: string[]; close: () => Promise<void> };
async function player(browser: Browser, opts: Parameters<Browser['newContext']>[0], name: string, deck: string[], extra = ''): Promise<P> {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.text().startsWith('VOID')) console.log(name, m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(([n, d]) => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 1800, name: n, deck: d, quality: 'low' }));
  }, [name, deck] as const);
  await page.goto(`${URL}?${FAST}${extra}`);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  return { page, errors, close: () => ctx.close() };
}

/** the host opens a 2v2 room from the Friends tab; returns its code */
async function host2v2(a: Page) {
  await a.getByRole('tab', { name: 'Friends tab' }).click();
  await a.waitForTimeout(800);
  await a.getByRole('button', { name: 'Open 2v2' }).click();
  const code = a.locator('.cc-online .cc-roomcode');
  await expect(code).toHaveAttribute('data-room', /^[A-HJKMNP-Z2-9]{6}$/, { timeout: 15_000 });
  await expect(a.locator('.cc-online')).toContainText('2v2 room');
  return (await code.getAttribute('data-room'))!;
}

/** a friend opens the invite link and joins */
async function join(p: Page, code: string, extra = '') {
  await p.goto(`${URL}?${FAST}${extra}&room=${code}`);
  await p.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  await p.getByRole('button', { name: 'Join room' }).click();
  // the lobby (or straight into the match when this was the fourth player)
  await p.waitForFunction(() => ['lobby', 'versus', 'battle'].includes(window.__chaos!.online!().screen), null, { timeout: 40_000 });
}

const inBattle = (p: Page) => p.waitForFunction(() => window.__chaos!.online!().screen === 'battle', null, { timeout: 40_000 });
const seatOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().start!.you);
const hashOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().lock!.sim.hash());

const t0 = Date.now();
const mark = (s: string) => console.log(`[2v2 ${Math.round((Date.now() - t0) / 1000)}s] ${s}`);
const progress = (p: Page) => p.evaluate(() => { const o = window.__chaos!.online!(); return `${o.screen} tick ${o.lock?.sim.tick ?? '-'} confirmed ${o.lock?.confirmed ?? '-'} conn ${o.conn?.state ?? '-'}`; }).catch(() => 'closed');

async function finish(ps: Page[]) {
  for (const p of ps) await p.evaluate(() => window.__chaos!.autopilot!('strong'));
  // (progress in the log while the match plays out)
  for (let i = 0; i < 80 && (await Promise.all(ps.map((p) => p.evaluate(() => window.__chaos!.online!().screen)))).some((s) => s !== 'results'); i++) {
    mark((await Promise.all(ps.map(progress))).join(' | '));
    await ps[0].waitForTimeout(5000);
  }
  for (const p of ps) await p.waitForFunction(() => window.__chaos!.online!().screen === 'results', null, { timeout: 60_000 });
  for (const p of ps) mark(`results: ${(await p.locator('.cc-online').innerText().catch(() => '?')).replace(/\s+/g, ' ')}`);
  for (const p of ps) await expect(p.locator('.cc-online .verify')).toContainText('Result confirmed by the server', { timeout: 40_000 });
  const hashes = await Promise.all(ps.map(hashOf));
  expect(new Set(hashes).size).toBe(1);
  // teammates see the same title, opponents the opposite
  const titles = await Promise.all(ps.map((p) => p.locator('.cc-online h2').innerText()));
  const seats = await Promise.all(ps.map(seatOf));
  const flip: Record<string, string> = { 'You won!': 'You lost', 'You lost': 'You won!', Draw: 'Draw' };
  for (let i = 1; i < ps.length; i++) expect(titles[i]).toBe(seats[i] % 2 === seats[0] % 2 ? titles[0] : flip[titles[0]]);
  for (const p of ps) await expect(p.locator('.cc-2v2res')).toBeVisible();
}

test('2v2: four players (Chromium + WebKit), teammate pings, one result confirmed by the server', { tag: ['@online'] }, async () => {
  test.setTimeout(600_000);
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
    await finish(ps.map((p) => p.page));
    expect(ps.flatMap((p) => p.errors)).toEqual([]);
  } finally {
    for (const p of ps) await p.close().catch(() => undefined);
    await cb.close(); await wb.close();
  }
});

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

test('2v2: me + friend vs 2 bots', { tag: ['@online', '@smoke'] }, async () => {
  test.setTimeout(480_000);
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
    await ps[0].page.getByRole('button', { name: 'Start 2v2' }).click();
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
