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
    fog = { enabled: false, center: [+(mx + out[0]).toFixed(3), +(mz + out[1]).toFixed(3)], dir: dir.map((v) => +v.toFixed(3)), amount: 0.22, color: hex(shade(wallColour, 0.6)) };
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

// ---------------------------------------------------------------------------
// Backdrop: colour maps for a box enclosing the room (4 walls, floor, ceiling),
// continued from the real scan into holes and unscanned areas.

/** Fill empty cells (weight 0) by repeatedly averaging filled neighbours. Returns distance-to-data in cells. */
export function inpaint(rgb, weight, w, h) {
  const dist = new Float32Array(w * h).fill(Infinity);
  for (let i = 0; i < w * h; i++) if (weight[i] > 0) dist[i] = 0;
  let filled = weight.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
  if (!filled) return dist;
  const known = Uint8Array.from(weight, (v) => (v > 0 ? 1 : 0));
  for (let pass = 1; filled < w * h && pass < w + h + 5; pass++) {
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (known[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!known[j]) continue;
        const k = dx && dy ? 0.7 : 1;
        r += rgb[j * 3] * k; g += rgb[j * 3 + 1] * k; b += rgb[j * 3 + 2] * k; n += k;
      }
      if (n) add.push([i, r / n, g / n, b / n]);
    }
    for (const [i, r, g, b] of add) { rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b; known[i] = 1; dist[i] = pass; filled++; }
  }
  return dist;
}

export function boxBlur(rgb, w, h, radius = 1, passes = 2) {
  const tmp = new Float32Array(rgb.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
        const nx = Math.min(w - 1, Math.max(0, x + dx)), ny = Math.min(h - 1, Math.max(0, y + dy));
        const j = ny * w + nx;
        r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; n++;
      }
      const i = y * w + x;
      tmp[i * 3] = r / n; tmp[i * 3 + 1] = g / n; tmp[i * 3 + 2] = b / n;
    }
    rgb.set(tmp);
  }
}

const toB64 = (rgb) => Buffer.from(Uint8Array.from(rgb, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255))).toString('base64');

/**
 * Builds the backdrop maps. `room` is the bounds box, `ceilingY` the ceiling height.
 * shadowDepth: how dark unscanned stretches get (0 = not at all, 1 = black).
 */
export function buildBackdrop(rx, ry, rz, data, room, ceilingY, opts = {}) {
  const { cell = 0.15, shadowDepth = 0.18, shadowReach = 5 } = opts;
  const n = rx.length;
  const sides = [
    { name: 'minX', a0: room.min[2], a1: room.max[2], out: (i) => room.min[0] - rx[i], along: (i) => rz[i], at: room.min[0], axis: 'x', sign: -1 },
    { name: 'maxX', a0: room.min[2], a1: room.max[2], out: (i) => rx[i] - room.max[0], along: (i) => rz[i], at: room.max[0], axis: 'x', sign: 1 },
    { name: 'minZ', a0: room.min[0], a1: room.max[0], out: (i) => room.min[2] - rz[i], along: (i) => rx[i], at: room.min[2], axis: 'z', sign: -1 },
    { name: 'maxZ', a0: room.min[0], a1: room.max[0], out: (i) => rz[i] - room.max[2], along: (i) => rx[i], at: room.max[2], axis: 'z', sign: 1 },
  ];
  const result = { cell, sides: [], floor: null, ceiling: null };
  const rows = Math.max(2, Math.ceil(ceilingY / cell));
  for (const s of sides) {
    // How far outside the box the real wall reaches here -> put the backdrop just behind it.
    const outs = [];
    for (let i = 0; i < n; i += 2) {
      if (data.opacity[i] < 0.3) continue;
      const o = s.out(i);
      if (o > -1.5 && o < 1.5 && ry[i] > 0.2 && ry[i] < ceilingY) outs.push(o);
    }
    outs.sort((a, b) => a - b);
    const p98 = outs.length ? outs[Math.floor(outs.length * 0.98)] : 0;
    const offset = Math.min(1.2, Math.max(0.15, p98 + 0.1));
    // Pad the ends so the four walls meet in the corners.
    const a0 = s.a0 - 1.3, a1 = s.a1 + 1.3;
    const cols = Math.max(2, Math.ceil((a1 - a0) / cell));
    // pass 1: outermost surface per cell (the wall, not the furniture in front of it)
    const maxOut = new Float32Array(cols * rows).fill(-Infinity);
    const cellOf = (i) => {
      const c = Math.floor((s.along(i) - a0) / cell), r = Math.floor(ry[i] / cell);
      return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
    };
    for (let i = 0; i < n; i++) {
      if (data.opacity[i] < 0.25) continue;
      const o = s.out(i);
      if (o < -1.5 || o > offset) continue;
      const k = cellOf(i);
      if (k >= 0 && o > maxOut[k]) maxOut[k] = o;
    }
    // pass 2: average colour of splats near that surface
    const rgb = new Float32Array(cols * rows * 3), wgt = new Float32Array(cols * rows);
    for (let i = 0; i < n; i++) {
      if (data.opacity[i] < 0.25) continue;
      const o = s.out(i);
      if (o < -1.5 || o > offset) continue;
      const k = cellOf(i);
      if (k < 0 || o < maxOut[k] - 0.2) continue;
      const wt = data.opacity[i];
      rgb[k * 3] += data.color[i * 3] * wt; rgb[k * 3 + 1] += data.color[i * 3 + 1] * wt; rgb[k * 3 + 2] += data.color[i * 3 + 2] * wt; wgt[k] += wt;
    }
    for (let k = 0; k < cols * rows; k++) if (wgt[k] > 0) { rgb[k * 3] /= wgt[k]; rgb[k * 3 + 1] /= wgt[k]; rgb[k * 3 + 2] /= wgt[k]; }
    // drop very sparse cells (single stray splats) before filling
    for (let k = 0; k < cols * rows; k++) if (wgt[k] > 0 && wgt[k] < 0.6) wgt[k] = 0;
    // plain wall colour for this side: brighter half of the real wall cells (paint, not furniture)
    const lums = [];
    for (let k = 0; k < cols * rows; k++) if (wgt[k] > 0) lums.push([0.3 * rgb[k * 3] + 0.59 * rgb[k * 3 + 1] + 0.11 * rgb[k * 3 + 2], k]);
    lums.sort((a, b) => a[0] - b[0]);
    const paint = [0, 0, 0];
    const upper = lums.slice(Math.floor(lums.length * 0.5));
    for (const [, k] of upper) { paint[0] += rgb[k * 3]; paint[1] += rgb[k * 3 + 1]; paint[2] += rgb[k * 3 + 2]; }
    const np = Math.max(1, upper.length);
    paint[0] /= np; paint[1] /= np; paint[2] /= np;
    if (!upper.length) paint.splice(0, 3, 0.55, 0.52, 0.46);
    const dist = inpaint(rgb, wgt, cols, rows);
    // Unscanned areas: blend into a plain painted wall (with a skirting board and
    // a slightly shaded top), gently darker the further from real data.
    for (let k = 0; k < cols * rows; k++) {
      const t = Math.min(1, (Number.isFinite(dist[k]) ? dist[k] : shadowReach) / shadowReach);
      const e = t * t * (3 - 2 * t);
      const row = Math.floor(k / cols);
      const y = (row + 0.5) * cell;
      let plain = 1;
      if (y < 0.12) plain = 0.62;                       // skirting board shadow line
      else if (y > ceilingY - 0.2) plain = 0.9;         // under the cornice
      for (let c = 0; c < 3; c++) {
        const flat = paint[c] * plain;
        rgb[k * 3 + c] = (rgb[k * 3 + c] * (1 - e) + flat * e) * (1 - shadowDepth * e);
      }
    }
    boxBlur(rgb, cols, rows, 1, 1);
    const at = s.at + s.sign * offset;
    result.sides.push({
      side: s.name, axis: s.axis, at: +at.toFixed(3), from: +a0.toFixed(3), to: +a1.toFixed(3),
      width: cols, height: rows, rgb: toB64(rgb), paint: hex(paint),
      covered: +(wgt.reduce((a, v) => a + (v > 0 ? 1 : 0), 0) / (cols * rows)).toFixed(2),
    });
  }
  // floor + ceiling: top-down maps over the whole enclosure
  const x0 = Math.min(...result.sides.filter((s) => s.side === 'minX').map((s) => s.at)), x1 = Math.max(...result.sides.filter((s) => s.side === 'maxX').map((s) => s.at));
  const z0 = Math.min(...result.sides.filter((s) => s.side === 'minZ').map((s) => s.at)), z1 = Math.max(...result.sides.filter((s) => s.side === 'maxZ').map((s) => s.at));
  const top = (yMin, yMax, darken, shadow, { blurPasses = 3, toMean = 0, minLum = 0, targetLum = 0 } = {}) => {
    const fc = 0.1, w = Math.ceil((x1 - x0) / fc), h = Math.ceil((z1 - z0) / fc);
    const rgb = new Float32Array(w * h * 3), wgt = new Float32Array(w * h);
    for (let i = 0; i < n; i++) {
      if (data.opacity[i] < 0.3 || ry[i] < yMin || ry[i] > yMax) continue;
      const cx = Math.floor((rx[i] - x0) / fc), cz = Math.floor((rz[i] - z0) / fc);
      if (cx < 0 || cz < 0 || cx >= w || cz >= h) continue;
      const k = cz * w + cx, wt = data.opacity[i];
      rgb[k * 3] += data.color[i * 3] * wt; rgb[k * 3 + 1] += data.color[i * 3 + 1] * wt; rgb[k * 3 + 2] += data.color[i * 3 + 2] * wt; wgt[k] += wt;
    }
    for (let k = 0; k < w * h; k++) if (wgt[k] > 0) { rgb[k * 3] /= wgt[k]; rgb[k * 3 + 1] /= wgt[k]; rgb[k * 3 + 2] /= wgt[k]; }
    for (let k = 0; k < w * h; k++) if (wgt[k] > 0 && wgt[k] < 0.6) wgt[k] = 0;
    const dist = inpaint(rgb, wgt, w, h);
    for (let k = 0; k < w * h; k++) {
      const t = Math.min(1, (Number.isFinite(dist[k]) ? dist[k] : 12) / 12);
      const f = darken * (1 - shadow * t * t * (3 - 2 * t));
      rgb[k * 3] *= f; rgb[k * 3 + 1] *= f; rgb[k * 3 + 2] *= f;
    }
    // optional: pull towards the mean colour (smooth ceiling) and lift near-black (floor)
    let mr = 0, mg = 0, mb = 0;
    for (let k = 0; k < w * h; k++) { mr += rgb[k * 3]; mg += rgb[k * 3 + 1]; mb += rgb[k * 3 + 2]; }
    mr /= w * h; mg /= w * h; mb /= w * h;
    const meanLum = 0.3 * mr + 0.59 * mg + 0.11 * mb;
    for (let k = 0; k < w * h; k++) {
      const lum = 0.3 * rgb[k * 3] + 0.59 * rgb[k * 3 + 1] + 0.11 * rgb[k * 3 + 2];
      const lift = minLum > 0 && lum < minLum * meanLum ? Math.min(1, (minLum * meanLum - lum) / (minLum * meanLum)) : 0;
      const t = Math.max(toMean, lift * 0.8);
      rgb[k * 3] += (mr - rgb[k * 3]) * t; rgb[k * 3 + 1] += (mg - rgb[k * 3 + 1]) * t; rgb[k * 3 + 2] += (mb - rgb[k * 3 + 2]) * t;
    }
    boxBlur(rgb, w, h, blurPasses > 3 ? 2 : 1, blurPasses);
    if (targetLum > 0) {
      // a fill that is darker than the real surface reads as a hole: lift it
      let L = 0;
      for (let k = 0; k < w * h; k++) L += 0.3 * rgb[k * 3] + 0.59 * rgb[k * 3 + 1] + 0.11 * rgb[k * 3 + 2];
      L /= w * h;
      if (L < targetLum && L > 0) { const g = targetLum / L; for (let k = 0; k < rgb.length; k++) rgb[k] = Math.min(1, rgb[k] * g); }
    }
    return { x0: +x0.toFixed(3), z0: +z0.toFixed(3), x1: +x1.toFixed(3), z1: +z1.toFixed(3), width: w, height: h, rgb: toB64(rgb) };
  };
  result.floor = { y: -0.02, ...top(-0.06, 0.12, 0.95, 0.2, { minLum: 0.7, targetLum: 0.24 }) };
  // ceiling: colour from the top of the walls, continued inwards, a little darker in the middle
  result.ceiling = { y: +ceilingY.toFixed(3), ...top(ceilingY - 0.45, ceilingY + 0.3, 0.92, 0.15, { blurPasses: 5, toMean: 0.55 }) };
  return result;
}

/**
 * Ceiling haze: white ceilings are hard to reconstruct, so their splats often
 * end up smeared through the air above the room. Remove splats higher than
 * `start` m that hang over OPEN floor (no wall or furniture below, after
 * dilating by `protect` m), except a thin layer right at the ceiling.
 * Returns a keep mask.
 */
export function findCeilingHaze(rx, ry, rz, grid, ceilingY, opts = {}) {
  const { start = 2.0, keepTop = 0.12, protect = 0.4 } = opts;
  const { width: w, height: h, cellSize: cs, origin } = grid;
  const solid = grid.solid ?? grid.blocked;
  // dilate solid cells so splats on/near walls and tall furniture are kept
  const r = Math.ceil(protect / cs);
  const near = new Uint8Array(w * h);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    if (!solid[z * w + x]) continue;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, nz = z + dz;
      if (nx >= 0 && nz >= 0 && nx < w && nz < h && dx * dx + dz * dz <= r * r) near[nz * w + nx] = 1;
    }
  }
  const n = rx.length;
  const keep = new Uint8Array(n).fill(1);
  let removed = 0;
  for (let i = 0; i < n; i++) {
    const y = ry[i];
    if (y < start || y > ceilingY - keepTop) continue;
    const gx = Math.floor((rx[i] - origin[0]) / cs), gz = Math.floor((rz[i] - origin[1]) / cs);
    if (gx < 0 || gz < 0 || gx >= w || gz >= h) continue; // outside: leave to the other filters
    if (near[gz * w + gx]) continue;
    keep[i] = 0; removed++;
  }
  return { keep, removed };
}
