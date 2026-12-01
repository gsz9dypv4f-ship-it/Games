// Chaos Clash props + UI icon pipeline (run: npm run props)
//   apps/chaos-clash/assets-src/props/*.glb (Tripo sources, never modified)
//   -> apps/chaos-clash/public/props/<name>.glb + manifest.json
//
// Like the unit pipeline (scripts/build-models.mjs) without the rig: face +Z, base on the
// ground, height 1, centred -> weld + simplify to a triangle budget -> textures resized and
// re-encoded as WebP -> meshopt compression. One level of detail: props are instanced and
// icons are rendered once into pictures.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, flatten, join as joinPrims, prune, quantize, reorder, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = process.argv[2] ?? 'apps/chaos-clash/assets-src/props';
const OUT = process.argv[3] ?? 'apps/chaos-clash/public/props';
const ONLY = process.argv[4] ?? null;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

/** budget: triangles; tex: texture size; yaw: extra turn so the front faces +Z */
export const PROPS = {
  bridge: { budget: 7000, tex: 1024, yaw: 0 },
  tree: { budget: 3000, tex: 512, yaw: 0 },
  'rock-cluster': { budget: 1800, tex: 512, yaw: 0 },
  'lamp-post': { budget: 1800, tex: 512, yaw: 0 },
  'team-banner': { budget: 2200, tex: 512, yaw: 0 },
  coin: { budget: 2500, tex: 512, yaw: 0 },
  gem: { budget: 1500, tex: 512, yaw: 0 },
  trophy: { budget: 3000, tex: 512, yaw: 0 },
  crown: { budget: 3000, tex: 512, yaw: 0 },
  'chest-wooden': { budget: 6000, tex: 1024, yaw: 0 },
  'chest-silver': { budget: 6000, tex: 1024, yaw: 0 },
  'chest-gold': { budget: 6000, tex: 1024, yaw: 0 },
  'chest-legendary': { budget: 6000, tex: 1024, yaw: 0 },
  'chest-chaos': { budget: 6000, tex: 1024, yaw: 0 },
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const prims = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const triCount = (doc) => prims(doc).reduce((t, p) => t + (p.getIndices() ? p.getIndices().getCount() / 3 : p.getAttribute('POSITION').getCount() / 3), 0);

/** face +Z (the files face +X like the units), base on the ground, height 1, centred */
function normalise(doc, yawDeg = 0) {
  const all = prims(doc);
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const t = ((yawDeg - 90) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  for (const p of all) {
    const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL');
    for (const acc of [pos, nor].filter(Boolean)) {
      const a = acc.getArray();
      for (let i = 0; i < a.length; i += 3) { const x = a[i], z = a[i + 2]; a[i] = x * c + z * s; a[i + 2] = -x * s + z * c; }
      acc.setArray(a);
    }
    const a = pos.getArray();
    for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], a[i + k]); mx[k] = Math.max(mx[k], a[i + k]); }
  }
  const h = mx[1] - mn[1], cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  for (const p of all) {
    const pos = p.getAttribute('POSITION'); const a = pos.getArray();
    for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - cx) / h; a[i + 1] = (a[i + 1] - mn[1]) / h; a[i + 2] = (a[i + 2] - cz) / h; }
    pos.setArray(a);
  }
  return { width: +((mx[0] - mn[0]) / h).toFixed(3), depth: +((mx[2] - mn[2]) / h).toFixed(3) };
}

async function build(name, cfg) {
  const doc = await io.read(join(SRC, `${name}.glb`));
  await doc.transform(flatten()); // bake node transforms into the vertices
  for (const node of doc.getRoot().listNodes()) { node.setTranslation([0, 0, 0]); node.setRotation([0, 0, 0, 1]); node.setScale([1, 1, 1]); }
  const dims = normalise(doc, cfg.yaw);
  const before = triCount(doc);
  await doc.transform(weld({ tolerance: 0.0001 }), joinPrims());
  let ratio = Math.min(1, (cfg.budget / before) * 1.05);
  for (let k = 0; k < 4; k++) {
    const d2 = await io.readBinary(await io.writeBinary(doc));
    await d2.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }));
    const tris = triCount(d2);
    if (tris <= cfg.budget * 1.05 || k === 3) { await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 })); break; }
    ratio *= cfg.budget / tris;
  }
  await doc.transform(
    dedup(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cfg.tex, cfg.tex], quality: 80 }),
    reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/ }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `${name}.glb`;
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
  return { file, tris: triCount(doc), trisBefore: before, bytes: statSync(join(OUT, file)).size, ...dims };
}

mkdirSync(OUT, { recursive: true });
const manifestPath = join(OUT, 'manifest.json');
let manifest = {};
try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch { /* new */ }
for (const [name, cfg] of Object.entries(PROPS)) {
  if (ONLY && name !== ONLY) continue;
  const r = await build(name, cfg);
  manifest[name] = r;
  console.log(`${name.padEnd(16)} ${(statSync(join(SRC, `${name}.glb`)).size / 1e6).toFixed(2)} MB ${r.trisBefore} tris -> ${r.tris} tris ${(r.bytes / 1e3).toFixed(0)} kB  w ${r.width} d ${r.depth}`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
