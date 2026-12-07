import { expect, test } from '@playwright/test';
import { DECKS, FAST, URL, inBattle, player } from './online-2v2-lib';
import { waitForGame } from './readiness';

test('public 2v2 starts two opposing players with one bot each', { tag:['@online','@smoke'] }, async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop');
  test.setTimeout(120_000);
  const sizes = [{width:390,height:845},{width:1366,height:768}];
  const ps = await Promise.all(sizes.map((viewport, i) =>
    player(browser, {viewport,deviceScaleFactor:1}, i ? 'Ben' : 'Ana',DECKS[i],'medium')));
  try {
    for (const p of ps) {
      await p.page.goto(`${URL}?${FAST}`, {waitUntil:'domcontentloaded'});
      await waitForGame(p.page);
      await p.page.getByRole('button', {name:'Game modes',exact:true}).click();
      await p.page.getByRole('button', {name:'Find a 2v2 match',exact:true}).click();
    }
    await Promise.all(ps.map(p=>inBattle(p.page)));
    for (const [i,p] of ps.entries()) {
      expect(await p.page.evaluate(() => window.__chaos!.quality())).toBe('medium');
      expect(await p.page.evaluate(() => window.__chaos!.online!().start!.bots)).toEqual([false,false,true,true]);
      expect(p.errors).toEqual([]);
      await p.page.screenshot({path: info.outputPath(i ? 'public-2v2-chromebook.png' : 'public-2v2-iphone.png')});
    }
    const humans = await Promise.all(ps.map(p=>p.page.evaluate(() => window.__chaos!.online!().start!.you)));
    expect(humans.sort()).toEqual([0,1]);
  } finally { await Promise.all(ps.map(p=>p.close())); }
});
