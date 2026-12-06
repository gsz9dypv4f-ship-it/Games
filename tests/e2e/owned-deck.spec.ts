import { expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('first Sunny Park bot battle loads the saved owned Mythic instead of the starter deck', async ({ page }) => {
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos?.profile?.(), null, { timeout: 120_000 });
  await page.evaluate(() => {
    const p = window.__chaos!.profile();
    p.tutorial = 'battle';
    p.trophies = 0;
    p.cards.stormWyrm = { level: 1, count: 0 };
    p.deck[0] = 'stormWyrm';
    window.__chaos!.refresh();
  });
  await page.reload();
  await page.waitForFunction(() => window.__chaos?.profile?.().deck.includes('stormWyrm'), null, { timeout: 120_000 });
  await page.getByRole('tab', { name: 'Battle tab' }).click();
  await page.getByRole('button', { name: 'Battle vs Bot' }).click();
  await page.waitForFunction(() => window.__chaos!.screen() === 'match', null, { timeout: 120_000 });
  const battle = await page.evaluate(() => ({
    trophies: window.__chaos!.profile().trophies,
    tutorial: window.__chaos!.profile().tutorial,
    player: window.__chaos!.match()!.sim.players[0].deck,
    opponent: window.__chaos!.match()!.sim.players[1].deck,
    saved: window.__chaos!.profile().deck,
  }));
  expect(battle).toMatchObject({ trophies: 0, tutorial: 'battle', player: battle.saved });
  expect(battle.player).toContain('stormWyrm');
  expect(battle.opponent).not.toContain('stormWyrm');
  // Use real input commands and legal hand cycling; top up elixir only to keep the test short.
  expect(await page.evaluate(() => {
    const sim = window.__chaos!.match()!.sim;
    const play = (card: typeof sim.players[0]['hand'][number]) => {
      sim.setEnergy(0, 10);
      sim.queue({ tick: sim.tick, team: 0, type: 'play', card, x: card === 'stormWyrm' ? 20 : 10, y: 14 });
      sim.step();
      return sim.events.some((e) => e.type === 'played' && e.seat === 0 && e.card === card);
    };
    for (let i = 0; i < 4 && !sim.players[0].hand.includes('stormWyrm'); i++) {
      const c = sim.players[0].hand.find((id) => sim.canPlay(0, id, 10, 14).ok);
      if (!c || !play(c)) return false;
    }
    return play('stormWyrm') && sim.entities.some((e) => e.owner === 0 && e.card === 'stormWyrm');
  })).toBe(true);
});
