// Ultra graphics (part 2): river embankments, bank foam, a themed backdrop behind the
// far end of the arena, and drifting particles in the air. All painted once into small
// canvas textures (no extra lights, a handful of draw calls), so Medium and Low look
// the same as High. Render-only: nothing here touches the sim.
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';
import { proceduralBase, type BaseArenaId, type ArenaTheme } from './arenaThemes';
import { seeded } from './ground';

type G = CanvasRenderingContext2D;
type Rnd = () => number;

function canvasTex(w: number, h: number, draw: (g: G) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

const shade = (h: string, k: number) => {
  const c = new THREE.Color(h);
  if (k > 0) c.lerp(new THREE.Color('#ffffff'), k); else c.multiplyScalar(1 + k);
  return `#${c.getHexString()}`;
};
const pick = <T,>(r: Rnd, a: T[]) => a[Math.floor(r() * a.length) % a.length];

/** per-arena look of the embankment and the air */
const BANK: Record<BaseArenaId, { stone: string[]; mortar: string; cap: string; moss?: string; trim?: string }> = {
  sunny: { stone: ['#b8ad98', '#a89c86', '#c4baa6', '#9c917c'], mortar: '#5e574a', cap: '#d6cdb8', moss: '#5a9a3a' },
  neon: { stone: ['#5a5f7c', '#646a88', '#4e5370'], mortar: '#2a2c40', cap: '#7a80a0', trim: '#ff4fd8' },
  junkyard: { stone: ['#8a7a66', '#7a6c5a', '#94856e', '#6e6254'], mortar: '#3a322a', cap: '#a49480', trim: '#c86a2a' },
  alien: { stone: ['#7a5ab0', '#6a4c9c', '#8466bc'], mortar: '#2e1a52', cap: '#a68ad8', moss: '#3ae0b0' },
  lab: { stone: ['#8a96ac', '#7c889e', '#96a2b6'], mortar: '#3a4256', cap: '#b4bed0', trim: '#ffd84a' },
};

/** stone embankments along both banks with a cap stone, wet dark band and moss/trim; foam at the waterline */
export function riverBanks(group: THREE.Group, T: ArenaTheme, shadows: boolean) {
  const B = BANK[proceduralBase(T.id)];
  const half = (ARENA.riverMax - ARENA.riverMin) / 2 - 0.1; // wall face, a little inside the field edge
  const wallTex = canvasTex(512, 64, (g) => {
    g.fillStyle = B.mortar; g.fillRect(0, 0, 512, 64);
    const r = seeded(T.id.length * 31 + 7);
    const rows = 3, h = 64 / rows;
    for (let j = 0; j < rows; j++) {
      let x = j % 2 ? -18 : 0;
      while (x < 512) {
        const w = 30 + r() * 26, col = pick(r, B.stone);
        const gr = g.createLinearGradient(0, j * h, 0, j * h + h);
        gr.addColorStop(0, shade(col, 0.18)); gr.addColorStop(0.6, col); gr.addColorStop(1, shade(col, -0.25));
        g.fillStyle = gr;
        g.beginPath(); g.roundRect(x + 1.5, j * h + 1.5, w - 3, h - 3, 4); g.fill();
        x += w;
      }
    }
    // wet, darker lower half where the water splashes; a lit top edge under the cap
    const wet = g.createLinearGradient(0, 24, 0, 64);
    wet.addColorStop(0, 'rgba(10,20,30,0)'); wet.addColorStop(1, 'rgba(10,20,30,0.55)');
    g.fillStyle = wet; g.fillRect(0, 0, 512, 64);
    if (B.moss) { // moss hanging under the cap
      g.fillStyle = B.moss;
      for (let x = 0; x < 512; x += 3) { const d = 3 + r() * 9 * (r() < 0.3 ? 1 : 0.3); g.globalAlpha = 0.75; g.fillRect(x, 0, 3, d); }
      g.globalAlpha = 1;
    }
  }, [16, 1]);
  const wallMat = new THREE.MeshLambertMaterial({ map: wallTex });
  const capMat = new THREE.MeshLambertMaterial({ color: B.cap });
  const trimMat = B.trim ? new THREE.MeshBasicMaterial({ color: B.trim, toneMapped: false }) : null;
  const L = 64, wallH = 0.66, top = 0.04;
  for (const s of [-1, 1]) {
    // the face looks across the water (towards the other bank)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(L, wallH), wallMat);
    face.position.set(0, top - wallH / 2, s * half);
    face.rotation.y = s > 0 ? Math.PI : 0;
    face.receiveShadow = shadows;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(L, 0.12, 0.34), capMat);
    cap.position.set(0, top + 0.02, s * (half + 0.13));
    cap.receiveShadow = shadows;
    group.add(face, cap);
    if (trimMat) { // a glowing strip / painted line along the cap's water edge
      const t = new THREE.Mesh(new THREE.BoxGeometry(L, 0.035, 0.05), trimMat);
      t.position.set(0, top + 0.03, s * (half - 0.02));
      group.add(t);
    }
  }
  // foam lapping at the foot of both walls (scrolls with the current)
  const foamTex = canvasTex(256, 32, (g) => {
    g.clearRect(0, 0, 256, 32);
    const r = seeded(5);
    const gr = g.createLinearGradient(0, 0, 0, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 32);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`;
      g.beginPath(); g.ellipse(r() * 256, 4 + r() * 16, 3 + r() * 8, 1.5 + r() * 3, 0, 0, Math.PI * 2); g.fill();
    }
  }, [24, 1]);
  const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.9 });
  for (const s of [-1, 1]) {
    // v=0 (the dense edge) against the wall
    const f = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.42), foamMat);
    f.rotation.x = -Math.PI / 2;
    if (s > 0) f.rotation.z = Math.PI;
    f.position.set(0, -0.29, s * (half - 0.21));
    f.renderOrder = 3;
    group.add(f);
  }
  return (time: number) => { foamTex.offset.x = (time * 0.05) % 1; };
}

/** painted scenery standing behind the far end of the field, one per arena */
function paintBackdrop(g: G, id: BaseArenaId, w: number, h: number) {
  const r = seeded(id.length * 97 + 3);
  g.clearRect(0, 0, w, h);
  const ground = h - 6;
  if (id === 'sunny') {
    // castle wall with crenellations, two round towers with red roofs, red banners, a hedge
    const wallTop = h * 0.42;
    for (const [tx, tw] of [[w * 0.2, 90], [w * 0.8, 90]] as const) {
      const tt = h * 0.16;
      const gr = g.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0);
      gr.addColorStop(0, '#8e8676'); gr.addColorStop(0.45, '#d2cab6'); gr.addColorStop(1, '#7a7262');
      g.fillStyle = gr; g.fillRect(tx - tw / 2, tt, tw, ground - tt);
      g.fillStyle = '#d8404a'; g.beginPath(); g.moveTo(tx - tw / 2 - 12, tt + 4); g.lineTo(tx, tt - 64); g.lineTo(tx + tw / 2 + 12, tt + 4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.moveTo(tx, tt - 64); g.lineTo(tx + tw / 2 + 12, tt + 4); g.lineTo(tx + 8, tt + 4); g.closePath(); g.fill();
      g.fillStyle = '#3a3040'; g.beginPath(); g.roundRect(tx - 9, tt + 26, 18, 28, [9, 9, 0, 0]); g.fill();
    }
    const gr = g.createLinearGradient(0, wallTop, 0, ground);
    gr.addColorStop(0, '#cfc6b0'); gr.addColorStop(1, '#948b78');
    g.fillStyle = gr; g.fillRect(0, wallTop, w, ground - wallTop);
    for (let x = 0; x < w; x += 34) g.fillRect(x, wallTop - 16, 20, 17); // merlons
    g.strokeStyle = 'rgba(70,62,50,0.35)'; g.lineWidth = 2;
    for (let y = wallTop + 14, j = 0; y < ground; y += 14, j++) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      for (let x = (j % 2) * 20; x < w; x += 40) { g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x, y); g.stroke(); }
    }
    for (let x = 70; x < w - 40; x += 120) { // banners
      if (Math.abs(x - w * 0.2) < 70 || Math.abs(x - w * 0.8) < 70) continue;
      g.fillStyle = '#e24452'; g.beginPath(); g.moveTo(x - 14, wallTop + 4); g.lineTo(x + 14, wallTop + 4); g.lineTo(x + 14, wallTop + 52); g.lineTo(x, wallTop + 42); g.lineTo(x - 14, wallTop + 52); g.closePath(); g.fill();
      g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(x, wallTop + 22, 6, 0, Math.PI * 2); g.fill();
    }
    for (let x = -10; x < w + 20; x += 16) { // hedge
      g.fillStyle = pick(r, ['#3f8a34', '#4a9a3c', '#357a2c']);
      g.beginPath(); g.arc(x, ground - 8, 14 + r() * 6, 0, Math.PI * 2); g.fill();
    }
  } else if (id === 'neon') {
    // night skyline: dark towers with lit windows, pink and cyan signs, a rooftop parapet
    for (let x = -20; x < w;) {
      const bw = 50 + r() * 70, bh = h * (0.35 + r() * 0.55), y = ground - bh;
      g.fillStyle = pick(r, ['#2a2450', '#30285a', '#221c44', '#3a2e66']); g.fillRect(x, y, bw, bh);
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x, y, 6, bh);
      for (let wy = y + 10; wy < ground - 30; wy += 14) for (let wx = x + 8; wx < x + bw - 8; wx += 12) {
        if (r() < 0.45) { g.fillStyle = pick(r, ['#ffe28a', '#8af0ff', '#ffb0f0']); g.fillRect(wx, wy, 6, 8); }
      }
      if (r() < 0.45) { // neon sign
        const sc = pick(r, ['#ff4fd8', '#3ad8ff', '#ffe04a']);
        g.shadowColor = sc; g.shadowBlur = 14; g.strokeStyle = sc; g.lineWidth = 4;
        g.strokeRect(x + bw * 0.2, y + 16, bw * 0.6, 20); g.shadowBlur = 0;
      }
      x += bw + 4;
    }
    g.fillStyle = '#4e5370'; g.fillRect(0, ground - 30, w, 30); // parapet
    g.fillStyle = '#ff4fd8'; g.shadowColor = '#ff4fd8'; g.shadowBlur = 10; g.fillRect(0, ground - 32, w, 4); g.shadowBlur = 0;
  } else if (id === 'junkyard') {
    // heaps of scrap: car bodies, tyres, crates, a crane arm
    g.strokeStyle = '#d8a030'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(w * 0.72, ground); g.lineTo(w * 0.72, h * 0.08); g.lineTo(w * 0.95, h * 0.2); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.93, h * 0.19); g.lineTo(w * 0.93, h * 0.45); g.stroke();
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = ground - r() * r() * h * 0.6, k = r();
      if (k < 0.35) { // tyre
        const rr = 12 + r() * 10;
        g.fillStyle = '#2a2624'; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#5a5450'; g.beginPath(); g.arc(x, y, rr * 0.45, 0, Math.PI * 2); g.fill();
      } else if (k < 0.7) { // car / panel
        g.fillStyle = pick(r, ['#b04a2a', '#3a6a8a', '#8a8a3a', '#7a6a5a', '#c87a3a']);
        g.save(); g.translate(x, y); g.rotate((r() - 0.5) * 0.6);
        g.beginPath(); g.roundRect(-30, -12, 60, 24, 6); g.fill();
        g.fillStyle = 'rgba(160,210,230,0.6)'; g.fillRect(-14, -9, 22, 8);
        g.restore();
      } else { // crate
        g.fillStyle = pick(r, ['#9a7040', '#8a6236']); g.save(); g.translate(x, y); g.rotate((r() - 0.5) * 0.5);
        g.fillRect(-14, -14, 28, 28); g.strokeStyle = '#5a3a1e'; g.lineWidth = 2; g.strokeRect(-14, -14, 28, 28); g.restore();
      }
    }
    const fade = g.createLinearGradient(0, ground - 40, 0, ground);
    fade.addColorStop(0, 'rgba(90,70,45,0)'); fade.addColorStop(1, 'rgba(90,70,45,0.6)');
    g.fillStyle = fade; g.fillRect(0, ground - 40, w, 40);
  } else if (id === 'alien') {
    // a ridge of glowing crystals and bulb plants
    for (let i = 0; i < 46; i++) {
      const x = r() * w, ch = h * (0.25 + r() * 0.7), cw = 14 + r() * 26, tilt = (r() - 0.5) * 30;
      const col = pick(r, ['#3ae0c8', '#9a6aff', '#5af0a0', '#c07aff']);
      const gr = g.createLinearGradient(x - cw, 0, x + cw, 0);
      gr.addColorStop(0, shade(col, -0.45)); gr.addColorStop(0.5, shade(col, 0.25)); gr.addColorStop(1, shade(col, -0.2));
      g.fillStyle = gr; g.shadowColor = col; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(x - cw / 2, ground); g.lineTo(x + tilt, ground - ch); g.lineTo(x + cw / 2, ground); g.closePath(); g.fill();
    }
    g.shadowBlur = 0;
    for (let x = 0; x < w; x += 22) { g.fillStyle = pick(r, ['#4a2a7a', '#5a3490']); g.beginPath(); g.arc(x, ground - 4, 16, 0, Math.PI * 2); g.fill(); }
  } else {
    // lab wall: panels, a row of monitors, pipes and a hazard stripe
    const top = h * 0.18;
    const gr = g.createLinearGradient(0, top, 0, ground);
    gr.addColorStop(0, '#5a6680'); gr.addColorStop(1, '#3a4460');
    g.fillStyle = gr; g.fillRect(0, top, w, ground - top);
    g.strokeStyle = 'rgba(20,26,40,0.6)'; g.lineWidth = 3;
    for (let x = 0; x < w; x += 80) { g.beginPath(); g.moveTo(x, top); g.lineTo(x, ground); g.stroke(); }
    for (let x = 20; x < w - 50; x += 80) { // monitors
      g.fillStyle = '#1a2030'; g.fillRect(x, top + 20, 44, 30);
      g.fillStyle = pick(r, ['#3df0ff', '#5aff9a', '#ffd84a']); g.shadowColor = g.fillStyle as string; g.shadowBlur = 10;
      g.fillRect(x + 4, top + 24, 36, 22); g.shadowBlur = 0;
      g.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(x + 8, top + 28 + k * 5, 10 + r() * 20, 2);
    }
    g.fillStyle = '#9aa6bc'; g.fillRect(0, top + 62, w, 8); g.fillRect(0, top + 76, w, 5); // pipes
    for (let x = 0; x < w; x += 24) { // hazard stripe at the foot
      g.fillStyle = '#ffd84a'; g.fillRect(x, ground - 18, 12, 18);
      g.fillStyle = '#2a2a30'; g.fillRect(x + 12, ground - 18, 12, 18);
    }
    g.fillStyle = '#7a869e'; g.fillRect(0, top - 6, w, 8);
  }
}

/** the backdrop wall behind the far end (the camera always looks from the near end) */
export function backdrop(group: THREE.Group, T: ArenaTheme) {
  const w = 48, h = 7;
  const t = canvasTex(1536, 224, (g) => paintBackdrop(g, proceduralBase(T.id), 1536, 224));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, fog: false }));
  m.position.set(0, h / 2 - 0.25, -(ARENA.height / 2 + 2.6));
  group.add(m);
}

const AIR: Record<BaseArenaId, { cols: string[]; rise: number }> = {
  sunny: { cols: ['#fff6b0', '#ffffff', '#ffe07a'], rise: 0.12 }, // pollen and fluff
  neon: { cols: ['#ff6ae0', '#5ae0ff', '#ffe46a'], rise: 0.25 }, // sparks off the signs
  junkyard: { cols: ['#f0c070', '#d8a060', '#ff9a40'], rise: 0.18 }, // dust and embers
  alien: { cols: ['#8dff6a', '#5affd8', '#c08aff'], rise: 0.2 }, // glowing spores
  lab: { cols: ['#5af0ff', '#9af8ff', '#ffffff'], rise: 0.3 }, // data motes
};

/** drifting motes over the field: one instanced draw, animated on the CPU (render only) */
export function airLife(group: THREE.Group, T: ArenaTheme, quality: 'low' | 'high') {
  const n = quality === 'high' ? 70 : 40;
  const A = AIR[proceduralBase(T.id)];
  const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, toneMapped: false }), n);
  mesh.frustumCulled = false;
  const r = seeded(T.id.length * 13 + 1);
  const st: Array<[number, number, number, number]> = [];
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    st.push([(r() - 0.5) * (ARENA.width + 4), (r() - 0.5) * (ARENA.height + 4), r() * 3, r() * 10]);
    mesh.setColorAt(i, col.set(A.cols[i % A.cols.length]));
  }
  group.add(mesh);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  return (time: number) => {
    for (let i = 0; i < n; i++) {
      const [x, z, y0, ph] = st[i];
      const y = 0.3 + ((y0 + time * A.rise) % 3);
      const k = Math.min(1, y, 3.3 - y); // fade in at the bottom, out at the top
      p.set(x + Math.sin(time * 0.5 + ph) * 0.6, y, z + Math.cos(time * 0.4 + ph) * 0.4);
      m.compose(p, q, s.setScalar(Math.max(0.05, k) * (0.7 + 0.5 * Math.sin(time * 3 + ph) ** 2)));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
