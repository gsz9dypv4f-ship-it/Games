import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARENA_LIFE_ANCHORS } from './arenaLifeAnchors';
import { sceneryMotionAllowed } from './arenaLife';

afterEach(() => vi.unstubAllGlobals());
describe('baked arena ambient life', () => {
  it('keeps each arena in one small, bounded instanced draw', () => {
    expect(Object.keys(ARENA_LIFE_ANCHORS).sort()).toEqual([
      'alien','celestial-observatory','crownfall-citadel','glacier-relay','junkyard','lab','neon','sunken-foundry','thunder-mesa',
    ]);
    for (const anchors of Object.values(ARENA_LIFE_ANCHORS)) {
      expect(anchors.length).toBeGreaterThan(2);
      expect(anchors.length).toBeLessThanOrEqual(16);
      for (const a of anchors) {
        expect(Object.values(a).filter(v => typeof v === 'number').every(Number.isFinite)).toBe(true);
        expect(a.width).toBeGreaterThan(0);
        expect(a.height).toBeGreaterThan(0);
        expect(a.phase).toBeGreaterThanOrEqual(0);
        expect(a.phase).toBeLessThanOrEqual(1);
        expect(a.color).toMatch(/^#[\da-f]{6}$/i);
      }
    }
  });
  it('uses specific aliveness cues for every theme without enabling the effect in reduced motion', () => {
    const has = (arena: keyof typeof ARENA_LIFE_ANCHORS, kind: string) => ARENA_LIFE_ANCHORS[arena].some(a => a.kind === kind);
    expect(has('alien', 'pool')).toBe(true);
    expect(has('junkyard', 'steam')).toBe(true);
    expect(has('lab', 'indicator')).toBe(true);
    expect(has('neon', 'neon')).toBe(true);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
    expect(sceneryMotionAllowed()).toBe(false);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(sceneryMotionAllowed()).toBe(true);
  });
});
