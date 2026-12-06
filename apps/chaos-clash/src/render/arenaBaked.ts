// Four Astra arenas follow the same projected-ground + vertex-colour layout as Sunny Park.
// Geometry, camera, placement and simulation stay separate; absent files leave the old theme in place.
import * as THREE from 'three/webgpu';
import { arenaKTX2Loader } from './arenaTextureLoader';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { abs, float, mix, normalLocal, positionLocal, step, texture, vec2 } from 'three/tsl';
import { ARENA, towerSpots } from '@games/chaos-core';
import { createArenaBakeCache, parseArenaBakeLayout, type ArenaBakeLayout, type BakeRegion, type BakedArenaId, type ArenaBakeTier } from './arenaBakedAssets';
import { THEMES } from './arenaThemes';
import { gradeAmount, gfx, unitGrade } from './materials';
import { viewer, type World } from './coords';
import { resetSunnyLook } from './sunnyBaked';
import { mountArenaLife, sceneryMotionAllowed } from './arenaLife';
import { propMaterial, type Prop, type PropName } from './props';

type TexturePair = { inner: THREE.Texture; outer: THREE.Texture };
interface ArenaBakeData {
  layout: ArenaBakeLayout;
  ground: THREE.BufferGeometry;
  props: THREE.BufferGeometry;
  textures: Map<string, TexturePair>;
  loadingTextures: Map<string, Promise<void>>;
  failedTextures: Map<string, number>;
  retired: boolean;
}
export type ArenaBake = Pick<ArenaBakeData, 'layout' | 'ground' | 'props'> & TexturePair;

const base = (id: BakedArenaId) => `${(import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/')}arenas/${id}/`;
async function fetchFile(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

async function loadGeometry(url: string, signal: AbortSignal, withColor: boolean) {
  const doc = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await (await fetchFile(url, signal)).arrayBuffer(), url.slice(0, url.lastIndexOf('/') + 1));
  const meshes: THREE.Mesh[] = [];
  doc.scene.updateMatrixWorld(true);
  doc.scene.traverse((node) => { if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh); });
  try {
    const m = meshes[0];
    if (meshes.length !== 1 || !m.geometry.getAttribute('position')) throw new Error(`${url}: expected one baked mesh`);
    if (withColor && !m.geometry.getAttribute('color')) throw new Error(`${url}: expected baked vertex colors`);
    const out = new THREE.BufferGeometry();
    for (const name of withColor ? ['position', 'color'] : ['position', 'normal']) {
      const a = m.geometry.getAttribute(name);
      if (!a) continue;
      // Quantized positions may use a node transform. Apply it only after decoding to float.
      const data = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(i, k);
      out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
    }
    const index = m.geometry.getIndex();
    if (index) out.setIndex(index.clone());
    if (!withColor && !out.getAttribute('normal')) out.computeVertexNormals();
    out.applyMatrix4(m.matrixWorld);
    return out;
  } finally {
    // This contract never needs the decoded GLTF materials or texture objects.
    for (const m of meshes) {
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        for (const value of Object.values(mat)) if ((value as THREE.Texture | null)?.isTexture) (value as THREE.Texture).dispose();
        mat.dispose();
      }
    }
  }
}

async function loadTexture(url: string, signal: AbortSignal, aniso: number) {
  const blob = await (await fetchFile(url, signal)).blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const t = await new THREE.TextureLoader().loadAsync(objectUrl);
    if (t.image.width > 4096 || t.image.height > 4096 || t.image.width * t.image.height > 7_000_000) {
      t.dispose();
      throw new Error(`${url}: exceeded arena texture budget`);
    }
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  } finally { URL.revokeObjectURL(objectUrl); }
}

async function fetchArenaBake(id: BakedArenaId): Promise<ArenaBakeData> {
  const signal = AbortSignal.timeout(9000);
  const prefix = base(id);
  const layout = parseArenaBakeLayout(await (await fetchFile(prefix + 'layout.json', signal)).json());
  const [ground, props] = await Promise.allSettled([
    loadGeometry(prefix + 'ground.glb', signal, false), loadGeometry(prefix + 'props.glb', signal, true),
  ] as const);
  if (ground.status === 'fulfilled' && props.status === 'fulfilled') {
    return { layout, ground: ground.value, props: props.value, textures: new Map(), loadingTextures: new Map(), failedTextures: new Map(), retired: false };
  }
  for (const asset of [ground, props]) if (asset.status === 'fulfilled') asset.value.dispose();
  throw new Error(`incomplete bake for ${id}`);
}

const cache = createArenaBakeCache(fetchArenaBake, (a) => {
  a.retired = true;
  a.ground.dispose(); a.props.dispose();
  for (const t of a.textures.values()) { t.inner.dispose(); t.outer.dispose(); }
  a.textures.clear();
}, (id, reason) => console.warn(`Baked arena ${id} unavailable; keeping the procedural arena`, reason));
export const keepArenaBake = cache.keep;

const tiers = ['low', 'medium', 'high'] as const;
const textureKey = (layout: ArenaBakeLayout, tier: ArenaBakeTier) => {
  const pair = layout.tex?.[tier];
  return pair ? `${pair.inner}|${pair.outer}` : 'webp';
};
/** Reuse a complete adjacent tier while the requested tier is on its way. */
export function arenaBakeTier(arena: BakedArenaId, tier: ArenaBakeTier): ArenaBakeTier | null {
  const bake = cache.get(arena);
  if (!bake) return null;
  const wanted = tiers.indexOf(tier);
  return [...tiers].sort((a, b) => Math.abs(tiers.indexOf(a) - wanted) - Math.abs(tiers.indexOf(b) - wanted))
    .find((candidate) => bake.textures.has(textureKey(bake.layout, candidate))) ?? null;
}
export function getArenaBake(arena: BakedArenaId, tier: ArenaBakeTier): ArenaBake | null {
  const bake = cache.get(arena), use = arenaBakeTier(arena, tier);
  const textures = bake && use && bake.textures.get(textureKey(bake.layout, use));
  return bake && textures ? { layout: bake.layout, ground: bake.ground, props: bake.props, ...textures } : null;
}

async function readTextureTier(id: BakedArenaId, tier: ArenaBakeTier, renderer: THREE.WebGPURenderer, bake: ArenaBakeData) {
  const key = textureKey(bake.layout, tier);
  if (bake.textures.has(key) || bake.retired || (bake.failedTextures.get(key) ?? -1) > Date.now()) return;
  const existing = bake.loadingTextures.get(key);
  if (existing) return existing;

  const compressed = bake.layout.tex?.[tier], signal = AbortSignal.timeout(9000);
  const read = async (slot: 'inner' | 'outer') => {
    const anisotropy = slot === 'inner' ? 4 : 2;
    if (!compressed) return loadTexture(base(id) + `ground-${slot}.webp`, signal, anisotropy);
    const loader = arenaKTX2Loader(renderer);
    const buffer = await (await fetchFile(base(id) + compressed[slot], signal)).arrayBuffer();
    const t = await new Promise<THREE.CompressedTexture>((resolve, reject) => loader.parse(buffer, resolve, reject));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  const loading = Promise.allSettled([read('inner'), read('outer')]).then(([inner, outer]) => {
    if (!bake.retired && inner.status === 'fulfilled' && outer.status === 'fulfilled') {
      bake.textures.set(key, { inner: inner.value, outer: outer.value });
      bake.failedTextures.delete(key);
    } else {
      for (const t of [inner, outer]) if (t.status === 'fulfilled') t.value.dispose();
      if (!bake.retired) {
        bake.failedTextures.set(key, Date.now() + 15_000);
        console.warn(`Baked arena ${id} ${tier} texture could not load; keeping the previous look`);
      }
    }
  }).finally(() => bake.loadingTextures.delete(key));
  bake.loadingTextures.set(key, loading);
  return loading;
}

export async function loadArenaBake(arena: BakedArenaId, tier: ArenaBakeTier, renderer: THREE.WebGPURenderer) {
  const bake = await cache.load(arena);
  if (bake) await readTextureTier(arena, tier, renderer, bake);
  return arenaBakeTier(arena, tier) === tier;
}

function shadowStamp() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const rad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  rad.addColorStop(0, 'rgba(19,17,26,.40)');
  rad.addColorStop(0.55, 'rgba(19,17,26,.19)');
  rad.addColorStop(1, 'rgba(19,17,26,0)');
  g.fillStyle = rad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function waterStamp() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 24; i++) {
    const x = (73 * i) % 256, y = 3 + (17 * i) % 26;
    g.strokeStyle = i % 2 ? 'rgba(255,255,255,.51)' : 'rgba(255,255,255,.27)';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 1, x + 13, y + 0.3); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1);
  return t;
}

export function buildBakedArena(
  scene: THREE.Scene, arena: BakedArenaId, quality: 'low' | 'high', renderer: THREE.WebGPURenderer | undefined, bake: ArenaBake,
  propSet: Map<PropName, Prop> | null,
): World {
  const theme = THEMES[arena], L = bake.layout;
  const group = new THREE.Group();
  group.name = `baked-arena-${arena}`;
  scene.add(group);
  resetSunnyLook();
  gradeAmount.value = 0;
  unitGrade.value = quality === 'high' ? 1 : 0;
  // Reverse the backdrop, not the simulation geometry, just like the existing Sunny bake.
  if (viewer.team === 1) group.rotation.y = Math.PI;

  const owned: Array<{ dispose(): void }> = [];
  const own = <T extends { dispose(): void }>(value: T): T => { owned.push(value); return value; };
  scene.background = new THREE.Color().setRGB(...L.world, THREE.SRGBColorSpace);
  scene.fog = new THREE.Fog(theme.fog, 110, 220);

  const shadows = gfx.tier === 'high';
  if (renderer) {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const sun = new THREE.DirectionalLight(new THREE.Color(...L.sun.color), theme.sun[1]);
  sun.position.fromArray(L.sun.dir).normalize().multiplyScalar(40);
  sun.castShadow = shadows;
  if (shadows) {
    const resolution = gfx.tier === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(resolution, resolution);
    const camera = sun.shadow.camera as THREE.OrthographicCamera;
    camera.left = -(ARENA.width / 2 + 2); camera.right = ARENA.width / 2 + 2;
    camera.top = ARENA.height / 2 + 2; camera.bottom = -(ARENA.height / 2 + 2);
    camera.near = 1; camera.far = 110;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2;
  }
  // The rooftop bake supplies its own neon colours. Lift actor faces with its
  // existing hemisphere fill, without relighting the baked ground or props.
  const fill = arena === 'neon'
    ? new THREE.HemisphereLight('#eee3ff', '#665573', 2.05)
    : new THREE.HemisphereLight(...theme.hemi);
  group.add(fill, sun, sun.target);

  // KTX2 stores top row first; Three's standard image upload flips the WebP fallback.
  const project = (r: BakeRegion, t: THREE.Texture) => vec2(positionLocal.x.sub(r.x0).div(r.x1 - r.x0),
    (t.flipY ? float(r.z1).sub(positionLocal.z) : positionLocal.z.sub(r.z0)).div(r.z1 - r.z0));
  const I = L.inner;
  const inside = step(float(I.x0), positionLocal.x).mul(step(positionLocal.x, float(I.x1)))
    .mul(step(float(I.z0), positionLocal.z)).mul(step(positionLocal.z, float(I.z1)));
  const groundMat = own(new THREE.MeshBasicNodeMaterial());
  groundMat.colorNode = mix(texture(bake.outer, project(L.outer, bake.outer)).rgb, texture(bake.inner, project(I, bake.inner)).rgb, inside)
    .mul(mix(float(0.68), float(1), abs(normalLocal.y)));
  const ground = new THREE.Mesh(bake.ground, groundMat);
  ground.name = 'baked-ground';
  const props = new THREE.Mesh(bake.props, own(new THREE.MeshBasicMaterial({ vertexColors: true })));
  props.name = 'baked-props';
  group.add(ground, props);

  const plane = (x: number, z: number) => own(new THREE.PlaneGeometry(x, z).rotateX(-Math.PI / 2));
  if (shadows) {
    const catcher = new THREE.Mesh(plane(ARENA.width + 4, ARENA.height + 4), own(new THREE.ShadowMaterial({ color: '#19172a', opacity: 0.30 })));
    catcher.position.y = 0.012;
    catcher.receiveShadow = true; catcher.renderOrder = 1;
    group.add(catcher);
  }
  const matrix = new THREE.Matrix4();
  const spots = [...towerSpots(0), ...towerSpots(1)];
  const contacts = own(new THREE.InstancedMesh(plane(2, 2), own(new THREE.MeshBasicMaterial({ map: own(shadowStamp()), transparent: true, depthWrite: false })), spots.length));
  spots.forEach((s, i) => {
    const rad = s.type === 'main' ? 3.2 : 2.5;
    matrix.makeScale(rad, 1, rad).setPosition(s.x - ARENA.width / 2, 0.045, ARENA.riverCenter - s.y);
    contacts.setMatrixAt(i, matrix);
  });
  contacts.renderOrder = 2;
  group.add(contacts);

  const motion = sceneryMotionAllowed();
  let ripples: THREE.Texture | null = null;
  let river: THREE.Mesh | null = null;
  if (quality === 'high' && L.waterRipples !== false) {
    ripples = own(waterStamp());
    river = new THREE.Mesh(plane(ARENA.width + 8, ARENA.riverMax - ARENA.riverMin), own(new THREE.MeshBasicMaterial({
      map: ripples, color: new THREE.Color(theme.water[0]).lerp(new THREE.Color('#daf2ff'), 0.7), opacity: 0.40, transparent: true, depthWrite: false,
    })));
    river.position.y = -0.283; river.renderOrder = 3;
    river.name = 'baked-river-flow';
    group.add(river);
  }

  for (const [name, transforms] of Object.entries(L.tripo) as Array<[PropName, number[][]]>) {
    const prop = propSet?.get(name);
    if (!prop || !transforms.length) continue;
    for (const part of prop.parts) {
      const mesh = own(new THREE.InstancedMesh(part.geometry, own(propMaterial(part.material, { glow: name === 'lamp-post' ? 0.4 : 0 })), transforms.length));
      transforms.forEach((m, i) => mesh.setMatrixAt(i, matrix.fromArray(m)));
      mesh.castShadow = shadows && name !== 'bridge';
      mesh.receiveShadow = shadows && name === 'bridge';
      mesh.name = `baked-tripo-${name}`;
      group.add(mesh);
    }
  }

  const atmosphere = mountArenaLife(group, arena, quality);
  return {
    group,
    setRain() { /* baked arenas do not replace simulation/weather rules */ },
    setShadows(on) { sun.castShadow = shadows && on; },
    update(_dt, time) {
      if (river) river.visible = gfx.tier !== 'low';
      if (motion && ripples) {
        ripples.offset.x = (time * (arena === 'junkyard' ? 0.026 : 0.046)) % 1;
        ripples.offset.y = Math.sin(time * 0.5) * 0.022;
      }
      atmosphere?.update(time);
    },
    dispose() {
      group.removeFromParent();
      sun.shadow.dispose();
      atmosphere?.dispose();
      for (const resource of owned) resource.dispose();
    },
  };
}
