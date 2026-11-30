// Pure maths used by process-splat.mjs to turn an arbitrarily oriented splat
// scan into a "room frame": floor at y = 0, walls aligned with X/Z, metres.
// Everything here is deterministic and unit-tested (scripts/lib/analyze.test.ts).

export function percentile(values, p) {
  const a = Float64Array.from(values).sort();
  if (a.length === 0) return NaN;
  const idx = Math.min(a.length - 1, Math.max(0, (p / 100) * (a.length - 1)));
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const scaleV = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Jacobi eigen-decomposition of a symmetric 3x3 matrix (row-major array of 9). */
export function eigenSym3(m) {
  const a = [[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-12) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const pairs = [0, 1, 2].map((i) => ({ value: a[i][i], vector: norm([v[0][i], v[1][i], v[2][i]]) }));
  pairs.sort((x, y) => y.value - x.value); // largest first
  return pairs;
}

/** Surface normal of a flat Gaussian: its rotation-matrix column with the smallest scale. */
export function splatNormal(w, x, y, z, s0, s1, s2) {
  const cols = [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
  const s = [s0, s1, s2];
  const order = [0, 1, 2].sort((i, j) => s[i] - s[j]);
  return { normal: cols[order[0]], flatness: s[order[0]] / (s[order[1]] || 1e-9), area: s[order[1]] * s[order[2]] };
}

/** Histogram peak: returns the centre of the most populated bin in [lo, hi]. */
export function histogramPeak(values, lo, hi, binSize, weights) {
  const bins = Math.max(1, Math.ceil((hi - lo) / binSize));
  const h = new Float64Array(bins);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v < lo || v >= hi) continue;
    h[Math.floor((v - lo) / binSize)] += weights ? weights[i] : 1;
  }
  // light smoothing so a plane split across two bins still wins
  let best = 0, bestVal = -1;
  for (let i = 0; i < bins; i++) {
    const s = h[i] + 0.5 * ((h[i - 1] ?? 0) + (h[i + 1] ?? 0));
    if (s > bestVal) { bestVal = s; best = i; }
  }
  return { value: lo + (best + 0.5) * binSize, weight: bestVal };
}

/**
 * Estimate the room frame from splat data (see readSplatPly).
 * Returns rotation rows (source -> room), scale, translation and diagnostics.
 */
export function estimateRoom(data, opts = {}) {
  const {
    minOpacity = 0.5,
    maxSamples = 400_000,
    assumedHeight = 2.5,
    plausibleHeight = [2.0, 4.0],
    forceUp = null, // e.g. [0, 1, 0] to skip auto-detection
  } = opts;

  // 1. Opaque sample.
  const idx = [];
  for (let i = 0; i < data.count; i++) if (data.opacity[i] >= minOpacity) idx.push(i);
  const step = Math.max(1, Math.floor(idx.length / maxSamples));
  const sample = idx.filter((_, k) => k % step === 0);
  if (sample.length < 1000) throw new Error(`Only ${sample.length} opaque splats - is this a splat PLY?`);
  const P = (i) => [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]];

  // 2. Robust centre and radius -> floater crop sphere.
  const xs = sample.map((i) => data.position[i * 3]);
  const ys = sample.map((i) => data.position[i * 3 + 1]);
  const zs = sample.map((i) => data.position[i * 3 + 2]);
  const center = [percentile(xs, 50), percentile(ys, 50), percentile(zs, 50)];
  const dists = sample.map((i) => Math.hypot(...sub(P(i), center)));
  const r90 = percentile(dists, 90);
  const r97 = percentile(dists, 97);
  const cropRadius = Math.max(r97 * 1.35, r90 * 1.8);
  const core = sample.filter((_, k) => dists[k] <= r90);

  // 3. Manhattan frame from flat-splat normals (floor/ceiling/walls).
  const normals = [], nWeights = [];
  const M = new Float64Array(9);
  for (const i of core) {
    const r = data.rotation, s = data.scale;
    const { normal, flatness, area } = splatNormal(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3], s[i * 3], s[i * 3 + 1], s[i * 3 + 2]);
    if (flatness > 0.3) continue;
    const w = Math.min(area, 0.01) * data.opacity[i];
    normals.push(normal); nWeights.push(w);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a * 3 + b] += w * normal[a] * normal[b];
  }
  let axes;
  if (normals.length > 500) axes = eigenSym3(Array.from(M)).map((e) => e.vector);
  else {
    // Fallback: positional PCA.
    const C = new Float64Array(9);
    for (const i of core) {
      const d = sub(P(i), center);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += d[a] * d[b];
    }
    axes = eigenSym3(Array.from(C)).map((e) => e.vector);
  }

  // 4. Up = Manhattan axis with the smallest robust extent (rooms are wider than tall).
  const extentAlong = (axis) => {
    const h = core.map((i) => dot(P(i), axis));
    return percentile(h, 97) - percentile(h, 3);
  };
  let up;
  if (forceUp) up = norm(forceUp);
  else {
    const ext = axes.map(extentAlong);
    up = axes[ext.indexOf(Math.min(...ext))];
    // Refine with normals that agree within ~12 degrees.
    let acc = [0, 0, 0];
    for (let k = 0; k < normals.length; k++) {
      const d = dot(normals[k], up);
      if (Math.abs(d) > 0.978) acc = [acc[0] + normals[k][0] * nWeights[k] * Math.sign(d), acc[1] + normals[k][1] * nWeights[k] * Math.sign(d), acc[2] + normals[k][2] * nWeights[k] * Math.sign(d)];
    }
    if (Math.hypot(...acc) > 0) up = norm(acc);
  }

  // 5. Which way is up? Furniture sits on the floor, so the lower-middle band
  //    of the room holds more splats than the upper-middle band.
  const hAll = core.map((i) => dot(P(i), up));
  const lo = percentile(hAll, 3), hi = percentile(hAll, 97);
  const span = hi - lo;
  let lower = 0, upper = 0;
  for (const h of hAll) {
    const t = (h - lo) / span;
    if (t > 0.08 && t < 0.5) lower++;
    else if (t >= 0.5 && t < 0.92) upper++;
  }
  let flipped = false;
  if (!forceUp && upper > lower) { up = scaleV(up, -1); flipped = true; }

  // 6. Floor & ceiling heights: densest horizontal-surface layers.
  const horiz = [], horizW = [];
  for (let k = 0; k < normals.length; k++) if (Math.abs(dot(normals[k], up)) > 0.95) { horiz.push(k); horizW.push(nWeights[k]); }
  // heights of the horizontal splats: recompute from core indices
  const flatCore = core.filter((i) => {
    const r = data.rotation, s = data.scale;
    return splatNormal(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3], s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).flatness <= 0.3;
  });
  const hh = horiz.map((k) => dot(P(flatCore[k]), up));
  const h2 = core.map((i) => dot(P(i), up)); // heights along final up
  const lo2 = percentile(h2, 2), hi2 = percentile(h2, 98);
  const span2 = hi2 - lo2;
  const bin = span2 / 150;
  const useH = hh.length > 200 ? hh : h2;
  const useW = hh.length > 200 ? horizW : undefined;
  const floor = histogramPeak(useH, lo2 - 0.1 * span2, lo2 + 0.35 * span2, bin, useW).value;
  const ceiling = histogramPeak(useH, hi2 - 0.35 * span2, hi2 + 0.1 * span2, bin, useW).value;
  const ceilingFound = true;
  const rawHeight = ceiling - floor;

  // 7. Scale: trust the file if the height looks like a real room (Polycam is metric).
  let scale = 1, scaleEstimated = false;
  if (!(rawHeight >= plausibleHeight[0] && rawHeight <= plausibleHeight[1])) {
    scale = assumedHeight / rawHeight;
    scaleEstimated = true;
  }

  // 8. Horizontal axes: the Manhattan axis most perpendicular to up becomes X.
  //    Refined by a histogram of wall-normal angles (mod 90 degrees), which is
  //    robust even when the floor dominates the normal statistics.
  const cand = axes.map((a) => sub(a, scaleV(up, dot(a, up)))).sort((a, b) => Math.hypot(...b) - Math.hypot(...a));
  const a0 = norm(cand[0]);
  const b0 = norm(cross(up, a0));
  const BINS = 90;
  const hist = new Float64Array(BINS);
  let wallWeight = 0;
  for (let k = 0; k < normals.length; k++) {
    const n = normals[k];
    if (Math.abs(dot(n, up)) > 0.25) continue;
    let ang = Math.atan2(dot(n, b0), dot(n, a0)); // -pi..pi
    ang = ((ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2); // 0..pi/2
    hist[Math.min(BINS - 1, Math.floor((ang / (Math.PI / 2)) * BINS))] += nWeights[k];
    wallWeight += nWeights[k];
  }
  let yawOffset = 0;
  if (wallWeight > 0) {
    let bestBin = 0, bestVal = -1;
    for (let i = 0; i < BINS; i++) {
      const v = hist[i] + 0.6 * (hist[(i + 1) % BINS] + hist[(i + BINS - 1) % BINS]) + 0.25 * (hist[(i + 2) % BINS] + hist[(i + BINS - 2) % BINS]);
      if (v > bestVal) { bestVal = v; bestBin = i; }
    }
    yawOffset = ((bestBin + 0.5) / BINS) * (Math.PI / 2);
  }
  let xAxis = norm([
    a0[0] * Math.cos(yawOffset) + b0[0] * Math.sin(yawOffset),
    a0[1] * Math.cos(yawOffset) + b0[1] * Math.sin(yawOffset),
    a0[2] * Math.cos(yawOffset) + b0[2] * Math.sin(yawOffset),
  ]);
  const zAxis = norm(cross(xAxis, up));
  xAxis = norm(cross(up, zAxis));
  const rows = [xAxis, up, zAxis]; // room = rows * source

  // 9. Room-frame positions -> bounds (percentiles, ignoring floor/ceiling layers).
  const toRoom = (p) => [dot(rows[0], p) * scale, (dot(rows[1], p) - floor) * scale, dot(rows[2], p) * scale];
  const roomPts = sample.filter((_, k) => dists[k] <= cropRadius).map((i) => toRoom(P(i)));
  const height = rawHeight * scale;
  const band = roomPts.filter((p) => p[1] > 0.1 && p[1] < height - 0.1);
  const bx = band.map((p) => p[0]), bz = band.map((p) => p[2]);
  const min = [percentile(bx, 1.5), 0, percentile(bz, 1.5)];
  const max = [percentile(bx, 98.5), height, percentile(bz, 98.5)];
  // Centre the room on the origin.
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  min[0] -= cx; max[0] -= cx; min[2] -= cz; max[2] -= cz;
  const translation = [-cx, -floor * scale, -cz];

  return {
    rows, scale, scaleEstimated, flipped, translation,
    floorRaw: floor, ceilingRaw: ceiling, ceilingFound, rawHeight, height,
    crop: { center, radius: cropRadius },
    bounds: { min, max },
    samples: sample.length,
    flatNormals: normals.length,
  };
}

/** Apply the estimated transform to a source-space point. */
export function sourceToRoom(est, p) {
  const r = est.rows, s = est.scale, t = est.translation;
  return [dot(r[0], p) * s + t[0], dot(r[1], p) * s + t[1], dot(r[2], p) * s + t[2]];
}

/**
 * Build a top-down walkability grid. A cell is blocked when enough opaque
 * splats sit in the "body" height band (furniture, walls).
 */
export function buildWalkGrid(roomPoints, opacities, bounds, opts = {}) {
  const { cellSize = 0.1, bodyMin = 0.2, bodyMax = 1.7, minOpacity = 0.35, margin = 0.4, minCount } = opts;
  const ox = bounds.min[0] - margin, oz = bounds.min[2] - margin;
  const w = Math.ceil((bounds.max[0] - bounds.min[0] + 2 * margin) / cellSize);
  const h = Math.ceil((bounds.max[2] - bounds.min[2] + 2 * margin) / cellSize);
  const counts = new Float32Array(w * h);
  for (let i = 0; i < roomPoints.length; i++) {
    const p = roomPoints[i];
    if (opacities[i] < minOpacity || p[1] < bodyMin || p[1] > bodyMax) continue;
    const gx = Math.floor((p[0] - ox) / cellSize), gz = Math.floor((p[2] - oz) / cellSize);
    if (gx < 0 || gz < 0 || gx >= w || gz >= h) continue;
    counts[gz * w + gx] += opacities[i];
  }
  // Threshold relative to how dense "solid" cells are in this scan.
  const nonzero = Array.from(counts).filter((c) => c > 0);
  const threshold = minCount ?? Math.max(3, percentile(nonzero, 90) * 0.06);
  const blocked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) blocked[i] = counts[i] >= threshold ? 1 : 0;
  // Remove isolated specks (a lone floater shouldn't become an invisible wall).
  const isolated = [];
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    if (!blocked[z * w + x]) continue;
    let n = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = x + dx, nz = z + dz;
      if (nx >= 0 && nz >= 0 && nx < w && nz < h && blocked[nz * w + nx]) n++;
    }
    if (n === 0) isolated.push(z * w + x);
  }
  for (const i of isolated) blocked[i] = 0;
  const solid = blocked.slice(); // blocked by real scanned stuff (walls, furniture)
  // Outside the bounds box counts as blocked.
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const px = ox + (x + 0.5) * cellSize, pz = oz + (z + 0.5) * cellSize;
    if (px < bounds.min[0] || px > bounds.max[0] || pz < bounds.min[2] || pz > bounds.max[2]) blocked[z * w + x] = 1;
  }
  return { cellSize, origin: [ox, oz], width: w, height: h, blocked, solid, threshold };
}

/** Distance (in cells) from every cell to the nearest blocked cell (chamfer). */
export function distanceField(grid) {
  const { width: w, height: h, blocked } = grid;
  const d = new Float32Array(w * h).fill(1e9);
  for (let i = 0; i < w * h; i++) if (blocked[i]) d[i] = 0;
  const D = Math.SQRT2;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const i = z * w + x;
    if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1);
    if (z > 0) d[i] = Math.min(d[i], d[i - w] + 1);
    if (x > 0 && z > 0) d[i] = Math.min(d[i], d[i - w - 1] + D);
    if (x < w - 1 && z > 0) d[i] = Math.min(d[i], d[i - w + 1] + D);
  }
  for (let z = h - 1; z >= 0; z--) for (let x = w - 1; x >= 0; x--) {
    const i = z * w + x;
    if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
    if (z < h - 1) d[i] = Math.min(d[i], d[i + w] + 1);
    if (x < w - 1 && z < h - 1) d[i] = Math.min(d[i], d[i + w + 1] + D);
    if (x > 0 && z < h - 1) d[i] = Math.min(d[i], d[i + w - 1] + D);
  }
  return d;
}

/**
 * Pick a spawn point: open space near the middle of the room. Cells not
 * reachable from it are marked blocked so you can't end up outside.
 */
export function chooseSpawn(grid, { radius = 0.25, nearWall = true, avoid = null } = {}) {
  const { width: w, height: h, cellSize, origin } = grid;
  const d = distanceField(grid);
  const cx = w / 2, cz = h / 2;
  const maxR = Math.hypot(cx, cz);
  let best = -1, bestScore = -Infinity;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const i = z * w + x;
    const clearance = d[i] * cellSize;
    if (clearance < radius) continue;
    const score = Math.min(clearance, 1.2) - 0.6 * (Math.hypot(x - cx, z - cz) / maxR);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  if (best < 0) best = Math.floor(cz) * w + Math.floor(cx);
  const sx = best % w, sz = Math.floor(best / w);

  // Flood fill reachable cells (with body clearance) and block the rest.
  const need = radius / cellSize;
  const reach = new Uint8Array(w * h);
  const stack = [best];
  reach[best] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % w, z = (i - x) / w;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const j = nz * w + nx;
      if (reach[j] || d[j] < need) continue;
      reach[j] = 1; stack.push(j);
    }
  }
  let reachable = 0;
  for (let i = 0; i < w * h; i++) {
    if (reach[i]) reachable++;
    // Keep thin clearance cells next to reachable ones walkable (walls are handled by radius at runtime).
    else if (!grid.blocked[i] && d[i] < need) {
      const x = i % w, z = (i - x) / w;
      let near = false;
      for (let dz = -2; dz <= 2 && !near; dz++) for (let dx = -2; dx <= 2 && !near; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx >= 0 && nz >= 0 && nx < w && nz < h && reach[nz * w + nx]) near = true;
      }
      if (!near) grid.blocked[i] = 1;
    } else grid.blocked[i] = 1;
  }

  // How far you can see from (px, pz) along yaw before hitting something (metres).
  const sight = (px, pz, yaw) => {
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw); // three.js: yaw 0 looks down -Z
    let len = 0;
    for (let t = 1; t < 400; t++) {
      const x = px + dx * t * cellSize * 0.5, z = pz + dz * t * cellSize * 0.5;
      const gx = Math.floor((x - origin[0]) / cellSize), gz = Math.floor((z - origin[1]) / cellSize);
      if (gx < 0 || gz < 0 || gx >= w || gz >= h || grid.blocked[gz * w + gx]) break;
      len = t * cellSize * 0.5;
    }
    return len;
  };
  // What does a ray hit first: real scan (solid) or the empty edge of the capture?
  const hitsSolid = (px, pz, yaw, maxDist) => {
    if (!grid.solid) return true;
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    for (let t = 1; t * cellSize * 0.5 <= maxDist; t++) {
      const x = px + dx * t * cellSize * 0.5, z = pz + dz * t * cellSize * 0.5;
      const gx = Math.floor((x - origin[0]) / cellSize), gz = Math.floor((z - origin[1]) / cellSize);
      if (gx < 0 || gz < 0 || gx >= w || gz >= h) return false;
      if (grid.solid[gz * w + gx]) return true;
    }
    return false;
  };
  const centre = (i) => [origin[0] + ((i % w) + 0.5) * cellSize, origin[1] + (Math.floor(i / w) + 0.5) * cellSize];

  let spawnIdx = best;
  let yaw = 0;
  let mode = 'open';
  if (nearWall) {
    // Stand with your back near a wall, looking into the room: among reachable
    // cells 0.35-0.8 m from an obstacle, pick the one with the longest view
    // toward the middle of the walkable area.
    let mx = 0, mz = 0, n = 0;
    for (let i = 0; i < w * h; i++) if (reach[i]) { const c = centre(i); mx += c[0]; mz += c[1]; n++; }
    mx /= n || 1; mz /= n || 1;
    let bestScore = -Infinity;
    for (let i = 0; i < w * h; i++) {
      if (!reach[i]) continue;
      const clr = d[i] * cellSize;
      if (clr < Math.max(0.55, radius + 0.25) || clr > 1.1) continue;
      const [px, pz] = centre(i);
      const toMid = Math.hypot(mx - px, mz - pz);
      if (toMid < 0.5) continue;
      const look = Math.atan2(-(mx - px), -(mz - pz));
      // a little spread so we look across the room, not just at its centre
      // a real wall must be right behind you (not the unscanned edge)...
      if (!hitsSolid(px, pz, look + Math.PI, 1.0)) continue;
      let view = 0, solidAhead = 0;
      for (const off of [-0.35, 0, 0.35]) {
        const len = sight(px, pz, look + off);
        view += len;
        // ...and what you look at should be scanned surfaces, not empty space
        if (hitsSolid(px, pz, look + off, len + 0.6)) solidAhead++;
      }
      let score = view / 3 + 0.3 * toMid + 0.8 * solidAhead;
      if (avoid) {
        // face the well-captured side: away from the unscanned gap, and not right next to it
        const lx = -Math.sin(look), lz = -Math.cos(look);
        score -= 1.2 * (lx * avoid.dir[0] + lz * avoid.dir[1]);
        score -= 1.5 / (Math.hypot(px - avoid.center[0], pz - avoid.center[1]) + 0.5);
      }
      if (score > bestScore) { bestScore = score; spawnIdx = i; yaw = look; mode = 'wall'; }
    }
  }
  if (mode === 'open') {
    // Fallback: face the longest open line of sight from the open-space spawn.
    let bestLen = -1;
    const [px, pz] = centre(spawnIdx);
    for (let a = 0; a < 72; a++) {
      const y = (a / 72) * Math.PI * 2;
      const len = sight(px, pz, y);
      if (len > bestLen) { bestLen = len; yaw = y; }
    }
  }
  const spawn = centre(spawnIdx);
  return { spawn, yaw, mode, view: sight(spawn[0], spawn[1], yaw), reachableCells: reachable, clearance: d[spawnIdx] * cellSize };
}

export function encodeBits(bits) {
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) bytes[i >> 3] |= 1 << (i & 7);
  return Buffer.from(bytes).toString('base64');
}

/**
 * The room's real footprint seen from above: the largest connected patch of
 * densely-filled ground cells. Scattered floaters around a scan are thin, the
 * room itself is dense. Points are room-frame [x, y, z]. Returns a box (with
 * `margin` added) in room-frame XZ, or null if nothing dense was found.
 */
export function roomFootprint(points, { cell = 0.2, margin = 0.3, densityFraction = 0.2 } = {}) {
  if (!points.length) return null;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const p of points) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]); }
  const w = Math.max(1, Math.ceil((maxX - minX) / cell) + 1), h = Math.max(1, Math.ceil((maxZ - minZ) / cell) + 1);
  const counts = new Float64Array(w * h);
  for (const p of points) counts[Math.floor((p[2] - minZ) / cell) * w + Math.floor((p[0] - minX) / cell)]++;
  const nonzero = Array.from(counts).filter((c) => c > 0);
  const threshold = percentile(nonzero, 95) * densityFraction;
  const dense = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) dense[i] = counts[i] >= threshold ? 1 : 0;
  // largest 8-connected component, weighted by point count
  const label = new Int32Array(w * h).fill(-1);
  let best = -1, bestMass = 0, comp = 0;
  const boxes = [];
  for (let i = 0; i < w * h; i++) {
    if (!dense[i] || label[i] >= 0) continue;
    const stack = [i];
    label[i] = comp;
    let mass = 0, bx0 = w, bx1 = 0, bz0 = h, bz1 = 0;
    while (stack.length) {
      const j = stack.pop();
      mass += counts[j];
      const x = j % w, z = (j - x) / w;
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const k = nz * w + nx;
        if (dense[k] && label[k] < 0) { label[k] = comp; stack.push(k); }
      }
    }
    boxes.push([bx0, bx1, bz0, bz1]);
    if (mass > bestMass) { bestMass = mass; best = comp; }
    comp++;
  }
  if (best < 0) return null;
  const [x0, x1, z0, z1] = boxes[best];
  return {
    minX: minX + x0 * cell - margin, maxX: minX + (x1 + 1) * cell + margin,
    minZ: minZ + z0 * cell - margin, maxZ: minZ + (z1 + 1) * cell + margin,
    keptMassFraction: bestMass / points.length,
  };
}
