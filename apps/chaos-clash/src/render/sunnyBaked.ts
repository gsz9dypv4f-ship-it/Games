// Sunny Park, baked from Astra's approved look-target scene
// (apps/chaos-clash/art-astra/look-targets/01-sunny-park.blend, via tools/blender/sunny_bake.py,
// packed for the game by scripts/build-sunny.mjs).
//
// Everything static is lit offline in Cycles and drawn unlit here, so Low, Medium and High
// all show the same sunshine, soft shadows and bounce light:
//   - ground.glb: the ground's real shape (raised field, sunken river, terraces, plazas);
//     two top-down renders (a detailed one of the part the battle camera sees, a coarse wide
//     one) are projected onto it by position. They are GPU-compressed KTX2 textures, one size
//     per tier (High and Medium 1024 x 2048, Low 512 x 1024; see build-sunny.mjs), so a phone
//     only downloads and holds its own tier.
//   - props.glb: hedges, flowers, the garden arch, fountains, benches, walls, bank stones...
//     merged into ONE mesh with the lighting baked into its vertex colours; triangles no battle
//     or results camera can see are cut at build time, the background is simplified
//   - the Tripo trees, lamp posts, rocks and bridges are the game's own optimised copies,
//     instanced where Astra put them (layout.json; the ones never on screen are left out),
//     with lighter versions (lod-*.glb) on Medium and Low
// Moving things (troops, towers) are lit live by a sun matching Astra's key light. Real-time
// shadows only on High (troops and towers only: the scenery's shadows are already baked);
// Medium and Low use soft contact shadows, which the baked light makes hard to tell apart.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { arenaKTX2Loader } from './arenaTextureLoader';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { abs, float, length, mix, normalLocal, positionLocal, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { ARENA, towerSpots } from '@games/chaos-core';
import { gfx, gradeAmount, rimScale, troopDraw, unitGrade } from './materials';
import { viewer, type World } from './coords';
import { propMaterial, type Prop, type PropName } from './props';
import { bendParkTree, sunnyFlags, sunnyFountainJets, sunnyMotionTime } from './sunnyLife';

type Tier = 'low' | 'medium' | 'high';
interface Region { x0: number; x1: number; z0: number; z1: number }
interface Layout {
  inner: Region; outer: Region;
  /** the ground texture files per tier (KTX2; tiers of the same size share a file) */
  tex: Record<Tier, { inner: string; outer: string }>;
  sun: { dir: [number, number, number]; color: [number, number, number] };
  world: [number, number, number];
  tripo: Partial<Record<PropName, number[][]>>;
  /** Tripo props with a lighter version (lod-<name>.glb) for Medium and Low */
  lods?: PropName[];
  /** fountain pools: centre (game x, z), water height y, radius r */
  fountains?: Array<{ x: number; y: number; z: number; r: number }>;
}
interface Tex { inner: THREE.Texture; outer: THREE.Texture }
export interface SunnyBake {
  layout: Layout; ground: THREE.BufferGeometry; props: THREE.BufferGeometry;
  /** the lighter Tripo props, one geometry per part (same order as the full prop's parts) */
  lods: Map<PropName, THREE.BufferGeometry[]>;
  tex: Partial<Record<Tier, Tex>>;
}

/** Astra's look for troops on this arena (her render had a stronger rim and bigger troops) */
export const SUNNY_LOOK = { rim: 1.5, troopScale: 1.12 };

const base = () => `${(import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/')}`;
const dir = () => `${base()}arenas/sunny/`;

/** the baked Sunny Park (null until it has loaded) */
export const bakeStore: { sunny: SunnyBake | null } = { sunny: null };
let loading: Promise<SunnyBake | null> | null = null;
const texLoading = new Map<Tier, Promise<void>>();

const ORDER: Tier[] = ['high', 'medium', 'low'];
/** the texture tier to draw with: this tier's if loaded, else the nearest loaded one */
export function sunnyTexTier(want: Tier): Tier | null {
  const t = bakeStore.sunny?.tex;
  if (!t) return null;
  if (t[want]) return want;
  const i = ORDER.indexOf(want);
  return [...ORDER].sort((a, b) => Math.abs(ORDER.indexOf(a) - i) - Math.abs(ORDER.indexOf(b) - i)).find((x) => t[x]) ?? null;
}

function loadTex(bake: SunnyBake, tier: Tier, renderer: THREE.WebGPURenderer): Promise<void> {
  let p = texLoading.get(tier);
  if (!p) {
    const ktx2 = arenaKTX2Loader(renderer);
    const files = bake.layout.tex[tier];
    const one = (name: 'inner' | 'outer') => ktx2.loadAsync(`${dir()}${files[name]}`).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = name === 'inner' ? 8 : 4;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    });
    p = Promise.all([one('inner'), one('outer')]).then(([inner, outer]) => {
      bake.tex[tier] = { inner, outer };
    });
    p.catch(() => texLoading.delete(tier));
    texLoading.set(tier, p);
  }
  return p;
}

/** Load the baked park (once) and its textures for `tier` (once per tier). Resolves to null if
 *  anything fails: the code-built Sunny Park is drawn instead. */
export function loadSunnyBake(tier: Tier, renderer: THREE.WebGPURenderer): Promise<SunnyBake | null> {
  if (!loading) {
    const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const parts = (name: string) => gl.loadAsync(dir() + name).then((g) => {
      const out: THREE.BufferGeometry[] = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        // the files are quantised (small integers + a node scale): back to plain floats before
        // moving them into place, or the integer attributes would clamp
        const src = m.geometry, geo = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(src.attributes) as Array<[string, THREE.BufferAttribute]>) {
          const f = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
          geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
        }
        if (src.index) geo.setIndex(src.index);
        out.push(geo.applyMatrix4(m.matrixWorld));
      });
      if (!out.length) throw new Error(`${name}: no mesh`);
      return out;
    });
    loading = fetch(dir() + 'layout.json').then((r) => { if (!r.ok) throw new Error(`layout ${r.status}`); return r.json() as Promise<Layout>; })
      .then(async (layout) => {
        const lods = new Map<PropName, THREE.BufferGeometry[]>();
        const [[ground], [props]] = await Promise.all([parts('ground.glb'), parts('props.glb'),
          ...(layout.lods ?? []).map((n) => parts(`lod-${n}.glb`).then((g) => { lods.set(n, g); }))]);
        const bake: SunnyBake = { layout, ground, props, lods, tex: {} };
        await loadTex(bake, tier, renderer);
        return (bakeStore.sunny = bake); // usable once one tier's textures are in
      })
      .catch((err) => { console.warn('baked Sunny Park failed to load', err); bakeStore.sunny = null; return null; });
    return loading;
  }
  return loading.then(async (b) => { if (b) await loadTex(b, tier, renderer).catch((err) => console.warn(`baked Sunny Park ${tier} textures failed`, err)); return b; });
}

function ripples(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    const x = r() * 512, y = 4 + r() * 56, w = 12 + r() * 30;
    g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; g.lineWidth = 1.5 + r() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Restore the look switches the baked park turns on (any other arena calls this). */
export function resetSunnyLook() {
  gradeAmount.value = 1;
  unitGrade.value = 0;
  rimScale.value = 1;
  troopDraw.arena = 1;
}

export function buildBakedSunny(scene: THREE.Scene, quality: 'low' | 'high', renderer: THREE.WebGPURenderer | undefined, bake: SunnyBake, props: Map<PropName, Prop> | null): World {
  const { layout: L } = bake;
  const tier: Tier = quality === 'low' ? 'low' : gfx.tier === 'high' ? 'high' : 'medium';
  const tex = bake.tex[sunnyTexTier(tier) ?? tier]!;
  const group = new THREE.Group();
  scene.add(group);
  const low = tier === 'low';
  const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const owned: Array<() => void> = [];
  const own = (...items: { dispose(): void }[]) => owned.push(() => { for (const item of items) item.dispose(); });
  const movingTrees: THREE.InstancedMesh[] = [];
  const treeSpots = L.tripo.tree ?? [];
  const treeMatrix = new THREE.Matrix4();
  let lastTime = 0, lastTreeTime = 0, disposed = false;
  // Astra's colours are final (her colour transform is in the bake): no grade on the frame;
  // troops and towers grade themselves on Medium/High so they keep their punch
  gradeAmount.value = 0;
  unitGrade.value = quality === 'high' ? 1 : 0;
  rimScale.value = SUNNY_LOOK.rim;
  troopDraw.arena = SUNNY_LOOK.troopScale;
  // the scene is not symmetric (garden in front, wall and woods behind): online as the second
  // player the camera looks from the other end, so turn the whole park with it
  if (viewer.team === 1) group.rotation.y = Math.PI;

  const sky = new THREE.Color().setRGB(...L.world, THREE.SRGBColorSpace);
  const haze = new THREE.Color('#9fc7a6');
  scene.background = sky.clone().lerp(new THREE.Color('#bfe3ff'), 0.35);
  scene.fog = new THREE.Fog(haze, 110, 220);

  // real-time sun shadows: High only (the baked light already has every scenery shadow)
  const shadows = tier === 'high';
  if (renderer) {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  // ---- live light for troops and towers: Astra's warm key + a cool sky fill ----
  const sunCol = new THREE.Color(...L.sun.color);
  group.add(new THREE.HemisphereLight('#cfe6ff', '#5d7a3a', 1.35));
  const sun = new THREE.DirectionalLight(sunCol, 2.6);
  sun.position.set(L.sun.dir[0] * 40, L.sun.dir[1] * 40, L.sun.dir[2] * 40);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = shadows;
  if (shadows) {
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -(ARENA.width / 2 + 2); sc.right = ARENA.width / 2 + 2; sc.top = ARENA.height / 2 + 2; sc.bottom = -(ARENA.height / 2 + 2); sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
  }
  group.add(sun, sun.target);
  if (shadows) own(sun.shadow);

  // ---- ground: the two baked renders projected from above onto the real shape ----
  // (KTX2 textures are stored top row first: no flip)
  const proj = (r: Region, t: THREE.Texture) => vec2(positionLocal.x.sub(r.x0).div(r.x1 - r.x0),
    t.flipY ? float(r.z1).sub(positionLocal.z).div(r.z1 - r.z0) : positionLocal.z.sub(r.z0).div(r.z1 - r.z0));
  const I = L.inner;
  const inside = step(float(I.x0), positionLocal.x).mul(step(positionLocal.x, float(I.x1))).mul(step(float(I.z0), positionLocal.z)).mul(step(positionLocal.z, float(I.z1)));
  const groundMat = new THREE.MeshBasicNodeMaterial();
  const col = mix(texture(tex.outer, proj(L.outer, tex.outer)).rgb, texture(tex.inner, proj(I, tex.inner)).rgb, inside);
  // walls (field edge, banks, terrace steps) take the edge colour of the render: shade them a bit
  groundMat.colorNode = col.mul(mix(float(0.62), float(1), abs(normalLocal.y)));
  const ground = new THREE.Mesh(bake.ground, groundMat);
  own(groundMat); // the shared geometry and textures stay cached
  ground.name = 'baked-ground';
  group.add(ground);
  // live shadows of troops and towers (High), on a shadow-only layer over the field
  if (shadows) {
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width + 1, ARENA.height + 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#1d3412', opacity: 0.32 }));
    catcher.position.y = 0.012;
    own(catcher.geometry, catcher.material);
    catcher.receiveShadow = true;
    catcher.renderOrder = 1;
    group.add(catcher);
  }
  // soft contact shadows under the towers (all tiers; troops have their own)
  {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(20,30,10,0.45)'); gr.addColorStop(0.55, 'rgba(20,30,10,0.22)'); gr.addColorStop(1, 'rgba(20,30,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    const spots = [...towerSpots(0), ...towerSpots(1)];
    const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => { const rad = s.type === 'main' ? 3.4 : 2.7; blobs.setMatrixAt(i, m.makeScale(rad, 1, rad).setPosition(s.x - ARENA.width / 2, 0.3, ARENA.riverCenter - s.y)); });
    blobs.instanceMatrix.needsUpdate = true;
    own(blobs, blobs.geometry, blobs.material, t);
    blobs.renderOrder = 2;
    group.add(blobs);
  }

  // ---- river: the baked water with two layers of ripples drifting over it ----
  const rip = low ? [ripples(11)] : [ripples(11), ripples(29)];
  rip[0].repeat.set(6, 1); rip[1]?.repeat.set(9, 1);
  for (const [i, t] of rip.entries()) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width + 2, 2.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: i ? 0.35 : 0.5, depthWrite: false }));
    own(m.geometry, m.material, t);
    m.position.y = -0.29 + i * 0.005;
    m.renderOrder = 3;
    group.add(m);
  }

  // ---- fountains: rings spreading over the baked water (one instanced draw) ----
  const time = uniform(0);
  if (L.fountains?.length) {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const d = length(uv().sub(0.5)).mul(2);
    const wave = sin(d.mul(22).sub(time.mul(3.2))).mul(0.5).add(0.5);
    const rings = smoothstep(0.8, 0.97, wave).mul(float(1).sub(smoothstep(0.78, 0.97, d))).mul(smoothstep(0.08, 0.3, d));
    mat.colorNode = vec3(0.75, 0.95, 1).mul(rings.mul(0.22));
    const f = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat, L.fountains.length);
    const m = new THREE.Matrix4();
    L.fountains.forEach((p, i) => f.setMatrixAt(i, m.makeScale(p.r, 1, p.r).setPosition(p.x, p.y + 0.015, p.z)));
    f.instanceMatrix.needsUpdate = true;
    own(f, f.geometry, mat);
    f.renderOrder = 3;
    f.name = 'fountain-ripples';
    group.add(f);
  }

  // One opaque batch each for jets and pennants; Low keeps static flags only.
  if (!low) {
    const jets = sunnyFountainJets(group, L.fountains ?? [], time);
    if (jets) owned.push(jets);
  }
  owned.push(sunnyFlags(group, time, !low));

  // ---- baked props: one mesh, one draw ----
  const propMesh = new THREE.Mesh(bake.props, new THREE.MeshBasicMaterial({ vertexColors: true }));
  own(propMesh.material);
  propMesh.name = 'baked-props';
  group.add(propMesh);

  // ---- Tripo trees, lamps, rocks and bridges where Astra placed them ----
  if (props) {
    const m = new THREE.Matrix4();
    for (const [name, mats] of Object.entries(L.tripo) as Array<[PropName, number[][]]>) {
      const prop = props.get(name);
      if (!prop || !mats.length) continue;
      const lod = tier !== 'high' ? bake.lods.get(name) : undefined;
      prop.parts.forEach((part, k) => {
        const mat = propMaterial(part.material, { glow: name === 'lamp-post' ? 0.6 : 0 });
        const mesh = new THREE.InstancedMesh(lod?.[k] ?? part.geometry, mat, mats.length);
        mats.forEach((a, i) => mesh.setMatrixAt(i, m.fromArray(a)));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        if (!low && name === 'tree') {
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.34;
          movingTrees.push(mesh);
        }
        own(mesh, mat);
        // their shadows are in the bake; only the bridges catch the troops' live shadows (High)
        mesh.castShadow = false;
        mesh.receiveShadow = shadows && name === 'bridge';
        mesh.name = `tripo-${name}`;
        group.add(mesh);
      });
    }
  }

  return {
    group,
    setRain() { /* no rain in the park */ },
    setShadows(on: boolean) { sun.castShadow = on && shadows; },
    update(_dt: number, t: number) {
      if (disposed) return;
      const now = sunnyMotionTime(t, motion?.matches === true);
      if (now !== lastTime) {
        rip[0].offset.x = (now * 0.03) % 1;
        if (rip[1]) {
          rip[1].offset.x = (-now * 0.045) % 1;
          rip[1].offset.y = Math.sin(now * 0.7) * 0.04;
        }
        time.value = lastTime = now;
      }
      // Eight original placement transforms. 30 Hz is ample for this slow sway.
      if (movingTrees.length && (now === 0 ? lastTreeTime !== 0 : Math.abs(now - lastTreeTime) >= 1 / 30)) {
        for (let i = 0; i < treeSpots.length; i++) {
          bendParkTree(treeMatrix, treeSpots[i], now);
          for (const tree of movingTrees) tree.setMatrixAt(i, treeMatrix);
        }
        for (const tree of movingTrees) tree.instanceMatrix.needsUpdate = true;
        lastTreeTime = now;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const dispose of owned) dispose();
    },
  };
}
