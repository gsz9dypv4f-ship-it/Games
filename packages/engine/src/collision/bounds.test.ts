import { describe, expect, it } from 'vitest';
import { clampToBox, decodeBits, insetBox, moveWithCollision, WalkGrid } from './bounds';

const box = { minX: -2, maxX: 2, minZ: -1.5, maxZ: 1.5 };

function gridFrom(rows: string[], cellSize = 0.1, origin: [number, number] = [0, 0]) {
  const h = rows.length, w = rows[0].length;
  const cells = new Uint8Array(w * h);
  rows.forEach((r, z) => [...r].forEach((c, x) => { cells[z * w + x] = c === '#' ? 1 : 0; }));
  return new WalkGrid({ cellSize, origin, width: w, height: h, cells });
}

describe('box clamping', () => {
  it('insets on every side', () => {
    expect(insetBox(box, 0.5)).toEqual({ minX: -1.5, maxX: 1.5, minZ: -1, maxZ: 1 });
  });
  it('never inverts a box smaller than the inset', () => {
    const b = insetBox({ minX: 0, maxX: 0.2, minZ: 0, maxZ: 0.2 }, 1);
    expect(b.minX).toBeCloseTo(0.1); expect(b.maxX).toBeCloseTo(0.1);
  });
  it('clamps points outside and leaves points inside alone', () => {
    expect(clampToBox(5, -5, box)).toEqual({ x: 2, z: -1.5 });
    expect(clampToBox(0.3, 0.4, box)).toEqual({ x: 0.3, z: 0.4 });
  });
  it('cannot walk out of the box however far you move', () => {
    const p = moveWithCollision(0, 0, 100, 100, box, null, 0.25);
    expect(p).toEqual({ x: 2, z: 1.5 });
  });
});

describe('walk grid', () => {
  it('decodes a base64 bitset', () => {
    // bits 0 and 9 set -> bytes [0b00000001, 0b00000010]
    const b64 = Buffer.from([1, 2]).toString('base64');
    expect(Array.from(decodeBits(b64, 10))).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
  it('treats outside the grid as blocked', () => {
    const g = gridFrom(['..', '..']);
    expect(g.isBlocked(-1, 0)).toBe(true);
    expect(g.isBlocked(0, 0)).toBe(false);
  });
  it('pushes a circle out of a wall', () => {
    // wall column at x in [0.5, 0.6)
    const g = gridFrom(Array(10).fill('.....#....'));
    const p = g.resolveCircle(0.45, 0.5, 0.2);
    expect(p.x).toBeCloseTo(0.3, 5);
    expect(p.z).toBeCloseTo(0.5, 5);
  });
  it('slides along a wall instead of stopping', () => {
    const g = gridFrom(Array(20).fill('.....#..............'));
    const big = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
    const p = moveWithCollision(0.25, 0.5, 0.5, 0.8, big, g, 0.2);
    expect(p.x).toBeLessThanOrEqual(0.3 + 1e-6);
    expect(p.z).toBeCloseTo(1.3, 5);
  });
  it('does not tunnel through a thin obstacle at high speed', () => {
    const g = gridFrom(Array(10).fill('.....#..............'));
    const big = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
    const p = moveWithCollision(0.25, 0.5, 5, 0, big, g, 0.15);
    expect(p.x).toBeLessThan(0.5);
  });
  it('escapes when spawned inside a blocked cell', () => {
    const g = gridFrom(['.....', '.###.', '.....']);
    const p = g.resolveCircle(0.25, 0.15, 0.04);
    expect(g.isBlockedAt(p.x, p.z)).toBe(false);
  });
  it('finds the nearest free cell', () => {
    const g = gridFrom(['###..', '###..', '###..']);
    const p = g.nearestFree(0.05, 0.15);
    expect(p.x).toBeCloseTo(0.35);
  });
});
