import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CARD_IDS } from '@games/chaos-core';

describe("Astra's card art", () => {
  it('every card has a packed portrait and hero picture', () => {
    for (const id of CARD_IDS) {
      expect(existsSync(new URL(`../../public/cards/${id}.webp`, import.meta.url)), id).toBe(true);
      expect(existsSync(new URL(`../../public/cards/hero/${id}.webp`, import.meta.url)), id).toBe(true);
    }
  });
});

const croppedFrontier = ['bellhopBehemoth', 'theGrandBrass', 'jetRinkCourier', 'zeppelinZapper'];
it.each(croppedFrontier)('%s has clean transparent crops at deck size', async (id) => {
  for (const subdir of ['', 'hero/']) {
    const bytes = readFileSync(new URL(`../../public/cards/${subdir}${id}.webp`, import.meta.url));
    expect(bytes.length).toBeLessThan(subdir ? 100_000 : 30_000);
    const { data, info } = await sharp(bytes).ensureAlpha().resize(64, 64, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    }).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3]!;
    expect([alpha(0, 0), alpha(63, 0), alpha(0, 63), alpha(63, 63)]).toEqual([0, 0, 0, 0]);
    expect(Array.from({ length: 64 }, (_, i) => [alpha(i, 0), alpha(i, 63), alpha(0, i), alpha(63, i)]).flat().every(a => a < 4)).toBe(true);
    let minX = 64, minY = 64, maxX = 0, maxY = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (alpha(x, y) < 128) continue;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    // Longest side should fill the deck slot without clipping it; leave both toes or wingtips visible.
    expect(Math.max(maxX - minX, maxY - minY)).toBeGreaterThanOrEqual(51);
  }
});
