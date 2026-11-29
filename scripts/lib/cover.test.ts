import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { findInnerFloaters, detectCover, blockNearGaps } from './cover.mjs';

function cloud(points: number[][], opacity: number[], size = 0.02) {
  const n = points.length;
  const rx = new Float32Array(n), ry = new Float32Array(n), rz = new Float32Array(n);
  points.forEach((p, i) => { rx[i] = p[0]; ry[i] = p[1]; rz[i] = p[2]; });
  return {
    rx, ry, rz,
    data: { count: n, opacity: Float32Array.from(opacity), scale: new Float32Array(n * 3).fill(size), color: new Float32Array(n * 3).fill(0.6) },
  };
}
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

describe('inside-room floaters', () => {
  it('keeps a thin lamp stem but drops a lone floater and invisible haze', () => {
    const pts: number[][] = [], op: number[] = [];
    // lamp stem: 200 splats along a 1.5 m vertical line, 2 cm thick
    for (let i = 0; i < 200; i++) { pts.push([0.01 * rand(), 1.5 * (i / 200), 0.01 * rand()]); op.push(0.8); }
    pts.push([2, 2, 2]); op.push(0.9);           // isolated floater
    pts.push([0, 1, 0.01]); op.push(0.01);       // nearly invisible
    const c = cloud(pts, op);
    const { keep, reasons } = findInnerFloaters(c.rx, c.ry, c.rz, c.data, 1);
    expect(Array.from(keep.slice(0, 200)).every((k) => k === 1)).toBe(true);
    expect(keep[200]).toBe(0);
    expect(keep[201]).toBe(0);
    expect(reasons).toEqual({ lowOpacity: 1, faintBlob: 0, isolated: 1 });
  });
  it('drops big faint haze but keeps big solid splats', () => {
    const pts: number[][] = [], op: number[] = [];
    for (let i = 0; i < 50; i++) { pts.push([rand() * 0.05, 1, rand() * 0.05]); op.push(i === 0 ? 0.1 : 0.9); }
    const c = cloud(pts, op, 0.3);
    const { keep } = findInnerFloaters(c.rx, c.ry, c.rz, c.data, 1);
    expect(keep[0]).toBe(0);
    expect(keep[1]).toBe(1);
  });
});

describe('gap detection', () => {
  const room = { min: [-2, 0, -2], max: [2, 2.5, 2] };
  function threeWalls() {
    const pts: number[][] = [], op: number[] = [];
    for (let i = 0; i < 6000; i++) {
      const a = rand() * 4 - 2, y = rand() * 2.5;
      const side = i % 3;
      if (side === 0) pts.push([-2, y, a]); else if (side === 1) pts.push([a, y, -2]); else pts.push([a, y, 2]);
      op.push(0.8);
    }
    for (let i = 0; i < 3000; i++) { pts.push([rand() * 4 - 2, 0.02, rand() * 4 - 2]); op.push(0.8); } // floor
    return cloud(pts, op);
  }
  it('finds the missing +X wall and points the haze at it', () => {
    const c = threeWalls();
    const cover = detectCover(c.rx, c.ry, c.rz, c.data, room);
    const maxX = cover.gaps.filter((g: { side: string }) => g.side === 'maxX');
    expect(maxX.length).toBe(1);
    expect(maxX[0].length).toBeGreaterThan(3.5);
    expect(cover.gaps.filter((g: { side: string }) => g.side !== 'maxX').length).toBe(0);
    expect(cover.fog.dir[0]).toBeGreaterThan(0.9);
    expect(cover.fog.center[0]).toBeGreaterThan(2);
    expect(cover.ceiling.y).toBeGreaterThan(2.3);
  });
  it('blocks walking near a gap', () => {
    const grid = { width: 40, height: 40, cellSize: 0.1, origin: [-2, -2], blocked: new Uint8Array(1600) };
    const n = blockNearGaps(grid, [{ x1: 2, z1: -2, x2: 2, z2: 2 }], 0.5);
    expect(n).toBeGreaterThan(150);
    expect(grid.blocked[20 * 40 + 39]).toBe(1); // next to the gap
    expect(grid.blocked[20 * 40 + 5]).toBe(0);  // far side of the room
  });
});
