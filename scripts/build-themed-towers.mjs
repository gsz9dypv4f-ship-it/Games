// Repack only approved tower art into independent runtime meshes and shared team atlases.
// Usage: node scripts/build-themed-towers.mjs <checkout of approved #90 commit>
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

const approved = 'a876fa5e3d11bf7e889364a4cc1631a16d2158f9';
if (!process.argv[2]) throw Error('Pass the local #90 art checkout.');
const checkout = path.resolve(process.argv[2]);
if (execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== approved) {
  throw Error('The art checkout must be at approved #90 commit ' + approved);
}
const source = path.join(checkout, 'apps/chaos-clash/art-astra/towers');
const dest = fileURLToPath(new URL('../apps/chaos-clash/public/themed-towers', import.meta.url));
const folders = { sunny: 'sunny-park', neon: 'neon-rooftop', junkyard: 'junkyard', alien: 'alien-world', lab: 'lab' };
const roles = ['king', 'princess'], stages = ['intact', 'chipped', 'major', 'rubble'];
const limits = { king: { high: 18000, low: 7000 }, princess: { high: 16000, low: 6000 } };
const decode = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};
const sha = (a) => createHash('sha256').update(a).digest('hex');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const manifest = { approved, note: 'Original approved meshes, GPU-decodable meshopt, team colors baked from proof albedo. All dimensions, triangle counts and proper pivots are retained.', arenas: {} };
for (const [arena, folder] of Object.entries(folders)) {
  const dir = path.join(source, folder), files = (await readdir(dir)).sort();
  for (const detail of ['low', 'high']) {
    const target = path.join(dest, arena, detail);
    await mkdir(target, { recursive: true });
    const assets = [], written = new Set();
    for (const role of roles) {
      const shared = !['alien', 'junkyard'].includes(arena);
      const atlas = shared ? 'shared' : role;
      for (const team of ['blue', 'red']) {
        const name = atlas + '-' + team + '.ktx2';
        if (written.has(name)) continue;
        written.add(name);
        const matches = files.filter(f => f.endsWith('.png') && f.includes(team) && (shared || f.includes(role)));
        const proof = matches.find(f => f.includes('proof')) ?? matches.find(f => f.endsWith(detail === 'low' ? '512.png' : '1024.png'));
        if (!proof) throw Error('Missing approved proof: ' + [arena, role, detail, team].join('/'));
        const max = detail === 'low' ? 512 : 1024;
        // Do not bake shade alpha into opacity; the shipped paint swatches stay opaque.
        const png = await sharp(path.join(dir, proof)).removeAlpha().resize(max, max, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
        const encoded = await encodeToKTX2(new Uint8Array(png), { isUASTC: false, qualityLevel: 250, compressionLevel: 2, generateMipmap: true, isSetKTX2SRGBTransferFunc: true, isPerceptual: true, imageDecoder: decode });
        await writeFile(path.join(target, name), encoded);
      }
      for (const stage of stages) {
        const sourceStage = stage === 'major' && arena === 'alien' ? 'severe' : stage;
        const name = files.find(f => f.endsWith('.glb') && f.includes(role + '-' + sourceStage) && f.includes(detail));
        if (!name) throw Error('Missing approved mesh: ' + [arena, role, detail, stage].join('/'));
        const bytes = await readFile(path.join(dir, name));
        const doc = await io.readBinary(bytes);
        const root = doc.getRoot();
        const tris = root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);
        if (tris > limits[role][detail]) throw Error(`${arena} ${role} ${detail} ${stage}: ${tris} exceeds ${limits[role][detail]}`);
        for (const mat of root.listMaterials()) {
          const paint = !!mat.getBaseColorTexture();
          const glow = !!mat.getEmissiveTexture();
          mat.setExtras({ ...mat.getExtras(), towerPaint: paint, towerGlow: glow });
          if (paint) mat.setBaseColorTexture(null);
          if (glow) mat.setEmissiveTexture(null);
        }
        for (const texture of root.listTextures()) texture.dispose();
        await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }));
        const out = await io.writeBinary(doc), runtime = role + '-' + stage + '.glb';
        await writeFile(path.join(target, runtime), out);
        assets.push({ role, stage, geometry: runtime, triangles: tris, bytes: out.byteLength, original: name, sourceSHA256: sha(bytes), atlas });
      }
    }
    (manifest.arenas[arena] ??= {})[detail] = assets;
  }
}
await writeFile(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
