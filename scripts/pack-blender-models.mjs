// Pack the Blender pipeline's output into the game's model files (run: npm run models:blender [name])
//   tools/blender/out/<name>/{high,low}.glb + shade.png + card.png + meta.json   (tools/blender/process_unit.py)
//   -> apps/chaos-clash/public/models/<name>.{high,low}.glb, models/art/<name>.webp, manifest.json entry
//
// The colour texture becomes one RGBA WebP: RGB = the model's own colours (untouched, so the game's
// team-colour masks still find the grey armour and glowing parts), A = the baked soft light + AO,
// which the game multiplies in. Skin, skeleton and every keyframed clip are kept; meshopt-compressed.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const BL = join(ROOT, 'tools/blender/out');
const OUT = join(ROOT, 'apps/chaos-clash/public/models');
const ONLY = process.argv[2] ?? null;
const TEX = { high: 1024, low: 512 };
// texture byte budgets: busy textures (feathers, fur) step their quality down until they fit
const TEX_BYTES = { high: 380_000, low: 150_000 };

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

async function packLevel(name, level, meta) {
  const doc = await io.read(join(BL, name, `${level}.glb`));
  const textures = doc.getRoot().listTextures();
  // several materials (each with its own texture) share the size and byte budget
  const size = textures.length >= 3 ? TEX[level] * 3 / 4 : TEX[level];
  const budget = TEX_BYTES[level] / Math.max(1, textures.length);
  const shade = await sharp(join(BL, name, 'shade.png')).resize(size, size).greyscale().raw().toBuffer();
  for (const tex of textures) {
    const rgb = await sharp(Buffer.from(tex.getImage())).resize(size, size).removeAlpha().raw().toBuffer();
    const rgba = Buffer.alloc(size * size * 4);
    for (let i = 0; i < size * size; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = shade[i]; }
    let webp;
    for (let q = level === 'high' ? 80 : 74; ; q -= 6) {
      webp = await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: q, alphaQuality: 30, effort: 6 }).toBuffer();
      if (webp.length <= budget || q <= 50) break;
    }
    tex.setImage(new Uint8Array(webp)).setMimeType('image/webp').setURI('');
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);
  // the shade lives in alpha: the material stays opaque
  for (const m of doc.getRoot().listMaterials()) m.setAlphaMode('OPAQUE').setDoubleSided(false);
  await doc.transform(
    resample(),
    dedup(), prune(),
    reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/ }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `${name}.${level}.glb`;
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const tris = prim.getIndices().getCount() / 3;
  const bones = doc.getRoot().listSkins()[0]?.listJoints().length ?? 0;
  return { file, tris, trisBefore: meta.srcTris, bytes: statSync(join(OUT, file)).size, rig: meta.rig, bones };
}

const manifestPath = join(OUT, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
mkdirSync(join(OUT, 'art'), { recursive: true });
for (const name of readdirSync(BL)) {
  if (ONLY && name !== ONLY) continue;
  const dir = join(BL, name);
  if (!existsSync(join(dir, 'meta.json'))) continue;
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  const high = await packLevel(name, 'high', meta);
  const low = await packLevel(name, 'low', meta);
  let art;
  if (existsSync(join(dir, 'card.png'))) {
    art = `art/${name}.webp`;
    await sharp(join(dir, 'card.png')).webp({ quality: 88, alphaQuality: 95 }).toFile(join(OUT, art));
  }
  const prev = manifest[meta.kind] ?? {};
  manifest[meta.kind] = {
    name, rig: 'skinned', pipeline: 'blender', sourceBytes: prev.sourceBytes ?? statSync(join(ROOT, 'apps/chaos-clash/assets-src/models', `${name}.glb`)).size,
    high, low,
    anim: { fps: meta.fps, clips: meta.clips, stride: meta.stride, impact: meta.impact },
    ...(art ? { art } : {}),
  };
  console.log(`${name.padEnd(15)} high ${high.tris} tris ${(high.bytes / 1e3).toFixed(0)} kB, low ${low.tris} tris ${(low.bytes / 1e3).toFixed(0)} kB, ${high.bones} bones, clips ${Object.keys(meta.clips).join(',')}`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
