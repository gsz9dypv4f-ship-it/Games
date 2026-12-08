// Online 1v1 against the relay on the local Cloudflare runtime (wrangler dev,
// started by playwright.config.ts). Two separate browsers: Chromium on a
// desktop screen and real WebKit on an iPhone screen.
import { expect, test, webkit, chromium, devices, type Browser, type Page } from '@playwright/test';
import { CARDS, type CardId } from '@games/chaos-core';
import { waitForGame } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const RELAY = process.env.RELAY_URL ?? 'ws://127.0.0.1:8787';
// test-only knobs (honoured only against a local relay): faster clock, longer input delay
// (headless Chromium draws with a software GPU at a few frames a second)
const FAST = `relay=${encodeURIComponent(RELAY)}&simspeed=8&inputdelay=30`;
const preload = (page: Page) => page.context().browser()?.browserType().name() === 'webkit' ? '&preload' : '';
const DECK_A = ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'];
const COST_A = Object.fromEntries(DECK_A.map((id) => [id, CARDS[id as CardId].cost]));
const DECK_B = ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'scrapBot', 'alienSwarm', 'plasmaBomb', 'raptorRider'];

// runs once, from the desktop project: each test opens its own Chromium + WebKit browsers
test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'desktop project only'); });

const t0 = Date.now();
const mark = (s: string) => console.log(`[online ${Math.round((Date.now() - t0) / 1000)}s] ${s}`);

async function player(browser: Browser, opts: Parameters<Browser['newContext']>[0], name: string, deck: string[], extra = '') {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(([n, d]) => {
    if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 2500, name: n, deck: d, quality: 'low' }));
  }, [name, deck] as const);
  await page.goto(`${URL}?${FAST}${extra}${preload(page)}`);
  await waitForGame(page);
  return { page, errors, close: () => ctx.close() };
}

const state = (p: Page) => p.evaluate(() => {
  const o = window.__chaos!.online!();
  return { screen: o.screen, match: o.lock?.match ?? 0, tick: o.lock?.sim.tick ?? 0, hash: o.lock?.sim.hash() ?? '', you: o.start?.you ?? -1, seed: o.start?.options.seed ?? 0 };
});

/** A makes a room from the Friends tab; B opens the invite link and joins */
async function meet(a: Page, b: Page, extraB = '') {
  await a.getByRole('tab', { name: 'Social tab' }).click();
  await a.getByRole('button', { name: 'Invite a friend' }).click();
  await expect(a.getByRole('checkbox', { name: 'Equal levels' })).toBeChecked();
  await a.getByRole('button', { name: 'Create room' }).click();
  const codeBox = a.locator('.cc-online .cc-roomcode');
  await expect(codeBox).toHaveAttribute('data-room', /^[A-HJKMNP-Z2-9]{6}$/, { timeout: 15_000 });
  await expect(a.locator('.cc-online')).toContainText('Waiting for a friend');
  await expect(a.getByRole('button', { name: 'Share invite' })).toBeEnabled();
  const code = (await codeBox.getAttribute('data-room'))!;
  // the friend opens the invite link: the code is already filled in
  // The real first load completes the scans. Settle the last arena requests
  // before intentionally replacing WebKit's document with the actual invite.
  if (preload(b)) await b.waitForLoadState('networkidle');
  await b.goto(`${URL}?${FAST}${extraB}${preload(b)}&room=${code}`);
  await waitForGame(b);
  await expect(b.getByLabel('Room code', { exact: true })).toHaveValue(`${code.slice(0, 3)}-${code.slice(3)}`);
  await b.getByRole('button', { name: 'Join room' }).click();
  // both see "Ana vs Ben" and a countdown, then the battle
  await expect(b.locator('.cc-vs')).toContainText('Ana', { timeout: 15_000 });
  for (const p of [a, b]) await p.waitForFunction(() => window.__chaos!.online!().screen === 'battle', null, { timeout: 30_000 });
  return code;
}

async function finish(a: Page, b: Page) {
  for (const p of [a, b]) await p.evaluate(() => window.__chaos!.autopilot!('strong'));
  for (const p of [a, b]) await p.waitForFunction(() => window.__chaos!.online!().screen === 'results', null, { timeout: 600_000 }); // (no draws: overtime runs until a main tower falls)
  // both screens: the right result, confirmed by the server
  for (const p of [a, b]) await expect(p.locator('.cc-online .verify')).toContainText('Result confirmed by the server', { timeout: 30_000 });
  const [sa, sb] = [await state(a), await state(b)];
  expect(sa.hash).toBe(sb.hash); // the two phones ended in exactly the same state
  const ta = await a.locator('.cc-online h2').innerText(), tb = await b.locator('.cc-online h2').innerText();
  const pairs: Record<string, string> = { 'You won!': 'You lost', 'You lost': 'You won!', Draw: 'Draw' };
  expect(pairs[ta]).toBe(tb);
  if (ta !== 'Draw') {
    await expect(a.locator('.cc-online .sub')).toContainText(ta === 'You won!' ? 'You won vs Ben' : 'You lost vs Ben');
    await expect(b.locator('.cc-online .sub')).toContainText(tb === 'You won!' ? 'You won vs Ana' : 'You lost vs Ana');
  }
  return { sa, sb };
}

test('online 1v1: WebKit iPhone + Chromium desktop play a full match with cards, a chaos pick, a Mythic ability and an emote', { tag: ['@online', '@smoke'] }, async () => {
  test.setTimeout(840_000);
  const cb = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb = await webkit.launch({ args: [] });
  const A = await player(cb, { viewport: { width: 1280, height: 720 } }, 'Ana', DECK_A);
  const B = await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECK_B);
  const a = A.page, b = B.page;
  await meet(a, b);
  const [s0, s1] = [await state(a), await state(b)];
  expect(s0.you).toBe(0);
  expect(s1.you).toBe(1);
  expect(s0.seed).toBe(s1.seed);
  // the second player sees their own towers at the bottom, in blue: the camera looks from their end
  await expect(b.locator('.cc-opp .nm')).toHaveText('Ana');
  await expect(b.locator('.cc-opp .cl')).toContainText('Friend');
  await expect(b.locator('.cc-ping')).toBeVisible({ timeout: 10_000 });

  mark('met');
  // ---- Ana plays a card by tapping it, then tapping her side of the arena ----
  // Opening hands are shuffled. Pick a real card and wait for its actual cost,
  // rather than tapping an unaffordable fallback when the cheap units miss.
  const card = await a.evaluate((cost) => {
    const o = window.__chaos!.online!(), hand = o.lock!.sim.players[o.start!.you].hand;
    return hand.find((c) => ['rocketKid', 'ratPack', 'hacker'].includes(c))
      ?? [...hand].sort((x, y) => cost[x] - cost[y])[0];
  }, COST_A);
  await a.waitForFunction((cost) => {
    const o = window.__chaos!.online!();
    return o.lock!.sim.energyOf(o.start!.you) >= cost;
  }, COST_A[card], { timeout: 60_000 });
  const spot = await a.evaluate(() => window.__chaos!.screenOf!(10.5, 10));
  await a.locator(`.cc-hand .cc-slot > [data-card="${card}"]`).click();
  await a.mouse.click(spot.x, spot.y);
  // instant feedback: the card left the hand at once
  await expect.poll(() => a.evaluate((c) => window.__chaos!.online!().lock!.moves.some((m) => m.cmd.type === 'play' && m.cmd.card === c), card)).toBe(true);
  // ...and lands on both screens
  await expect.poll(() => b.evaluate((c) => window.__chaos!.online!().lock!.sim.log.some((m) => m.type === 'play' && m.team === 0 && m.card === c), card), { timeout: 30_000 }).toBe(true);

  mark('card played');
  // ---- Ben picks a Chaos upgrade from the offer panel ----
  await b.locator('.cc-offer:not([hidden]) .cc-opt').first().click({ timeout: 120_000 });
  await expect.poll(() => a.evaluate(() => window.__chaos!.online!().lock!.sim.log.some((m) => m.type === 'pickMod' && m.team === 1)), { timeout: 30_000 }).toBe(true);

  mark('chaos pick');
  // ---- Ana sends an emote; Ben sees it ----
  await a.getByRole('button', { name: 'Emotes' }).click();
  await a.getByRole('button', { name: 'Emote: Haha!' }).click();
  await b.waitForSelector('.cc-emote.them', { state: 'attached', timeout: 15_000 });

  mark('emote');
  // ---- Ana cycles her cards until the Octo Overlord comes up, plays it, and presses its ability ----
  await a.waitForFunction((cost) => {
    const o = window.__chaos!.online!();
    const l = o.lock!, me = o.start!.you, sim = l.sim;
    if (sim.entities.some((e) => e.alive && e.team === me && e.card === 'octoOverlord')) return true;
    if (l.inFlight().length) return false;
    const hand = sim.players[me].hand, energy = sim.energyOf(me);
    // Don't burn the ability's elixir while waiting for the Mythic to deploy.
    if (hand.includes('octoOverlord')) {
      if (energy >= cost.octoOverlord + 2) l.issue({ type: 'play', card: 'octoOverlord', x: 12.8, y: 10 });
    } else {
      const cheap = [...hand].sort((x, y) => cost[x] - cost[y])[0];
      // Cycle from the back of our arena, not onto a random forward lane that
      // can end the match before the ability is exercised.
      if (energy >= cost[cheap]) l.issue({ type: 'play', card: cheap, x: 4, y: 6 });
    }
    return false;
  }, COST_A, { timeout: 200_000, polling: 300 });
  mark('octo on field');
  const before = await a.evaluate(() => window.__chaos!.online!().lock!.sim.players[0].abilitiesUsed);
  const ability = a.getByRole('button', { name: /Ink Storm ability/ });
  await expect(ability).toBeEnabled({ timeout: 60_000 });
  // Native keyboard activation exercises the actual button without racing its pulse.
  await ability.press('Enter');
  await expect.poll(() => a.evaluate(() => window.__chaos!.online!().lock!.moves.some((m) =>
    m.cmd.type === 'ability' && m.cmd.card === 'octoOverlord'))).toBe(true);
  await expect.poll(() => b.evaluate(() => window.__chaos!.online!().lock!.sim.players[0].abilitiesUsed), { timeout: 30_000 }).toBeGreaterThan(before);

  mark('ability used');
  // ---- play it out: both phones agree on everything ----
  await finish(a, b);
  // ---- online 1v1 counts: once the server has confirmed it, both see their trophy change ----
  for (const p of [a, b]) await expect(p.locator('.cc-onl-results .note.tro')).toContainText('Trophies', { timeout: 30_000 });
  const res = await a.evaluate(() => window.__chaos!.online!().lock!.sim.result!.winner);
  // the shown number counts up (Battle Moments), so wait for where it lands
  const shown = () => Promise.all([a, b].map((p) => p.locator('.cc-onl-results .note.tro b').textContent())).then((t) => t.map(Number));
  if (res !== null) await expect.poll(shown, { timeout: 15_000 }).toEqual(res === 0 ? [30, -20] : [-20, 30]);
  expect([...A.errors, ...B.errors]).toEqual([]);
  await a.screenshot({ path: 'screenshots/online-results-desktop.png' });
  await b.screenshot({ path: 'screenshots/online-results-iphone.png' });
  await cb.close(); await wb.close();
});

test('online 1v1: a dropped connection comes back and catches up; Rematch starts a new match', { tag: ['@online'] }, async () => {
  test.setTimeout(840_000);
  const cb = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const wb = await webkit.launch({ args: [] });
  const A = await player(cb, { viewport: { width: 1280, height: 720 } }, 'Ana', DECK_A);
  const B = await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECK_B);
  const a = A.page, b = B.page;
  await meet(a, b);
  for (const p of [a, b]) await p.evaluate(() => window.__chaos!.autopilot!('average'));
  await a.waitForFunction(() => window.__chaos!.online!().lock!.sim.tick > 300, null, { timeout: 120_000 });
  // Ben walks into a dead zone
  await b.evaluate(() => { const c = window.__chaos!.online!().conn!; c.holdOffline = true; c.drop(); });
  await expect(a.locator('.cc-waitover')).toContainText('Ben is reconnecting', { timeout: 15_000 });
  await expect(b.locator('.cc-waitover')).toContainText('Reconnecting', { timeout: 15_000 });
  const paused = (await state(a)).tick;
  await a.waitForTimeout(2500);
  expect((await state(a)).tick - paused).toBeLessThan(40); // lockstep: nobody plays on alone
  // ...and comes back
  await b.evaluate(() => { window.__chaos!.online!().conn!.holdOffline = false; });
  await expect(a.locator('.cc-waitover')).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(async () => (await state(a)).tick, { timeout: 30_000 }).toBeGreaterThan(paused + 100);
  mark('reconnected and caught up');
  const first = await finish(a, b);
  mark('first match done');

  // ---- Rematch: both press it, a new match (new seed) starts in the same room ----
  await a.getByRole('button', { name: 'Rematch' }).click();
  await expect(b.locator('.cc-online')).toContainText('Ana wants a rematch!', { timeout: 15_000 });
  await b.getByRole('button', { name: 'Rematch' }).click({ force: true }); // it pulses (never "stable")
  for (const p of [a, b]) await p.waitForFunction(() => window.__chaos!.online!().screen === 'battle' && window.__chaos!.online!().lock!.match === 2, null, { timeout: 30_000 });
  mark('rematch started');
  const second = await state(a);
  expect(second.seed).not.toBe(first.sa.seed);
  await a.getByRole('button', { name: 'Match options' }).click();
  await a.getByRole('button', { name: 'Leave match' }).click();
  // the battle HUD asks first ("It counts as a loss"), like chaos.spec
  await a.getByRole('alertdialog', { name: 'Leave this match?' }).getByRole('button', { name: 'Leave', exact: true }).click();
  // Ana left mid-match: Ben wins
  await expect(b.locator('.cc-online h2')).toHaveText('You won!', { timeout: 30_000 });
  await expect(b.locator('.cc-online .sub')).toContainText('Ana left the match');
  expect([...A.errors, ...B.errors]).toEqual([]);
  await cb.close(); await wb.close();
});

test('online 1v1: still in sync on a bad network (delay, jitter, reordering)', { tag: ['@online'] }, async () => {
  test.setTimeout(840_000);
  // two WebKit iPhones (the slow software-rendered desktop browser would only make this test long)
  const wb = await webkit.launch({ args: [] });
  const bad = '&netsim=160,120,0.25';
  const A = await player(wb, { ...devices['iPhone 14'] }, 'Ana', DECK_A, bad);
  const B = await player(wb, { ...devices['iPhone 14'] }, 'Ben', DECK_B, bad);
  await meet(A.page, B.page, bad);
  await finish(A.page, B.page);
  for (const p of [A.page, B.page]) expect(await p.locator('.cc-online h2').innerText()).not.toBe('Match void');
  expect([...A.errors, ...B.errors]).toEqual([]);
  await wb.close();
});
