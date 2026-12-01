import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { enter, renderAndMeasure, waitReady, watchErrors } from './helpers';

// Full-size sample scan, as deployed. Slow on a software GPU, so one test per device.
test('real sample scan renders (screenshot)', { tag: '@manual' }, async ({ page }, info) => {
  test.setTimeout(600_000);
  const errors = watchErrors(page);
  await page.goto('./');
  await waitReady(page, 480_000);
  await enter(page, info.project.name === 'iphone');
  const m = await renderAndMeasure(page, 3);
  expect(m.litFraction).toBeGreaterThan(0.5);
  expect(m.colours).toBeGreaterThan(40);
  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({ path: `screenshots/${info.project.name}.png`, timeout: 240_000 });
  expect(errors).toEqual([]);
});
