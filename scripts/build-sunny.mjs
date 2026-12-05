// Sunny Park baked arena: pack the Blender bake (tools/blender/sunny_bake.py) for the game.
//   node scripts/build-sunny.mjs <bake out dir> [apps/chaos-clash/public/arenas/sunny]
//
// What it does, all for speed on phones without changing the look:
//  - ground textures: the detailed top-down render is cropped to the part any battle or
//    results camera can see (tools/blender/sunny-cameras.json, captured from the game), then
//    written as GPU-compressed KTX2 (Basis ETC1S, with mipmaps), one size per tier:
//      High and Medium 1024 x 2048, Low 512 x 1024 (the wide, coarse one 1024 / 1024 / 512)
//    A phone downloads and keeps only its own tier; KTX2 stays compressed in GPU memory
//    (about 1/8 of a PNG or WebP once decoded).
//  - props.glb (the merged, vertex-lit hedges, flowers, fountains, wall...): triangles that no
//    camera can see (under the card tray, off the sides, behind the camera) are cut; the
//    background away from the field is simplified; then welded, quantised, meshopt-compressed.
//  - ground.glb: welded, quantised, meshopt-compressed (small already).
//  - the Tripo trees / lamps / rocks: lighter copies (lod-*.glb, ~35% of the triangles, no
//    textures: the game reuses the full prop's material) for Medium and Low; instances that
//    are never on screen are dropped from layout.json.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, getBounds, prune, quantize, reorder, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = process.argv[2];
const OUT = process.argv[3] ?? 'apps/chaos-clash/public/arenas/sunny';
if (!SRC) throw new Error('usage: node scripts/build-sunny.mjs <bake dir> [out dir]');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const kb = (f) => `${(statSync(f).size / 1e3).toFixed(0)} kB`;
const layout = JSON.parse(readFileSync(join(SRC, 'layout.json'), 'utf8'));

// ------------------------------------------------------------------ cameras
// every battle camera (7 screen shapes, above the card tray) and the results screen's drifting
// camera, as view-projection matrices (column-major)
const CAMS = JSON.parse(readFileSync(new URL('../tools/blender/sunny-cameras.json', import.meta.url), 'utf8'));
const MARGIN = 0.06; // NDC
/** can any camera see the convex hull of these points (game coordinates)? */
function seen(pts) {
  for (const c of CAMS) {
    const m = c.vp;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, front = 0;
    for (const [x, y, z] of pts) {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0.01) continue;
      front++;
      const nx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, ny = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      x0 = Math.min(x0, nx); x1 = Math.max(x1, nx); y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
    }
    if (front === 0) continue; // all behind this camera
    if (front < pts.length) return true; // crosses the camera plane: keep (rare, conservative)
    if (x1 >= -1 - MARGIN && x0 <= 1 + MARGIN && y1 >= c.yMin - MARGIN && y0 <= 1 + MARGIN) return true;
  }
  return false;
}

// ------------------------------------------------------------------ 1. ground textures
// one size per tier, named by size so tiers that share a size share one file (and one download).
// Medium keeps High's size: at 512 x 1024 the grass and brick lanes went visibly soft on a phone
// (the camera shows ~17 texels per tile there); the GPU memory is still ~1/10 of the old WebP.
const TIERS = { high: { inner: [1024, 2048], outer: 1024 }, medium: { inner: [1024, 2048], outer: 1024 }, low: { inner: [512, 1024], outer: 512 } };
// the part of the detailed render to keep (game x / z): what the cameras see on the ground, plus
// a margin; the coarse wide render covers everything else
const CROP = { x0: -24, x1: 24, z0: -44, z1: 34 };
const decode = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};
// Basis ETC1S at top quality: about the WebP's download size; UASTC looked a touch sharper but was
// 4x the download (1.6 MB for the 1024 x 2048 field). Transcoded on the phone to ASTC / ETC2 / BC.
const ktx = async (img, w, h, out) => {
  // the PNG's top row is the far end (z0): stored top row first, the game samples it unflipped
  const png = await img.clone().resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  const data = await encodeToKTX2(new Uint8Array(png), {
    isUASTC: false, qualityLevel: 255, compressionLevel: 4,
    generateMipmap: true, isSetKTX2SRGBTransferFunc: true, isPerceptual: true, imageDecoder: decode,
  });
  writeFileSync(out, data);
  console.log(`${out.split('/').pop()} ${kb(out)}`);
};
{
  const I = layout.inner, inner = sharp(join(SRC, 'ground-inner.png'));
  const { width: W, height: H } = await inner.metadata();
  const px = (x) => Math.round(((x - I.x0) / (I.x1 - I.x0)) * W), pz = (z) => Math.round(((z - I.z0) / (I.z1 - I.z0)) * H);
  const crop = { x0: Math.max(CROP.x0, I.x0), x1: Math.min(CROP.x1, I.x1), z0: Math.max(CROP.z0, I.z0), z1: Math.min(CROP.z1, I.z1) };
  const cropped = sharp(await inner.extract({ left: px(crop.x0), top: pz(crop.z0), width: px(crop.x1) - px(crop.x0), height: pz(crop.z1) - pz(crop.z0) }).png().toBuffer());
  const outer = sharp(join(SRC, 'ground-outer.png'));
  const done = new Set();
  layout.tex = {};
  for (const [tier, t] of Object.entries(TIERS)) {
    const files = { inner: `ground-inner-${t.inner[0]}x${t.inner[1]}.ktx2`, outer: `ground-outer-${t.outer}.ktx2` };
    if (!done.has(files.inner)) { await ktx(cropped, t.inner[0], t.inner[1], join(OUT, files.inner)); done.add(files.inner); }
    if (!done.has(files.outer)) { await ktx(outer, t.outer, t.outer, join(OUT, files.outer)); done.add(files.outer); }
    layout.tex[tier] = files;
  }
  layout.inner = crop;
}

// ------------------------------------------------------------------ 2. props: cut what no camera sees, simplify the background
const pack = async (doc, out) => {
  await doc.transform(dedup(), prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(POSITION|NORMAL|COLOR_0|TEXCOORD_0)$/, quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8, quantizeTexcoord: 12 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  writeFileSync(out, await io.writeBinary(doc));
};
/** near the field: kept at full detail (game x / z) */
const NEAR = { x: 18, z: 30 };
{
  const doc = await io.read(join(SRC, 'props.glb'));
  await doc.transform(weld({ tolerance: 0.0001 }));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const pos = prim.getAttribute('POSITION').getArray(), idx = prim.getIndices().getArray();
  const colA = prim.getAttribute('COLOR_0');
  const col = new Float32Array(colA.getCount() * 3);
  for (let i = 0, e = []; i < colA.getCount(); i++) { colA.getElement(i, e); col.set(e.slice(0, 3), i * 3); }
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const near = [], far = [];
  let cut = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
    if (!seen([a, b, c])) { cut++; continue; }
    const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    (Math.abs(cx) < NEAR.x && Math.abs(cz) < NEAR.z ? near : far).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  // the background: simplified with its colours kept (weighted like position), borders locked so
  // it still meets the full-detail part without cracks
  const [farS] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(far), pos, 3, col, 3, [1, 1, 1], null,
    Math.floor(far.length * 0.45 / 3) * 3, 0.012, ['LockBorder']);
  const all = new Uint32Array(near.length + farS.length);
  all.set(near); all.set(farS, near.length);
  prim.getIndices().setArray(all);
  compactPrimitive(prim);
  console.log(`props: ${idx.length / 3} triangles -> cut ${cut} off-screen, background ${far.length / 3} -> ${farS.length / 3}, total ${all.length / 3}`);
  const out = join(OUT, 'props.glb');
  await pack(doc, out);
  console.log(`props.glb ${kb(join(SRC, 'props.glb'))} -> ${kb(out)}`);
}
{
  const doc = await io.read(join(SRC, 'ground.glb'));
  await doc.transform(weld({ tolerance: 0.0001 }));
  const out = join(OUT, 'ground.glb');
  await pack(doc, out);
  console.log(`ground.glb ${kb(join(SRC, 'ground.glb'))} -> ${kb(out)}`);
}

// ------------------------------------------------------------------ 3. Tripo props: lighter copies + only the instances on screen
const PROPS = 'apps/chaos-clash/public/props';
const LOD = { tree: [0.35, 0.05], 'lamp-post': [0.35, 0.008], 'rock-cluster': [0.35, 0.008] }; // [ratio, error]
layout.lods = [];
for (const [name, mats] of Object.entries(layout.tripo)) {
  const doc = await io.read(join(PROPS, `${name}.glb`));
  const bb = getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]);
  const corners = [];
  for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) for (const z of [bb.min[2], bb.max[2]]) corners.push([x, y, z]);
  const kept = mats.filter((m) => seen(corners.map(([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]])));
  console.log(`${name}: ${mats.length} placed -> ${kept.length} on screen`);
  layout.tripo[name] = kept;
  if (!LOD[name] || !kept.length) continue;
  await doc.transform(dequantize(), weld({ tolerance: 0.0001 }), simplify({ simplifier: MeshoptSimplifier, ratio: LOD[name][0], error: LOD[name][1] }));
  // geometry only: the game draws the lighter copy with the full prop's material
  for (const t of doc.getRoot().listTextures()) t.dispose();
  const before = (await io.read(join(PROPS, `${name}.glb`))).getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  const after = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  const out = join(OUT, `lod-${name}.glb`);
  await pack(doc, out);
  layout.lods.push(name);
  console.log(`lod-${name}.glb ${before} -> ${after} triangles, ${kb(out)}`);
}

writeFileSync(join(OUT, 'layout.json'), JSON.stringify(layout));
console.log('layout.json written');
