// "Sunny Park" arena: bright, clean and readable. Neon only as accents
// (bridge rails, tower pads, corner caps). Soft shadows on the high tier.
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';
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
  scene.fog = new THREE.Fog('#bfe8ff', 45, 110);
  const shadows = quality === 'high';
  if (renderer) {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -15; sc.right = 15; sc.top = 21; sc.bottom = -21; sc.near = 5; sc.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
  }
  group.add(sun, sun.target);

  // ---- ground: outer meadow + mowed arena field ----
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), new THREE.MeshStandardMaterial({
    map: tex(256, 256, (g) => {
      g.fillStyle = '#62b44a'; g.fillRect(0, 0, 256, 256);
      const r = seeded(3);
      for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(40,120,40,0.25)' : 'rgba(170,220,110,0.25)'; g.fillRect(r() * 256, r() * 256, 3, 6); }
    }, [30, 34]), roughness: 1,
  }));
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.y = -0.06;
  meadow.receiveShadow = shadows;
  group.add(meadow);

  const field = (y0: number, y1: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, y1 - y0), new THREE.MeshStandardMaterial({
      map: tex(256, 512, (g) => {
        // mowing stripes (2 tiles wide) + very subtle checker
        for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#7cc95a' : '#86d363'; g.fillRect(0, i * 64, 256, 64); }
        for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) { g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(x * 64, y * 64, 64, 64); }
        const r = seeded(9);
        for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(60,140,40,0.18)'; g.fillRect(r() * 256, r() * 512, 2, 4); }
      }, [1, (y1 - y0) / 16]), roughness: 0.95,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, (wz(y0) + wz(y1)) / 2);
    m.receiveShadow = shadows;
    group.add(m);
  };
  field(0, ARENA.riverMin);
  field(ARENA.riverMax, H);

  // ---- lanes: sandy stone paths, from each side tower to its bridge ----
  const pathTex = tex(128, 256, (g) => {
    g.fillStyle = '#ecdcb2'; g.fillRect(0, 0, 128, 256);
    const r = seeded(17);
    for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? -16 : 0; x < 128; x += 32) {
      g.fillStyle = r() < 0.5 ? '#e4d3a6' : '#f1e3bd'; g.fillRect(x + 2, y + 2, 28, 28);
    }
    g.strokeStyle = 'rgba(150,120,70,0.25)'; g.lineWidth = 2;
    for (let y = 0; y < 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  }, [1, 4]);
  const pathMat = new THREE.MeshStandardMaterial({ map: pathTex, roughness: 1 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#c9b58a', roughness: 1 });
  for (const bx of ARENA.bridges) {
    for (const [y0, y1] of [[5.2, ARENA.riverMin], [ARENA.riverMax, H - 5.2]]) {
      const len = y1 - y0;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, len), pathMat.clone());
      (p.material as THREE.MeshStandardMaterial).map = pathTex.clone();
      (p.material as THREE.MeshStandardMaterial).map!.repeat.set(1, len / 4);
      (p.material as THREE.MeshStandardMaterial).map!.needsUpdate = true;
      p.rotation.x = -Math.PI / 2;
      p.position.set(wx(bx), 0.012, (wz(y0) + wz(y1)) / 2);
      p.receiveShadow = shadows;
      group.add(p);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, len), edgeMat);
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
  const waterTex = tex(256, 64, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#2aa7e6'); grad.addColorStop(0.5, '#43c3f5'); grad.addColorStop(1, '#2aa7e6');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 64);
    const r = seeded(31);
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(r() * 256, r() * 64, 10 + r() * 22, 2); }
  }, [12, 1]);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(120, ARENA.riverMax - ARENA.riverMin + 0.6), new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.15, metalness: 0.1, emissive: '#0b4a7a', emissiveIntensity: 0.25 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.32, 0);
  group.add(water);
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

  // ---- bridges: wooden decks with neon rails and lanterns ----
  const plank = new THREE.MeshStandardMaterial({ color: '#b97a42', roughness: 0.85, flatShading: true });
  const plankDark = new THREE.MeshStandardMaterial({ color: '#8a5a30', roughness: 0.9 });
  const neon = new THREE.MeshBasicMaterial({ color: '#45f0ff', toneMapped: false });
  for (const bx of ARENA.bridges) {
    const x = wx(bx), span = ARENA.riverMax - ARENA.riverMin + 1.2, width = ARENA.bridgeHalfWidth * 2 + 0.2;
    const deck = new THREE.Group();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const z = -span / 2 + (i + 0.5) * (span / n);
      const arch = Math.cos((z / span) * Math.PI) * 0.18;
      const p = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, span / n - 0.05), i % 2 ? plank : plank);
      p.position.set(0, 0.05 + arch, z);
      p.castShadow = shadows; p.receiveShadow = shadows;
      deck.add(p);
    }
    for (const s of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, span), plankDark);
      beam.position.set(s * width / 2, -0.05, 0);
      deck.add(beam);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, span), neon);
      rail.position.set(s * width / 2, 0.55, 0);
      deck.add(rail);
      for (const z of [-span / 2, 0, span / 2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), plankDark);
        post.position.set(s * width / 2, 0.28, z);
        post.castShadow = shadows;
        deck.add(post);
      }
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), neon);
      lantern.position.set(s * width / 2, 0.72, -span / 2);
      deck.add(lantern);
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
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6).translate(0, 0.6, 0), new THREE.MeshStandardMaterial({ color: '#8a5a33', flatShading: true }), treeCount);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 1.9, 0), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), treeCount);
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
  const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ flatShading: true, color: '#4caa43' }), 40);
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
      waterTex.offset.x = (time * 0.025) % 1;
      waterTex.offset.y = Math.sin(time * 0.6) * 0.02;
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
