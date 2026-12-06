// Battle-screen clarity check at iPhone SE, iPhone 15 and laptop sizes:
// health bars, timer, opponent box, crowns and the card panel never overlap,
// and every bar stays on screen.
import { devices, expect, test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const SIZES = [
  { name: 'iPhone SE', viewport: { width: 375, height: 667 }, mobile: true },
  { name: 'iPhone 15', viewport: { width: 393, height: 852 }, mobile: true },
  { name: 'laptop', viewport: { width: 1280, height: 720 }, mobile: false },
];

for (const size of SIZES) {
  // iPhone SE (the tightest screen) is in the quick PR set
  test(`no HUD overlaps on ${size.name}`, { tag: size.name === 'iPhone SE' ? ['@smoke'] : [] }, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop' && info.project.name !== 'webkit-iphone', 'runs its own device sizes (Chromium + WebKit)');
    test.setTimeout(180_000);
    // All bounds below are measured in CSS pixels. Keep the same viewport
    // and Safari mobile profile, but don't allocate a retina-sized software
    // WebGL framebuffer in this geometry-only test.
    const ctx = await browser.newContext({
      ...(size.mobile ? devices['iPhone 14'] : {}),
      viewport: size.viewport,
      screen: size.viewport,
      isMobile: size.mobile && browser.browserType().name() !== 'firefox',
      hasTouch: size.mobile,
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    await page.goto(URL);
    // This is a settled battle layout check, not a cold-start race. Do not
    // start compiling the battle while the software renderer is still
    // preparing the initial roster. Keep the normal gameplay button and HUD.
    await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2 &&
      window.__chaos.artReady() && (window.__chaos.scansReady?.() ?? 0) > 0, null, { timeout: 90_000 });
    const battle = page.getByRole('button', { name: 'Battle vs Bot' });
    await expect(battle).toBeVisible();
    await expect(battle).toBeEnabled();
    // A real software-GPU warmup can freeze the browser during Playwright's
    // post-click stability checks. Dispatch the same click as models.spec.ts.
    await battle.dispatchEvent('click');
    await page.waitForFunction(() => window.__chaos!.screen() === 'match' &&
      document.querySelector<HTMLElement>('.cc-battle-warmup')?.hidden, null, { timeout: 90_000 });
    // damage every tower (main towers then show their bar too) and put damaged units on the field
    const beforeFrames = await page.evaluate(() => {
      const m = window.__chaos!.match()!; const sim = m.sim;
      (m.bot as unknown as { think: () => unknown[] }).think = () => [];
      for (const t of sim.entities.filter((e) => e.kind === 'tower')) t.hp = Math.round(t.maxHp * 0.6);
      const put = (team: 0 | 1, card: string, x: number, y: number) => { for (const e of sim.debugSpawn(team, card as never, x, y)) { e.speed = 0; e.damage = 0; e.hp = Math.round(e.maxHp * 0.5); } };
      put(0, 'streetBrawler', 7, 15); put(0, 'hacker', 18, 15); put(1, 'raptorRider', 7, 28.7); put(1, 'gooMonster', 18, 28.7); put(1, 'alienSwarm', 12.4, 26);
      return window.__chaos!.frames;
    });
    // the longest bot name there is (random names used to make this pass or fail by luck)
    await page.evaluate(() => { const nm = document.querySelector('.cc-opp .nm'); if (nm) nm.textContent = 'Professor Meatball'; });
    await page.waitForFunction((f) => window.__chaos!.frames > f + 3 &&
      [...document.querySelectorAll<HTMLElement>('.cc-tbar')].filter((el) => el.offsetParent !== null && !el.hidden).length === 6,
    beforeFrames, { timeout: 60_000 });
    const boxes = await page.evaluate(() => {
      const r = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
      const all = (sel: string) => [...document.querySelectorAll(sel)].filter((e) => (e as HTMLElement).offsetParent !== null && !(e as HTMLElement).hidden).map((e) => ({ sel, ...r(e) }));
      return { tbars: all('.cc-tbar'), ubars: all('.cc-ubar'), hud: [...all('.cc-time'), ...all('.cc-opp'), ...all('.cc-crownpill'), ...all('.cc-panel')], vw: innerWidth, vh: innerHeight };
    });
    type B = { sel: string; x: number; y: number; w: number; h: number };
    const hit = (a: B, b: B) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    expect(boxes.tbars.length).toBe(6);
    const problems: string[] = [];
    const bars = [...boxes.tbars, ...boxes.ubars];
    for (let i = 0; i < boxes.tbars.length; i++) {
      const a = boxes.tbars[i];
      if (a.x < 0 || a.y < 0 || a.x + a.w > boxes.vw || a.y + a.h > boxes.vh) problems.push(`tower bar off screen ${JSON.stringify(a)}`);
      for (let j = i + 1; j < bars.length; j++) if (hit(a, bars[j])) problems.push(`tower bar overlaps ${bars[j].sel}`);
      for (const h of boxes.hud) if (hit(a, h)) problems.push(`tower bar overlaps ${h.sel}`);
    }
    for (let i = 0; i < boxes.ubars.length; i++) for (let j = i + 1; j < boxes.ubars.length; j++) if (hit(boxes.ubars[i], boxes.ubars[j])) problems.push('unit bars overlap');
    for (let i = 0; i < boxes.hud.length; i++) for (let j = i + 1; j < boxes.hud.length; j++) if (hit(boxes.hud[i], boxes.hud[j])) problems.push(`${boxes.hud[i].sel} overlaps ${boxes.hud[j].sel}`);
    await page.screenshot({ path: `screenshots/chaos-layout-${info.project.name}-${size.name.replace(/\s/g, '-')}.png` });
    expect(problems).toEqual([]);
    await ctx.close();
  });
}
