// Sunny Park, baked from Astra's approved look-target scene
// (apps/chaos-clash/art-astra/look-targets/01-sunny-park.blend, via tools/blender/sunny_bake.py).
//
// Everything static is lit offline in Cycles and drawn unlit here, so Low, Medium and High
// all show the same sunshine, soft shadows and bounce light:
//   - ground.glb: the ground's real shape (raised field, sunken river, terraces, plazas);
//     two top-down renders (a detailed one around the field, a coarse wide one) are
//     projected onto it by position
//   - props.glb: hedges, flowers, the garden arch, fountains, benches, walls, bank stones...
//     with the lighting baked into their vertex colours
//   - the Tripo trees, lamp posts, rocks and bridges are the game's own optimised copies,
//     placed exactly where Astra put them (layout.json), lit by the same warm key
// Moving things (troops, towers) are lit live by a sun matching Astra's key light and cast
// real shadows onto a shadow-only layer over the field on Medium and High.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { abs, float, mix, normalLocal, positionLocal, step, texture, vec2 } from 'three/tsl';
import { ARENA, towerSpots } from '@games/chaos-core';
import { gfx, gradeAmount } from './materials';
import { viewer, type World } from './coords';
import { propMaterial, type Prop, type PropName } from './props';

interface Region { x0: number; x1: number; z0: number; z1: number }
interface Layout {
  inner: Region; outer: Region;
  sun: { dir: [number, number, number]; color: [number, number, number] };
  world: [number, number, number];
  tripo: Partial<Record<PropName, number[][]>>;
}
export interface SunnyBake { layout: Layout; ground: THREE.BufferGeometry; props: THREE.BufferGeometry; inner: THREE.Texture; outer: THREE.Texture }

const base = () => `${(import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/')}arenas/sunny/`;

/** the baked Sunny Park (null until it has loaded) */
export const bakeStore: { sunny: SunnyBake | null } = { sunny: null };
let loading: Promise<SunnyBake | null> | null = null;

export function loadSunnyBake(): Promise<SunnyBake | null> {
  if (!loading) {
    const tl = new THREE.TextureLoader();
    const tex = (name: string, aniso: number) => tl.loadAsync(base() + name).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    });
    const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const geo = (name: string) => gl.loadAsync(base() + name).then((g) => {
      let out: THREE.BufferGeometry | null = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || out) return;
        // the files are quantised (small integers + a node scale): back to plain floats before
        // moving them into place, or the integer attributes would clamp
        const src = m.geometry, geo = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(src.attributes) as Array<[string, THREE.BufferAttribute]>) {
          const f = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
          geo.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
        }
        if (src.index) geo.setIndex(src.index);
        out = geo.applyMatrix4(m.matrixWorld);
      });
      if (!out) throw new Error(`${name}: no mesh`);
      return out as THREE.BufferGeometry;
    });
    loading = Promise.all([
      fetch(base() + 'layout.json').then((r) => { if (!r.ok) throw new Error(`layout ${r.status}`); return r.json() as Promise<Layout>; }),
      geo('ground.glb'), geo('props.glb'), tex('ground-inner.webp', 8), tex('ground-outer.webp', 4),
    ]).then(([layout, ground, props, inner, outer]) => (bakeStore.sunny = { layout, ground, props, inner, outer }))
      .catch((err) => { console.warn('baked Sunny Park failed to load', err); return null; });
  }
  return loading;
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

export function buildBakedSunny(scene: THREE.Scene, quality: 'low' | 'high', renderer: THREE.WebGPURenderer | undefined, bake: SunnyBake, props: Map<PropName, Prop> | null): World {
  const { layout: L } = bake;
  const group = new THREE.Group();
  scene.add(group);
  // Astra's colours are final (her colour transform is in the bake): no extra grade on Medium/High
  gradeAmount.value = 0;
  // the scene is not symmetric (garden in front, wall and woods behind): online as the second
  // player the camera looks from the other end, so turn the whole park with it
  if (viewer.team === 1) group.rotation.y = Math.PI;

  const sky = new THREE.Color().setRGB(...L.world, THREE.SRGBColorSpace);
  const haze = new THREE.Color('#9fc7a6');
  scene.background = sky.clone().lerp(new THREE.Color('#bfe3ff'), 0.35);
  scene.fog = new THREE.Fog(haze, 110, 220);

  const shadows = quality === 'high';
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
    const size = gfx.tier === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -(ARENA.width / 2 + 2); sc.right = ARENA.width / 2 + 2; sc.top = ARENA.height / 2 + 2; sc.bottom = -(ARENA.height / 2 + 2); sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
  }
  group.add(sun, sun.target);

  // ---- ground: the two baked renders projected from above onto the real shape ----
  const proj = (r: Region) => vec2(positionLocal.x.sub(r.x0).div(r.x1 - r.x0), float(r.z1).sub(positionLocal.z).div(r.z1 - r.z0));
  const I = L.inner;
  const inside = step(float(I.x0), positionLocal.x).mul(step(positionLocal.x, float(I.x1))).mul(step(float(I.z0), positionLocal.z)).mul(step(positionLocal.z, float(I.z1)));
  const groundMat = new THREE.MeshBasicNodeMaterial();
  const col = mix(texture(bake.outer, proj(L.outer)).rgb, texture(bake.inner, proj(I)).rgb, inside);
  // walls (field edge, banks, terrace steps) take the edge colour of the render: shade them a bit
  groundMat.colorNode = col.mul(mix(float(0.62), float(1), abs(normalLocal.y)));
  const ground = new THREE.Mesh(bake.ground, groundMat);
  ground.name = 'baked-ground';
  group.add(ground);
  // live shadows of troops and towers (the baked ones are already in the renders)
  if (shadows) {
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width + 4, ARENA.height + 4).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#1d3412', opacity: 0.32 }));
    catcher.position.y = 0.012;
    catcher.receiveShadow = true;
    catcher.renderOrder = 1;
    group.add(catcher);
  }
  // soft contact shadows under the towers (all tiers)
  {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(20,30,10,0.45)'); gr.addColorStop(0.55, 'rgba(20,30,10,0.22)'); gr.addColorStop(1, 'rgba(20,30,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    for (const s of [...towerSpots(0), ...towerSpots(1)]) {
      const rad = s.type === 'main' ? 3.4 : 2.7;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2).rotateX(-Math.PI / 2), mat);
      m.position.set(s.x - ARENA.width / 2, 0.3, ARENA.riverCenter - s.y);
      m.renderOrder = 2;
      group.add(m);
    }
  }

  // ---- river: the baked water with two layers of ripples drifting over it ----
  const rip = [ripples(11), ripples(29)];
  rip[0].repeat.set(6, 1); rip[1].repeat.set(9, 1);
  for (const [i, t] of rip.entries()) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(42, 2.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: i ? 0.35 : 0.5, depthWrite: false }));
    m.position.y = -0.29 + i * 0.005;
    m.renderOrder = 3;
    group.add(m);
  }

  // ---- baked props: one mesh, one draw ----
  const propMesh = new THREE.Mesh(bake.props, new THREE.MeshBasicMaterial({ vertexColors: true }));
  propMesh.name = 'baked-props';
  group.add(propMesh);

  // ---- Tripo trees, lamps, rocks and bridges where Astra placed them ----
  if (props) {
    const m = new THREE.Matrix4();
    for (const [name, mats] of Object.entries(L.tripo) as Array<[PropName, number[][]]>) {
      const prop = props.get(name);
      if (!prop || !mats.length) continue;
      for (const part of prop.parts) {
        const mat = propMaterial(part.material, { glow: name === 'lamp-post' ? 0.6 : 0 });
        const mesh = new THREE.InstancedMesh(part.geometry, mat, mats.length);
        mats.forEach((a, i) => mesh.setMatrixAt(i, m.fromArray(a)));
        mesh.castShadow = shadows && name !== 'bridge';
        mesh.receiveShadow = shadows && name === 'bridge';
        mesh.name = `tripo-${name}`;
        group.add(mesh);
      }
    }
  }

  return {
    group,
    setRain() { /* no rain in the park */ },
    setShadows(on: boolean) { sun.castShadow = on && shadows; },
    update(_dt: number, time: number) {
      rip[0].offset.x = (time * 0.03) % 1;
      rip[1].offset.x = (-time * 0.045) % 1;
      rip[1].offset.y = Math.sin(time * 0.7) * 0.04;
    },
  };
}
