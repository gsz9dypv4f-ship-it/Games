// Pack Astra's approved unit art into the game's model files (run: npm run models:astra [kind])
//   apps/chaos-clash/art-astra/units/<name>/<name>-{high,low}.glb + <name>-team-mask.png + README.md
//   -> apps/chaos-clash/public/models/<name>.{high,low}.glb + manifest.json entry (pipeline 'astra')
//
// Astra's GLBs are one skinned mesh (one skin, 1-4 primitives that share ONE atlas) with keyframed
// clips (idle, walk, attack, [attack_alt], hit, death, deploy, [extras]) at 30 fps, 1 tall, feet
// at 0, +Z front. The game draws every unit type as ONE instanced mesh, so this script:
//  - merges the primitives into one, remembering per vertex what its material was in `_MAT`
//    (x = fixed glow strength from the emissive material / 2, y = 1 on a `team_tint*` primitive)
//  - re-encodes the atlas as RGBA WebP (RGB = neutral paint, A = baked soft shade: NOT opacity)
//  - adds the UV-aligned black/white team mask as a second, small greyscale WebP (the material's
//    occlusion slot carries it; the game's shader reads it as "team paint here")
//  - keeps the skeleton, skin weights and every clip; meshopt compression + quantised attributes
//  - writes the manifest entry: clip lengths, the attack contact moment (from each README, or
//    measured from the clip when the README gives none), the walk stride (README or measured from
//    the feet) and the unit's on-screen height (measured from the model it replaces)
// Never loads the .blend files or the proof / review images.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'apps/chaos-clash/art-astra/units');
const OUT = join(ROOT, 'apps/chaos-clash/public/models');
const ONLY = process.argv[2] ?? null;
const FPS = 30;
const MASK_SIZE = { high: 512, low: 256 };

/**
 * kind -> Astra's folder + what the READMEs say.
 *  impact: attack contact frame (0-based, from the clip's first key) if the README gives one
 *  impactAlt: the same for attack_alt
 *  stride: in-place walk: foot travel per step in model heights (README), else measured
 *  timeWalk: the walk clip is not a footstep cycle (flyers flap, buildings track, treads, the
 *    rolling snowball): it plays in time instead of being locked to the distance walked
 *  altUse: how attack_alt is used ('alternate' blows, or the Thunder Rhino's 'charge' hit)
 *  heightK: the unit's current on-screen height per world unit of its footprint (measured from
 *    the model it replaces: the old scan or the code-built model; see the integration notes)
 */
const UNITS = {
  riftjawLeviathan: { dir: 'riftjaw-leviathan', heightK: 1.10, impact: 12, timeWalk: true },
  pinballPunk: { dir: 'pinball-punk', heightK: 1.65, impact: 12, timeWalk: true },
  grudgeGorilla: { dir: 'grudge-gorilla', heightK: 1.55, impact: 12, stride: 0.18 },
  wreckingDuchess: { dir: 'wrecking-duchess', heightK: 1.55, impact: 12, timeWalk: true },
  mimicMuncher: { dir: 'mimic-muncher', heightK: 1.48, impact: 12, stride: 0.18 },
  boomerangBakery: { dir: 'boomerang-bakery', heightK: 1.22, impact: 12, timeWalk: true },
  scrapBot: { dir: 'scrap-bot', impact: 10, stride: 0.14, heightK: 1.5078 },
  laserDrone: { dir: 'laser-drone', timeWalk: true, heightK: 0.8332 },
  streetBrawler: { dir: 'street-brawler', impact: 9, stride: 0.2261, heightK: 1.9699 },
  turret: { dir: 'turret', impact: 8, timeWalk: true, heightK: 0.9489 },
  teslaCoil: { dir: 'tesla-coil', timeWalk: true, heightK: 1.350 },
  cyberYeti: { dir: 'cyber-yeti', altUse: 'alternate', impact: 14 /* "frame 15, about 0.47 s from its first frame" */, heightK: 1.268 },
  junkGolem: { dir: 'junk-golem', altUse: 'alternate', heightK: 1.528 },
  voidColossus: { dir: 'void-colossus', heightK: 1.3594 },
  ravenQueen: { dir: 'raven-queen', impact: 9, timeWalk: true, heightK: 1.1931 },
  // Stock High footprint measured from the prior mesh bounds. Keep battle height, not candidate width.
  mechTitan: { dir: 'mech-titan', source: 'stock-rematch/forgeframe-mech-titan', zeroClipStart: true, impact: 15, heightK: 1.5519643193 },
  mechaShark: { dir: 'mecha-shark', timeWalk: true, heightK: 0.856 },
  ninjaFrog: { dir: 'ninja-frog', altUse: 'alternate', impact: 13, timeWalk: true /* an in-place hop: the feet barely travel */, heightK: 0.935 },
  boomBox: { dir: 'boom-box', timeWalk: true, heightK: 1.195 },
  woollyMammoth: { dir: 'woolly-mammoth', impact: 10 /* "forward beat at frame 11" of source frames 1-32 */, heightK: 1.449 },
  thunderRhino: { dir: 'thunder-rhino', altUse: 'charge' /* attack_alt is its charge */, impact: 17, impactAlt: 15, heightK: 0.990 },
  mushroomMob: { dir: 'mushroom-mob', heightK: 1.113 },
  mirrorKnight: { dir: 'mirror-knight', impact: 16, heightK: 1.402 },
  snowballRoller: { dir: 'snowball-roller', timeWalk: true, heightK: 1.846 },
  lanternGhost: { dir: 'lantern-ghost', timeWalk: true, heightK: 1.145 },
};
const LOOPS = new Set(['idle', 'walk']);

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const sourceDir = (cfg) => cfg.source ? join(SRC, '..', cfg.source) : join(SRC, cfg.dir);
const glbOf = (cfg, level) => {
  const { dir } = cfg, folder = sourceDir(cfg);
  for (const f of [`${dir}-${level}.glb`, `${dir}.${level}.glb`]) if (existsSync(join(folder, f))) return join(folder, f);
  throw new Error(`${dir}: no ${level} GLB`);
};

// ---------------------------------------------------------------- tiny animation sampler (diagnostics)
const m4 = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function compose(t, q, s) {
  const [x, y, z, w] = q, o = m4();
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0];
  o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1];
  o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2];
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2];
  return o;
}
function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
function sample(sampler, t) {
  const inp = sampler.getInput().getArray(), out = sampler.getOutput().getArray();
  const n = sampler.getOutput().getElementSize();
  const cubic = sampler.getInterpolation() === 'CUBICSPLINE';
  const stride = cubic ? n * 3 : n, off = cubic ? n : 0;
  const at = (i) => Array.from(out.slice(i * stride + off, i * stride + off + n));
  if (t <= inp[0]) return at(0);
  if (t >= inp[inp.length - 1]) return at(inp.length - 1);
  let i = 0; while (inp[i + 1] < t) i++;
  if (sampler.getInterpolation() === 'STEP') return at(i);
  const k = (t - inp[i]) / (inp[i + 1] - inp[i]), a = at(i), b = at(i + 1);
  if (n === 4) { // nlerp (fine for diagnostics)
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], sg = d < 0 ? -1 : 1;
    const q = a.map((v, j) => v * (1 - k) + b[j] * k * sg); const l = Math.hypot(...q); return q.map((v) => v / l);
  }
  return a.map((v, j) => v * (1 - k) + b[j] * k);
}
/** world positions of every joint at time t of a clip (null clip = rest) */
function jointPositions(doc, joints, anim, t) {
  const over = new Map();
  if (anim) for (const ch of anim.listChannels()) {
    const n = ch.getTargetNode(); if (!n) continue;
    const o = over.get(n) ?? {}; o[ch.getTargetPath()] = sample(ch.getSampler(), t); over.set(n, o);
  }
  const world = new Map();
  const wm = (n) => {
    if (world.has(n)) return world.get(n);
    const o = over.get(n) ?? {};
    const local = compose(o.translation ?? n.getTranslation(), o.rotation ?? n.getRotation(), o.scale ?? n.getScale());
    const p = n.getParentNode();
    const w = p ? mul(wm(p), local) : local;
    world.set(n, w); return w;
  };
  return joints.map((j) => { const w = wm(j); return [w[12], w[13], w[14]]; });
}
const clipLen = (anim) => { let mx = 0; for (const s of anim.listSamplers()) { const a = s.getInput().getArray(); mx = Math.max(mx, a[a.length - 1]); } return mx; };

/** the clip's contact moment, measured: the frame where the fastest joint motion ends
 *  (the blow decelerates on contact). Used only where the README gives no contact frame. */
function measureImpact(doc, joints, anim) {
  const frames = Math.round(clipLen(anim) * FPS) + 1;
  const P = []; for (let f = 0; f < frames; f++) P.push(jointPositions(doc, joints, anim, f / FPS));
  const speed = [];
  for (let f = 0; f + 1 < frames; f++) { let s = 0; for (let j = 0; j < joints.length; j++) s = Math.max(s, Math.hypot(P[f + 1][j][0] - P[f][j][0], P[f + 1][j][1] - P[f][j][1], P[f + 1][j][2] - P[f][j][2])); speed.push(s); }
  // ignore the last third (recovery)
  let best = 1; for (let f = 1; f < Math.floor(speed.length * 0.7); f++) if (speed[f] > speed[best]) best = f;
  return { frame: best + 1, speed };
}

/** walk stride per step (model heights), measured the way the READMEs give it (Scrap Bot 0.14,
 *  Street Brawler 0.2261 = each foot's front-to-back travel over the cycle): the lowest moving
 *  joints are the feet */
function measureStride(doc, joints, anim) {
  const frames = Math.round(clipLen(anim) * FPS) + 1;
  const P = []; for (let f = 0; f < frames; f++) P.push(jointPositions(doc, joints, anim, f / FPS));
  const info = joints.map((_, j) => {
    const ys = P.map((p) => p[j][1]), zs = P.map((p) => p[j][2]);
    return { minY: Math.min(...ys), z: Math.max(...zs) - Math.min(...zs) };
  }).filter((x) => x.z > 0.005);
  if (!info.length) return 0;
  const lowest = Math.min(...info.map((x) => x.minY));
  const feet = info.filter((x) => x.minY <= lowest + 0.03).map((x) => x.z).sort((a, b) => a - b);
  return feet[feet.length >> 1];
}

// ---------------------------------------------------------------- packing
async function packLevel(kind, cfg, level) {
  const src = glbOf(cfg, level);
  const doc = await io.read(src);
  const root = doc.getRoot();
  const meshNodes = root.listNodes().filter((n) => n.getMesh());
  if (meshNodes.length !== 1) throw new Error(`${kind} ${level}: ${meshNodes.length} meshes (expected one skinned mesh)`);
  const node = meshNodes[0];
  // glTF ignores a skinned mesh node's own transform (its joints place every vertex), but three.js
  // applies it: most of these meshes sit under a scaled armature node, which three.js would shrink.
  // Move the mesh node to the scene root with no transform, so three.js draws what glTF specifies
  // (1 tall, feet at 0).
  const parent = node.getParentNode();
  if (parent) { parent.removeChild(node); root.listScenes()[0].addChild(node); }
  node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  const skin = node.getSkin();
  if (!skin) throw new Error(`${kind} ${level}: no skin`);
  const prims = node.getMesh().listPrimitives();
  const atlas = prims[0].getMaterial().getBaseColorTexture();
  for (const p of prims) {
    const m = p.getMaterial();
    if (m.getBaseColorTexture() !== atlas || (m.getEmissiveTexture() && m.getEmissiveTexture() !== atlas)) throw new Error(`${kind} ${level}: primitives use different textures`);
  }

  // ---- merge the primitives (one geometry, per-vertex material flags) ----
  const SEM = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'];
  let nv = 0, ni = 0;
  for (const p of prims) { nv += p.getAttribute('POSITION').getCount(); ni += p.getIndices().getCount(); }
  const arr = { POSITION: new Float32Array(nv * 3), NORMAL: new Float32Array(nv * 3), TEXCOORD_0: new Float32Array(nv * 2), JOINTS_0: new Uint16Array(nv * 4), WEIGHTS_0: new Float32Array(nv * 4) };
  const mat = new Uint8Array(nv * 2);
  const idx = new Uint32Array(ni);
  let vo = 0, io2 = 0;
  const tmp = [];
  const flags = [];
  for (const p of prims) {
    const m = p.getMaterial();
    const name = m.getName() ?? '';
    const strength = m.getExtension('KHR_materials_emissive_strength')?.getEmissiveStrength() ?? 1;
    const glow = m.getEmissiveTexture() ? Math.max(...m.getEmissiveFactor()) * strength : 0;
    const team = /^team_tint/i.test(name) ? 1 : 0;
    flags.push(`${name.slice(0, 28)}: glow ${glow.toFixed(2)}${team ? ', team' : ''}`);
    const n = p.getAttribute('POSITION').getCount();
    for (const s of SEM) {
      const a = p.getAttribute(s);
      if (!a) throw new Error(`${kind} ${level}: primitive without ${s}`);
      const size = a.getElementSize();
      for (let i = 0; i < n; i++) { a.getElement(i, tmp); for (let c = 0; c < size; c++) arr[s][(vo + i) * size + c] = tmp[c]; }
    }
    for (let i = 0; i < n; i++) { mat[(vo + i) * 2] = Math.round(Math.min(1, glow / 2) * 255); mat[(vo + i) * 2 + 1] = team * 255; }
    const ind = p.getIndices();
    for (let i = 0; i < ind.getCount(); i++) idx[io2 + i] = ind.getScalar(i) + vo;
    vo += n; io2 += ind.getCount();
  }
  // renormalise weights (quantisation later keeps them summing to ~1)
  for (let i = 0; i < nv; i++) { let s = 0; for (let c = 0; c < 4; c++) s += arr.WEIGHTS_0[i * 4 + c]; if (s > 0) for (let c = 0; c < 4; c++) arr.WEIGHTS_0[i * 4 + c] /= s; }
  // rest bounds (must be 1 tall, feet at 0)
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
    .setIndices(acc('SCALAR', nv < 65536 ? Uint16Array.from(idx) : idx));

  // ---- one material: atlas (RGB paint + A shade) and the team mask ----
  const size = atlas.getSize()[0];
  const rgba = await sharp(Buffer.from(atlas.getImage())).ensureAlpha().raw().toBuffer();
  const webp = await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: level === 'high' ? 80 : 76, alphaQuality: 70, effort: 6, smartSubsample: true }).toBuffer();
  const maskFile = join(sourceDir(cfg), `${cfg.dir}-team-mask.png`);
  const ms = MASK_SIZE[level];
  const maskRaw = await sharp(maskFile).flatten({ background: '#000000' }).greyscale().resize(ms, ms, { kernel: 'lanczos3' }).raw().toBuffer();
  const maskWebp = await sharp(maskRaw, { raw: { width: ms, height: ms, channels: 1 } }).webp({ quality: 85, effort: 6 }).toBuffer();
  const tex = doc.createTexture('paint').setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const maskTex = doc.createTexture('team mask').setImage(new Uint8Array(maskWebp)).setMimeType('image/webp');
  const material = doc.createMaterial(`${kind} (astra)`).setBaseColorTexture(tex).setOcclusionTexture(maskTex)
    .setAlphaMode('OPAQUE').setDoubleSided(true).setRoughnessFactor(0.62).setMetallicFactor(0);
  merged.setMaterial(material);
  const mesh = doc.createMesh(node.getMesh().getName()).addPrimitive(merged);
  const old = node.getMesh();
  node.setMesh(mesh);
  old.dispose();
  for (const m of root.listMaterials()) if (m !== material) m.dispose();
  for (const t of root.listTextures()) if (t !== tex && t !== maskTex) t.dispose();
  for (const e of root.listExtensionsUsed()) if (['KHR_materials_specular', 'KHR_materials_emissive_strength', 'KHR_materials_ior'].includes(e.extensionName)) e.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);

  // ---- diagnostics + manifest data, from the clips ----
  const joints = skin.listJoints();
  const anims = Object.fromEntries(root.listAnimations().map((a) => [a.getName(), a]));
  // Forgeframe's Blender export starts at frame 1 (1/30s); sample clips from native time zero.
  if (cfg.zeroClipStart) for (const anim of Object.values(anims)) {
    const inputs = [...new Set(anim.listSamplers().map((sampler) => sampler.getInput()))];
    const start = Math.min(...inputs.map((input) => input.getScalar(0)));
    if (start > 0) for (const input of inputs) {
      const shifted = doc.createAccessor().setType('SCALAR').setBuffer(input.getBuffer());
      shifted.setArray(Float32Array.from(input.getArray(), (time) => Math.max(0, time - start)));
      for (const sampler of anim.listSamplers()) if (sampler.getInput() === input) sampler.setInput(shifted);
    }
  }
  const clips = {};
  for (const [name, a] of Object.entries(anims)) clips[name] = { frames: Math.round(clipLen(a) * FPS) + 1, loop: LOOPS.has(name) };
  const meas = anims.attack ? measureImpact(doc, joints, anims.attack) : null;
  const measAlt = anims.attack_alt ? measureImpact(doc, joints, anims.attack_alt) : null;
  const stride = anims.walk ? measureStride(doc, joints, anims.walk) : 0;

  await doc.transform(
    resample({ tolerance: 1e-4 }),
    dedup(), prune({ keepAttributes: true }),
    reorder({ encoder: MeshoptEncoder }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/ }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `${cfg.dir}.${level}.glb`;
  writeFileSync(join(OUT, file), await io.writeBinary(doc));
  return {
    out: { file, tris: ni / 3, bytes: statSync(join(OUT, file)).size, bones: joints.length, texture: { atlas: size, atlasBytes: webp.length, mask: ms, maskBytes: maskWebp.length } },
    src: { bytes: statSync(src).size }, joints: joints.map((j) => j.getName()), clips, meas, measAlt, stride, bounds: [minY, maxY], flags,
  };
}

function readmeImpact(cfg) { return cfg.impact; }

const manifestPath = join(OUT, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const credits = JSON.parse(readFileSync(join(ROOT, 'apps/chaos-clash/src/models/model-credits.json'), 'utf8'));
const external = new Set(credits.filter((c) => c.kind === 'model').map((c) => c.cardId));
if (ONLY && external.has(ONLY)) throw new Error(`${ONLY} uses externally sourced runtime art; see MODEL-CREDITS.md`);
const report = [];
for (const [kind, cfg] of Object.entries(UNITS)) {
  if (external.has(kind) || (ONLY && kind !== ONLY)) continue;
  const high = await packLevel(kind, cfg, 'high');
  const low = await packLevel(kind, cfg, 'low');
  // both levels must share the skeleton (the low model is the High tier's outline shell)
  const sameRig = high.joints.join() === low.joints.join();
  for (const c of Object.keys(high.clips)) if (!low.clips[c] || low.clips[c].frames !== high.clips[c].frames) throw new Error(`${kind}: clip ${c} differs between levels`);
  const missing = ['idle', 'walk', 'attack', 'hit', 'death', 'deploy'].filter((c) => !high.clips[c]);
  // measured contact frames land 1-2 frames before the README ones (where both exist): +1
  const impactF = readmeImpact(cfg) ?? (high.meas ? high.meas.frame + 1 : 0);
  const impactAltF = cfg.impactAlt ?? (high.measAlt ? high.measAlt.frame + 1 : undefined);
  const stride = cfg.timeWalk ? 0 : cfg.stride ?? +high.stride.toFixed(4);
  manifest[kind] = {
    name: cfg.dir, rig: 'skinned', pipeline: 'astra',
    sourceBytes: high.src.bytes,
    heightK: cfg.heightK,
    high: { ...high.out, rig: {} },
    low: { ...low.out, rig: {} },
    sharedRig: sameRig,
    anim: {
      fps: FPS, clips: high.clips, stride,
      impact: +(impactF / FPS).toFixed(4),
      ...(impactAltF !== undefined && high.clips.attack_alt ? { impactAlt: +(impactAltF / FPS).toFixed(4), altUse: cfg.altUse } : {}),
      impactSource: cfg.impact !== undefined ? 'readme' : 'measured',
    },
  };
  report.push(`${kind.padEnd(15)} high ${String(high.out.tris).padStart(5)} tris ${(high.out.bytes / 1e3).toFixed(0).padStart(4)} kB (atlas ${(high.out.texture.atlasBytes / 1e3).toFixed(0)} kB)` +
    ` | low ${String(low.out.tris).padStart(5)} tris ${(low.out.bytes / 1e3).toFixed(0).padStart(4)} kB | ${high.out.bones} bones${sameRig ? '' : ' (LOD rigs differ!)'}` +
    ` | rest y ${high.bounds.map((v) => v.toFixed(3)).join('..')}` +
    ` | impact ${impactF}${cfg.impact !== undefined ? ` (readme; measured ${high.meas?.frame})` : ' (measured)'}${impactAltF !== undefined ? ` alt ${impactAltF}` : ''}` +
    ` | stride ${stride}${cfg.stride ? ` (readme; measured ${high.stride.toFixed(3)})` : cfg.timeWalk ? ' (time)' : ' (measured)'}` +
    `${missing.length ? ` | MISSING ${missing}` : ''} | clips ${Object.entries(high.clips).map(([k, v]) => `${k}:${v.frames}`).join(' ')}\n     ${high.flags.join(' ; ')}`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
console.log(report.join('\n'));
