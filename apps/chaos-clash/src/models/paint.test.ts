// Update D: code-built models get a hand-painted, top-lit look (no extra triangles)
import { describe, expect, it } from 'vitest';
import { buildParts, CREVICE_AO, Kit, PAINT_HIGH, PAINT_LOW } from './kit';

describe('painted shading', () => {
  it('each piece is lighter and warmer at the top, cooler and darker underneath', () => {
    const k = new Kit('high');
    k.box(0.5, 1, 0.5, '#808080', [0, 0.5, 0], undefined, false, 0);
    const [part] = buildParts([{ name: 'body', pivot: [0, 0, 0], pieces: k.take() }]);
    const g = part.lit[0]!;
    const pos = g.attributes.position, col = g.attributes.color;
    let top = -1, bot = -1;
    for (let i = 0; i < pos.count; i++) { if (pos.getY(i) > 0.99 && top < 0) top = i; if (pos.getY(i) < 0.01 && bot < 0) bot = i; }
    expect(col.getY(top)).toBeGreaterThan(col.getY(bot)); // brighter on top
    expect(col.getZ(bot) / col.getX(bot)).toBeGreaterThan(col.getZ(top) / col.getX(top)); // cooler underneath
    expect(PAINT_LOW).toBeLessThan(1);
    expect(PAINT_HIGH).toBeGreaterThan(1);
    expect(CREVICE_AO).toBeGreaterThan(0.45);
  });
});
