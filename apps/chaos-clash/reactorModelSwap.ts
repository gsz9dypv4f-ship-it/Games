import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const MIN = 0.98, MAX = 1.02, MAX_TRIS = 16_000, MAX_BYTES = 6 * 1024 * 1024;

function requireAsset(value: unknown, reason: string): asserts value {
  if (!value) throw new Error(`Local Reactor Rex override rejected: ${reason}`);
}

/** Validate a self-contained normalized binary glTF before it enters any build output. */
export async function verifyLocalReactorGlb(bytes: Buffer) {
  requireAsset(bytes.length >= 32 && bytes.length <= MAX_BYTES, 'expected a GLB smaller than 6 MiB');
  requireAsset(bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length,
    'invalid GLB v2 header or declared length');
  const jsonLength = bytes.readUInt32LE(12);
  const binOffset = 20 + jsonLength;
  requireAsset(jsonLength > 0 && jsonLength % 4 === 0 && binOffset + 8 < bytes.length
    && bytes.readUInt32LE(16) === 0x4e4f534a, 'invalid JSON chunk');
  const binLength = bytes.readUInt32LE(binOffset);
  requireAsset(binLength % 4 === 0 && bytes.readUInt32LE(binOffset + 4) === 0x004e4942 && binOffset + 8 + binLength === bytes.length,
    'invalid embedded binary chunk or extraneous GLB chunks');
  const raw = JSON.parse(bytes.subarray(20, binOffset).toString('utf8'));
  const onlyEmbeddedBuffers = Array.isArray(raw.buffers) && raw.buffers.length >= 1 &&
    raw.buffers[0].byteLength <= binLength && raw.buffers.every((v: {uri?: string; extensions?: Record<string, {fallback?: boolean}>}, i: number) =>
      v.uri === undefined && (i === 0 || v.extensions?.EXT_meshopt_compression?.fallback === true));
  requireAsset(raw.asset?.version === '2.0' && onlyEmbeddedBuffers && (raw.images ?? []).every((v: { uri?: string; bufferView?: number }) => v.uri === undefined && Number.isInteger(v.bufferView)),
    'external, inline-URI, or non-embedded resources are forbidden');
  requireAsset(!(raw.extensionsRequired ?? []).some((ext: string) => !['EXT_meshopt_compression','KHR_mesh_quantization','EXT_texture_webp',
    'KHR_materials_emissive_strength','KHR_materials_unlit','KHR_texture_transform'].includes(ext)), 'unsupported required extension');
  requireAsset((raw.buffers ?? []).every((x: { uri?: string }) => x.uri === undefined), 'external buffers are forbidden');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.readBinary(bytes);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  requireAsset(scene && root.listScenes().length === 1 && !root.listCameras().length, 'expected one model scene with no camera');
  let tris = 0;
  scene.traverse((node) => {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      requireAsset(p.getMode() === 4 && p.getAttribute('POSITION'), 'only valid triangle meshes are allowed');
      const n = p.getIndices()?.getCount() ?? p.getAttribute('POSITION')!.getCount();
      requireAsset(n > 0 && n % 3 === 0, 'invalid triangle index count');
      tris += n / 3;
      requireAsset(tris <= MAX_TRIS, 'High triangle budget exceeded');
    }
  });
  requireAsset(tris > 0, 'no drawable triangles');
  const { min, max } = getBounds(scene);
  const dy = max[1] - min[1];
  requireAsset([...min, ...max].every(Number.isFinite) && Math.abs(min[1]) <= 0.015 && dy >= MIN && dy <= MAX
    && Math.abs((min[0] + max[0]) / 2) <= 0.15 && max[2] - min[2] <= 3.5,
    'model must be centered in X, feet on Y=0, at 1-unit height');
  // Uniform bounds alone cannot infer front/back. Proof is an explicit mouth node on the +Z side.
  const mouth = root.listNodes().find((n) => /^(?:mouth[ _-]?socket|socket[ _-]?mouth)$/i.test(n.getName()));
  requireAsset((mouth && mouth.getWorldTranslation()[2] > 0 && mouth.getWorldTranslation()[1] > 0.45) || raw.asset.extras?.forwardAxis === '+Z',
    'face +Z and provide a mouth_socket above the torso or asset.extras.forwardAxis: +Z');
  let maxTexture = 0;
  for (const t of root.listTextures()) {
    const image = t.getImage();
    requireAsset(image, 'texture image missing');
    const { width, height, format } = await sharp(image).metadata();
    requireAsset(width && height && width <= 1024 && height <= 1024 && ['png','jpeg','webp'].includes(format ?? ''),
      'only embedded PNG/JPEG/WebP textures up to 1024² are allowed');
    maxTexture = Math.max(maxTexture, width, height);
  }
  return { tris, size: bytes.length, mobile: tris <= 6_000 && maxTexture <= 512 };
}

/** Auto-detect the exact private local source. CI always uses the two authored
 * originals, as does a checkout without that source or with an explicit disable. */
export async function installLocalReactorOverride(root: string, outDir: string) {
  if (process.env.CI || process.env.CHAOS_USE_LOCAL_REACTOR_REX === '0') return;
  const model = join(root, 'assets-src', 'models', 'godzilla.glb');
  const stat = lstatSync(model, { throwIfNoEntry: false });
  if (!stat) return;
  requireAsset(stat.isFile() && !stat.isSymbolicLink() && stat.size <= MAX_BYTES, 'not an ordinary bounded local file');
  const bytes = readFileSync(model);
  const asset = await verifyLocalReactorGlb(bytes);
  writeFileSync(join(outDir, 'models', 'reactor-rex.high.glb'), bytes);
  if (asset.mobile) writeFileSync(join(outDir, 'models', 'reactor-rex.low.glb'), bytes);
  else console.warn('Local Reactor Rex override installed at High only: it exceeds the Medium/Low budget (6,000 triangles / 512² textures). Keeping authored Low.');
}
