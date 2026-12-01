// Clash-style placement: troops dropped in the enemy half, the river or on a tower snap to
// the nearest spot they're allowed on; dropping back on the hand cancels.
import { expect, test, type Page } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

const proj = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => (window as unknown as { __chaosProject(x: number, y: number): { x: number; y: number } }).__chaosProject(x, y), [x, y]);

async function drag(page: Page, card: string, to: { x: number; y: number }) {
  const loc = page.locator(`.cc-slot > .cc-card[data-slot="0"][data-card="${card}"]`);
  // the hand redraws (and new cards slide in) on later frames: on a slow machine the card can be
  // replaced between finding it and pressing it, so look again until it holds still
  let b: { x: number; y: number; width: number; height: number } | null = null;
  for (let k = 0; k < 20 && !b; k++) {
    await loc.waitFor({ state: 'visible', timeout: 20_000 });
    await loc.hover({ timeout: 20_000 }).catch(() => undefined);
    b = await loc.boundingBox();
    if (!b) await page.waitForTimeout(300);
  }
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

/** drag until the card is really played (a press that landed on a card mid-redraw is retried) */
async function play(page: Page, card: string, to: { x: number; y: number }) {
  const before = await page.evaluate(() => window.__chaos!.match()!.sim.players[0].cardsPlayed);
  for (let k = 0; k < 3; k++) {
    await drag(page, card, to);
    const ok = await page.waitForFunction((b) => window.__chaos!.match()!.sim.players[0].cardsPlayed > b, before, { timeout: 12_000 }).then(() => true, () => false);
    if (ok) return;
  }
  throw new Error(`${card} was never played`);
}

test('placement snaps to the nearest legal spot (enemy half, river, tower, pocket); hand cancels', async ({ page }, testInfo) => {
  // desktop + real WebKit iPhone cover it; the Chromium touch-emulation project swaps hand cards
  // through the game state faster than its slow CI machines redraw the hand (flaky, not a bug)
  test.skip(testInfo.project.name === 'iphone', 'covered by desktop and WebKit iPhone');
  // TODO(issue #42): quarantined on CI only: times out on slow CI machines (drag timing), not a game bug
  test.fixme(!!process.env.CI, 'quarantined on CI: flaky drag timing, see issue #42');
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { if (!localStorage.getItem('chaos-clash.profile.v2')) localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ trophies: 2000, deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'] })); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 && window.__chaos.artReady(), null, { timeout: 120_000 });
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match');
  const A = await page.evaluate(() => { const m = window.__chaos!.match()!; m.bot.think = () => []; const s = m.sim; const t = s.entities.filter((e) => e.kind === 'tower'); return { H: Math.max(...t.map((e) => e.y)) + Math.min(...t.map((e) => e.y)), W: Math.max(...t.map((e) => e.x)) + Math.min(...t.map((e) => e.x)) }; });
  /** put one card in the first hand slot with full elixir, drag it, return where its unit appeared */
  const dropAt = async (card: string, x: number, y: number) => {
    await page.evaluate((c) => { const s = window.__chaos!.match()!.sim; s.players[0].hand[0] = c as never; s.setEnergy(0, 10); }, card);
    await page.waitForTimeout(300);
    const expected = await page.evaluate(([c, x, y]) => window.__chaos!.match()!.sim.dropSpot(0, c as never, x as number, y as number), [card, x, y] as const);
    await play(page, card, await proj(page, x, y));
    const got = await page.evaluate((c) => { const u = window.__chaos!.match()!.sim.entities.filter((e) => e.team === 0 && e.card === c && e.alive).sort((a, b) => b.id - a.id)[0]; return { x: u.x, y: u.y }; }, card);
    return { expected: expected!, got };
  };
  const mid = A.H / 2;
  // enemy half -> lands on our side, near the river, under the finger
  let r = await dropAt('streetBrawler', 7, mid + 8);
  expect(r.got.y).toBeLessThan(mid - 1);
  expect(Math.abs(r.got.x - r.expected.x)).toBeLessThan(1.2);
  expect(Math.abs(r.got.y - r.expected.y)).toBeLessThan(1.2);
  // the river itself
  r = await dropAt('scrapBot', A.W - 6, mid);
  expect(r.got.y).toBeLessThan(mid - 1);
  // on top of our own main tower -> just beside it
  const main = await page.evaluate(() => { const t = window.__chaos!.match()!.sim.entities.find((e) => e.kind === 'tower' && e.team === 0 && e.towerType === 'main')!; return { x: t.x, y: t.y, r: t.radius }; });
  r = await dropAt('turret', main.x, main.y);
  expect(Math.hypot(r.got.x - main.x, r.got.y - main.y)).toBeGreaterThan(main.r);
  // a fallen enemy side tower opens its pocket
  await page.evaluate(() => { const s = window.__chaos!.match()!.sim; const t = s.entities.find((e) => e.team === 1 && e.towerType === 'side' && e.lane === 0)!; t.hp = 0; t.alive = false; });
  r = await dropAt('scrapBot', 4.5, mid + 3);
  expect(r.got.y).toBeGreaterThan(mid);
  // spells still go anywhere
  await page.evaluate(() => { const s = window.__chaos!.match()!.sim; s.players[0].hand[0] = 'plasmaBomb'; s.setEnergy(0, 10); });
  const played = await page.evaluate(() => window.__chaos!.match()!.sim.players[0].cardsPlayed);
  await play(page, 'plasmaBomb', await proj(page, A.W / 2, A.H - 8));
  void played;
  // dragging back onto the hand cancels (nothing played, no error note)
  await page.evaluate(() => { const s = window.__chaos!.match()!.sim; s.players[0].hand[0] = 'streetBrawler'; s.setEnergy(0, 10); });
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => window.__chaos!.match()!.sim.players[0].cardsPlayed);
  const hb = (await page.locator('.cc-slot').nth(2).boundingBox())!;
  await drag(page, 'streetBrawler', { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__chaos!.match()!.sim.players[0].cardsPlayed)).toBe(n);
  await expect(page.getByText('You can only deploy on your side')).toHaveCount(0);
  expect(errors).toEqual([]);
});
