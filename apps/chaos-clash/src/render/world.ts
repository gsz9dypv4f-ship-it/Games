// The neon rooftop arena (placeholder art for Phase 1).
// Sim coordinates (x 0..18, y 0..32) map to world (x - 9, 0, 16 - y):
// blue's side is nearest the camera.
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';

export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x - ARENA.width / 2, h, ARENA.riverCenter - y);
/** allocation-free toWorld (writes into `out`) */
export const toWorldInto = (out: THREE.Vector3, x: number, y: number, h = 0) => out.set(x - ARENA.width / 2, h, ARENA.riverCenter - y);
export const fromWorld = (v: THREE.Vector3) => ({ x: v.x + ARENA.width / 2, y: ARENA.riverCenter - v.z });

export const TEAM_COLORS = [new THREE.Color('#2f9bff'), new THREE.Color('#ff2f5f')];

/** Whose side the screen shows: that team is drawn blue and at the bottom.
 *  (Online, the second player is team 1 in the shared simulation.) */
export const viewer = { team: 0 as 0 | 1 };
/** colour slot for a team: 0 = blue (the viewer's own), 1 = red */
export const colorOf = (team: 0 | 1): 0 | 1 => (team === viewer.team ? 0 : 1);
export const NEON = { cyan: '#2ff3ff', magenta: '#ff3df2', amber: '#ffb13d', lime: '#9dff3d' };

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Deterministic little random so the city looks the same every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export interface World {
  group: THREE.Group;
  update(dt: number, time: number): void;
  setRain(count: number): void;
  /** sun shadow map on/off (adaptive quality) */
  setShadows?(on: boolean): void;
}

/** The original neon rooftop (kept as a later unlockable arena). */
export function buildNeonWorld(scene: THREE.Scene, quality: 'low' | 'high'): World {
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color('#07060f');
  scene.fog = new THREE.Fog('#0b0820', 30, 95);

  // ---- lights ----
  scene.add(new THREE.HemisphereLight('#6a5cff', '#120a24', 1.6));
  const moon = new THREE.DirectionalLight('#b9c8ff', 1.4);
  moon.position.set(-12, 30, 18);
  scene.add(moon);

  // ---- rooftops (one per side), with a tiled texture ----
  const roofTex = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#1a1830'; g.fillRect(0, 0, 512, 512);
    const rnd = seeded(7);
    for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
    g.strokeStyle = 'rgba(120,110,255,0.18)'; g.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  });
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  const half = ARENA.riverMin; // 15 tiles deep
  for (const side of [0, 1]) {
    const tex = roofTex.clone();
    tex.repeat.set(ARENA.width / 4, half / 4);
    tex.needsUpdate = true;
    // each roof runs from the gap edge (|z| = 1) to just past the back wall
    const depth = half + 0.25;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(ARENA.width + 1, 8, depth), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.1 }));
    const zc = (side === 0 ? 1 : -1) * ((ARENA.riverMax - ARENA.riverMin) / 2 + depth / 2);
    roof.position.set(0, -4, zc);
    group.add(roof);
    // building facade under the rooftop
    const facade = new THREE.Mesh(new THREE.BoxGeometry(ARENA.width + 1, 40, depth), new THREE.MeshStandardMaterial({ color: '#100c22', roughness: 1 }));
    facade.position.set(0, -28, zc);
    group.add(facade);
    // neon edge strips along the rooftop edges (team coloured on the long sides)
    const edge = (w: number, d: number, x: number, z: number, color: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), new THREE.MeshBasicMaterial({ color }));
      m.position.set(x, 0.06, z);
      group.add(m);
    };
    const near = side === 0 ? 1 : -1;
    const edgeColor = colorOf(side as 0 | 1) === 0 ? '#2f9bff' : '#ff2f5f';
    edge(ARENA.width + 1, 0.12, 0, zc + near * depth / 2, edgeColor);
    edge(ARENA.width + 1, 0.12, 0, zc - near * depth / 2, NEON.magenta); // gap edge
    edge(0.12, depth, -(ARENA.width + 1) / 2, zc, edgeColor);
    edge(0.12, depth, (ARENA.width + 1) / 2, zc, edgeColor);
  }

  // lane markings: faint glowing paths from each bridge
  for (const bx of ARENA.bridges) {
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, ARENA.height - 2), new THREE.MeshBasicMaterial({ color: '#3a2f8f', transparent: true, opacity: 0.25, depthWrite: false }));
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(bx - ARENA.width / 2, 0.01, 0);
    group.add(lane);
  }

  // ---- the gap ("river") and the street far below ----
  const street = new THREE.Mesh(new THREE.PlaneGeometry(120, 2.2), new THREE.MeshStandardMaterial({ color: '#0d0b18', roughness: 0.6, emissive: '#120826' }));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, -30, 0);
  group.add(street);
  // passing car lights
  const carGeo = new THREE.BoxGeometry(0.5, 0.2, 0.25);
  const cars = new THREE.InstancedMesh(carGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 24);
  const carState: Array<{ x: number; speed: number; lane: number }> = [];
  const rnd = seeded(11);
  for (let i = 0; i < 24; i++) {
    carState.push({ x: rnd() * 120 - 60, speed: (rnd() < 0.5 ? -1 : 1) * (6 + rnd() * 8), lane: rnd() < 0.5 ? -0.5 : 0.5 });
    cars.setColorAt(i, new THREE.Color(carState[i].speed > 0 ? '#ffe9b0' : '#ff3d3d'));
  }
  group.add(cars);

  // ---- bridges ----
  for (const bx of ARENA.bridges) {
    const x = bx - ARENA.width / 2;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ARENA.bridgeHalfWidth * 2, 0.3, ARENA.riverMax - ARENA.riverMin + 0.8), new THREE.MeshStandardMaterial({ color: '#2a2450', metalness: 0.6, roughness: 0.4 }));
    deck.position.set(x, -0.15, 0);
    group.add(deck);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, ARENA.riverMax - ARENA.riverMin + 0.8), new THREE.MeshBasicMaterial({ color: NEON.cyan }));
      rail.position.set(x + s * ARENA.bridgeHalfWidth, 0.17, 0);
      group.add(rail);
    }
  }

  // ---- city around the arena ----
  const windowTex = canvasTexture(128, 256, (g) => {
    g.fillStyle = '#0c0a1c'; g.fillRect(0, 0, 128, 256);
    const r = seeded(23);
    // sparse, soft windows: mostly dark, a few warm ones, the odd neon one
    for (let y = 8; y < 256; y += 16) for (let x = 8; x < 128; x += 16) {
      const v = r();
      if (v < 0.16) { g.fillStyle = v < 0.12 ? 'rgba(255,200,130,0.55)' : v < 0.14 ? 'rgba(110,190,255,0.5)' : 'rgba(255,90,200,0.5)'; g.fillRect(x, y, 7, 9); }
    }
  });
  windowTex.wrapS = windowTex.wrapT = THREE.RepeatWrapping;
  const bRnd = seeded(5);
  const cityMat = new THREE.MeshStandardMaterial({ color: '#8a86a8', map: windowTex, emissive: '#ffffff', emissiveMap: windowTex, emissiveIntensity: 0.6, roughness: 1 });
  const towerCount = quality === 'low' ? 26 : 46;
  for (let i = 0; i < towerCount; i++) {
    const w = 4 + bRnd() * 6, d = 4 + bRnd() * 6, h = 6 + bRnd() * 30;
    // ring around the arena, leaving the camera side open
    const ang = -Math.PI * 0.95 + bRnd() * Math.PI * 1.9;
    const r = 22 + bRnd() * 22;
    const x = Math.sin(ang) * r * 0.9, z = -Math.cos(ang) * r;
    // keep the camera side open (no big blocks in the foreground)
    if (z > 2) continue;
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = cityMat.clone();
    const tex = windowTex.clone(); tex.repeat.set(w / 4, h / 8); tex.needsUpdate = true;
    mat.map = tex; mat.emissiveMap = tex;
    const b = new THREE.Mesh(geo, mat);
    b.position.set(x, h / 2 - 12 - bRnd() * 6, z);
    group.add(b);
  }

  // ---- billboards with made-up neon brands ----
  const ads: Array<[string, string, string]> = [
    ['NOODLE 24/7', '#ff3df2', '#2ff3ff'], ['VOLT COLA', '#2ff3ff', '#ffb13d'], ['CHAOS LEAGUE', '#ffb13d', '#ff3df2'],
    ['ROBO REPAIR', '#9dff3d', '#2ff3ff'], ['SKY TAXI', '#ff2f5f', '#ffffff'], ['PIXEL RAMEN', '#2ff3ff', '#ff3df2'],
  ];
  const spots: Array<[number, number, number, number]> = [[-15, 9, -10, 0.6], [15, 9, -10, -0.6], [-16, 7, 6, 1.2], [16, 7, 6, -1.2], [0, 13, -26, 0], [-9, 11, -24, 0.3]];
  ads.forEach(([text, c1, c2], i) => {
    const tex = canvasTexture(512, 192, (g) => {
      g.fillStyle = '#05040c'; g.fillRect(0, 0, 512, 192);
      g.strokeStyle = c2; g.lineWidth = 8; g.strokeRect(10, 10, 492, 172);
      g.font = 'bold 66px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = c1; g.shadowBlur = 24; g.fillStyle = c1; g.fillText(text, 256, 100);
    });
    const [x, y, z, rot] = spots[i];
    const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    board.position.set(x, y, z);
    board.rotation.y = rot;
    group.add(board);
  });

  // ---- rain ----
  const rainGeo = new THREE.BoxGeometry(0.02, 0.7, 0.02);
  const rainMat = new THREE.MeshBasicMaterial({ color: '#9fb6ff', transparent: true, opacity: 0.35, depthWrite: false });
  const MAX_RAIN = 700;
  const rain = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN);
  rain.frustumCulled = false;
  const drops: Array<[number, number, number, number]> = [];
  const rr = seeded(99);
  for (let i = 0; i < MAX_RAIN; i++) drops.push([rr() * 40 - 20, rr() * 30, rr() * 44 - 22, 18 + rr() * 8]);
  let rainCount = quality === 'low' ? 160 : 520;
  rain.count = rainCount;
  group.add(rain);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0, 0.08));
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  return {
    group,
    setRain(count: number) { rainCount = Math.min(MAX_RAIN, count); rain.count = rainCount; },
    update(dt: number) {
      for (let i = 0; i < rainCount; i++) {
        const d = drops[i];
        d[1] -= d[3] * dt;
        if (d[1] < -1) d[1] += 30;
        m.compose(p.set(d[0], d[1], d[2]), q, s);
        rain.setMatrixAt(i, m);
      }
      rain.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < carState.length; i++) {
        const c = carState[i];
        c.x += c.speed * dt;
        if (c.x > 60) c.x -= 120; else if (c.x < -60) c.x += 120;
        m.compose(p.set(c.x, -29.8, c.lane), new THREE.Quaternion(), s);
        cars.setMatrixAt(i, m);
      }
      cars.instanceMatrix.needsUpdate = true;
    },
  };
}

export type ArenaTheme = 'sunny' | 'neon';
export const ARENAS: Record<ArenaTheme, { name: string; locked: boolean }> = {
  sunny: { name: 'Sunny Park', locked: false },
  neon: { name: 'Neon Rooftops', locked: true },
};
