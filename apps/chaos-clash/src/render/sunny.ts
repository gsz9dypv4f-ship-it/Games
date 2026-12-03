// "Sunny Park" arena: bright, clean and readable. Neon only as accents
// (bridge rails, lanterns, corner caps). Sun shadows on both tiers, sharper on high.
import { THEMES, type ArenaId, type SmallProp, type TallProp } from './arenaThemes';
import * as THREE from 'three/webgpu';
import { ARENA, towerSpots } from '@games/chaos-core';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bloomOn, gfx } from './materials';
import { abs, color, float, mix, mx_noise_float, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl';

/** shared clock for the water shader (updated by the world's update) */
const waterTime = uniform(0);
import { colorOf, type World } from './coords';
import { dressArena, tripoBridges, type Prop, type PropName } from './props';

const W = ARENA.width, H = ARENA.height;

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** Merge plain (non-instanced) meshes that share a material into a single mesh.
 *  Plain single-colour toon props (wood, stone, rope...) are merged across
 *  materials too: their colour is baked into the vertices, so a whole set of
 *  props costs one draw call. */
function batchStatic(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const byKey = new Map<unknown, THREE.Mesh[]>();
  const toonShared = new Map<string, THREE.MeshToonMaterial>();
  const plainToon = (m: THREE.Material): m is THREE.MeshToonMaterial => {
    const t = m as THREE.MeshToonMaterial;
    return !!t.isMeshToonMaterial && !t.map && !t.transparent && !t.vertexColors && !t.emissiveMap && t.emissive.getHex() === 0;
  };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const mat = m.material as THREE.Material;
    const key = plainToon(mat) ? `toon|${m.castShadow}|${m.receiveShadow}|${mat.side}|${mat.gradientMap?.uuid ?? ''}` : mat;
    const list = byKey.get(key) ?? [];
    list.push(m);
    byKey.set(key, list);
  });
  for (const [key, meshes] of byKey) {
    if (meshes.length < 2) continue;
    const colourBake = typeof key === 'string';
    const mat0 = meshes[0].material as THREE.MeshStandardMaterial;
    const useUv = !colourBake && !!mat0.map;
    const geos = meshes.map((m) => {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(useUv && name === 'uv')) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      g = g.applyMatrix4(m.matrixWorld);
      if (colourBake) {
        const c = (m.material as THREE.MeshToonMaterial).color; // already linear, like vertex colours
        const n = g.attributes.position.count;
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      return g;
    });
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    let mat: THREE.Material = mat0;
    if (colourBake) {
      mat = toonShared.get(key) ?? new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: (meshes[0].material as THREE.MeshToonMaterial).gradientMap ?? null, side: mat0.side });
      toonShared.set(key, mat as THREE.MeshToonMaterial);
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = meshes.some((m) => m.castShadow);
    mesh.receiveShadow = meshes.some((m) => m.receiveShadow);
    mesh.renderOrder = meshes[0].renderOrder;
    for (const m of meshes) m.removeFromParent();
    root.add(mesh);
  }
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** the big props standing around the field: trees, rooftop AC units, tyre stacks, crystals, lab tanks */
function tallPropGeometry(kind: TallProp): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const ni = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  if (kind === 'box') return {
    trunk: new THREE.BoxGeometry(1.9, 0.18, 1.5).translate(0, 0.09, 0),
    crown: ni([new RoundedBoxGeometry(1.6, 1.0, 1.3, 2, 0.12).translate(0, 0.68, 0), new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16).translate(0, 1.22, 0), new RoundedBoxGeometry(0.5, 0.6, 0.5, 1, 0.08).translate(0.5, 1.45, -0.3)]),
  };
  if (kind === 'tires') return {
    trunk: new THREE.CylinderGeometry(0.2, 0.2, 0.05, 8).translate(0, 0.02, 0),
    crown: ni([0, 1, 2, 3].map((i) => new THREE.TorusGeometry(0.62 - i * 0.04, 0.26, 8, 16).rotateX(Math.PI / 2).translate((i % 2) * 0.12, 0.26 + i * 0.46, (i % 3) * 0.06))),
  };
  if (kind === 'crystal') return {
    trunk: new THREE.CylinderGeometry(0.55, 0.75, 0.35, 7).translate(0, 0.17, 0),
    crown: ni([[0, 2.4, 0, 0], [0.4, 1.6, 0.2, 0.4], [-0.35, 1.8, -0.2, -0.45], [0.1, 1.3, -0.4, -0.2]].map(([x, h, z, tilt]) => new THREE.ConeGeometry(0.32, h, 6).translate(0, h / 2, 0).rotateZ(tilt).rotateX(tilt * 0.5).translate(x, 0.2, z))),
  };
  if (kind === 'tank') return {
    trunk: new THREE.CylinderGeometry(0.78, 0.85, 0.3, 16).translate(0, 0.15, 0),
    crown: ni([new THREE.CylinderGeometry(0.62, 0.62, 1.8, 16).translate(0, 1.2, 0), new THREE.SphereGeometry(0.62, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 2.1, 0), new THREE.TorusGeometry(0.64, 0.06, 6, 20).rotateX(Math.PI / 2).translate(0, 0.75, 0)]),
  };
  return {
    trunk: new THREE.CylinderGeometry(0.16, 0.26, 1.3, 10).translate(0, 0.65, 0),
    // puffy crown: overlapping balls
    crown: ni([
      new THREE.SphereGeometry(0.95, 16, 12).translate(0, 1.95, 0),
      new THREE.SphereGeometry(0.7, 14, 10).translate(0.55, 1.6, 0.2),
      new THREE.SphereGeometry(0.65, 14, 10).translate(-0.45, 1.65, -0.25),
      new THREE.SphereGeometry(0.55, 12, 9).translate(0.1, 2.6, 0.05),
    ]),
  };
}

/** small props at the field edges: bushes, boxes (AC units / scrap / consoles), pods */
function smallPropGeometry(kind: SmallProp): THREE.BufferGeometry {
  const ni = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  if (kind === 'box') return ni([new RoundedBoxGeometry(0.8, 0.6, 0.7, 1, 0.08), new RoundedBoxGeometry(0.5, 0.42, 0.5, 1, 0.06).translate(0.55, -0.08, 0.1)]);
  if (kind === 'pod') return ni([new THREE.SphereGeometry(0.42, 12, 9).scale(1, 1.3, 1), new THREE.SphereGeometry(0.3, 10, 8).scale(1, 1.4, 1).translate(0.45, -0.08, 0.1), new THREE.SphereGeometry(0.24, 10, 8).scale(1, 1.5, 1).translate(-0.38, -0.12, -0.05)]);
  return ni([
    new THREE.SphereGeometry(0.5, 12, 9),
    new THREE.SphereGeometry(0.38, 10, 8).translate(0.42, -0.08, 0.1),
    new THREE.SphereGeometry(0.34, 10, 8).translate(-0.4, -0.1, -0.05),
  ]);
}

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function skyGradient(sky: string, haze: string): THREE.Texture | THREE.Color {
  if (typeof document === 'undefined') return new THREE.Color(sky);
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const g = c.getContext('2d');
  if (!g) return new THREE.Color(sky);
  const top = new THREE.Color(sky).offsetHSL(0, 0.12, -0.12);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${top.getHexString()}`);
  grad.addColorStop(0.55, sky);
  grad.addColorStop(1, haze);
  g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** sim (x, y) -> world, same mapping as toWorld */
const wx = (x: number) => x - W / 2;
const wz = (y: number) => ARENA.riverCenter - y;

/** Build an arena (Sunny Park by default; other arenas swap colours and prop shapes, see arenaThemes.ts). */
export function buildSunnyWorld(scene: THREE.Scene, quality: 'low' | 'high', renderer?: THREE.WebGPURenderer, arena: ArenaId = 'sunny', props?: Map<PropName, Prop> | null): World {
  /** the Tripo props, once loaded (render/props.ts); without them the code-built ones are used */
  const tripo = props && props.size ? props : null;
  const T = THEMES[arena];
  const group = new THREE.Group();
  scene.add(group);
  // Update D: a painted sky gradient (deeper colour overhead, the haze colour at the horizon)
  // instead of one flat colour; a 2x256 texture, so free on every tier
  scene.background = skyGradient(T.sky, T.fog);
  scene.fog = new THREE.Fog(T.fog, 110, 220);
  // real sun shadows on both tiers (sharper map on high)
  const shadows = true;
  if (renderer) {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const rnd = seeded(42);

  // ---- light: soft sky + warm sun ----
  const hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(T.sun[0], T.sun[1]);
  sun.position.set(-9, 26, 14);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = shadows;
  if (shadows) {
    const size = quality === 'high' && gfx.tier === 'high' ? 2048 : 1024; // research budget: 2048 on High, 1024 on Medium
    sun.shadow.mapSize.set(size, size);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -(ARENA.width / 2 + 1.5); sc.right = ARENA.width / 2 + 1.5; sc.top = ARENA.height / 2 + 0.5; sc.bottom = -(ARENA.height / 2 + 0.5); sc.near = 5; sc.far = 70;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2;
  }
  group.add(sun, sun.target);

  // ---- ground: outer meadow + mowed arena field ----
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshStandardMaterial({
    map: tex(512, 512, (g) => {
      g.fillStyle = T.meadow; g.fillRect(0, 0, 512, 512);
      const r = seeded(3);
      for (let i = 0; i < 30; i++) {
        const x = r() * 512, y = r() * 512, rad = 30 + r() * 80;
        const grad = g.createRadialGradient(x, y, 0, x, y, rad);
        grad.addColorStop(0, r() < 0.5 ? `rgba(${T.meadowSpots[0]},0.3)` : `rgba(${T.meadowSpots[1]},0.3)`); grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.lineCap = 'round';
      for (let i = 0; i < 3000; i++) {
        const x = r() * 512, y = r() * 512;
        g.strokeStyle = r() < 0.5 ? `rgba(${T.meadowBlades[0]},0.35)` : `rgba(${T.meadowBlades[1]},0.35)`;
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 4 - r() * 5); g.stroke();
      }
    }, [14, 16]), roughness: 1,
  }));
  // two halves with a gap for the river (one big plane hid the water)
  const riverHalf = (ARENA.riverMax - ARENA.riverMin) / 2 + 0.3, L = 80 - riverHalf;
  meadow.geometry.dispose();
  meadow.geometry = new THREE.PlaneGeometry(140, L).translate(0, riverHalf + L / 2, 0); // +y -> far side after the rotation
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = -0.06;
  meadow.receiveShadow = shadows;
  const meadow2 = new THREE.Mesh(new THREE.PlaneGeometry(140, L).translate(0, -(riverHalf + L / 2), 0), meadow.material);
  meadow2.rotation.x = -Math.PI / 2;
  meadow2.position.y = -0.06;
  meadow2.receiveShadow = shadows;
  group.add(meadow, meadow2);

  // calm, readable ground: two-tone 1x1 checker, lanes as soft lighter
  // strips from each side tower to its bridge, lighter squares under towers
  const PX = 64; // texture pixels per tile
  const grassTex = (y0: number, y1: number, seed: number, team: 0 | 1) => tex(W * PX, (y1 - y0) * PX, (g) => {
    const r = seeded(seed);
    const rows = y1 - y0;
    const X = (x: number) => x * PX, Y = (y: number) => (y1 - y) * PX; // sim -> canvas (canvas top = far end)
    for (let j = 0; j < rows; j++) for (let i = 0; i < W; i++) {
      g.fillStyle = (i + j + (team ? 1 : 0)) % 2 ? T.checker[0] : T.checker[1];
      g.fillRect(i * PX, j * PX, PX, PX);
    }
    const light = (x0: number, ya: number, x1: number, yb: number, a = 0.16) => {
      g.fillStyle = `rgba(${T.lane},${a})`;
      g.fillRect(X(x0), Y(Math.max(ya, yb)), (x1 - x0) * PX, Math.abs(yb - ya) * PX);
    };
    const spots = towerSpots(team);
    const yMain = spots[0].y, yTower = spots[1].y, xMain = spots[0].x;
    const yRiver = team ? ARENA.riverMax : ARENA.riverMin;
    for (const lx of ARENA.bridges) light(lx - 0.6, yTower, lx + 0.6, yRiver); // lanes
    light(ARENA.bridges[0] + 0.6, yTower - 0.6, ARENA.bridges[1] - 0.6, yTower + 0.6, 0.1); // cross path
    for (const [tx, ty, half] of [[xMain, yMain, 2.2], [ARENA.bridges[0], yTower, 1.7], [ARENA.bridges[1], yTower, 1.7]]) light(tx - half, ty - half, tx + half, ty + half, 0.12);
    // worn, trampled patches: around every tower base and where the lanes meet the river
    const worn = (cx: number, cy: number, rad: number, a0: number) => {
      const a = Math.min(0.85, a0 * 1.6);
      const X0 = X(cx), Y0 = Y(cy), R = rad * PX;
      for (let k = 0; k < 7; k++) { // lumpy outline: several overlapping soft blobs
        const ox = X0 + (r() - 0.5) * R * 0.8, oy = Y0 + (r() - 0.5) * R * 0.6, rr = R * (0.45 + r() * 0.45);
        const gr = g.createRadialGradient(ox, oy, 0, ox, oy, rr);
        const [wr, wg, wb] = T.worn;
        gr.addColorStop(0, `rgba(${wr},${wg},${wb},${a})`); gr.addColorStop(0.6, `rgba(${wr - 20},${wg},${wb - 12},${a * 0.55})`); gr.addColorStop(1, `rgba(${wr - 36},${wg},${wb - 22},0)`);
        g.fillStyle = gr; g.fillRect(ox - rr, oy - rr, rr * 2, rr * 2);
      }
      for (let k = 0; k < 22; k++) { // a few pebbles in the dirt
        g.fillStyle = `rgba(${150 + r() * 40},${135 + r() * 30},${100 + r() * 20},0.55)`;
        g.beginPath(); g.ellipse(X0 + (r() - 0.5) * R * 1.2, Y0 + (r() - 0.5) * R * 0.9, 2 + r() * 3, 1.5 + r() * 2, r() * 3, 0, Math.PI * 2); g.fill();
      }
    };
    worn(xMain, yMain, 2.0, 0.5);
    for (const lx of ARENA.bridges) { worn(lx, yTower, 1.6, 0.45); worn(lx, yRiver + (team ? 0.5 : -0.5), 0.9, 0.5); worn(lx + (r() - 0.5), (yTower + yRiver) / 2, 0.5, 0.25); }
    // ragged lane edges: little bites where trampled path meets grass
    for (const lx of ARENA.bridges) for (const side of [-1, 1]) {
      const y0 = Math.min(yTower, yRiver), y1 = Math.max(yTower, yRiver);
      for (let yy = y0; yy < y1; yy += 0.12) {
        g.fillStyle = r() < 0.5 ? `rgba(${T.lane},0.12)` : `rgba(${T.tuftDark},0.14)`;
        g.beginPath(); g.ellipse(X(lx + side * (0.6 + (r() - 0.5) * 0.12)), Y(yy), 3 + r() * 5, 2 + r() * 4, 0, 0, Math.PI * 2); g.fill();
      }
    }
    // grass tufts: darker clumps with sunlit tips, away from the paths
    for (let i = 0; i < W * rows * 0.9; i++) {
      const x = r() * W, y = y0 + r() * rows;
      const onPath = ARENA.bridges.some((lx) => Math.abs(x - lx) < 0.9) && (team ? y > ARENA.riverMax && y < H - 5 : y < ARENA.riverMin && y > 5);
      if (onPath) continue;
      const cx = X(x), cy = Y(y);
      for (let b = 0; b < 7; b++) {
        const ang = -Math.PI / 2 + (r() - 0.5) * 1.3, len = 5 + r() * 7;
        g.strokeStyle = `rgba(${T.tuftDark},${0.35 + r() * 0.2})`; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx + (r() - 0.5) * 6, cy); g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len); g.stroke();
        g.strokeStyle = `rgba(${T.tuftLight},0.45)`; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(cx + Math.cos(ang) * len * 0.6, cy + Math.sin(ang) * len * 0.6); g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len); g.stroke();
      }
    }
    // fine grass texture so it isn't flat colour
    g.lineCap = 'round';
    for (let i = 0; i < (W * rows) * 22; i++) {
      const x = r() * W * PX, y = r() * rows * PX;
      g.strokeStyle = r() < 0.5 ? `rgba(${T.tuftDark},${0.12 + r() * 0.12})` : `rgba(${T.tuftLight},${0.12 + r() * 0.12})`;
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 2, y - 3 - r() * 3); g.stroke();
    }
  });
  const field = (y0: number, y1: number, seed: number) => {
    const team = y0 > ARENA.riverCenter ? 1 : 0;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, y1 - y0), new THREE.MeshLambertMaterial({ map: grassTex(y0, y1, seed, team) }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, (wz(y0) + wz(y1)) / 2);
    m.receiveShadow = shadows;
    group.add(m);
  };
  field(0, ARENA.riverMin, 9);
  field(ARENA.riverMax, H, 13);

  // ---- river ----
  const waterTex = tex(512, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, T.water[0]); grad.addColorStop(0.5, T.water[1]); grad.addColorStop(1, T.water[0]);
    g.fillStyle = grad; g.fillRect(0, 0, 512, 128);
    const r = seeded(31);
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(20,90,170,0.25)'; g.beginPath(); g.ellipse(r() * 512, r() * 128, 30 + r() * 40, 4 + r() * 5, 0, 0, Math.PI * 2); g.fill(); }
  }, [8, 1]);
  // ripples: a second, see-through layer scrolling the other way
  const rippleTex = tex(512, 128, (g) => {
    g.clearRect(0, 0, 512, 128);
    const r = seeded(37);
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = r() * 512, y = r() * 128, w = 14 + r() * 34;
      g.strokeStyle = `rgba(255,255,255,${0.35 + r() * 0.45})`; g.lineWidth = 2 + r() * 2;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 4, x + w, y); g.stroke();
    }
  }, [10, 1]);
  // water: deeper in the middle, lighter shallows at the banks, and drifting sun glints
  const waterMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.18, metalness: 0.05 });
  {
    const tw = texture(waterTex, uv());
    const across = abs(uv().y.sub(0.5)).mul(2); // 0 mid-river .. 1 at the banks
    const shallow = smoothstep(0.45, 1.0, across);
    waterMat.colorNode = tw.rgb.mul(mix(float(0.78), float(1.18), shallow));
    const glint = smoothstep(0.62, 0.7, mx_noise_float(vec3(uv().x.mul(90).add(waterTime.mul(0.9)), uv().y.mul(7), waterTime.mul(0.35))));
    waterMat.emissiveNode = color(T.waterEmissive).mul(T.waterGlow).add(vec3(1, 1, 1).mul(glint).mul(0.55));
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(120, ARENA.riverMax - ARENA.riverMin + 0.6), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.32, 0);
  group.add(water);
  const ripples = new THREE.Mesh(new THREE.PlaneGeometry(120, ARENA.riverMax - ARENA.riverMin + 0.6), new THREE.MeshBasicMaterial({ map: rippleTex, transparent: true, opacity: 0.75, depthWrite: false }));
  ripples.rotation.x = -Math.PI / 2;
  ripples.position.set(0, -0.3, 0);
  group.add(ripples);
  // stone banks
  // stone river banks: a strip of rounded stones of different sizes and tones
  const bankTex = tex(1024, 64, (g) => {
    g.fillStyle = T.bank; g.fillRect(0, 0, 1024, 64);
    const r = seeded(77);
    for (let x = 0; x < 1024;) {
      const w = 26 + r() * 30, h = 34 + r() * 24, y = 32 - h / 2 + (r() - 0.5) * 6;
      const base = new THREE.Color(T.bank).offsetHSL(0, 0, 0.18 + r() * 0.12);
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `#${base.clone().offsetHSL(0, 0, 0.08).getHexString()}`); gr.addColorStop(1, `#${base.clone().offsetHSL(0, 0, -0.2).getHexString()}`);
      g.fillStyle = gr; g.beginPath(); g.roundRect(x + 2, y, w - 4, h, 12); g.fill();
      x += w;
    }
  }, [30, 1]);
  const bankMat = new THREE.MeshLambertMaterial({ map: bankTex });
  for (const s of [-1, 1]) {
    const bank = new THREE.Mesh(new RoundedBoxGeometry(120, 0.42, 0.42, 1, 0.12), bankMat);
    bank.position.set(0, -0.15, s * (ARENA.riverMax - ARENA.riverMin) / 2 + s * 0.1);
    bank.receiveShadow = shadows;
    group.add(bank);
  }
  // foam sparkles along the banks
  const foam = new THREE.InstancedMesh(new THREE.CircleGeometry(0.12, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }), 60);
  const foamState: Array<[number, number, number]> = [];
  for (let i = 0; i < 60; i++) foamState.push([rnd() * 40 - 20, (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.25), rnd() * 6]);
  group.add(foam);

  // ---- bridges: arched wooden decks on stone footings, rope-and-post rails,
  //      a thin neon strip under each rail and glowing lanterns ----
  const plankA = new THREE.MeshToonMaterial({ color: T.plank[0] });
  const plankB = new THREE.MeshToonMaterial({ color: T.plank[1] });
  const woodDark = new THREE.MeshToonMaterial({ color: T.woodDark });
  const stone = new THREE.MeshToonMaterial({ color: T.stone });
  const neon = new THREE.MeshBasicNodeMaterial({ color: T.neon, toneMapped: false });
  neon.mrtNode = bloomOn();
  const tripoBridge = tripo?.get('bridge');
  if (tripoBridge) tripoBridges(group, tripoBridge, T, shadows, wx);
  else for (const bx of ARENA.bridges) {
    const x = wx(bx), span = ARENA.riverMax - ARENA.riverMin + 1.4, width = ARENA.bridgeHalfWidth * 2 + 0.3;
    const deck = new THREE.Group();
    const n = 9;
    for (let i = 0; i < n; i++) {
      const z = -span / 2 + (i + 0.5) * (span / n);
      const arch = Math.cos((z / span) * Math.PI) * 0.22;
      const p = new THREE.Mesh(new RoundedBoxGeometry(width, 0.14, span / n - 0.05, 1, 0.03), i % 2 ? plankA : plankB);
      p.position.set(0, 0.06 + arch, z);
      p.castShadow = shadows; p.receiveShadow = shadows;
      deck.add(p);
    }
    for (const sz of [-1, 1]) {
      // stone footings where the bridge meets the bank
      const f = new THREE.Mesh(new RoundedBoxGeometry(width + 0.5, 0.5, 0.6, 1, 0.12), stone);
      f.position.set(0, -0.12, sz * (span / 2 - 0.1));
      f.receiveShadow = shadows;
      deck.add(f);
    }
    for (const s2 of [-1, 1]) {
      const beam = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.22, span, 1, 0.05), woodDark);
      beam.position.set(s2 * width / 2, -0.04, 0);
      deck.add(beam);
      const rail = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.1, span, 1, 0.04), woodDark);
      rail.position.set(s2 * width / 2, 0.66, 0);
      rail.castShadow = shadows;
      deck.add(rail);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, span - 0.2), neon);
      strip.position.set(s2 * width / 2, 0.59, 0);
      deck.add(strip);
      for (const z of [-span / 2, -span / 6, span / 6, span / 2]) {
        const post = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.72, 0.17, 1, 0.05), woodDark);
        post.position.set(s2 * width / 2, 0.32 + Math.cos((z / span) * Math.PI) * 0.12, z);
        post.castShadow = shadows;
        deck.add(post);
      }
      for (const z of [-span / 2, span / 2]) {
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), neon);
        lantern.position.set(s2 * width / 2, 0.82, z);
        deck.add(lantern);
      }
    }
    deck.position.set(x, 0, 0);
    group.add(deck);
  }

  // ---- arena border: low stone curb with neon corner caps ----
  const curbMat = new THREE.MeshStandardMaterial({ color: T.curb, roughness: 0.85, flatShading: true });
  const curb = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), curbMat);
    m.position.set(x, 0.15, z);
    m.castShadow = shadows; m.receiveShadow = shadows;
    group.add(m);
  };
  for (const s of [-1, 1]) {
    // long sides, split at the river
    curb(0.35, ARENA.riverMin + 0.2, s * (W / 2 + 0.18), wz(ARENA.riverMin / 2));
    curb(0.35, ARENA.riverMin + 0.2, s * (W / 2 + 0.18), wz(H - ARENA.riverMin / 2));
    curb(W + 0.7, 0.35, 0, s * (H / 2 + 0.18));
  }
  const postCap = [new THREE.MeshBasicMaterial({ color: '#3aa8ff', toneMapped: false }), new THREE.MeshBasicMaterial({ color: '#ff5a6a', toneMapped: false })];
  for (const [x, z, team] of [[-1, 1, 0], [1, 1, 0], [-1, -1, 1], [1, -1, 1]] as const) {
    const px = x * (W / 2 + 0.18), pz = z * (H / 2 + 0.18);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), curbMat);
    pillar.position.set(px, 0.3, pz);
    pillar.castShadow = shadows;
    group.add(pillar);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), postCap[team]); // shared per team, so batchStatic merges them
    cap.position.set(px, 0.66, pz);
    group.add(cap);
  }

  // ---- scenery: trees, bushes, flowers, rocks (instanced) ----
  const treeCount = quality === 'high' ? 70 : 36;
  const tall = tallPropGeometry(T.tall);
  const trunks = new THREE.InstancedMesh(tall.trunk, new THREE.MeshToonMaterial({ color: T.trunk }), treeCount);
  const crownGeo = tall.crown;
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshToonMaterial({ color: '#ffffff' }), treeCount);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const greens = T.crowns;
  let ti = 0;
  while (ti < treeCount) {
    const x = (rnd() - 0.5) * 60, z = (rnd() - 0.5) * 80;
    const insideField = Math.abs(x) < W / 2 + 1.6 && Math.abs(z) < H / 2 + 1.6;
    const inRiver = Math.abs(z) < 1.6;
    const nearCamera = z > H / 2 + 2 && Math.abs(x) < 9; // keep the view of blue's towers clear
    if (insideField || inRiver || nearCamera) continue;
    const s = 0.8 + rnd() * 0.7;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
    m.compose(pv.set(x, 0, z), q, sv.set(s, s * (0.9 + rnd() * 0.4), s));
    trunks.setMatrixAt(ti, m);
    crowns.setMatrixAt(ti, m);
    crowns.setColorAt(ti, new THREE.Color(greens[ti % greens.length]).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08));
    ti++;
  }
  trunks.castShadow = crowns.castShadow = shadows;
  if (!(tripo?.get('tree') && T.dress.trees)) group.add(trunks, crowns); // the Tripo trees replace them
  const bushGeo = smallPropGeometry(T.small);
  const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshToonMaterial({ color: T.smallColor }), 40);
  bushes.setColorAt(0, new THREE.Color());
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 160);
  const flowerColors = T.dots;
  for (let i = 0; i < 40; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1 + rnd() * 3), z = (rnd() - 0.5) * (H + 4);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
    m.compose(pv.set(x, 0.25, z), q, sv.set(0.7 + rnd() * 0.8, 0.6 + rnd() * 0.5, 0.7 + rnd() * 0.8));
    bushes.setMatrixAt(i, m);
    bushes.setColorAt(i, new THREE.Color('#ffffff').offsetHSL(0, 0, -rnd() * 0.25));
  }
  for (let i = 0; i < 160; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 0.6 + rnd() * 6), z = (rnd() - 0.5) * (H + 10);
    if (Math.abs(z) < 1.6) { flowers.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
    flowers.setMatrixAt(i, m.makeTranslation(x, 0.08, z));
    flowers.setColorAt(i, new THREE.Color(flowerColors[i % flowerColors.length]));
  }
  bushes.castShadow = shadows;
  group.add(bushes, flowers);

  // ---- edge decorations (outside the play area): white picket fence along
  //      the long sides, rock clusters, mushrooms and lamp posts ----
  const fenceMat = new THREE.MeshToonMaterial({ color: T.fence });
  const posts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (let z = -H / 2 - 1; z <= H / 2 + 1; z += 1.1) {
    if (Math.abs(z) < 1.9) continue; // not over the river
    posts.push(new THREE.Vector3(sx * (W / 2 + 1.05), 0, z));
  }
  const picket = new THREE.InstancedMesh(new RoundedBoxGeometry(0.14, 0.7, 0.09, 1, 0.03).translate(0, 0.35, 0), fenceMat, posts.length);
  posts.forEach((p, i) => picket.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z)));
  picket.castShadow = shadows;
  group.add(picket);
  for (const sx of [-1, 1]) for (const [z0, z1] of [[-H / 2 - 1, -1.9], [1.9, H / 2 + 1]]) for (const y of [0.25, 0.5]) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.07, z1 - z0, 1, 0.02), fenceMat);
    rail.position.set(sx * (W / 2 + 1.05), y, (z0 + z1) / 2);
    group.add(rail);
  }
  const rockGeo = new THREE.IcosahedronGeometry(0.5, 1);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshToonMaterial({ color: '#ffffff' }), 36);
  for (let i = 0; i < 36; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1.7 + rnd() * 3.5), z = (rnd() - 0.5) * (H + 6);
    if (Math.abs(z) < 2.2) { rocks.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
    const sc = 0.35 + rnd() * 0.6;
    q.setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd()));
    rocks.setMatrixAt(i, m.compose(pv.set(x, sc * 0.15, z), q, sv.set(sc * (0.9 + rnd() * 0.8), sc * (0.5 + rnd() * 0.5), sc * (0.8 + rnd() * 0.5))));
    rocks.setColorAt(i, new THREE.Color().setHSL(T.rock[0] + rnd() * 0.05, T.rock[1] + rnd() * 0.1, T.rock[2] - 0.08 + rnd() * 0.18));
  }
  rocks.castShadow = shadows;
  group.add(rocks);
  const mushStem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 8).translate(0, 0.11, 0), new THREE.MeshToonMaterial({ color: T.mushStem }), 18);
  const mushCap = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.2, 0), new THREE.MeshToonMaterial({ color: T.mushCap }), 18);
  for (let i = 0; i < 18; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1.5 + rnd() * 2.5), z = (rnd() - 0.5) * (H + 4);
    const sc = Math.abs(z) < 2 ? 0 : 0.8 + rnd() * 0.7;
    m.compose(pv.set(x, 0, z), q.identity(), sv.set(sc, sc, sc));
    mushStem.setMatrixAt(i, m); mushCap.setMatrixAt(i, m);
  }
  group.add(mushStem, mushCap);
  const lampMat = new THREE.MeshToonMaterial({ color: T.lamp });
  if (!(tripo?.get('lamp-post') && T.dress.lamps)) for (const sx of [-1, 1]) for (const z of [-H / 2 + 7, H / 2 - 7]) {
    const lamp = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.2, 10), lampMat);
    pole.position.y = 1.1;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.24, 8), lampMat);
    head.position.y = 2.3;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), neon);
    bulb.position.y = 2.14;
    lamp.add(pole, head, bulb);
    lamp.position.set(sx * (W / 2 + 1.6), 0, z);
    pole.castShadow = shadows;
    group.add(lamp);
  }

  // ---- ambient life: flags, birds, clouds and their shadows ----
  // ---- soft contact shadows under the towers (baked, no extra lights) ----
  const contactTex = tex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(20,30,10,0.55)'); gr.addColorStop(0.55, 'rgba(20,30,10,0.28)'); gr.addColorStop(1, 'rgba(20,30,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false });
  for (const [x, y, rad] of [...towerSpots(0), ...towerSpots(1)].map((t) => [t.x, t.y, t.type === 'main' ? 3.6 : 2.9])) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2).rotateX(-Math.PI / 2), contactMat);
    c.position.set(wx(x), 0.025, wz(y));
    c.renderOrder = 2;
    group.add(c);
  }
  // ---- wooden pilings under each bridge with foam where the water hits them ----
  const pileMat = new THREE.MeshToonMaterial({ color: '#6e4528' });
  const foamTex = tex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    const r = seeded(91);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, rr = 34 + r() * 22;
      g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.4})`;
      g.beginPath(); g.ellipse(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, 6 + r() * 9, 3 + r() * 5, a, 0, Math.PI * 2); g.fill();
    }
  });
  const foamRingMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false });
  if (!tripoBridge) for (const bx of ARENA.bridges) for (const sx of [-0.75, 0.75]) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.9, 10), pileMat);
    pile.position.set(wx(bx) + sx, -0.25, 0);
    group.add(pile);
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), foamRingMat);
    ring.position.set(wx(bx) + sx, -0.27, 0.08);
    ring.renderOrder = 3;
    group.add(ring);
  }
  // foam along the banks where the bridges meet the water
  for (const bx of ARENA.bridges) for (const sz of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.45).rotateX(-Math.PI / 2), foamRingMat);
    strip.position.set(wx(bx), -0.27, sz * ((ARENA.riverMax - ARENA.riverMin) / 2 - 0.12));
    strip.renderOrder = 3;
    group.add(strip);
  }
  // ---- hand-placed props in the corners (outside the field): crates, barrels, a cart ----
  const crateMat = new THREE.MeshToonMaterial({ color: T.crate });
  const bandMat = new THREE.MeshToonMaterial({ color: T.band });
  const barrelMat = new THREE.MeshToonMaterial({ color: T.barrel });
  const cornerProps: Array<[number, number, string, number, number]> = [
    [-W / 2 - 2.2, H / 2 - 2.5, 'crate', 0.7, 0.3], [-W / 2 - 1.7, H / 2 - 3.3, 'crate', 0.5, -0.4], [-W / 2 - 2.4, H / 2 - 3.4, 'barrel', 0.45, 0],
    [W / 2 + 2.1, H / 2 - 4.5, 'barrel', 0.5, 0], [W / 2 + 2.6, H / 2 - 5.1, 'barrel', 0.42, 0], [W / 2 + 1.9, H / 2 - 5.4, 'crate', 0.55, 0.6],
    [-W / 2 - 2.0, -H / 2 + 4.0, 'barrel', 0.48, 0], [-W / 2 - 2.6, -H / 2 + 3.5, 'crate', 0.62, 0.2],
    [W / 2 + 2.3, -H / 2 + 3.0, 'crate', 0.66, -0.3], [W / 2 + 2.4, -H / 2 + 3.9, 'crate', 0.46, 0.9], [W / 2 + 1.8, -H / 2 + 3.5, 'barrel', 0.4, 0],
  ];
  for (const [x, z, kind, sz, rot] of cornerProps) {
    if (kind === 'crate') {
      const c = new THREE.Mesh(new RoundedBoxGeometry(sz, sz, sz, 1, sz * 0.08), crateMat);
      c.position.set(x, sz / 2, z); c.rotation.y = rot; c.castShadow = shadows;
      const band = new THREE.Mesh(new RoundedBoxGeometry(sz * 1.02, sz * 0.14, sz * 1.02, 1, sz * 0.03), bandMat);
      band.position.set(x, sz * 0.75, z); band.rotation.y = rot;
      group.add(c, band);
    } else {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(sz * 0.8, sz * 0.8, sz * 1.8, 14), barrelMat);
      b.scale.set(1, 1, 1); b.position.set(x, sz * 0.9, z); b.castShadow = shadows;
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(sz * 0.9, sz * 0.9, sz * 1.0, 14), barrelMat);
      mid.position.set(x, sz * 0.9, z);
      for (const yy of [0.35, 1.45]) { const hoop = new THREE.Mesh(new THREE.CylinderGeometry(sz * 0.86, sz * 0.86, sz * 0.1, 14), bandMat); hoop.position.set(x, sz * yy, z); group.add(hoop); }
      group.add(b, mid);
    }
  }

  // everything above is static: merge meshes that share a material into one
  // draw call each (bridges, curbs, fences, lamps, banks...)
  batchStatic(group);
  // Tripo trees, rocks, lamp posts and team banners (instanced: one draw per prop per arena)
  if (tripo) dressArena(group, tripo, T.dress, quality, shadows, rnd);

  const flags: THREE.Mesh[] = [];
  const poleGeos: THREE.BufferGeometry[] = [];
  for (const [x, z, team] of [[-1, 1, 0], [1, 1, 0], [-1, -1, 1], [1, -1, 1]] as const) {
    const px = x * (W / 2 + 0.18), pz = z * (H / 2 + 0.18);
    poleGeos.push(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 6).translate(px, 1.9, pz));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.6, 6, 1).translate(0.5, 0, 0), new THREE.MeshStandardMaterial({ color: colorOf(team as 0 | 1) ? '#ff4a5a' : '#2f9bff', side: THREE.DoubleSide, flatShading: true }));
    flag.position.set(px, 2.9, pz);
    flag.rotation.y = x > 0 ? Math.PI : 0;
    flag.userData.base = (flag.geometry.attributes.position.array as Float32Array).slice();
    group.add(flag);
    flags.push(flag);
  }
  group.add(new THREE.Mesh(mergeGeometries(poleGeos)!, new THREE.MeshStandardMaterial({ color: '#f2efe8' }))); // 4 flag poles, 1 draw
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0.06, 0, 0, 0, 0.08, 0, 0, -0.04, 0.3, 0.06, 0, 0, 0, -0.04, 0, 0, 0.08], 3));
  birdGeo.computeVertexNormals();
  const birdCount = !T.birds ? 0 : quality === 'high' ? 6 : 3;
  const birds = new THREE.InstancedMesh(birdGeo, new THREE.MeshBasicMaterial({ color: '#3a3f4a', side: THREE.DoubleSide }), birdCount);
  birds.frustumCulled = false;
  group.add(birds);
  const cloudMat = new THREE.MeshStandardMaterial({ color: T.cloud ?? '#ffffff', flatShading: true, roughness: 1, emissive: T.cloud ?? '#ffffff', emissiveIntensity: 0.35 });
  const clouds: THREE.Group[] = [];
  for (let i = 0; i < (T.cloud ? 6 : 0); i++) {
    const c = new THREE.Group();
    // one mesh per cloud (4 puffs merged): 1 draw call instead of 4
    const puffs: THREE.BufferGeometry[] = [];
    for (let j = 0; j < 4; j++) {
      const g = new THREE.IcosahedronGeometry(1.2 + rnd() * 0.9, 1);
      g.scale(1, 0.65, 1);
      g.translate(j * 1.4 - 2, rnd() * 0.5, rnd() * 0.8);
      puffs.push(g);
    }
    c.add(new THREE.Mesh(mergeGeometries(puffs)!, cloudMat));
    c.position.set(-40 + i * 16, 16 + rnd() * 5, -30 - rnd() * 20);
    clouds.push(c);
    group.add(c);
  }
  const cloudShadows: THREE.Mesh[] = [];
  if (quality === 'high') {
    const shadowTex = tex(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(0,0,0,0.5)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    });
    for (let i = 0; i < 3; i++) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(9, 6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.18, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(-30 + i * 22, 0.05, -14 + i * 12);
      sh.renderOrder = 3;
      cloudShadows.push(sh);
      group.add(sh);
    }
  }

  const fm = new THREE.Matrix4();
  return {
    group,
    setRain() { /* no rain in the park */ },
    setShadows(on: boolean) { sun.castShadow = on; },
    update(dt: number, time: number) {
      waterTime.value = time;
      waterTex.offset.x = (time * 0.02) % 1;
      waterTex.offset.y = Math.sin(time * 0.6) * 0.02;
      rippleTex.offset.x = (-time * 0.035) % 1;
      rippleTex.offset.y = Math.sin(time * 0.9 + 1) * 0.03;
      for (let i = 0; i < foamState.length; i++) {
        const f = foamState[i];
        const s = 0.6 + 0.4 * Math.sin(time * 2 + f[2]);
        f[0] += dt * 0.6;
        if (f[0] > 20) f[0] -= 40;
        foam.setMatrixAt(i, fm.compose(pv.set(f[0], -0.28, f[1]), q.identity(), sv.set(s * 2, 1, s)));
      }
      foam.instanceMatrix.needsUpdate = true;
      for (const flag of flags) {
        const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
        const base = flag.userData.base as Float32Array;
        for (let i = 0; i < pos.count; i++) {
          const x = base[i * 3];
          pos.setZ(i, base[i * 3 + 2] + Math.sin(time * 5 + x * 5) * 0.1 * x);
        }
        pos.needsUpdate = true;
      }
      for (let i = 0; i < birdCount; i++) {
        const a = time * 0.25 + i * (Math.PI * 2 / birdCount);
        const r = 26 + (i % 3) * 3;
        const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 10, y = 13 + Math.sin(time + i) * 1.2;
        q.setFromAxisAngle(Y_AXIS, -a);
        const flap = 1 + Math.sin(time * 10 + i) * 0.5;
        birds.setMatrixAt(i, fm.compose(pv.set(x, y, z), q, sv.set(1.2, flap, 1.2)));
      }
      birds.instanceMatrix.needsUpdate = true;
      for (const c of clouds) { c.position.x += dt * 0.8; if (c.position.x > 55) c.position.x -= 110; }
      for (const sh of cloudShadows) { sh.position.x += dt * 0.6; sh.position.z += dt * 0.15; if (sh.position.x > 30) { sh.position.x -= 60; sh.position.z = -14 + Math.random() * 28; } }
    },
  };
}
