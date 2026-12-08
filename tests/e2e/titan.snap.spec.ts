import { expect, test } from '@playwright/test';
import { expectPainted } from './readiness';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

test('Titan raises The Snap and clears troops on both sides without hurting buildings', {tag:'@smoke'}, async ({page}, testInfo) => {
  if (testInfo.project.name==='desktop') await page.setViewportSize({width:1366,height:768});
  const errors: string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(URL);
  await page.waitForFunction(()=>window.__chaos?.profile?.(), null, {timeout:120_000});
  await page.evaluate(()=>{
    const p=window.__chaos!.profile(), titan='titan' as never;
    p.tutorial='battle'; p.trophies=0;
    p.cards[titan]={level:1,count:0}; p.deck[0]=titan;
    window.__chaos!.refresh();
  });
  await page.reload();
  await page.getByRole('tab',{name:'Cards tab'}).click();
  const card=page.locator('.cc-deck [data-card="titan"]');
  await expect(card).toHaveClass(/r-god/);
  await expectPainted(card.locator('img').first());
  await page.getByRole('tab',{name:'Battle tab'}).click();
  await page.getByRole('button',{name:'Battle vs Bot'}).click();
  await page.waitForFunction(()=>window.__chaos?.screen()==='match', null, {timeout:120_000});
  // A Titan deck lazily loads the production rig, not just the code-built fallback.
  await expect.poll(() => page.evaluate(() => window.__chaos?.scanSkins?.().titan?.clips ?? []), {timeout:90_000})
    .toEqual(expect.arrayContaining(['idle','walk','attack','hit','death','deploy','ability','snap_release']));
  const ids=await page.evaluate(()=>{
    const match=window.__chaos!.match()!, sim=match.sim;
    match.bot.think=()=>[];
    const titan='titan' as never;
    const [caster]=sim.debugSpawn(0,titan,13.5,18);
    const [ally]=sim.debugSpawn(0,'streetBrawler',8,19);
    const [enemy]=sim.debugSpawn(1,'laserDrone',9,34);
    const [building]=sim.debugSpawn(1,'turret',20,33);
    for(const e of sim.entities)if(e.id!==caster.id)e.disabled=300;
    sim.setEnergy(0,10);
    return [caster.id,ally.id,enemy.id,building.id];
  });
  const button=page.getByRole('button',{name:/The Snap ability \(3 elixir\)/});
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(()=>page.evaluate(([caster,ally,enemy,building])=>{
    const sim=window.__chaos!.match()!.sim;
    const alive=(id:number)=>sim.entities.some(e=>e.id===id&&e.alive);
    return [alive(caster),alive(ally),alive(enemy),alive(building),sim.players[0].abilitiesUsed];
  },ids),{timeout:20_000}).toEqual([true,false,false,true,1]);
  await expect(button).toBeDisabled();
  expect(errors).toEqual([]);
});
