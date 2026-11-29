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
import { readSplatPly } from './lib/ply.mjs';
import { estimateRoom, sourceToRoom, buildWalkGrid, chooseSpawn, encodeBits } from './lib/analyze.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 48 * 1024 * 1024; // stay safely under GitHub's 50 MB warning

const { values: args } = parseArgs({
  options: {
    name: { type: 'string', default: 'room' },
    input: { type: 'string' },
    release: { type: 'string' },
    asset: { type: 'string', default: '*.ply' },
    repo: { type: 'string' },
    out: { type: 'string', default: 'apps/room/public/scans' },
    'mobile-splats': { type: 'string', default: '1200000' },
    'desktop-splats': { type: 'string' }, // optional cap (used for the tiny test fixture)
    'gpu-floaters': { type: 'boolean', default: false },
    'force-up': { type: 'string' }, // e.g. "0,1,0"
    'room-height': { type: 'string', default: '2.5' },
    'skip-convert': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h' },
  },
});
if (args.help || (!args.input && !args.release)) {
  console.log('Usage: npm run splat -- --name <scan> (--input <file|url> | --release <tag>) [--gpu-floaters] [--mobile-splats 1200000]');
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
if (args.release) {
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
const cols = stats.stats[0].columns;
const sd = stats.stats[0].data;
const axis = (c) => [sd.min[cols.indexOf(c)], sd.max[cols.indexOf(c)]];
log(`Splat count: ${stats.numGaussians.toLocaleString()}  (SH bands: ${stats.shBands})`);
log(`Bounds x ${axis('x').map((v) => v.toFixed(2)).join(' .. ')}, y ${axis('y').map((v) => v.toFixed(2)).join(' .. ')}, z ${axis('z').map((v) => v.toFixed(2)).join(' .. ')}`);

// ---------- 3. Estimate the room frame ----------
const stride = Math.max(1, Math.round(stats.numGaussians / 1_500_000));
const data = await readSplatPly(input, { stride });
const est = estimateRoom(data, {
  forceUp: args['force-up'] ? args['force-up'].split(',').map(Number) : null,
  assumedHeight: Number(args['room-height']),
});
log(`Up axis (source space): [${est.rows[1].map((v) => v.toFixed(3)).join(', ')}]${est.flipped ? ' (flipped)' : ''}`);
log(`Floor/ceiling (source units): ${est.floorRaw.toFixed(3)} / ${est.ceilingRaw.toFixed(3)} -> height ${est.rawHeight.toFixed(2)}`);
log(`Scale: ${est.scale.toFixed(4)}${est.scaleEstimated ? ' (estimated: file did not look metric)' : ' (file looks metric)'}`);
log(`Room size: ${(est.bounds.max[0] - est.bounds.min[0]).toFixed(2)} x ${(est.bounds.max[2] - est.bounds.min[2]).toFixed(2)} m, ${est.height.toFixed(2)} m tall`);
log(`Floater crop sphere: centre [${est.crop.center.map((v) => v.toFixed(2))}], radius ${est.crop.radius.toFixed(2)}`);

// Walk grid from all (strided) splats inside the crop.
const pts = [], ops = [];
for (let i = 0; i < data.count; i++) {
  const p = [data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]];
  if (Math.hypot(p[0] - est.crop.center[0], p[1] - est.crop.center[1], p[2] - est.crop.center[2]) > est.crop.radius) continue;
  pts.push(sourceToRoom(est, p)); ops.push(data.opacity[i]);
}
const grid = buildWalkGrid(pts, ops, est.bounds, { cellSize: 0.1 });
const spawn = chooseSpawn(grid, { radius: 0.25 });
const blockedCount = grid.blocked.reduce((a, b) => a + b, 0);
log(`Walk grid ${grid.width}x${grid.height} @ ${grid.cellSize} m, threshold ${grid.threshold.toFixed(2)}, ${spawn.reachableCells} walkable cells, ${blockedCount} blocked`);
log(`Spawn at [${spawn.spawn.map((v) => v.toFixed(2))}], clearance ${spawn.clearance.toFixed(2)} m`);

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
const cropArgs = ['-N', '-S', `${c.center.join(',')},${c.radius}`];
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
      run(['--no-tty', '-w', input, ...cropArgs, ...extra, '-d', String(decimateTo), tmp]);
      run(['--no-tty', '-w', tmp, out]);
    } else run(['--no-tty', '-w', input, ...cropArgs, ...extra, out]);
  }
  return statSync(out).size;
}
const files = {};
// Desktop: full detail, drop SH bands only if needed to fit under the limit.
const desktopTarget = args['desktop-splats'] ? Math.min(Number(args['desktop-splats']), stats.numGaussians) : 0;
for (const sh of [3, 2, 1, 0]) {
  const size = convert('desktop.spz', sh < 3 ? ['-H', String(sh)] : [], desktopTarget);
  log(`desktop.spz (SH ${sh}): ${mb(size)}`);
  files.desktop = { url: 'desktop.spz', bytes: size, sh };
  if (size <= MAX_BYTES) break;
}
const mobileTarget = Math.min(Number(args['mobile-splats']), stats.numGaussians);
for (const sh of [1, 0]) {
  const size = convert('mobile.spz', ['-H', String(sh)], mobileTarget < stats.numGaussians ? mobileTarget : 0);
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
  source: { file: input.split('/').pop(), splats: stats.numGaussians, shBands: stats.shBands },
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
  camera: {
    eyeHeight: previous?.camera?.eyeHeight ?? 1.6,
    radius: previous?.camera?.radius ?? 0.25,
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
