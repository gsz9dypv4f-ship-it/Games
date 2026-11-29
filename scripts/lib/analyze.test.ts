import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { eigenSym3, estimateRoom, percentile, sourceToRoom, buildWalkGrid, chooseSpawn, encodeBits, histogramPeak } from './analyze.mjs';
import { decodeBits } from '../../packages/engine/src/collision/bounds';

/** Synthetic room: floor, ceiling, 4 walls of flat splats plus a table. */
function synthRoom({ up = [0, 1, 0], scale = 1 } = {}) {
  const pts: number[][] = [], rots: number[][] = [], scales: number[][] = [];
  const rand = (() => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  // quaternion (w,x,y,z) rotating local z-axis to direction n
  const quatTo = (n: number[]) => {
    const z = [0, 0, 1];
    const c = [z[1] * n[2] - z[2] * n[1], z[2] * n[0] - z[0] * n[2], z[0] * n[1] - z[1] * n[0]];
    const d = z[0] * n[0] + z[1] * n[1] + z[2] * n[2];
    if (d < -0.9999) return [0, 1, 0, 0];
    const w = 1 + d; const l = Math.hypot(w, ...c);
    return [w / l, c[0] / l, c[1] / l, c[2] / l];
  };
  const add = (p: number[], n: number[]) => { pts.push(p); rots.push(quatTo(n)); scales.push([0.05, 0.05, 0.002]); };
  const W = 5, D = 4, H = 2.6;
  for (let i = 0; i < 6000; i++) add([rand() * W - W / 2, 0, rand() * D - D / 2], [0, 1, 0]);
  for (let i = 0; i < 6000; i++) add([rand() * W - W / 2, H, rand() * D - D / 2], [0, -1, 0]);
  for (let i = 0; i < 3000; i++) add([-W / 2, rand() * H, rand() * D - D / 2], [1, 0, 0]);
  for (let i = 0; i < 3000; i++) add([W / 2, rand() * H, rand() * D - D / 2], [-1, 0, 0]);
  for (let i = 0; i < 3000; i++) add([rand() * W - W / 2, rand() * H, -D / 2], [0, 0, 1]);
  for (let i = 0; i < 3000; i++) add([rand() * W - W / 2, rand() * H, D / 2], [0, 0, -1]);
  // furniture: a dense block 1x1 m, 0.8 m tall near a corner, plus clutter
  for (let i = 0; i < 6000; i++) add([1.2 + rand(), rand() * 0.8, 0.8 + rand()], [0, 1, 0]);
  for (let i = 0; i < 1500; i++) add([rand() * W - W / 2, rand() * 0.5, rand() * D - D / 2], [0, 1, 0]);
  // rotate world so `up` maps from +Y, and scale
  const u = up.map((v) => v / Math.hypot(...up));
  const q = quatTo(u); // maps +z to u; we need +y -> u: first rotate y to z
  const rotY2Z = (p: number[]) => [p[0], -p[2], p[1]];
  const rotQ = (p: number[]) => {
    const [w, x, y, z] = q;
    const m = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
    ];
    return m.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]);
  };
  const n = pts.length;
  const position = new Float32Array(n * 3), rotation = new Float32Array(n * 4), sc = new Float32Array(n * 3);
  const qmul = (a: number[], b: number[]) => [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
  const s2 = Math.SQRT1_2;
  const qY2Z = [s2, s2, 0, 0]; // rotation +90 deg about X: y -> z
  for (let i = 0; i < n; i++) {
    const p = rotQ(rotY2Z(pts[i])).map((v) => v * scale);
    position.set(p, i * 3);
    rotation.set(qmul(q, qmul(qY2Z, rots[i])), i * 4);
    sc.set(scales[i].map((v) => v * scale), i * 3);
  }
  return { count: n, total: n, hasGaussian: true, position, rotation, scale: sc, opacity: new Float32Array(n).fill(0.9) };
}

describe('maths helpers', () => {
  it('percentile interpolates', () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([0, 10], 25)).toBe(2.5);
  });
  it('eigenSym3 finds principal axes', () => {
    const e = eigenSym3([4, 0, 0, 0, 1, 0, 0, 0, 9]);
    expect(e.map((x: { value: number }) => Math.round(x.value))).toEqual([9, 4, 1]);
    expect(Math.abs(e[0].vector[2])).toBeCloseTo(1);
  });
  it('histogramPeak finds the densest layer', () => {
    const v = [0, 0.01, 0.02, 0.015, 0.5, 0.9];
    expect(histogramPeak(v, 0, 1, 0.05).value).toBeCloseTo(0.025, 2);
  });
  it('bit encoding round-trips through the engine decoder', () => {
    const bits = new Uint8Array([1, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0]);
    expect(Array.from(decodeBits(encodeBits(bits), bits.length))).toEqual(Array.from(bits));
  });
});

describe('estimateRoom', () => {
  it('handles an upright metric room', () => {
    const e = estimateRoom(synthRoom());
    expect(e.rows[1][1]).toBeGreaterThan(0.99);
    expect(e.scale).toBe(1);
    expect(e.height).toBeCloseTo(2.6, 1);
    const floorPt = sourceToRoom(e, [0, 0, 0]);
    expect(Math.abs(floorPt[1])).toBeLessThan(0.05);
  });
  it('fixes an upside-down, tilted, wrongly-scaled scan', () => {
    const up = [0.1, -1, 0.15];
    const e = estimateRoom(synthRoom({ up, scale: 0.37 }));
    const u = up.map((v) => v / Math.hypot(...up));
    const d = e.rows[1][0] * u[0] + e.rows[1][1] * u[1] + e.rows[1][2] * u[2];
    expect(d).toBeGreaterThan(0.995); // up recovered (sign included)
    expect(e.scaleEstimated).toBe(true);
    expect(e.height).toBeCloseTo(2.5, 5);
    // room footprint is 5 x 4 m scaled by 2.5/2.6
    const sx = e.bounds.max[0] - e.bounds.min[0], sz = e.bounds.max[2] - e.bounds.min[2];
    expect(Math.max(sx, sz)).toBeGreaterThan(4.3);
    expect(Math.max(sx, sz)).toBeLessThan(5.1);
  });
  it('handles a Z-up scan', () => {
    const e = estimateRoom(synthRoom({ up: [0, 0, 1] }));
    expect(e.rows[1][2]).toBeGreaterThan(0.99);
  });
});

describe('walk grid + spawn', () => {
  it('blocks furniture and spawns in open space', () => {
    const data = synthRoom();
    const e = estimateRoom(data);
    const pts = [];
    for (let i = 0; i < data.count; i++) pts.push(sourceToRoom(e, [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]]));
    const grid = buildWalkGrid(pts, data.opacity, e.bounds, { cellSize: 0.1 });
    const s = chooseSpawn(grid, { radius: 0.25 });
    if (process.env.DEBUG_GRID) { let o = ""; for (let z = 0; z < grid.height; z++) { for (let x = 0; x < grid.width; x++) o += grid.blocked[z * grid.width + x] ? "#" : "."; o += "\n"; } console.log(grid.threshold, e.bounds, o); }
    const gx = Math.floor((s.spawn[0] - grid.origin[0]) / 0.1), gz = Math.floor((s.spawn[1] - grid.origin[1]) / 0.1);
    expect(grid.blocked[gz * grid.width + gx]).toBe(0);
    expect(s.clearance).toBeGreaterThan(0.25);
    expect(s.reachableCells).toBeGreaterThan(500);
  });
  it('spawns near a wall, looking into the room', () => {
    const data = synthRoom();
    const e = estimateRoom(data);
    const pts = [];
    for (let i = 0; i < data.count; i++) pts.push(sourceToRoom(e, [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]]));
    const grid = buildWalkGrid(pts, data.opacity, e.bounds, { cellSize: 0.1 });
    const s = chooseSpawn(grid, { radius: 0.25 });
    expect(s.mode).toBe('wall');
    expect(s.clearance).toBeGreaterThanOrEqual(0.35);
    expect(s.clearance).toBeLessThanOrEqual(0.8);
    expect(s.view).toBeGreaterThan(2); // long clear view across a 5 x 4 m room
    // facing roughly toward the room centre (0, 0)
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    const tx = -s.spawn[0], tz = -s.spawn[1];
    expect((fx * tx + fz * tz) / Math.hypot(tx, tz)).toBeGreaterThan(0.8);
  });
});
