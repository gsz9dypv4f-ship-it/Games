import { expect, test } from '@playwright/test';
import { DECKS, FAST, URL, inBattle } from './online-2v2-lib';
import { waitForGame } from './readiness';

test('Tournament round resumes its server match and one forfeit records one loss', { tag: ['@online', '@smoke'] }, async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'manages two device-sized contexts');
  test.setTimeout(150_000);
  for (const [size, viewport] of [['iphone', {width:390,height:845}], ['chromebook', {width:1366,height:768}]] as const) {
    const context = await browser.newContext({viewport, deviceScaleFactor:1, hasTouch:size === 'iphone'});
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(({deck,name}) => {
      if (!localStorage.getItem('chaos-clash.profile.v2')) {
        localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({trophies:1800,name,deck,quality:'medium'}));
      }
    }, {deck:DECKS[0],name:size === 'iphone' ? 'Ana' : 'Ben'});
    const readRun = async () => {
      await page.getByRole('tab', {name:'Events'}).click();
      await page.getByRole('button', {name:/Tournaments/}).click();
      return page.getByRole('dialog', {name:'Tournaments'});
    };
    try {
      await page.goto(`${URL}?${FAST}`, { waitUntil:'domcontentloaded' });
      await waitForGame(page);
      expect(await page.evaluate(() => window.__chaos!.quality())).toBe('medium');
      await page.evaluate(() => window.__chaos!.sync!());
      let panel = await readRun();
      await expect(panel.getByRole('button', {name:'Enter free'})).toBeEnabled();
      await panel.getByRole('button', {name:'Enter free'}).click();
      await panel.getByRole('button', {name:'Play next round'}).click();
      await inBattle(page);
      const checkpoint = await page.evaluate(() => {
        const online = window.__chaos!.online!();
        return { seed:online.start!.options.seed, match:online.start!.match };
      });
      await page.waitForFunction(() => (window.__chaos?.online?.().lock?.sim.tick ?? 0) > 3);
      const tick = await page.evaluate(() => window.__chaos!.online!().lock!.sim.tick);
      await page.reload({ waitUntil:'domcontentloaded' });
      await inBattle(page);
      const after = await page.evaluate(() => {
        const online = window.__chaos!.online!();
        return { seed:online.start!.options.seed, match:online.start!.match };
      });
      expect(after).toEqual(checkpoint);
      await page.waitForFunction(pre => (window.__chaos?.online?.().lock?.sim.tick ?? 0) >= pre,tick);
      await page.getByRole('button', {name:'Match options'}).click();
      await page.getByRole('button', {name:'Leave match'}).click();
      await page.getByRole('alertdialog', {name:'Leave this match?'}).getByRole('button', {name:'Leave',exact:true}).click();
      await expect.poll(async () => {
        panel = await readRun();
        await expect(panel.locator('.cc-aw-tournament')).toHaveAttribute('aria-busy','false');
        const tally = await panel.locator('.cc-aw-tour-tally').innerText();
        await panel.getByRole('button', {name:'Close',exact:true}).click();
        return tally;
      }, {timeout:12000}).toBe('0/12 wins · 1/3 losses');
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  }
});
