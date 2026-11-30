#!/usr/bin/env node
// Splat asset pipeline.
//
//   npm run splat -- --name sample --input path/or/url.ply
//   npm run splat -- --name room   --release room-scan-v1
//
// 1. prints splat count and bounds (splat-transform --stats)
// 2. estimates floor plane, up axis, scale and room bounds from splat positions
// 3. removes floaters far outside the room (sphere crop, optional GPU floater filter)
// 4. writes desktop + mobile (decimated) .spz files, each < 50 MB
// 5. writes scan.json (transform, bounds, spawn, walk grid) for the app
//
// Raw PLYs stay in .cache/ (git-ignored) and are never committed.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Matrix4, Euler, Quaternion, Vector3 } from 'three';
import { readSplatPly, filterSplatPly } from './lib/ply.mjs';
import { findInnerFloaters, detectCover, blockNearGaps, buildBackdrop, findCeilingHaze } from './lib/cover.mjs';
import { estimateRoom, sourceToRoom, buildWalkGrid, chooseSpawn, encodeBits, roomFootprint, percentile } from './lib/analyze.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 48 * 1024 * 1024; // stay safely under GitHub's 50 MB warning

const { values: args } = parseArgs({
  options: {
    name: { type: 'string', default: 'room' },
    input: { type: 'string' },
    release: { type: 'string' },
    polycam: { type: 'string' }, // public Polycam share link
    asset: { type: 'string', default: '*.ply' },
    repo: { type: 'string' },
    out: { type: 'string', default: 'apps/room/public/scans' },
    'mobile-splats': { type: 'string', default: '1200000' },
    'desktop-splats': { type: 'string' }, // optional cap (used for the tiny test fixture)
    'gpu-floaters': { type: 'boolean', default: false },
    'force-up': { type: 'string' }, // e.g. "0,1,0"
    'room-height': { type: 'string', default: '2.5' },
    'skip-convert': { type: 'boolean', default: false },
    'no-clean': { type: 'boolean', default: false }, // skip the footprint floater cleanup
    'max-blob': { type: 'string', default: '0.6' }, // metres: drop blurry splats bigger than this
    'no-inner-clean': { type: 'boolean', default: false }, // keep floaters inside the room
    'min-opacity': { type: 'string', default: '0.03' }, // drop nearly invisible splats
    'faint-size': { type: 'string', default: '0.2' }, // metres: big AND faint (< 0.2 opacity) splats are haze
    'outlier-radius': { type: 'string', default: '0.12' }, // metres
    'outlier-min': { type: 'string', default: '3' }, // neighbours needed within the radius
    'no-cover': { type: 'boolean', default: false }, // don't add ceiling / gap walls
    'no-ceiling-haze': { type: 'boolean', default: false }, // keep the smeared ceiling splats
    'haze-start': { type: 'string', default: '2.0' }, // metres: remove haze above open floor from here up
    help: { type: 'boolean', short: 'h' },
  },
});
if (args.help || (!args.input && !args.release && !args.polycam)) {
  console.log('Usage: npm run splat -- --name <scan> (--input <file|url> | --release <tag> | --polycam <share link>) [--gpu-floaters] [--mobile-splats 1200000]');
  process.exit(args.help ? 0 : 1);
}

const cacheDir = join(ROOT, '.cache', args.name);
mkdirSync(cacheDir, { recursive: true });
const st = join(ROOT, 'node_modules', '.bin', 'splat-transform');

function log(...m) { console.log('[splat]', ...m); }
function mb(bytes) { return (bytes / 1024 / 1024).toFixed(1) + ' MB'; }
function run(argv) {
  log('splat-transform', argv.join(' '));
  const r = spawnSync(st, argv, { stdio: ['ignore', 'inherit', 'inherit'], cwd: ROOT });
  if (r.status !== 0) throw new Error(`splat-transform failed (exit ${r.status})`);
}

// ---------- 1. Fetch input ----------
let input;
if (args.polycam) {
  // Same approach as KIRI Maker: read the capture's PUBLIC share record (what
  // Polycam's own web viewer reads) and download the Splat PLY it lists.
  // Only works for captures the owner has shared publicly / unlisted.
  const id = (args.polycam.match(/capture\/([A-Za-z0-9-]+)/) || [])[1];
  if (!id) throw new Error('That does not look like a Polycam capture link (…/capture/<id>)');
  const metaRes = await fetch(`https://polycam-a4a1e.firebaseio.com/share/capture/${id}.json`);
  const meta = metaRes.ok ? await metaRes.json() : null;
  if (!meta || typeof meta !== 'object') throw new Error('Polycam capture is private, deleted, or the link is wrong');
  const url = meta.splatPly;
  const md5 = meta.artifacts?.splatPly?.md5;
  if (!url) throw new Error('This Polycam capture has no Gaussian-splat PLY (is it a splat capture?)');
  input = join(cacheDir, 'source.ply');
  const have = existsSync(input) ? execFileSync('md5sum', [input]).toString().split(' ')[0] : '';
  if (have !== md5) {
    log(`Downloading Splat PLY from Polycam (${mb(meta.artifacts?.splatPly?.size ?? 0)}, ${meta.numKeyframes ?? '?'} photos) ...`);
    execFileSync('curl', ['-fL', '--retry', '4', '-o', input, url], { stdio: 'inherit' });
    const got = execFileSync('md5sum', [input]).toString().split(' ')[0];
    if (md5 && got !== md5) throw new Error(`Download corrupted (md5 ${got} != ${md5})`);
  }
  log('Polycam download verified (md5 matches the share record)');
} else if (args.release) {
  const repoArgs = args.repo ? ['--repo', args.repo] : [];
  log(`Downloading ${args.asset} from release ${args.release} ...`);
  execFileSync('gh', ['release', 'download', args.release, '-p', args.asset, '-D', cacheDir, '--clobber', ...repoArgs], { stdio: 'inherit' });
  const plys = readdirSync(cacheDir).filter((f) => f.toLowerCase().endsWith('.ply'));
  if (!plys.length) throw new Error('No .ply found in the release');
  input = join(cacheDir, plys[0]);
} else if (/^https?:\/\//.test(args.input)) {
  input = join(cacheDir, 'source.ply');
  if (!existsSync(input)) {
    log(`Downloading ${args.input} ...`);
    execFileSync('curl', ['-fL', '--retry', '4', '-o', input, args.input], { stdio: 'inherit' });
  }
} else input = resolve(args.input);
log(`Input: ${input} (${mb(statSync(input).size)})`);

// ---------- 2. Stats ----------
const statsJson = execFileSync(st, [input, '--stats', 'json', 'null'], { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const stats = JSON.parse(statsJson.slice(statsJson.indexOf('{')));
const statCols = stats.stats[0].columns;
const sd = stats.stats[0].data;
const axis = (c) => [sd.min[statCols.indexOf(c)], sd.max[statCols.indexOf(c)]];
log(`Splat count: ${stats.numGaussians.toLocaleString()}  (SH bands: ${stats.shBands})`);
log(`Bounds x ${axis('x').map((v) => v.toFixed(2)).join(' .. ')}, y ${axis('y').map((v) => v.toFixed(2)).join(' .. ')}, z ${axis('z').map((v) => v.toFixed(2)).join(' .. ')}`);

// ---------- 3. Estimate the room frame ----------
const estOpts = {
  forceUp: args['force-up'] ? args['force-up'].split(',').map(Number) : null,
  assumedHeight: Number(args['room-height']),
};
let source = input;
let data = await readSplatPly(source);
let est = estimateRoom(data, estOpts);

// ---------- 3b. Floater cleanup: keep the room's dense footprint ----------
// Photo-based scans are often wrapped in a cloud of blurry floaters. They are
// thin compared with the room, so the room is the biggest dense patch seen
// from above. Everything outside it (plus a margin), and any oversized blobs,
// is removed. Then the room frame is estimated again on the clean scan.
if (!args['no-clean']) {
  const roomPts = [];
  const all = new Array(data.count);
  for (let i = 0; i < data.count; i++) {
    const p = sourceToRoom(est, [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]]);
    all[i] = p;
    if (data.opacity[i] >= 0.5) roomPts.push(p);
  }
  const fp = roomFootprint(roomPts, { cell: 0.2, margin: 0.3 });
  if (fp) {
    const inFp = roomPts.filter((p) => p[0] >= fp.minX && p[0] <= fp.maxX && p[2] >= fp.minZ && p[2] <= fp.maxZ).map((p) => p[1]);
    const yMin = percentile(inFp, 0.5) - 0.3, yMax = percentile(inFp, 99.5) + 0.3;
    const maxBlob = Number(args['max-blob']) / est.scale; // source units
    const keep = new Uint8Array(data.count);
    let kept = 0;
    for (let i = 0; i < data.count; i++) {
      const p = all[i];
      const big = Math.max(data.scale[i * 3], data.scale[i * 3 + 1], data.scale[i * 3 + 2]) > maxBlob;
      if (!big && p[0] >= fp.minX && p[0] <= fp.maxX && p[2] >= fp.minZ && p[2] <= fp.maxZ && p[1] >= yMin && p[1] <= yMax) { keep[i] = 1; kept++; }
    }
    log(`Footprint ${(fp.maxX - fp.minX).toFixed(2)} x ${(fp.maxZ - fp.minZ).toFixed(2)} m (first-pass units); keeping ${kept.toLocaleString()} of ${data.count.toLocaleString()} splats (${((100 * kept) / data.count).toFixed(1)}%)`);
    const cleaned = join(cacheDir, 'cleaned.ply');
    await filterSplatPly(input, cleaned, (i) => keep[i] === 1);
    source = cleaned;
    data = await readSplatPly(source);
    est = estimateRoom(data, estOpts);
  } else log('Footprint cleanup: no dense area found, skipped');
}
log(`Up axis (source space): [${est.rows[1].map((v) => v.toFixed(3)).join(', ')}]${est.flipped ? ' (flipped)' : ''}`);
log(`Floor/ceiling (source units): ${est.floorRaw.toFixed(3)} / ${est.ceilingRaw.toFixed(3)}${est.ceilingFound ? '' : ' (no ceiling found: using top of walls)'} -> height ${est.rawHeight.toFixed(2)}`);
log(`Scale: ${est.scale.toFixed(4)}${est.scaleEstimated ? ' (estimated: file did not look metric)' : ' (file looks metric)'}`);
log(`Room size: ${(est.bounds.max[0] - est.bounds.min[0]).toFixed(2)} x ${(est.bounds.max[2] - est.bounds.min[2]).toFixed(2)} m, ${est.height.toFixed(2)} m tall`);
log(`Floater crop sphere: centre [${est.crop.center.map((v) => v.toFixed(2))}], radius ${est.crop.radius.toFixed(2)}`);

// ---------- 3c. Floaters INSIDE the room + what the scan is missing ----------
// Done after the room frame is fixed, so the transform doesn't move.
const toRoomColumns = (d) => {
  const rx = new Float32Array(d.count), ry = new Float32Array(d.count), rz = new Float32Array(d.count);
  for (let i = 0; i < d.count; i++) {
    const p = sourceToRoom(est, [d.position[i * 3], d.position[i * 3 + 1], d.position[i * 3 + 2]]);
    rx[i] = p[0]; ry[i] = p[1]; rz[i] = p[2];
  }
  return [rx, ry, rz];
};
let roomCols = toRoomColumns(data);
let innerStats = null;
if (!args['no-inner-clean']) {
  const f = findInnerFloaters(roomCols[0], roomCols[1], roomCols[2], data, est.scale, {
    minOpacity: Number(args['min-opacity']), faintSize: Number(args['faint-size']),
    radius: Number(args['outlier-radius']), minNeighbours: Number(args['outlier-min']),
  });
  const removed = f.reasons.lowOpacity + f.reasons.faintBlob + f.reasons.isolated;
  innerStats = { removed, ...f.reasons };
  log(`Inside-room floaters: removing ${removed.toLocaleString()} (${((100 * removed) / data.count).toFixed(1)}%): ${f.reasons.lowOpacity} nearly invisible, ${f.reasons.faintBlob} big+faint haze, ${f.reasons.isolated} isolated`);
  const finalPly = join(cacheDir, 'final.ply');
  await filterSplatPly(source, finalPly, (i) => f.keep[i] === 1);
  source = finalPly;
  data = await readSplatPly(source);
  roomCols = toRoomColumns(data);
}
// Ceiling haze: splats smeared through the air above open floor.
if (!args['no-ceiling-haze']) {
  const pre = [];
  for (let i = 0; i < data.count; i++) pre.push([roomCols[0][i], roomCols[1][i], roomCols[2][i]]);
  const preGrid = buildWalkGrid(pre, data.opacity, est.bounds, { cellSize: 0.1 });
  const heights = [];
  for (let i = 0; i < data.count; i += 3) if (data.opacity[i] > 0.3) heights.push(roomCols[1][i]);
  const ceilingY = Math.max(est.bounds.max[1], percentile(heights, 99.5));
  // "Grounded" map: columns with real stuff near the floor (5-70 cm). Furniture
  // and walls reach the floor; flakes floating in the air don't, so they can't
  // protect themselves.
  const groundGrid = buildWalkGrid(pre, data.opacity, est.bounds, { cellSize: 0.1, bodyMin: 0.05, bodyMax: 0.7 });
  // ...plus anything genuinely dense at body height (walls hung with pictures,
  // shelves): 3x the normal threshold, which scattered flakes never reach.
  const denseGrid = buildWalkGrid(pre, data.opacity, est.bounds, { cellSize: 0.1, minCount: preGrid.threshold * 3 });
  const protectGrid = { ...groundGrid, solid: groundGrid.solid.map((v, i) => v | denseGrid.solid[i]) };
  log(`Protected columns: ${groundGrid.solid.reduce((a, b) => a + b, 0)} standing on the floor, ${denseGrid.solid.reduce((a, b) => a + b, 0)} dense at body height`);
  const hzA = findCeilingHaze(roomCols[0], roomCols[1], roomCols[2], protectGrid, ceilingY, { start: Number(args['haze-start']) });
  // Second pass for the top of the room: only things that really reach that high
  // (walls, chimney breast, tall shelves) protect the splats above them.
  const tallGrid = buildWalkGrid(pre, data.opacity, est.bounds, { cellSize: 0.1, bodyMin: 1.8, bodyMax: 2.4 });
  const hzB = findCeilingHaze(roomCols[0], roomCols[1], roomCols[2], tallGrid, ceilingY, { start: 2.0, protect: 0.3 });
  // Third pass: flakes floating in open air above clear floor (from knee height up).
  // Anything standing on the floor makes its cells "solid" and is protected.
  const hzC = findCeilingHaze(roomCols[0], roomCols[1], roomCols[2], protectGrid, ceilingY, { start: 0.9, protect: 0.25 });
  const hz = { keep: hzA.keep.map((k, i) => k & hzB.keep[i] & hzC.keep[i]), removed: 0 };
  for (let i = 0; i < hz.keep.length; i++) if (!hz.keep[i]) hz.removed++;
  log(`Ceiling haze: removing ${hz.removed.toLocaleString()} splats hanging in open air (over clear floor above 0.9 m, above 2.0 m away from walls) (${((100 * hz.removed) / data.count).toFixed(1)}%)`);
  const hazePly = join(cacheDir, 'final-nohaze.ply');
  await filterSplatPly(source, hazePly, (i) => hz.keep[i] === 1);
  source = hazePly;
  data = await readSplatPly(source);
  roomCols = toRoomColumns(data);
}

let cover = null;
if (!args['no-cover']) {
  cover = detectCover(roomCols[0], roomCols[1], roomCols[2], data, est.bounds);
  log(`Ceiling at ${cover.ceiling.y} m (${cover.ceiling.color}), floor ${cover.floor.color}, walls ${cover.wallColor}`);
  for (const [side, map] of Object.entries(cover.stats.sides)) log(`  wall coverage ${side.padEnd(4)} ${map}`);
  for (const g of cover.gaps) log(`  unscanned: ${g.side} ${g.length} m from (${g.x1}, ${g.z1}) to (${g.x2}, ${g.z2}), colour ${g.color}`);
  cover.backdrop = buildBackdrop(roomCols[0], roomCols[1], roomCols[2], data, est.bounds, cover.ceiling.y);
  for (const sd of cover.backdrop.sides) log(`  backdrop ${sd.side.padEnd(4)} at ${sd.at} (${sd.width}x${sd.height} px, ${Math.round(sd.covered * 100)}% from real scan)`);
}

// Walk grid from all splats inside the crop.
const pts = [], ops = [];
for (let i = 0; i < data.count; i++) {
  const p = [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]];
  if (Math.hypot(p[0] - est.crop.center[0], p[1] - est.crop.center[1], p[2] - est.crop.center[2]) > est.crop.radius) continue;
  pts.push(sourceToRoom(est, p)); ops.push(data.opacity[i]);
}
const grid = buildWalkGrid(pts, ops, est.bounds, { cellSize: 0.1 });
if (cover?.gaps.length) log(`Blocked ${blockNearGaps(grid, cover.gaps, 0.5)} walk cells next to unscanned walls`);
const spawn = chooseSpawn(grid, { radius: 0.3, avoid: cover?.fog ?? null });
const blockedCount = grid.blocked.reduce((a, b) => a + b, 0);
log(`Walk grid ${grid.width}x${grid.height} @ ${grid.cellSize} m, threshold ${grid.threshold.toFixed(2)}, ${spawn.reachableCells} walkable cells, ${blockedCount} blocked`);
log(`Spawn (${spawn.mode}) at [${spawn.spawn.map((v) => v.toFixed(2))}], ${spawn.clearance.toFixed(2)} m from the nearest obstacle, facing ${(spawn.yaw * 180 / Math.PI).toFixed(0)} deg with ${spawn.view.toFixed(1)} m clear view`);

// Transform as three.js position / Euler(XYZ) / uniform scale.
const r = est.rows;
const m = new Matrix4().set(r[0][0], r[0][1], r[0][2], 0, r[1][0], r[1][1], r[1][2], 0, r[2][0], r[2][1], r[2][2], 0, 0, 0, 0, 1);
const q = new Quaternion().setFromRotationMatrix(m);
const e = new Euler().setFromQuaternion(q, 'XYZ');
const deg = (v) => +((v * 180) / Math.PI).toFixed(3);

// ---------- 4. Convert ----------
const outDir = join(ROOT, args.out, args.name);
mkdirSync(outDir, { recursive: true });
const c = est.crop;
const cropArgs = source === input ? ['-N', '-S', `${c.center.join(',')},${c.radius}`] : ['-N'];
if (args['gpu-floaters']) {
  // voxel size in source units = 5 cm in the room
  cropArgs.push('-F', `${(0.05 / est.scale).toFixed(4)},0.1,0.004`);
}

function convert(file, extra, decimateTo) {
  const out = join(outDir, file);
  if (!args['skip-convert']) {
    if (decimateTo) {
      // splat-transform only decimates into a .ply, so go via the cache.
      const tmp = join(cacheDir, file.replace(/\.spz$/, '.decimated.ply'));
      run(['--no-tty', '-w', source, ...cropArgs, ...extra, '-d', String(decimateTo), tmp]);
      run(['--no-tty', '-w', tmp, out]);
    } else run(['--no-tty', '-w', source, ...cropArgs, ...extra, out]);
  }
  return statSync(out).size;
}
const files = {};
// Desktop: full detail, drop SH bands only if needed to fit under the limit.
const desktopTarget = args['desktop-splats'] ? Math.min(Number(args['desktop-splats']), data.total) : 0;
for (const sh of [3, 2, 1, 0]) {
  const size = convert('desktop.spz', sh < 3 ? ['-H', String(sh)] : [], desktopTarget);
  log(`desktop.spz (SH ${sh}): ${mb(size)}`);
  files.desktop = { url: 'desktop.spz', bytes: size, sh };
  if (size <= MAX_BYTES) break;
}
const mobileTarget = Math.min(Number(args['mobile-splats']), data.total);
for (const sh of [1, 0]) {
  const size = convert('mobile.spz', ['-H', String(sh)], mobileTarget < data.total ? mobileTarget : 0);
  log(`mobile.spz (SH ${sh}, ${mobileTarget.toLocaleString()} splats): ${mb(size)}`);
  files.mobile = { url: 'mobile.spz', bytes: size, sh, splats: mobileTarget };
  if (size <= MAX_BYTES) break;
}
if (files.desktop.bytes > MAX_BYTES || files.mobile.bytes > MAX_BYTES) throw new Error('Output still over 48 MB');

// ---------- 5. scan.json ----------
const scanPath = join(outDir, 'scan.json');
const previous = existsSync(scanPath) ? JSON.parse(readFileSync(scanPath, 'utf8')) : null;
const inset = 0.3;
const scan = {
  $comment: 'Generated by scripts/process-splat.mjs. Tweak live with ?debug, then use "Copy config JSON" and paste it here.',
  name: args.name,
  generatedAt: new Date().toISOString(),
  source: { file: input.split('/').pop(), splats: stats.numGaussians, afterCleanup: data.total, shBands: stats.shBands },
  files,
  transform: {
    position: est.translation.map((v) => +v.toFixed(4)),
    rotationDeg: [deg(e.x), deg(e.y), deg(e.z)],
    scale: +est.scale.toFixed(5),
  },
  estimate: {
    upAxisSource: r[1].map((v) => +v.toFixed(4)), flipped: est.flipped,
    scaleEstimated: est.scaleEstimated, heightMetres: +est.height.toFixed(3),
  },
  room: {
    min: est.bounds.min.map((v) => +v.toFixed(3)),
    max: est.bounds.max.map((v) => +v.toFixed(3)),
  },
  cleanup: innerStats,
  cover: cover && {
    // The backdrop (colour-matched box around the room) replaces the older flat stand-ins,
    // which stay available in ?debug for comparison.
    backdrop: cover.backdrop ? { enabled: true, ...cover.backdrop } : null,
    ceiling: { enabled: !cover.backdrop, ...cover.ceiling },
    floor: { enabled: !cover.backdrop, ...cover.floor },
    gapWalls: { enabled: !cover.backdrop, shade: cover.gapShade, walls: cover.gaps },
    // the haze is off by default now that the backdrop covers the gaps (toggle in ?debug)
    fog: cover.fog ? { ...cover.fog, enabled: false } : null,
  },
  camera: {
    eyeHeight: previous?.camera?.eyeHeight ?? 1.6,
    radius: Math.max(0.3, previous?.camera?.radius ?? 0.3),
    inset: previous?.camera?.inset ?? inset,
    spawn: spawn.spawn.map((v) => +v.toFixed(3)),
    yawDeg: +deg(spawn.yaw).toFixed(1),
    fov: previous?.camera?.fov ?? 70,
  },
  collision: {
    mode: 'grid',
    cellSize: grid.cellSize,
    origin: grid.origin.map((v) => +v.toFixed(4)),
    width: grid.width,
    height: grid.height,
    blocked: encodeBits(grid.blocked),
  },
};
writeFileSync(scanPath, JSON.stringify(scan, null, 2) + '\n');
log(`Wrote ${scanPath}`);
