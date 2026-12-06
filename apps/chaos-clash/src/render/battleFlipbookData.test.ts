import { describe, expect, it } from 'vitest';
import { BATTLE_FLIPBOOKS, billboardSize, flipbookSample, spellFlipbookSize, type BattleFlipbook } from './battleFlipbookData';

describe('battle flipbook sprite transport', () => {
  it('addresses each authored 4x3 block exactly once across the two atlas rows', () => {
    const frames = new Set<number>();
    for (const kind of Object.keys(BATTLE_FLIPBOOKS) as BattleFlipbook[]) {
      if (kind === 'worldsplitter') continue; // separate, lazily selected 4×3 atlas
      const { ends, duration } = BATTLE_FLIPBOOKS[kind];
      expect(ends).toHaveLength(12);
      for (const [idx, next] of ends.entries()) {
        const start = ends[idx - 1] ?? 0;
        expect(next).toBeGreaterThan(start);
        const atStart = flipbookSample(kind, start, false)!;
        expect(flipbookSample(kind, next - 0.01, false)!.frame).toBe(atStart.frame);
        expect(frames.has(atStart.frame)).toBe(false);
        frames.add(atStart.frame);
      }
      expect(flipbookSample(kind, duration, false)).toBeNull();
    }
    expect([...frames].sort((a,b) => a-b)).toEqual(Array.from({length: 72}, (_, i) => i));
  });

  it('addresses each Worldsplitter tile once in its independent atlas and fades its held peak', () => {
    const { ends, duration, peak } = BATTLE_FLIPBOOKS.worldsplitter;
    expect(ends.map((_, i) => flipbookSample('worldsplitter', ends[i - 1] ?? 0, false)?.frame))
      .toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(flipbookSample('worldsplitter', duration, false)).toBeNull();
    expect(flipbookSample('worldsplitter', duration / 2, true)).toEqual({ frame: peak, opacity: 0.275 });
  });

  it('holds the approved peak and fades out under reduced motion', () => {
    // Frame 4 (0-based) of the explosion is row 1 of its upper-left block.
    expect(flipbookSample('explosion', 0, true)).toEqual({ frame: 12, opacity: 0.55 });
    expect(flipbookSample('explosion', 322, true)).toEqual({ frame: 12, opacity: 0.275 });
    expect(flipbookSample('explosion', 644, true)).toBeNull();
  });

  it('keeps a billboard at the requested CSS-pixel size at different distances', () => {
    const viewportHeight = 845;
    const fovY = 22 * Math.PI / 180;
    const projectionY = 1 / Math.tan(fovY / 2);
    for (const depth of [100, 155, 210]) {
      const world = billboardSize(144, depth, projectionY, viewportHeight);
      expect(world * projectionY * viewportHeight / (2 * depth)).toBeCloseTo(144, 6);
    }
    expect(billboardSize(144, -3, projectionY, viewportHeight)).toBe(0);
    expect(billboardSize(144, 100, projectionY, 0)).toBe(0);
  });

  it('uses larger presentation sizes for approved upgraded cases without altering radius data', () => {
    expect(spellFlipbookSize('blast', 2.8 * 0.9)).toBeCloseTo(144);
    expect(spellFlipbookSize('meteor', 2.8 * 1.7)).toBe(254);
    expect(spellFlipbookSize('freeze', 2.5 * 1.35)).toBeCloseTo(205.5);
    expect(spellFlipbookSize('nova', 3.2)).toBe(112);
    expect(spellFlipbookSize('gravity', 3)).toBe(117);
    expect(spellFlipbookSize('tempest', 2.8)).toBe(146);
  });

});
