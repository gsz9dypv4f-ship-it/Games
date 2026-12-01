// Concept comparison sheet: each 3D model (front / side / back, blue team)
// next to its concept art. Run on demand:  npx playwright test art-sheet --project desktop
import { mkdirSync, readFileSync } from 'node:fs';
import { test } from '@playwright/test';

const URL = process.env.CHAOS_URL ?? 'http://localhost:4174/';
const CONCEPT = 'apps/chaos-clash/concept';

// where each model sits on 00-master-sheet.png (2 columns x 5 rows)
const MASTER: Array<[string, string, number, number]> = [
  ['scrapBot', 'Scrap Bot', 0, 0], ['laserDrone', 'Laser Drone', 1, 0],
  ['streetBrawler', 'Street Brawler', 0, 1], ['alienSwarm', 'Alien Swarm', 1, 1],
  ['hacker', 'Hacker', 0, 2], ['mechTitan', 'Mech Titan', 1, 2],
  ['raptorRider', 'Raptor Rider', 0, 3], ['gooMonster', 'Goo Monster', 1, 3],
  ['turret', 'Turret', 0, 4], ['mainTower', 'Main Tower', 1, 4],
];

test('concept comparison sheet', { tag: '@manual' }, async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  test.setTimeout(300_000);
  await page.goto(URL);
  await page.waitForFunction(() => window.__chaos && window.__chaos.frames > 2, null, { timeout: 60_000 });
  const kinds = [...MASTER.map((m) => m[0]), 'sideTower'];
  const views: Record<string, string[]> = {};
  for (const k of kinds) {
    views[k] = await page.evaluate((k) => (window as unknown as { __chaosArt: { turnaround(k: string, s: number): string[] } }).__chaosArt.turnaround(k, 260), k);
  }
  const b64 = (f: string) => `data:image/png;base64,${readFileSync(`${CONCEPT}/${f}`).toString('base64')}`;
  const master = b64('00-master-sheet.png');
  const side = b64('side-tower.png');
  const row = (name: string, concept: string, k: string) => `<div class="row"><div class="lbl">${name}</div>${concept}<div class="arrow">→</div>${views[k].map((v) => `<img src="${v}">`).join('')}</div>`;
  const crop = (c: number, r: number) => `<div class="concept" style="background-image:url(${master});background-size:${1536 * 0.5}px ${1024 * 0.5}px;background-position:-${c * 384}px -${r * 102.4}px"></div>`;
  const html = `<!doctype html><html><head><style>
    body{margin:0;background:#f4f6fb;font:700 15px system-ui;color:#17203a}
    h1{margin:14px 18px 4px;font-size:22px} p{margin:0 18px 10px;color:#55607a;font-weight:600}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 14px 14px}
    .row{display:flex;align-items:center;gap:6px;background:#fff;border:2px solid #d9deea;border-radius:12px;padding:6px}
    .lbl{width:74px;font-size:13px}.concept{width:384px;height:102px;border-radius:6px;flex:none}
    .row img{width:100px;height:100px;border-radius:6px;border:1px solid #eef}.arrow{color:#9aa3bd}
    .wide .concept{width:384px;height:102px;background-size:contain;background-repeat:no-repeat;background-position:center}
  </style></head><body><h1>Chaos Clash: concept art (left) vs in-game 3D models (right: front, side, back)</h1>
  <p>Models shown in blue-team colours (light-grey panels and cyan lights become team blue / red in game).</p>
  <div class="grid">${MASTER.map(([k, n, c, r]) => row(n, crop(c, r), k)).join('')}
  <div class="wide" style="display:contents">${row('Side Tower', `<div class="concept" style="background-image:url(${side})"></div>`, 'sideTower')}</div></div></body></html>`;
  await page.setViewportSize({ width: 1640, height: 860 });
  await page.setContent(html);
  await page.waitForTimeout(300);
  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({ path: 'screenshots/chaos-concept-comparison.png', fullPage: true });
});
