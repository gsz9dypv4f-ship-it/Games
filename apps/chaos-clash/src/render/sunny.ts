// "Sunny Park" arena: bright, clean and readable. Neon only as accents
// (bridge rails, tower pads, lanterns). Sun shadows on both tiers, sharper on high.
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bloomOn } from './materials';
import type { World } from './world';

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

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** sim (x, y) -> world, same mapping as toWorld */
const wx = (x: number) => x - W / 2;
const wz = (y: number) => ARENA.riverCenter - y;

export function buildSunnyWorld(scene: THREE.Scene, quality: 'low' | 'high', renderer?: THREE.WebGPURenderer): World {
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color('#9fdcff');
  scene.fog = new THREE.Fog('#bfe8ff', 110, 220);
  // real sun shadows on both tiers (sharper map on high)
  const shadows = true;
  if (renderer) {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const rnd = seeded(42);

  // ---- light: soft sky + warm sun ----
  const hemi = new THREE.HemisphereLight('#dff1ff', '#6e9b4e', 1.7);
  group.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d4', 2.4);
  sun.position.set(-9, 26, 14);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = shadows;
  if (shadows) {
    const size = quality === 'high' ? 4096 : 2048;
    sun.shadow.mapSize.set(size, size);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -12; sc.right = 12; sc.top = 19.5; sc.bottom = -19.5; sc.near = 5; sc.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2;
  }
  group.add(sun, sun.target);

  // ---- ground: outer meadow + mowed arena field ----
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshStandardMaterial({
    map: tex(512, 512, (g) => {
      g.fillStyle = '#63b84b'; g.fillRect(0, 0, 512, 512);
      const r = seeded(3);
      for (let i = 0; i < 30; i++) {
        const x = r() * 512, y = r() * 512, rad = 30 + r() * 80;
        const grad = g.createRadialGradient(x, y, 0, x, y, rad);
        grad.addColorStop(0, r() < 0.5 ? 'rgba(60,140,45,0.3)' : 'rgba(150,210,90,0.3)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.lineCap = 'round';
      for (let i = 0; i < 3000; i++) {
        const x = r() * 512, y = r() * 512;
        g.strokeStyle = r() < 0.5 ? 'rgba(40,120,40,0.35)' : 'rgba(175,225,115,0.35)';
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 4 - r() * 5); g.stroke();
      }
    }, [14, 16]), roughness: 1,
  }));
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = -0.06;
  meadow.receiveShadow = shadows;
  group.add(meadow);

  // mowed field: 2-tile stripes, thousands of little blades, soft patches, clover
  const grassTex = (seed: number) => tex(1024, 1024, (g) => {
    const r = seeded(seed);
    const bands = 7.5; // 15 tiles / 2
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#79c957' : '#86d663'; g.fillRect(0, (i * 1024) / bands, 1024, 1024 / bands + 1); }
    for (let i = 0; i < 26; i++) {
      const x = r() * 1024, y = r() * 1024, rad = 40 + r() * 120;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      const c = r() < 0.5 ? '70,150,50' : '170,225,110';
      grad.addColorStop(0, `rgba(${c},0.16)`); grad.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 9000; i++) {
      const x = r() * 1024, y = r() * 1024, len = 3 + r() * 6, lean = (r() - 0.5) * 3;
      const light = r() < 0.5;
      g.strokeStyle = light ? `rgba(190,240,130,${0.25 + r() * 0.3})` : `rgba(45,125,40,${0.2 + r() * 0.3})`;
      g.lineWidth = 1.2 + r() * 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - len); g.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = r() * 1024, y = r() * 1024;
      g.fillStyle = r() < 0.7 ? 'rgba(255,255,255,0.75)' : 'rgba(255,220,80,0.8)';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + (r() - 0.5) * 8, y + (r() - 0.5) * 8, 2.2, 0, Math.PI * 2); g.fill(); }
    }
  });
  const field = (y0: number, y1: number, seed: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, y1 - y0), new THREE.MeshLambertMaterial({ map: grassTex(seed) }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, (wz(y0) + wz(y1)) / 2);
    m.receiveShadow = shadows;
    group.add(m);
  };
  field(0, ARENA.riverMin, 9);
  field(ARENA.riverMax, H, 13);

  // ---- lanes: sandy stone paths, from each side tower to its bridge ----
  // clean cobblestone path: rounded stones with shading, sandy joints
  const pathTex = tex(512, 1024, (g) => {
    g.fillStyle = '#cdb98c'; g.fillRect(0, 0, 512, 1024);
    const r = seeded(17);
    const rowH = 128;
    for (let row = 0; row < 1024 / rowH; row++) {
      let x = row % 2 ? -64 : 0;
      while (x < 512) {
        const w = 110 + r() * 40;
        const sx = x + 6, sy = row * rowH + 6, sw = w - 12, sh = rowH - 12;
        const base = 228 + Math.floor(r() * 16);
        const grad = g.createLinearGradient(sx, sy, sx, sy + sh);
        grad.addColorStop(0, `rgb(${base + 12},${base + 2},${base - 34})`);
        grad.addColorStop(1, `rgb(${base - 22},${base - 32},${base - 70})`);
        g.fillStyle = grad;
        g.beginPath(); g.roundRect(sx, sy, sw, sh, 26); g.fill();
        g.strokeStyle = 'rgba(255,255,240,0.55)'; g.lineWidth = 4;
        g.beginPath(); g.roundRect(sx + 4, sy + 4, sw - 8, sh - 8, 22); g.stroke();
        for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(150,120,70,0.18)'; g.beginPath(); g.arc(sx + r() * sw, sy + r() * sh, 3 + r() * 5, 0, Math.PI * 2); g.fill(); }
        x += w;
      }
    }
  }, [1, 4]);
  const pathMat = new THREE.MeshStandardMaterial({ map: pathTex, roughness: 1 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#c9b58a', roughness: 1 });
  for (const bx of ARENA.bridges) {
    for (const [y0, y1] of [[5.2, ARENA.riverMin], [ARENA.riverMax, H - 5.2]]) {
      const len = y1 - y0;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, len), pathMat.clone());
      (p.material as THREE.MeshStandardMaterial).map = pathTex.clone();
      (p.material as THREE.MeshStandardMaterial).map!.repeat.set(1, len / 8.8);
      (p.material as THREE.MeshStandardMaterial).map!.needsUpdate = true;
      p.rotation.x = -Math.PI / 2;
      p.position.set(wx(bx), 0.012, (wz(y0) + wz(y1)) / 2);
      p.receiveShadow = shadows;
      group.add(p);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.1, len, 1, 0.04), edgeMat);
        e.position.set(wx(bx) + s * 1.12, 0.02, (wz(y0) + wz(y1)) / 2);
        e.receiveShadow = shadows;
        group.add(e);
      }
    }
  }
  // tower pads with a team-colour neon inlay
  const padMat = new THREE.MeshStandardMaterial({ map: pathTex, roughness: 1 });
  const towerSpots: Array<[number, number, number, number]> = [[9, 3, 2.5, 0], [3.5, 6.5, 2.0, 0], [14.5, 6.5, 2.0, 0], [9, H - 3, 2.5, 1], [3.5, H - 6.5, 2.0, 1], [14.5, H - 6.5, 2.0, 1]];
  for (const [x, y, r, team] of towerSpots) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(r, 40), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(wx(x), 0.015, wz(y));
    pad.receiveShadow = shadows;
    group.add(pad);
    const inlay = new THREE.Mesh(new THREE.RingGeometry(r - 0.16, r - 0.04, 48), new THREE.MeshBasicMaterial({ color: team ? '#ff5a6a' : '#3aa8ff', toneMapped: false }));
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.set(wx(x), 0.02, wz(y));
    group.add(inlay);
  }

  // ---- river ----
  const waterTex = tex(512, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#3cc0ee'); grad.addColorStop(0.5, '#1f93d8'); grad.addColorStop(1, '#3cc0ee');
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
  const water = new THREE.Mesh(new THREE.PlaneGeometry(120, ARENA.riverMax - ARENA.riverMin + 0.6), new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.2, metalness: 0.05, emissive: '#0b4a7a', emissiveIntensity: 0.3 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.32, 0);
  group.add(water);
  const ripples = new THREE.Mesh(new THREE.PlaneGeometry(120, ARENA.riverMax - ARENA.riverMin + 0.6), new THREE.MeshBasicMaterial({ map: rippleTex, transparent: true, opacity: 0.75, depthWrite: false }));
  ripples.rotation.x = -Math.PI / 2;
  ripples.position.set(0, -0.3, 0);
  group.add(ripples);
  // stone banks
  const bankMat = new THREE.MeshStandardMaterial({ color: '#c8c0ad', roughness: 0.9, flatShading: true });
  for (const s of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(120, 0.42, 0.35), bankMat);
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
  const plankA = new THREE.MeshToonMaterial({ color: '#c58a4f' });
  const plankB = new THREE.MeshToonMaterial({ color: '#b27943' });
  const woodDark = new THREE.MeshToonMaterial({ color: '#7d5131' });
  const stone = new THREE.MeshToonMaterial({ color: '#d7d0c0' });
  const neon = new THREE.MeshBasicNodeMaterial({ color: '#45f0ff', toneMapped: false });
  neon.mrtNode = bloomOn();
  for (const bx of ARENA.bridges) {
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
  const curbMat = new THREE.MeshStandardMaterial({ color: '#e3dccd', roughness: 0.85, flatShading: true });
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
  for (const [x, z, team] of [[-1, 1, 0], [1, 1, 0], [-1, -1, 1], [1, -1, 1]] as const) {
    const px = x * (W / 2 + 0.18), pz = z * (H / 2 + 0.18);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), curbMat);
    pillar.position.set(px, 0.3, pz);
    pillar.castShadow = shadows;
    group.add(pillar);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), new THREE.MeshBasicMaterial({ color: team ? '#ff5a6a' : '#3aa8ff', toneMapped: false }));
    cap.position.set(px, 0.66, pz);
    group.add(cap);
  }

  // ---- scenery: trees, bushes, flowers, rocks (instanced) ----
  const treeCount = quality === 'high' ? 70 : 36;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 1.3, 10).translate(0, 0.65, 0), new THREE.MeshToonMaterial({ color: '#8a5a33' }), treeCount);
  // puffy crown: three overlapping balls
  const crownGeo = mergeGeometries([
    new THREE.SphereGeometry(0.95, 16, 12).translate(0, 1.95, 0),
    new THREE.SphereGeometry(0.7, 14, 10).translate(0.55, 1.6, 0.2),
    new THREE.SphereGeometry(0.65, 14, 10).translate(-0.45, 1.65, -0.25),
    new THREE.SphereGeometry(0.55, 12, 9).translate(0.1, 2.6, 0.05),
  ].map((g) => g.toNonIndexed()));
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshToonMaterial({ color: '#ffffff' }), treeCount);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const greens = ['#3f9e3a', '#4fb247', '#5cbf4a', '#3a8f45'];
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
    crowns.setColorAt(ti, new THREE.Color(greens[ti % greens.length]));
    ti++;
  }
  trunks.castShadow = crowns.castShadow = shadows;
  group.add(trunks, crowns);
  const bushGeo = mergeGeometries([
    new THREE.SphereGeometry(0.5, 12, 9),
    new THREE.SphereGeometry(0.38, 10, 8).translate(0.42, -0.08, 0.1),
    new THREE.SphereGeometry(0.34, 10, 8).translate(-0.4, -0.1, -0.05),
  ].map((g) => g.toNonIndexed()));
  const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshToonMaterial({ color: '#4caa43' }), 40);
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 160);
  const flowerColors = ['#ff6a8a', '#ffd23d', '#ffffff', '#b98bff', '#ff9f3d'];
  for (let i = 0; i < 40; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1 + rnd() * 3), z = (rnd() - 0.5) * (H + 4);
    m.compose(pv.set(x, 0.25, z), q.identity(), sv.set(1 + rnd(), 0.7 + rnd() * 0.4, 1 + rnd()));
    bushes.setMatrixAt(i, m);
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
  const fenceMat = new THREE.MeshToonMaterial({ color: '#f6f1e6' });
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
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshToonMaterial({ color: '#b9b6ad' }), 36);
  for (let i = 0; i < 36; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1.7 + rnd() * 3.5), z = (rnd() - 0.5) * (H + 6);
    if (Math.abs(z) < 2.2) { rocks.setMatrixAt(i, m.makeScale(0, 0, 0)); continue; }
    const sc = 0.35 + rnd() * 0.6;
    q.setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd()));
    rocks.setMatrixAt(i, m.compose(pv.set(x, sc * 0.15, z), q, sv.set(sc * 1.3, sc * 0.8, sc)));
  }
  rocks.castShadow = shadows;
  group.add(rocks);
  const mushStem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 8).translate(0, 0.11, 0), new THREE.MeshToonMaterial({ color: '#f3ead6' }), 18);
  const mushCap = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.2, 0), new THREE.MeshToonMaterial({ color: '#ff5a5a' }), 18);
  for (let i = 0; i < 18; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const x = side * (W / 2 + 1.5 + rnd() * 2.5), z = (rnd() - 0.5) * (H + 4);
    const sc = Math.abs(z) < 2 ? 0 : 0.8 + rnd() * 0.7;
    m.compose(pv.set(x, 0, z), q.identity(), sv.set(sc, sc, sc));
    mushStem.setMatrixAt(i, m); mushCap.setMatrixAt(i, m);
  }
  group.add(mushStem, mushCap);
  const lampMat = new THREE.MeshToonMaterial({ color: '#3a4256' });
  for (const sx of [-1, 1]) for (const z of [-H / 2 + 7, H / 2 - 7]) {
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
  const flags: THREE.Mesh[] = [];
  for (const [x, z, team] of [[-1, 1, 0], [1, 1, 0], [-1, -1, 1], [1, -1, 1]] as const) {
    const px = x * (W / 2 + 0.18), pz = z * (H / 2 + 0.18);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 6), new THREE.MeshStandardMaterial({ color: '#f2efe8' }));
    pole.position.set(px, 1.9, pz);
    group.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.6, 6, 1).translate(0.5, 0, 0), new THREE.MeshStandardMaterial({ color: team ? '#ff4a5a' : '#2f9bff', side: THREE.DoubleSide, flatShading: true }));
    flag.position.set(px, 2.9, pz);
    flag.rotation.y = x > 0 ? Math.PI : 0;
    flag.userData.base = (flag.geometry.attributes.position.array as Float32Array).slice();
    group.add(flag);
    flags.push(flag);
  }
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0.06, 0, 0, 0, 0.08, 0, 0, -0.04, 0.3, 0.06, 0, 0, 0, -0.04, 0, 0, 0.08], 3));
  birdGeo.computeVertexNormals();
  const birdCount = quality === 'high' ? 6 : 3;
  const birds = new THREE.InstancedMesh(birdGeo, new THREE.MeshBasicMaterial({ color: '#3a3f4a', side: THREE.DoubleSide }), birdCount);
  birds.frustumCulled = false;
  group.add(birds);
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.35 });
  const clouds: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 + rnd() * 0.9, 1), cloudMat);
      b.position.set(j * 1.4 - 2, rnd() * 0.5, rnd() * 0.8);
      b.scale.y = 0.65;
      c.add(b);
    }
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
    update(dt: number, time: number) {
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
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
        const flap = 1 + Math.sin(time * 10 + i) * 0.5;
        birds.setMatrixAt(i, fm.compose(pv.set(x, y, z), q, sv.set(1.2, flap, 1.2)));
      }
      birds.instanceMatrix.needsUpdate = true;
      for (const c of clouds) { c.position.x += dt * 0.8; if (c.position.x > 55) c.position.x -= 110; }
      for (const sh of cloudShadows) { sh.position.x += dt * 0.6; sh.position.z += dt * 0.15; if (sh.position.x > 30) { sh.position.x -= 60; sh.position.z = -14 + Math.random() * 28; } }
    },
  };
}
