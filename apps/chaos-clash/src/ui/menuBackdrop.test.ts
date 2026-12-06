import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ARENAS } from '@games/chaos-core';
import { menuBackdropUrl } from './menuBackdrop';

test('every arena has a packaged menu backdrop under 250 kB', () => {
  for (const a of ARENAS) {
    const url = menuBackdropUrl(a.id);
    expect(url).toMatch(new RegExp(`/menu-backdrop/${a.id}\\.webp$`));
    const file = new URL(`../../public/menu-backdrop/${a.id}.webp`, import.meta.url);
    expect(existsSync(file), a.id).toBe(true);
    expect(statSync(file).size, a.id).toBeLessThan(250 * 1024);
  }
});
