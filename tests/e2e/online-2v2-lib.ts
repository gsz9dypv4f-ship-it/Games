// The 2v2 browser contracts use real Chromium and WebKit clients and the local
// relay. Leave decks, play speed, input timing, network damage and seed untouched.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { waitForGame } from './readiness';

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
export async function player(browser: Browser, opts: Parameters<Browser['newContext']>[0], name: string, deck: string[], quality: 'low' | 'medium' = 'low'): Promise<P> {
  const ctx = await browser.newContext(opts);
  try {
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('dialog', (d) => d.accept());
    await page.addInitScript(([n, d, q]) => {
      if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 1800, name: n, deck: d, quality: q }));
    }, [name, deck, quality] as const);
    return { page, errors, close: () => ctx.close() };
  } catch (err) {
    await ctx.close().catch(() => undefined);
    throw err;
  }
}

async function boot(page: Page, extra = '') {
  await page.goto(`${URL}?${FAST}${extra}`, { waitUntil: 'domcontentloaded' });
  await waitForGame(page);
}

/** The host opens from Friends after its UI is actually actionable. */
export async function host2v2(page: Page, extra = '') {
  return test.step('Host: boot and receive 2v2 room code', async () => {
    await boot(page, extra);
    await page.getByRole('tab', { name: 'Social tab' }).click({ timeout: 30_000 });
    const open = page.getByRole('button', { name: '2v2 Team Battle' });
    await expect(open).toBeVisible();
    await open.click({ timeout: 30_000 });
    const code = page.locator('.cc-online .cc-roomcode');
    await expect(code).toHaveAttribute('data-room', /^[A-HJKMNP-Z2-9]{6}$/, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: '2v2 Team Battle' })).toBeVisible();
    return (await code.getAttribute('data-room'))!;
  });
}

/** Invite boot only; callers join sequentially so seat order is unchanged. */
export async function join(page: Page, code: string, extra = '') {
  await boot(page, `${extra}&room=${code}`);
  const button = page.getByRole('button', { name: 'Join room' });
  await expect(button).toBeEnabled();
  // A final join can trigger all clients' WebGL startup before Playwright's click after-checks.
  // Dispatch only after the published UI transport is ready and verify the relay response.
  await button.dispatchEvent('click');
  await page.waitForFunction(() => {
    const online = window.__chaos?.online?.();
    return online?.screen === 'error' || (
      online?.conn?.state === 'open' && ['lobby', 'versus', 'battle'].includes(online.screen)
    );
  }, null, { timeout: 40_000, polling: 250 });
  expect(await page.evaluate(() => window.__chaos!.online!().screen), 'Invite rejected by relay').not.toBe('error');
}

export async function start2v2(host: Page) {
  const button = host.getByRole('button', { name: 'Start 2v2' });
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await button.dispatchEvent('click');
}

/** The relay, Match, and first real lockstep step must all be present; a screen label is not enough. */
export const inBattle = (p: Page) => p.waitForFunction(() => {
  const online = window.__chaos?.online?.();
  return online?.screen === 'battle' && online.conn?.state === 'open' && !!online.start &&
    !!online.match && !!online.lock && online.lock.sim.tick > 0;
}, null, { timeout: 300_000, polling: 250 });
export const seatOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().start!.you);
const hashOf = (p: Page) => p.evaluate(() => window.__chaos!.online!().lock!.sim.hash());

export const tickPast = (page: Page, tick: number, timeout: number) => page.waitForFunction((target) =>
  (window.__chaos?.online?.().lock?.sim.tick ?? -1) > target, tick, { timeout, polling: 300 });

/** Observe the transient enemy toast before the action; a later empty DOM is not proof. */
export async function watchTeamPing(page: Page) {
  await page.evaluate(() => {
    const target = document.documentElement;
    let seen = !!target.querySelector('.cc-teamping');
    const observer = new MutationObserver((records) => {
      seen ||= !!target.querySelector('.cc-teamping') || records.some((record) =>
        [...record.addedNodes].some((node) => node instanceof Element &&
          (node.matches('.cc-teamping') || !!node.querySelector('.cc-teamping'))));
    });
    observer.observe(target, { childList: true, subtree: true });
    Object.assign(window, { __testSawTeamPing: () => seen });
  });
  return () => page.evaluate(() => (window as unknown as { __testSawTeamPing: () => boolean }).__testSawTeamPing());
}

export const mark = (s: string) => console.log(`[2v2 ${new Date().toISOString()}] ${s}`);
// Bounded diagnostic sampling: a wedged renderer must not hold the other browsers
// or hide the exact local/relay frontiers that were last readable.
async function peerProgress(page: Page) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      page.evaluate(() => {
        const app = window.__chaos;
        const o = app?.online?.();
        return {
          screen: o?.screen ?? app?.screen() ?? 'boot',
          connection: o?.conn?.state ?? null,
          seat: o?.start?.you ?? null,
          local: o?.lock?.sim.tick ?? null,
          authoritative: o?.lock?.confirmed ?? null,
          outstanding: o?.lock?.inFlight() ?? [],
          backend: app?.backend() ?? null,
          quality: app?.quality() ?? null,
          frames: app?.frames ?? 0,
          viewport: [window.innerWidth, window.innerHeight],
          error: app?.error ?? null,
        };
      }).catch((err: Error) => ({ unavailable: err.message.split('\n')[0] })),
      new Promise<{ unavailable: string }>((resolve) => {
        timer = setTimeout(() => resolve({ unavailable: 'renderer did not answer within 2 seconds' }), 2_000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

export function watchPeers(ps: Page[], label: string) {
  let inProgress = false;
  const sample = async (phase: string) => {
    if (inProgress) return;
    inProgress = true;
    try {
      mark(`${label} ${phase}: ${JSON.stringify(await Promise.all(ps.map(peerProgress)))}`);
    } finally { inProgress = false; }
  };
  const timer = setInterval(() => { void sample('watchdog'); }, 20_000);
  return { sample, stop: () => clearInterval(timer) };
}

export async function finish(ps: Page[]) {
  await Promise.all(ps.map((p) => p.evaluate(() => window.__chaos!.autopilot!('strong'))));
  await test.step('All clients reach the same server-confirmed result', async () => {
    try {
      await Promise.all(ps.map((p) => p.waitForFunction(() =>
        window.__chaos?.online?.().screen === 'results', null, { timeout: 800_000, polling: 1000 })));
      await Promise.all(ps.map((p) => expect(p.locator('.cc-online .verify')).toContainText('Result confirmed by the server', { timeout: 40_000 })));
    } catch (err) {
      mark(`last states: ${JSON.stringify(await Promise.all(ps.map(peerProgress)))}`);
      throw err;
    }
    const hashes = await Promise.all(ps.map(hashOf));
    expect(new Set(hashes).size).toBe(1);
    const titles = await Promise.all(ps.map((p) => p.locator('.cc-online h2').innerText()));
    const seats = await Promise.all(ps.map(seatOf));
    const flip: Record<string, string> = { 'You won!': 'You lost', 'You lost': 'You won!', Draw: 'Draw' };
    for (let i = 1; i < ps.length; i++) expect(titles[i]).toBe(seats[i] % 2 === seats[0] % 2 ? titles[0] : flip[titles[0]]);
    await Promise.all(ps.map((p) => expect(p.locator('.cc-2v2res')).toBeVisible()));
  });
}
