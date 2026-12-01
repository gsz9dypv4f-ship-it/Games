// Frame-rate check in a busy match (30+ units) on the low and high graphics
// tiers. Run on demand:  npx playwright test perf --project desktop
// NOTE: headless Chromium here draws with a software GPU (SwiftShader), so
// the fps is far below a real laptop/phone. The JS time per frame (CPU cost
// of animating + submitting the scene) is the more useful number.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';

for (const quality of ['low', 'high'] as const) {
  test(`busy match frame rate (${quality})`, { tag: '@manual' }, async ({ page }, info) => {
    test.setTimeout(240_000);
    await page.addInitScript((q) => localStorage.setItem('chaos-clash.settings.v1', JSON.stringify({ quality: q })), quality);
    await page.goto(URL);
    await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 60_000 });
    // the scanned models load in the background: measure with them in place
    await page.waitForFunction(() => (window.__chaos!.scansReady?.() ?? 11) >= 11, null, { timeout: 90_000 }).catch(() => undefined);
    await page.getByRole('button', { name: 'Battle vs Bot' }).click();
    await page.waitForFunction(() => window.__chaos!.screen() === 'match');
    // fill the board: both teams, both lanes, every unit type
    const spawn = () => page.evaluate(() => {
      const sim = window.__chaos!.match()!.sim;
      const cards = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'mechTitan', 'raptorRider', 'gooMonster'] as const;
      let n = sim.entities.filter((e) => e.alive && e.kind !== 'tower').length;
      let i = 0;
      while (n < 36) {
        const c = cards[i % cards.length];
        const team = (i % 2) as 0 | 1;
        // both armies just either side of the river (29 x 52 arena, river at y 25-27)
        const x = 4 + ((i * 5) % 15) * 1.38;
        const y = team === 0 ? 20.5 + (i % 3) : 31.5 - (i % 3);
        n += sim.debugSpawn(team, c, x, y).length;
        i++;
      }
      return sim.entities.filter((e) => e.alive && e.kind !== 'tower').length;
    });
    await spawn();
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__chaos!.perfReset!());
    let minUnits = 999;
    for (let s = 0; s < 8; s++) {
      minUnits = Math.min(minUnits, await spawn());
      await page.waitForTimeout(1000);
    }
    const r = await page.evaluate(() => window.__chaos!.perf!());
    const backend = await page.evaluate(() => window.__chaos!.backend());
    const line = `| ${info.project.name} | ${backend} | ${quality} | ${minUnits}+ | ${r.fps.toFixed(1)} | ${r.updateMs.toFixed(2)} ms | ${r.cpuMs.toFixed(2)} ms | ${r.drawCalls} | ${Math.round(r.triangles / 1000)}k | ${r.pixelRatio.toFixed(2)} |`;
    console.log(line);
    mkdirSync('test-results', { recursive: true });
    const f = 'test-results/chaos-perf.md';
    const head = '| device | backend | tier | units | fps (software GPU) | game update per frame | update + draw submit | draw calls | triangles | pixel ratio |\n|---|---|---|---|---|---|---|---|---|---|\n';
    writeFileSync(f, (existsSync(f) ? readFileSync(f, 'utf8') : head) + line + '\n');
    mkdirSync('screenshots', { recursive: true });
    await page.screenshot({ path: `screenshots/chaos-${info.project.name}-busy-${quality}.png` });
  });
}
