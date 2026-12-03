// Shared helpers for the 2v2 browser tests (online-2v2*.spec.ts). 2v2 online against the local relay: real browsers (Chromium desktop + WebKit iPhones) in one
// 4-seat room. The host opens 2v2 from the Friends tab, friends join with the code, the host
// starts (bots fill empty seats), teammates ping each other, a player who drops is replaced by
// a bot, and every screen ends with the same result, confirmed by the server.
import { expect, test, webkit, chromium, devices, type Browser, type Page } from '@playwright/test';

export const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
export const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
export const FAST = `relay=${encodeURIComponent(RELAY)}&simspeed=8&inputdelay=30`;
export const DECKS = [
  ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'],
  ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'scrapBot', 'alienSwarm', 'plasmaBomb', 'raptorRider'],
  ['stormWyrm', 'scrapBot', 'laserDrone', 'streetBrawler', 'portal', 'plasmaBomb', 'freezePulse', 'turret'],
  ['ravenQueen', 'mechaShark', 'graffitiKid', 'skateGoblins', 'bubbleCannon', 'fireflyDrones', 'pogoBot', 'meteorStrike'],
];


export type P = { page: Page; errors: string[]; close: () => Promise<void> };
export async function player(browser: Browser, opts: Parameters<Browser['newContext']>[0], name: string, deck: string[], extra = ''): Promise<P> {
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
export async function host2v2(a: Page) {
  await a.getByRole('tab', { name: 'Friends tab' }).click();
  await a.waitForTimeout(800);
  await a.getByRole('button', { name: 'Open 2v2' }).click();
  const code = a.locator('.cc-online .cc-roomcode');
  await expect(code).toHaveAttribute('data-room', /^[A-HJKMNP-Z2-9]{6}$/, { timeout: 15_000 });
  await expect(a.locator('.cc-online')).toContainText('2v2 room');
  return (await code.getAttribute('data-room'))!;
}

/** a friend opens the invite link and joins */
export async function join(p: Page, code: string, extra = '') {
  await p.goto(`${URL}?${FAST}${extra}&room=${code}`);
  await p.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 120_000 });
  await p.getByRole('button', { name: 'Join room' }).click();
  // the lobby (or straight into the match when this was the fourth player)
  await p.waitForFunction(() => ['lobby', 'versus', 'battle'].includes(window.__chaos!.online!().screen), null, { timeout: 40_000 });
}

// (four browsers starting at once on a CI machine draw every card picture first: give them time)
export const inBattle = (p: Page) => p.waitForFunction(() => window.__chaos!.online!().screen === 'battle', null, { timeout: 300_000 });
export const seatOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().start!.you);
export const hashOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().lock!.sim.hash());

export const t0 = Date.now();
export const mark = (s: string) => console.log(`[2v2 ${Math.round((Date.now() - t0) / 1000)}s] ${s}`);
export const progress = (p: Page) => p.evaluate(() => { const o = window.__chaos!.online!(); return `${o.screen} tick ${o.lock?.sim.tick ?? '-'} confirmed ${o.lock?.confirmed ?? '-'} conn ${o.conn?.state ?? '-'}`; }).catch(() => 'closed');

export async function finish(ps: Page[]) {
  for (const p of ps) await p.evaluate(() => window.__chaos!.autopilot!('strong'));
  // (progress in the log while the match plays out)
  for (let i = 0; i < 160 && (await Promise.all(ps.map((p) => p.evaluate(() => window.__chaos!.online!().screen)))).some((s) => s !== 'results'); i++) {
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

