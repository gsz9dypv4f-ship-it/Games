// Inside-the-room clean-up and "cover the gaps" analysis.
// All positions here are room-frame metres (floor y = 0), as columns
// rx/ry/rz (Float32Array), with the splat data from readSplatPly alongside.
import { percentile } from './analyze.mjs';

/**
 * Finds floaters inside the room. Conservative on purpose: a splat is only
 * dropped if it is
 *   - nearly invisible (opacity < minOpacity), or
 *   - large AND faint (blurry haze: biggest axis > faintSize m and opacity < faintOpacity), or
 *   - a statistical outlier: fewer than minNeighbours solid splats within `radius` m.
 * Real thin objects (lamp stems, frames) are made of many overlapping splats,
 * so they have plenty of neighbours and survive.
 */
export function findInnerFloaters(rx, ry, rz, data, scale, opts = {}) {
  const {
    minOpacity = 0.03,
    faintSize = 0.2,
    faintOpacity = 0.2,
    radius = 0.12,
    minNeighbours = 3,
    neighbourOpacity = 0.1,
  } = opts;
  const n = rx.length;
  const keep = new Uint8Array(n).fill(1);
  const reasons = { lowOpacity: 0, faintBlob: 0, isolated: 0 };

  for (let i = 0; i < n; i++) {
    const o = data.opacity[i];
    const size = Math.max(data.scale[i * 3], data.scale[i * 3 + 1], data.scale[i * 3 + 2]) * scale;
    if (o < minOpacity) { keep[i] = 0; reasons.lowOpacity++; }
    else if (size > faintSize && o < faintOpacity) { keep[i] = 0; reasons.faintBlob++; }
  }

  // Spatial hash of solid splats, cell = radius.
  const key = (x, y, z) => `${Math.floor(x / radius)},${Math.floor(y / radius)},${Math.floor(z / radius)}`;
  const cells = new Map();
  for (let i = 0; i < n; i++) {
    if (!keep[i] || data.opacity[i] < neighbourOpacity) continue;
    const k = key(rx[i], ry[i], rz[i]);
    let arr = cells.get(k);
    if (!arr) cells.set(k, (arr = []));
    arr.push(i);
  }
  const r2 = radius * radius;
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    const cx = Math.floor(rx[i] / radius), cy = Math.floor(ry[i] / radius), cz = Math.floor(rz[i] / radius);
    let count = 0;
    outer: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const arr = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (!arr) continue;
      for (const j of arr) {
        if (j === i) continue;
        const ex = rx[j] - rx[i], ey = ry[j] - ry[i], ez = rz[j] - rz[i];
        if (ex * ex + ey * ey + ez * ez <= r2 && ++count >= minNeighbours) break outer;
      }
    }
    if (count < minNeighbours) { keep[i] = 0; reasons.isolated++; }
  }
  return { keep, reasons };
}

function meanColour(idx, data) {
  let r = 0, g = 0, b = 0, w = 0;
  for (const i of idx) {
    const o = data.opacity[i];
    r += data.color[i * 3] * o; g += data.color[i * 3 + 1] * o; b += data.color[i * 3 + 2] * o; w += o;
  }
  return w > 0 ? [r / w, g / w, b / w] : null;
}

const hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const shade = (c, k) => c.map((v) => v * k);

/**
 * Works out what the scan is missing:
 *  - ceiling height (top of the walls) and a matching colour
 *  - floor colour
 *  - stretches of the room boundary with no wall scanned ("gaps"), each with
 *    a colour taken from the neighbouring real wall
 *  - a fog direction pointing at the biggest gap
 */
export function detectCover(rx, ry, rz, data, room, opts = {}) {
  const { segment = 0.3, band = [-1.2, 1.5], minGap = 0.6 } = opts;
  const n = rx.length;
  const inBox = (i) => rx[i] >= room.min[0] && rx[i] <= room.max[0] && rz[i] >= room.min[2] && rz[i] <= room.max[2];

  // Ceiling = top of the scanned walls.
  const heights = [];
  for (let i = 0; i < n; i += 3) if (data.opacity[i] > 0.3 && inBox(i)) heights.push(ry[i]);
  const ceilingY = Math.max(room.max[1], percentile(heights, 99.5));
  const wallTop = Math.min(2.2, ceilingY - 0.2);

  // Four sides of the room box: which position along it, how far inside it.
  const sides = [
    { name: 'minX', along: 'z', a0: room.min[2], a1: room.max[2], inside: (i) => rx[i] - room.min[0], at: room.min[0] },
    { name: 'maxX', along: 'z', a0: room.min[2], a1: room.max[2], inside: (i) => room.max[0] - rx[i], at: room.max[0] },
    { name: 'minZ', along: 'x', a0: room.min[0], a1: room.max[0], inside: (i) => rz[i] - room.min[2], at: room.min[2] },
    { name: 'maxZ', along: 'x', a0: room.min[0], a1: room.max[0], inside: (i) => room.max[2] - rz[i], at: room.max[2] },
  ];
  for (const s of sides) {
    s.segs = Math.max(1, Math.ceil((s.a1 - s.a0) / segment));
    s.count = new Float64Array(s.segs);
    s.members = Array.from({ length: s.segs }, () => []);
  }
  const floorIdx = [], upperIdx = [];
  for (let i = 0; i < n; i++) {
    const o = data.opacity[i];
    if (o < 0.3) continue;
    const y = ry[i];
    if (y > -0.03 && y < 0.08 && inBox(i)) floorIdx.push(i);
    for (const s of sides) {
      const d = s.inside(i);
      if (d < band[0] || d > band[1]) continue;
      const a = s.along === 'z' ? rz[i] : rx[i];
      const k = Math.floor((a - s.a0) / segment);
      if (k < 0 || k >= s.segs) continue;
      if (y > 0.3 && y < wallTop) { s.count[k] += o; s.members[k].push(i); }
      if (y > ceilingY - 0.7 && y < ceilingY - 0.1) upperIdx.push(i);
    }
  }
  const allCounts = sides.flatMap((s) => Array.from(s.count));
  const threshold = 0.15 * percentile(allCounts, 75);

  const wallIdx = sides.flatMap((s) => s.members.flat());
  const wallColour = meanColour(wallIdx, data) ?? [0.6, 0.6, 0.6];
  const gaps = [];
  for (const s of sides) {
    let k = 0;
    while (k < s.segs) {
      if (s.count[k] >= threshold) { k++; continue; }
      let e = k;
      while (e + 1 < s.segs && s.count[e + 1] < threshold) e++;
      const from = s.a0 + k * segment, to = Math.min(s.a1, s.a0 + (e + 1) * segment);
      if (to - from >= minGap) {
        // colour: real wall on the same side within 1.5 m of the gap's ends
        const near = [];
        for (let j = 0; j < s.segs; j++) {
          if (j >= k && j <= e) continue;
          const mid = s.a0 + (j + 0.5) * segment;
          if (s.count[j] >= threshold && (Math.abs(mid - from) < 1.5 || Math.abs(mid - to) < 1.5)) near.push(...s.members[j]);
        }
        const c = meanColour(near, data) ?? wallColour;
        const [x1, z1, x2, z2] = s.along === 'z' ? [s.at, from, s.at, to] : [from, s.at, to, s.at];
        gaps.push({ side: s.name, x1: +x1.toFixed(3), z1: +z1.toFixed(3), x2: +x2.toFixed(3), z2: +z2.toFixed(3), length: +(to - from).toFixed(2), color: hex(c) });
      }
      k = e + 1;
    }
  }
  // Fog: towards the middle of the BIGGEST gap, just beyond the wall. (The
  // average of several gaps can land inside the room, which would haze the
  // well-scanned middle.)
  let fog = null;
  if (gaps.length) {
    const g = gaps.reduce((a, b) => (b.length > a.length ? b : a));
    const cx = (room.min[0] + room.max[0]) / 2, cz = (room.min[2] + room.max[2]) / 2;
    const mx = (g.x1 + g.x2) / 2, mz = (g.z1 + g.z2) / 2;
    const l = Math.hypot(mx - cx, mz - cz) || 1;
    const dir = [(mx - cx) / l, (mz - cz) / l];
    // push 0.5 m outward, perpendicular to the wall
    const out = g.side === 'minX' ? [-0.5, 0] : g.side === 'maxX' ? [0.5, 0] : g.side === 'minZ' ? [0, -0.5] : [0, 0.5];
    fog = { center: [+(mx + out[0]).toFixed(3), +(mz + out[1]).toFixed(3)], dir: dir.map((v) => +v.toFixed(3)), amount: 0.35, color: hex(shade(wallColour, 0.25)) };
  }
  const ceilColour = meanColour(upperIdx, data) ?? wallColour;
  return {
    ceiling: { y: +ceilingY.toFixed(3), color: hex(shade(ceilColour, 0.92)) },
    floor: { color: hex(meanColour(floorIdx, data) ?? [0.35, 0.3, 0.25]) },
    wallColor: hex(wallColour),
    gaps,
    gapShade: 0.75,
    fog,
    stats: { coverageThreshold: +threshold.toFixed(1), sides: Object.fromEntries(sides.map((s) => [s.name, Array.from(s.count, (c) => (c >= threshold ? '#' : '.')).join('')])) },
  };
}

/** Block walk-grid cells within `margin` m of any gap so you can't walk into unscanned space. */
export function blockNearGaps(grid, gaps, margin = 0.9) {
  const { width: w, height: h, cellSize: cs, origin } = grid;
  let blocked = 0;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const px = origin[0] + (x + 0.5) * cs, pz = origin[1] + (z + 0.5) * cs;
    for (const g of gaps) {
      // distance from point to segment
      const vx = g.x2 - g.x1, vz = g.z2 - g.z1;
      const t = Math.max(0, Math.min(1, ((px - g.x1) * vx + (pz - g.z1) * vz) / (vx * vx + vz * vz || 1)));
      const d = Math.hypot(px - (g.x1 + vx * t), pz - (g.z1 + vz * t));
      if (d < margin) {
        if (!grid.blocked[z * w + x]) blocked++;
        grid.blocked[z * w + x] = 1;
        break;
      }
    }
  }
  return blocked;
}
