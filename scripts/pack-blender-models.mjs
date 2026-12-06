// Pack a procedural Blender model into the game's model files (run: npm run models:blender [name])
//   tools/blender/out/<name>/{high,low}.glb + shade.png + card.png + meta.json   (tools/blender/process_unit.py)
//   -> apps/chaos-clash/public/models/<name>.{high,low}.glb + manifest.json entry (pipeline 'blender')
//   -> the card art: art-astra/cards/{portraits,hero}/<cardId>.png masters (480 x 600) and the
//      game's public/cards/<cardId>.webp (384 x 480) + public/cards/hero/<cardId>.webp (288 x 360)
//
// The runtime format is the same as Astra's rigged units (scripts/pack-astra-units.mjs), so the game
// draws it with the same instanced, GPU-skinned shader:
//  - one skinned primitive; `_MAT` (x = fixed glow / 2, y = team paint) per vertex
//  - the atlas as RGBA WebP: RGB = paint, A = the baked soft shade (multiplied in, NOT opacity)
//  - a (black: no team paint) mask in the occlusion slot
//  - meshopt compression + quantised attributes, the mesh node at the scene root
// Blender's second UV map ('plate', TEXCOORD_1) becomes `_PLATE` (x = 1 on a dorsal plate, y = its
// height along the back: 0 at the tail base, 1 at the neck) for the plate glow (render/scans.ts
// setRexPlateGlow); (0, 0.5) marks the eyes, which get a fixed glow in `_MAT`.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const BL = join(ROOT, 'tools/blender/out');
const OUT = join(ROOT, 'apps/chaos-clash/public/models');
const CARDS = join(ROOT, 'apps/chaos-clash/public/cards');
const ART = join(ROOT, 'apps/chaos-clash/art-astra/cards');
const ONLY = process.argv[2] ?? null;
const TEX = { high: 1024, low: 512 };
const FPS = 30;

/**
 * name -> what the game needs to know beyond meta.json
 *  heightK: drawn height per world unit of footprint (Void Colossus: 1.3594 at radius 1.25; Rex is
 *    radius 1.3, so 1.32 draws it the same size on screen)
 *  eyeGlow: the eyes' fixed glow strength
 *  altUse: how attack_alt is used
 *  card: the card frame, backdrop colours and the hero picture's crop
 */
const MODELS = {
  'reactor-rex': {
    heightK: 1.32, eyeGlow: 1.3, altUse: 'alternate',
    card: { frame: 'legendary', top: '#0d2346', mid: '#06101f', glow: '#3fa9ff', ring: '#7fd0ff' },
  },
};

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

async function packLevel(name, cfg, level, meta) {
  const doc = await io.read(join(BL, name, `${level}.glb`));
  const root = doc.getRoot();
  const meshNodes = root.listNodes().filter((n) => n.getMesh());
  if (meshNodes.length !== 1) throw new Error(`${name} ${level}: ${meshNodes.length} meshes (expected one skinned mesh)`);
  const node = meshNodes[0];
  // three.js applies a skinned mesh node's own transform (glTF ignores it): move it to the root
  const parent = node.getParentNode();
  if (parent) { parent.removeChild(node); root.listScenes()[0].addChild(node); }
  node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  const skin = node.getSkin();
  if (!skin) throw new Error(`${name} ${level}: no skin`);
  const prims = node.getMesh().listPrimitives();
  const atlas = prims[0].getMaterial().getBaseColorTexture();
  for (const p of prims) if (p.getMaterial().getBaseColorTexture() !== atlas) throw new Error(`${name} ${level}: primitives use different textures`);

  // ---- merge the primitives; TEXCOORD_1 -> _PLATE + the eyes' glow in _MAT ----
  const SEM = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'];
  let nv = 0, ni = 0;
  for (const p of prims) { nv += p.getAttribute('POSITION').getCount(); ni += p.getIndices().getCount(); }
  const arr = { POSITION: new Float32Array(nv * 3), NORMAL: new Float32Array(nv * 3), TEXCOORD_0: new Float32Array(nv * 2), JOINTS_0: new Uint16Array(nv * 4), WEIGHTS_0: new Float32Array(nv * 4) };
  const mat = new Uint8Array(nv * 2), plate = new Uint8Array(nv * 2);
  const idx = new Uint32Array(ni);
  let vo = 0, io2 = 0, plates = 0, eyes = 0;
  const tmp = [];
  for (const p of prims) {
    const n = p.getAttribute('POSITION').getCount();
    for (const s of SEM) {
      const a = p.getAttribute(s);
      if (!a) throw new Error(`${name} ${level}: primitive without ${s}`);
      const size = a.getElementSize();
      for (let i = 0; i < n; i++) { a.getElement(i, tmp); for (let c = 0; c < size; c++) arr[s][(vo + i) * size + c] = tmp[c]; }
    }
    const pl = p.getAttribute('TEXCOORD_1');
    for (let i = 0; i < n; i++) {
      // (glTF flips V: Blender's (h, 1) plate / (0, 0.5) eye / (0, 0) rest arrive as (h, 0) / (0, 0.5) / (0, 1))
      const [h, v] = pl ? pl.getElement(i, tmp) : [0, 1];
      const f = 1 - v;
      const isPlate = f > 0.75, isEye = f > 0.25 && f <= 0.75;
      plate[(vo + i) * 2] = isPlate ? 255 : 0;
      plate[(vo + i) * 2 + 1] = isPlate ? Math.round(Math.min(1, Math.max(0, h)) * 255) : 0;
      mat[(vo + i) * 2] = isEye ? Math.round(Math.min(1, cfg.eyeGlow / 2) * 255) : 0;
      plates += isPlate; eyes += isEye;
    }
    const ind = p.getIndices();
    for (let i = 0; i < ind.getCount(); i++) idx[io2 + i] = ind.getScalar(i) + vo;
    vo += n; io2 += ind.getCount();
  }
  if (!plates) throw new Error(`${name} ${level}: no plate vertices (TEXCOORD_1 missing?)`);
  for (let i = 0; i < nv; i++) { let s = 0; for (let c = 0; c < 4; c++) s += arr.WEIGHTS_0[i * 4 + c]; if (s > 0) for (let c = 0; c < 4; c++) arr.WEIGHTS_0[i * 4 + c] /= s; }
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nv; i++) { minY = Math.min(minY, arr.POSITION[i * 3 + 1]); maxY = Math.max(maxY, arr.POSITION[i * 3 + 1]); }

  const buf = root.listBuffers()[0];
  const acc = (type, a, normalized = false) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf).setNormalized(normalized);
  const merged = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', arr.POSITION))
    .setAttribute('NORMAL', acc('VEC3', arr.NORMAL))
    .setAttribute('TEXCOORD_0', acc('VEC2', arr.TEXCOORD_0))
    .setAttribute('JOINTS_0', acc('VEC4', arr.JOINTS_0))
    .setAttribute('WEIGHTS_0', acc('VEC4', arr.WEIGHTS_0))
    .setAttribute('_MAT', acc('VEC2', mat, true))
    .setAttribute('_PLATE', acc('VEC2', plate, true))
    .setIndices(acc('SCALAR', nv < 65536 ? Uint16Array.from(idx) : idx));

  // ---- one material: the atlas (RGB paint + A baked shade) and a black team mask ----
  const size = TEX[level];
  const rgb = await sharp(Buffer.from(atlas.getImage())).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  const shade = await sharp(join(BL, name, 'shade.png')).resize(size, size).greyscale().raw().toBuffer();
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = shade[i]; }
  const webp = await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: level === 'high' ? 82 : 76, alphaQuality: 60, effort: 6, smartSubsample: true }).toBuffer();
  const ms = 16;
  const maskWebp = await sharp(Buffer.alloc(ms * ms), { raw: { width: ms, height: ms, channels: 1 } }).webp({ quality: 60 }).toBuffer();
  const tex = doc.createTexture('paint').setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const maskTex = doc.createTexture('team mask').setImage(new Uint8Array(maskWebp)).setMimeType('image/webp');
  const material = doc.createMaterial(`${name} (blender)`).setBaseColorTexture(tex).setOcclusionTexture(maskTex)
    .setAlphaMode('OPAQUE').setDoubleSided(false).setRoughnessFactor(0.62).setMetallicFactor(0);
  merged.setMaterial(material);
  const old = node.getMesh();
  node.setMesh(doc.createMesh(old.getName()).addPrimitive(merged));
  old.dispose();
  for (const m of root.listMaterials()) if (m !== material) m.dispose();
  for (const t of root.listTextures()) if (t !== tex && t !== maskTex) t.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);

  const joints = skin.listJoints();
  await doc.transform(
    resample({ tolerance: 1e-4 }),
    dedup(), prune({ keepAttributes: true }),
    reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/ }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `${name}.${level}.glb`;
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
  const clips = Object.fromEntries(root.listAnimations().map((a) => [a.getName(), true]));
  for (const c of Object.keys(meta.clips)) if (!clips[c]) throw new Error(`${name} ${level}: clip ${c} missing from the GLB`);
  return {
    out: { file, tris: ni / 3, bytes: statSync(join(OUT, file)).size, bones: joints.length, texture: { atlas: size, atlasBytes: webp.length } },
    joints: joints.map((j) => j.getName()), bounds: [minY, maxY], plates, eyes,
  };
}

/** the card portrait (backdrop + hero + rarity frame) and the transparent hero picture, from the
 *  Blender hero render (card.png: transparent, any size with a 4:5 aspect) */
async function packCard(name, kind, cfg) {
  const src = join(BL, name, 'card.png');
  if (!existsSync(src)) return null;
  const W = 480, H = 600, c = cfg.card;
  const hero = await sharp(src).resize(W, H, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  // an original backdrop: deep night blue, a reactor-blue glow behind the shoulders, faint rings and
  // a lit floor (the same layout as the arena backdrops: the subject stands on the floor line)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.top}"/><stop offset="1" stop-color="${c.mid}"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.55"><stop offset="0" stop-color="${c.glow}" stop-opacity="0.55"/><stop offset="0.55" stop-color="${c.glow}" stop-opacity="0.12"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient>
    <radialGradient id="floor" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c.ring}" stop-opacity="0.45"/><stop offset="1" stop-color="${c.ring}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <circle cx="${W / 2}" cy="${H * 0.42}" r="${W * 0.36}" fill="none" stroke="${c.ring}" stroke-opacity="0.22" stroke-width="2"/>
  <circle cx="${W / 2}" cy="${H * 0.42}" r="${W * 0.44}" fill="none" stroke="${c.ring}" stroke-opacity="0.1" stroke-width="1.5"/>
  <ellipse cx="${W / 2}" cy="${H * 0.86}" rx="${W * 0.46}" ry="${H * 0.07}" fill="url(#floor)"/>
  <path d="M0 ${H * 0.83} Q ${W / 2} ${H * 0.79} ${W} ${H * 0.83}" fill="none" stroke="${c.ring}" stroke-opacity="0.35" stroke-width="2"/>
  ${Array.from({ length: 26 }, (_, i) => { const x = (i * 197) % W, y = (i * 131) % (H * 0.7); return `<circle cx="${x}" cy="${y}" r="${1 + (i % 3) * 0.6}" fill="#cfeaff" fill-opacity="${0.25 + (i % 4) * 0.1}"/>`; }).join('')}
</svg>`;
  const frame = join(ART, 'frames', `${c.frame}.png`);
  const portrait = await sharp(Buffer.from(svg)).composite([{ input: hero }, { input: frame }]).png().toBuffer();
  mkdirSync(join(ART, 'portraits'), { recursive: true });
  mkdirSync(join(ART, 'hero'), { recursive: true });
  mkdirSync(join(CARDS, 'hero'), { recursive: true });
  writeFileSync(join(ART, 'portraits', `${kind}.png`), portrait);
  writeFileSync(join(ART, 'hero', `${kind}.png`), hero);
  // the same sizes and settings as scripts/pack-astra-cards.mjs
  await sharp(portrait).resize(384, 480, { fit: 'fill' }).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(join(CARDS, `${kind}.webp`));
  await sharp(hero).resize(288, 360, { fit: 'fill' }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(join(CARDS, 'hero', `${kind}.webp`));
  return { portrait: statSync(join(CARDS, `${kind}.webp`)).size, hero: statSync(join(CARDS, 'hero', `${kind}.webp`)).size };
}

const manifestPath = join(OUT, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const [name, cfg] of Object.entries(MODELS)) {
  if (ONLY && name !== ONLY) continue;
  const meta = JSON.parse(readFileSync(join(BL, name, 'meta.json'), 'utf8'));
  const high = await packLevel(name, cfg, 'high', meta);
  const low = await packLevel(name, cfg, 'low', meta);
  const sameRig = high.joints.join() === low.joints.join();
  const card = await packCard(name, meta.kind, cfg);
  manifest[meta.kind] = {
    name, rig: 'skinned', pipeline: 'blender',
    sourceBytes: statSync(join(ROOT, 'apps/chaos-clash/assets-src/models', `${name}.glb`)).size,
    heightK: cfg.heightK,
    high: { ...high.out, rig: meta.rig },
    low: { ...low.out, rig: meta.rig },
    sharedRig: sameRig,
    anim: {
      fps: meta.fps ?? FPS, clips: meta.clips, stride: meta.stride,
      impact: +meta.impact.toFixed(4),
      ...(meta.clips.attack_alt ? { impactAlt: +meta.impact.toFixed(4), altUse: cfg.altUse } : {}),
      impactSource: 'authored',
    },
  };
  console.log(`${name}: high ${high.out.tris} tris ${(high.out.bytes / 1e3).toFixed(0)} kB (atlas ${(high.out.texture.atlasBytes / 1e3).toFixed(0)} kB)` +
    ` | low ${low.out.tris} tris ${(low.out.bytes / 1e3).toFixed(0)} kB | ${high.out.bones} bones${sameRig ? '' : ' (LOD rigs differ!)'}` +
    ` | rest y ${high.bounds.map((v) => v.toFixed(3)).join('..')} | plate verts ${high.plates}/${low.plates}, eye verts ${high.eyes}/${low.eyes}` +
    (card ? ` | card ${(card.portrait / 1e3).toFixed(0)} kB, hero ${(card.hero / 1e3).toFixed(0)} kB` : ' | no card.png'));
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
