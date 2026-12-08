// Chaos Clash model pipeline (run: npm run models)
//   apps/chaos-clash/assets-src/models/*.glb (Tripo sources, never modified)
//   -> apps/chaos-clash/public/models/<name>.high.glb + <name>.low.glb + manifest.json
//
// For every model: face +Z, feet at the origin, height 1 -> weld + simplify to a
// triangle budget (two levels of detail) -> auto-rig (a few bones written as a
// per-vertex `_SKIN` attribute = [bone, weight]; the game animates them in the
// vertex shader, so many units still draw in one call) -> textures resized and
// re-encoded as WebP (1024 high / 512 low) -> meshopt compression.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = process.argv[2];
const OUT = process.argv[3];
const ONLY = process.argv[4] ?? null;

/** bones (index in the _SKIN attribute) */
export const BONE = { none: 0, legL: 1, legR: 2, armL: 3, armR: 4, head: 5, tail: 6, rotor0: 6, rotor1: 7, rotor2: 8, rotor3: 9 };

// budgets are triangles [high, low]
const MODELS = {
  'scrap-bot': { kind: 'scrapBot', rig: 'humanoid', budget: [10000, 4000] },
  'street-brawler': { kind: 'streetBrawler', rig: 'humanoid', budget: [10000, 4000] },
  'hacker': { kind: 'hacker', rig: 'humanoid', budget: [10000, 4000] },
  'mech-titan': { kind: 'mechTitan', rig: 'humanoid', budget: [16000, 6000] },
  'raptor-rider': { kind: 'raptorRider', rig: 'raptor', budget: [12000, 5000] },
  'laser-drone': { kind: 'laserDrone', rig: 'drone', budget: [8000, 3000] },
  'alien-swarm': { kind: 'alienSwarm', rig: 'alien', budget: [3000, 1200] },
  'goo-monster': { kind: 'gooMonster', rig: 'goo', budget: [8000, 3000] },
  'turret': { kind: 'turret', rig: 'turret', budget: [12000, 5000] },
  'side-tower': { kind: 'sideTower', rig: 'tower', budget: [16000, 6000] },
  'main-tower': { kind: 'mainTower', rig: 'tower', budget: [18000, 7000] },
  // faces sideways in the file: an extra quarter turn so the head points +Z
  'storm-wyrm': { kind: 'stormWyrm', rig: 'wyrm', budget: [18000, 7000], yaw: 90 },
  'void-colossus': { kind: 'voidColossus', rig: 'humanoid', budget: [16000, 6000] },
  'raven-queen': { kind: 'ravenQueen', rig: 'humanoid', budget: [12000, 5000] },
  // Update C: used as soon as the source file is dropped in assets-src/models (until then the
  // code-built model is drawn). Four-legged animals use the raptor rig (legs, head, tail).
  'sabre-tooth': { kind: 'sabreTooth', rig: 'raptor', budget: [12000, 5000], optional: true },
  'ninja-frog': { kind: 'ninjaFrog', rig: 'humanoid', budget: [10000, 4000], optional: true },
  'boom-box': { kind: 'boomBox', rig: 'none', budget: [10000, 4000], optional: true },
  'jetpack-chimp': { kind: 'jetpackChimp', rig: 'humanoid', budget: [10000, 4000], optional: true },
  'woolly-mammoth': { kind: 'woollyMammoth', rig: 'raptor', budget: [16000, 6000], optional: true },
  'thunder-rhino': { kind: 'thunderRhino', rig: 'raptor', budget: [14000, 5000], optional: true },
  'phoenix': { kind: 'phoenix', rig: 'wyrm', budget: [14000, 5000], optional: true },
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

function prim(doc) {
  const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  return p;
}

/** face +Z (the files face +X), feet on the ground, height 1, centred */
function normalise(doc, pitchDeg = 0, yawDeg = 0) {
  const p = prim(doc);
  const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL');
  const a = pos.getArray(), n = nor?.getArray();
  // rotate -90° about Y: (x, z) -> (-z, x)
  for (const arr of [a, n].filter(Boolean)) for (let i = 0; i < arr.length; i += 3) { const x = arr[i], z = arr[i + 2]; arr[i] = -z; arr[i + 2] = x; }
  if (yawDeg) {
    // extra turn about Y for files that face another way: (x, z) -> (x cos + z sin, -x sin + z cos)
    const t = (yawDeg * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t);
    for (const arr of [a, n].filter(Boolean)) for (let i = 0; i < arr.length; i += 3) { const x = arr[i], z = arr[i + 2]; arr[i] = x * c + z * sn; arr[i + 2] = -x * sn + z * c; }
  }
  if (pitchDeg) {
    // tip back about X: the back (-Z) rises
    const t = (pitchDeg * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t);
    for (const arr of [a, n].filter(Boolean)) for (let i = 0; i < arr.length; i += 3) { const y = arr[i + 1], z = arr[i + 2]; arr[i + 1] = y * c - z * sn; arr[i + 2] = y * sn + z * c; }
  }
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], a[i + k]); mx[k] = Math.max(mx[k], a[i + k]); }
  const h = mx[1] - mn[1], cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - cx) / h; a[i + 1] = (a[i + 1] - mn[1]) / h; a[i + 2] = (a[i + 2] - cz) / h; }
  pos.setArray(a); if (nor) nor.setArray(n);
  // the node may carry a transform: bake identity
  for (const node of doc.getRoot().listNodes()) { node.setTranslation([0, 0, 0]); node.setRotation([0, 0, 0, 1]); node.setScale([1, 1, 1]); }
  return { width: (mx[0] - mn[0]) / h, depth: (mx[2] - mn[2]) / h, srcHeight: h };
}

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const median = (xs) => { const s = [...xs].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** vertices in a horizontal slice */
function slice(a, y, half = 0.008) {
  const out = [];
  for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 1] - y) < half) out.push(i / 3);
  return out;
}

/** biggest gap in sorted values within [lo, hi] -> [start, end] */
function biggestGap(values, lo, hi) {
  const v = values.filter((x) => x >= lo && x <= hi).sort((p, q) => p - q);
  let best = [0, 0];
  for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] > best[1] - best[0]) best = [v[i - 1], v[i]];
  return best;
}

/** Skeletons (joints measured once from front/side views, in the normalised space:
 *  height 1, facing +Z, x = the character's left). Skin weights are automatic:
 *  every vertex follows its nearest bone segment, fading near the joint. */
const SKELETONS = {
  'scrap-bot': { hip: [0.135, 0.21], shoulderL: [0.24, 0.5], handL: [0.38, 0.24], shoulderR: [-0.24, 0.5], handR: [-0.41, 0.28], neck: 0.56, top: 1.0 },
  'street-brawler': { hip: [0.11, 0.4], shoulderL: [0.22, 0.74], handL: [0.32, 0.38], shoulderR: [-0.22, 0.74], handR: [-0.32, 0.38], neck: 0.81, top: 1.0 },
  'hacker': { hip: [0.125, 0.33], shoulderL: [0.25, 0.54], handL: [0.29, 0.4], shoulderR: [-0.25, 0.54], handR: [-0.29, 0.4], neck: 0.64, top: 1.0 },
  'mech-titan': { hip: [0.16, 0.38], shoulderL: [0.3, 0.72], handL: [0.35, 0.38], shoulderR: [-0.3, 0.72], handR: [-0.35, 0.38], neck: 0.76, top: 0.92, headReach: 0.55 },
  // giant: shoulders wide and high, the head sunk between them
  'void-colossus': { hip: [0.13, 0.42], shoulderL: [0.38, 0.82], handL: [0.5, 0.35], shoulderR: [-0.38, 0.82], handR: [-0.5, 0.35], neck: 0.9, top: 1.0, headReach: 0.5 },
  // the "arms" run out along the wings (they flap), the legs barely move (a long gown)
  'raven-queen': { hip: [0.05, 0.1], shoulderL: [0.1, 0.72], handL: [0.5, 0.66], shoulderR: [-0.1, 0.72], handR: [-0.5, 0.66], neck: 0.8, top: 1.0 },
};

/** z of the body around a joint (median of nearby vertices) */
function jointZ(a, x, y, r = 0.06) {
  const zs = [];
  for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - x) < r && Math.abs(a[i + 1] - y) < r) zs.push(a[i + 2]);
  return zs.length ? median(zs) : 0;
}

/** segments: { bone (0 = body, stays put), a: joint (pivot), b: end } */
function skinBySegments(a, segs) {
  const n = a.length / 3;
  const skin = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
    let best = null, bd = Infinity, bt = 0;
    for (const s of segs) {
      const ab = [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      let t = ((p[0] - s.a[0]) * ab[0] + (p[1] - s.a[1]) * ab[1] + (p[2] - s.a[2]) * ab[2]) / len2;
      const tc = Math.max(0, Math.min(1, t));
      const d = Math.hypot(p[0] - s.a[0] - ab[0] * tc, p[1] - s.a[1] - ab[1] * tc, p[2] - s.a[2] - ab[2] * tc) / (s.r ?? 1);
      if (d < bd) { bd = d; best = s; bt = t * Math.sqrt(len2); }
    }
    if (best && best.bone) { skin[i * 2] = best.bone; skin[i * 2 + 1] = smooth(-0.04, 0.09, bt); }
  }
  return skin;
}

function rigHumanoid(a, name) {
  const k = SKELETONS[name];
  const J = (x, y) => [x, y, jointZ(a, x, y)];
  const hipL = J(k.hip[0], k.hip[1]), hipR = J(-k.hip[0], k.hip[1]);
  const shL = J(...k.shoulderL), shR = J(...k.shoulderR), neck = J(0, k.neck);
  const segs = [
    { bone: 1, a: hipL, b: [hipL[0], 0.02, hipL[2]] },
    { bone: 2, a: hipR, b: [hipR[0], 0.02, hipR[2]] },
    { bone: 3, a: shL, b: J(...k.handL) },
    { bone: 4, a: shR, b: J(...k.handR) },
    { bone: 0, a: [0, k.hip[1], hipL[2]], b: neck, r: 1.15 },
    { bone: 5, a: neck, b: [0, k.top, neck[2]], r: k.headReach ?? 1 },
  ];
  return { skin: skinBySegments(a, segs), bones: { legL: hipL, legR: hipR, armL: shL, armR: shR, head: neck }, info: { skeleton: 'measured' } };
}

/** Raptor: two legs, the head + neck (front, +Z), the tail (back); the rider rides the body. */
function rigRaptor(a) {
  const hipL = [0.18, 0.38, 0.0], hipR = [-0.18, 0.38, 0.0];
  const segs = [
    { bone: 1, a: hipL, b: [0.18, 0.02, -0.05] },
    { bone: 2, a: hipR, b: [-0.18, 0.02, -0.05] },
    { bone: 5, a: [0, 0.48, 0.3], b: [0, 0.5, 0.85] },
    { bone: 6, a: [0, 0.45, -0.25], b: [0, 0.4, -0.85] },
    { bone: 0, a: [0, 0.45, -0.25], b: [0, 0.45, 0.3], r: 1.2 },
    { bone: 0, a: [0, 0.5, 0.08], b: [0, 0.95, 0.12], r: 1.2 },
  ];
  return { skin: skinBySegments(a, segs), bones: { legL: hipL, legR: hipR, head: [0, 0.48, 0.3], tail: [0, 0.45, -0.25] }, info: { skeleton: 'measured' } };
}

/** Drone: the four rotor pods spin. Pods = vertices far from the body centre in x/z. */
function rigDrone(a) {
  const X = (i) => a[i * 3], Y = (i) => a[i * 3 + 1], Z = (i) => a[i * 3 + 2];
  const n = a.length / 3;
  // four rotor pods beside the ball: left/right x upper/lower; each spins about its own vertical axis
  const out = []; for (let i = 0; i < n; i++) if (Math.abs(X(i)) > 0.34) out.push(i);
  const yMid = median(out.map(Y));
  const quad = (i) => (X(i) > 0 ? 0 : 1) + (Y(i) > yMid ? 0 : 2);
  const centres = [];
  for (let q = 0; q < 4; q++) {
    const v = out.filter((i) => quad(i) === q);
    centres.push(v.length > 20 ? [(Math.min(...v.map(X)) + Math.max(...v.map(X))) / 2, median(v.map(Y)), (Math.min(...v.map(Z)) + Math.max(...v.map(Z))) / 2] : null);
  }
  const skin = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let q = 0; q < 4; q++) {
      const c = centres[q];
      if (c && Math.hypot(X(i) - c[0], Z(i) - c[2]) < 0.24 && Math.abs(Y(i) - c[1]) < 0.07 && Math.sign(X(i)) === Math.sign(c[0])) { skin[i * 2] = 6 + q; skin[i * 2 + 1] = 1; }
    }
  }
  const bones = {}; centres.forEach((c, q) => { if (c) bones[`rotor${q}`] = c; });
  return { skin, bones, info: { pods: centres.filter(Boolean).length, centres } };
}

/** Turret / towers: everything above the cut is the head (aims around its own vertical axis). */
function rigHead(a, cut) {
  const X = (i) => a[i * 3], Y = (i) => a[i * 3 + 1], Z = (i) => a[i * 3 + 2];
  const n = a.length / 3;
  const top = []; for (let i = 0; i < n; i++) if (Y(i) > cut) top.push(i);
  const cx = (Math.min(...top.map(X)) + Math.max(...top.map(X))) / 2, cz = median(top.map(Z));
  const skin = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) if (Y(i) > cut) { skin[i * 2] = 5; skin[i * 2 + 1] = 1; }
  return { skin, bones: { head: [cx, cut, cz] }, info: { cut } };
}

/** Alien / goo: no bones; the shader wiggles legs / wobbles the blob by height. */
/** Storm Wyrm: the wings (sideways, above the shoulders) flap from the shoulders; the head
 *  (front) and tail (back) bend from the neck / hips. Measured from the model's own shape. */
function rigWyrm(a) {
  const n = a.length / 3;
  const X = (i) => a[i * 3], Y = (i) => a[i * 3 + 1], Z = (i) => a[i * 3 + 2];
  let zMin = Infinity, zMax = -Infinity;
  for (let i = 0; i < n; i++) { zMin = Math.min(zMin, Z(i)); zMax = Math.max(zMax, Z(i)); }
  // body half-width at shoulder height: the narrowest band that holds most torso vertices
  const shoulderY = 0.6;
  const near = []; for (let i = 0; i < n; i++) if (Math.abs(Y(i) - shoulderY) < 0.06 && Math.abs(X(i)) < 0.35) near.push(Math.abs(X(i)));
  near.sort((p, q) => p - q);
  const bodyHalf = Math.max(0.12, Math.min(0.26, near[Math.floor(near.length * 0.8)] ?? 0.18));
  const shZ = jointZ(a, bodyHalf, shoulderY, 0.08);
  const shL = [bodyHalf, shoulderY, shZ], shR = [-bodyHalf, shoulderY, shZ];
  const neck = [0, 0.58, zMax - (zMax - zMin) * 0.3], hips = [0, 0.38, zMin + (zMax - zMin) * 0.38];
  const skin = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = X(i), y = Y(i), z = Z(i), ax = Math.abs(x);
    // wings: out beyond the body and above the belly; soft hinge just outside the shoulder
    const wingW = smooth(bodyHalf - 0.02, bodyHalf + 0.12, ax) * smooth(0.42, 0.55, y);
    if (wingW > 0.02) { skin[i * 2] = x > 0 ? 3 : 4; skin[i * 2 + 1] = wingW; continue; }
    if (z > neck[2] - 0.05 && y > 0.42) { skin[i * 2] = 5; skin[i * 2 + 1] = smooth(neck[2] - 0.05, neck[2] + 0.12, z); continue; }
    if (z < hips[2] + 0.05) { skin[i * 2] = 6; skin[i * 2 + 1] = smooth(hips[2] + 0.05, hips[2] - 0.15, z); }
  }
  // body pivot for the whole-body pose (hover bob / bank) at mid-height
  return { skin, bones: { legL: [0, 0.45, 0], armL: shL, armR: shR, head: neck, tail: hips }, info: { skeleton: 'measured', bodyHalf: +bodyHalf.toFixed(3) } };
}

function rigNone(a) { return { skin: new Float32Array((a.length / 3) * 2), bones: {}, info: {} }; }

const CUTS = { turret: 0.42, 'side-tower': 0.72, 'main-tower': 0.8 };

async function build(name, cfg, level) {
  const doc = await io.read(join(SRC, `${name}.glb`));
  const dims = normalise(doc, cfg.pitch ?? 0, cfg.yaw ?? 0);
  const p = prim(doc);
  const before = p.getIndices().getCount() / 3;
  const budget = cfg.budget[level === 'high' ? 0 : 1];
  await doc.transform(weld({ tolerance: 0.0001 }));
  // simplify towards the budget (ratio is of vertices; iterate a little)
  let ratio = Math.min(1, (budget / before) * 1.05);
  for (let k = 0; k < 4; k++) {
    const d2 = await io.readBinary(await io.writeBinary(doc));
    await d2.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }));
    const t = prim(d2).getIndices().getCount() / 3;
    if (t <= budget * 1.05 || k === 3) { await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 })); break; }
    ratio *= budget / t;
  }
  const a = prim(doc).getAttribute('POSITION').getArray();
  const rig = cfg.rig === 'humanoid' ? rigHumanoid(a, name) : cfg.rig === 'raptor' ? rigRaptor(a) : cfg.rig === 'drone' ? rigDrone(a) : cfg.rig === 'wyrm' ? rigWyrm(a)
    : cfg.rig === 'turret' || cfg.rig === 'tower' ? rigHead(a, CUTS[name]) : rigNone(a);
  if (process.env.RIG_DEBUG && level === 'high') {
    const rows = []; const sym = ' 1234567';
    for (let r = 19; r >= 0; r--) { let line = ''; for (let c = 0; c < 60; c++) { const x0 = -0.85 + (c / 60) * 1.7, x1 = x0 + 1.7 / 60; let best = -1, cnt = 0; const k = new Map(); for (let i = 0; i < a.length / 3; i++) { const x = a[i * 3], y = a[i * 3 + 1]; if (x >= x0 && x < x1 && y >= r / 20 && y < (r + 1) / 20) { const b = rig.skin[i * 2 + 1] > 0.3 ? rig.skin[i * 2] : 0; k.set(b, (k.get(b) ?? 0) + 1); cnt++; } } for (const [b, m] of k) if (best < 0 || m > k.get(best)) best = b; line += cnt ? (best === 0 ? '.' : sym[best]) : ' '; } rows.push(line); }
    console.error(`${name} front view (bone per cell: . body, 3/4 wings, 5 head, 6 tail)\n` + rows.join('\n'));
  }
  const skinAcc = doc.createAccessor('skin').setType('VEC2').setArray(rig.skin).setBuffer(doc.getRoot().listBuffers()[0]);
  prim(doc).setAttribute('_SKIN', skinAcc);
  const size = level === 'high' ? 1024 : 512;
  await doc.transform(
    dedup(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: level === 'high' ? 82 : 75 }),
    reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/ }), // positions + skin stay exact floats (the bones' pivots are in that space)
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `${name}.${level}.glb`;
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
  const tris = prim(doc).getIndices().getCount() / 3;
  return { file, tris, trisBefore: before, bytes: statSync(join(OUT, file)).size, rig: rig.bones, rigInfo: rig.info, dims };
}

mkdirSync(OUT, { recursive: true });
const manifestPath = join(OUT, 'manifest.json');
let manifest = {};
try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch { /* new */ }
for (const [name, cfg] of Object.entries(MODELS)) {
  if (ONLY && name !== ONLY) continue;
  if (cfg.optional && !existsSync(join(SRC, `${name}.glb`))) continue;
  // the artist's rigged models (scripts/pack-astra-units.mjs) replace these scans: never auto-rig over them
  if (manifest[cfg.kind]?.pipeline === 'astra' && !process.env.FORCE_AUTORIG) { console.log(`${name.padEnd(15)} (Astra's rigged model: skipped)`); continue; }
  const high = await build(name, cfg, 'high');
  const low = await build(name, cfg, 'low');
  const src = statSync(join(SRC, `${name}.glb`)).size;
  manifest[cfg.kind] = { name, rig: cfg.rig, sourceBytes: src, high, low };
  console.log(`${name.padEnd(15)} ${cfg.rig.padEnd(8)} ${(src / 1e6).toFixed(2)} MB ${high.trisBefore} tris -> high ${high.tris} tris ${(high.bytes / 1e3).toFixed(0)} kB, low ${low.tris} tris ${(low.bytes / 1e3).toFixed(0)} kB  bones: ${Object.keys(high.rig).join(',')} ${JSON.stringify(high.rigInfo)}`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
