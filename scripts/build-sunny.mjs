// Sunny Park baked arena: pack the Blender bake (tools/blender/sunny_bake.py) for the game.
//   node scripts/build-sunny.mjs <bake out dir> [apps/chaos-clash/public/arenas/sunny]
// ground-*.png -> WebP, props.glb / ground.glb -> welded, quantised, meshopt-compressed,
// layout.json copied as is.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = process.argv[2];
const OUT = process.argv[3] ?? 'apps/chaos-clash/public/arenas/sunny';
if (!SRC) throw new Error('usage: node scripts/build-sunny.mjs <bake dir> [out dir]');
await MeshoptEncoder.ready;
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const kb = (f) => `${(statSync(f).size / 1e3).toFixed(0)} kB`;

for (const [name, q] of [['ground-inner', 86], ['ground-outer', 80]]) {
  const out = join(OUT, `${name}.webp`);
  await sharp(join(SRC, `${name}.png`)).webp({ quality: q, effort: 6 }).toFile(out);
  console.log(`${name}.webp ${kb(out)}`);
}
for (const name of ['props', 'ground']) {
  const doc = await io.read(join(SRC, `${name}.glb`));
  await doc.transform(weld({ tolerance: 0.0001 }), dedup(), prune(), reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(POSITION|NORMAL|COLOR_0)$/, quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = join(OUT, `${name}.glb`);
  writeFileSync(out, await io.writeBinary(doc));
  console.log(`${name}.glb ${kb(join(SRC, `${name}.glb`))} -> ${kb(out)}`);
}
copyFileSync(join(SRC, 'layout.json'), join(OUT, 'layout.json'));
