// Card art: each card's 3D model rendered to a portrait image at startup
// (a small separate WebGL renderer, then thrown away). Fallback for when the
// WebGPU portraits (portraits.ts) can't be made.
import * as THREE from 'three';
import { CARDS, CARD_IDS, type CardId } from '@games/chaos-core';
import { builtUnit, CARD_MODEL, unitDef } from '../models';
import type { BuiltPart } from '../models/kit';
import { sharedRenderer, sizeShared, trimShared } from './offscreen';

const BG: Record<string, [string, string]> = {
  unit: ['#4ea8ff', '#1b4fb0'],
  building: ['#ffb347', '#c0601b'],
  spell: ['#b36bff', '#5a1fb0'],
};

let ramp: THREE.DataTexture | null = null;
function toonRamp() {
  if (ramp) return ramp;
  const steps = [96, 150, 196, 232, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  ramp = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}

/** Same look as in game: soft toon shading, glowing parts and a dark outline. */
export function modelGroup(parts: BuiltPart[], team: 0 | 1, outlineWidth = 0.035): THREE.Group {
  const g = new THREE.Group();
  const lit = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const line = new THREE.MeshBasicMaterial({ color: '#1d1a33', side: THREE.BackSide });
  for (const p of parts) {
    if (p.lit[team]) g.add(new THREE.Mesh(p.lit[team]!, lit));
    if (p.glow[team]) g.add(new THREE.Mesh(p.glow[team]!, glow));
    if (p.outline && outlineWidth > 0) {
      const hull = p.outline.clone();
      const pos = hull.attributes.position, nor = hull.attributes.normal;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * outlineWidth, pos.getY(i) + nor.getY(i) * outlineWidth, pos.getZ(i) + nor.getZ(i) * outlineWidth);
      g.add(new THREE.Mesh(hull, line));
    }
  }
  return g;
}

export function spellGroup(card: CardId): THREE.Group {
  const g = new THREE.Group();
  const glow = (c: string) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  if (card === 'plasmaBomb') {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 2), new THREE.MeshStandardMaterial({ color: '#3a3d48', flatShading: true, metalness: 0.4 })));
    const core = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 8, 32), glow('#ffb13d'));
    core.rotation.x = Math.PI / 2.4;
    g.add(core);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.35, 8), new THREE.MeshStandardMaterial({ color: '#8f939c' }));
    fuse.position.y = 0.8;
    g.add(fuse);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glow('#ffe14d'));
    spark.position.y = 1.05;
    g.add(spark);
    g.position.y = 0.7;
  } else if (card === 'freezePulse') {
    const ice = new THREE.MeshStandardMaterial({ color: '#c9f4ff', emissive: '#3fb8ff', emissiveIntensity: 0.5, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9 + (i % 3) * 0.35, 5), ice);
      const a = (i / 7) * Math.PI * 2;
      c.position.set(Math.cos(a) * 0.35, 0.4, Math.sin(a) * 0.35);
      c.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      g.add(c);
    }
    const big = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ice);
    big.scale.y = 1.8; big.position.y = 0.9;
    g.add(big);
  } else if (card === 'meteorStrike') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), new THREE.MeshStandardMaterial({ color: '#5a4038', flatShading: true }));
    rock.position.set(0.15, 1.0, 0);
    g.add(rock);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.42 - i * 0.07, 1.1 - i * 0.15, 10), glow(i % 2 ? '#ffb13d' : '#ff5a1f'));
      f.position.set(-0.35 - i * 0.12, 1.5 + i * 0.12, -0.1 * i);
      f.rotation.z = 0.9;
      g.add(f);
    }
    const lava = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), glow('#ff9a3d'));
    lava.position.set(0.15, 1.0, 0.35); lava.scale.set(0.8, 0.8, 0.3);
    g.add(lava);
  } else if (card === 'gravityWell') {
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.3 + i * 0.22, 0.06, 8, 48, Math.PI * 1.7), glow(i % 2 ? '#2ff3ff' : '#9b5cff'));
      r.rotation.set(1.2, 0, i * 1.1);
      r.position.y = 1;
      g.add(r);
    }
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), new THREE.MeshBasicMaterial({ color: '#0a0418' }));
    hole.position.y = 1;
    g.add(hole);
  } else if (card === 'timeWarp') {
    // a golden pocket watch inside a violet time bubble, hands spinning
    const brass = new THREE.MeshStandardMaterial({ color: '#e8c25a', metalness: 0.6, roughness: 0.35 });
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.16, 32), brass);
    watch.rotation.x = Math.PI / 2; watch.position.y = 1;
    g.add(watch);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.47, 32), new THREE.MeshStandardMaterial({ color: '#f6efe0' }));
    face.position.set(0, 1, 0.085);
    g.add(face);
    for (const [len, rot] of [[0.36, 0.5], [0.26, 2.2]] as const) {
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.04, len, 0.02), new THREE.MeshStandardMaterial({ color: '#2c2d36' }));
      hand.geometry.translate(0, len / 2, 0);
      hand.position.set(0, 1, 0.1); hand.rotation.z = rot;
      g.add(hand);
    }
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 12), brass);
    crown.position.y = 1.62;
    g.add(crown);
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.75 + i * 0.16, 0.035, 8, 48, Math.PI * 1.4), glow(i % 2 ? '#c8a0ff' : '#7a5cff'));
      r.rotation.set(0.9 + i * 0.3, 0.2 * i, i * 1.7);
      r.position.y = 1;
      g.add(r);
    }
  } else if (card === 'tarPit') {
    // a wide, glossy pool of tar tipped towards you, bubbling, with a traffic cone stuck
    // and sinking in it (reads as "sticky" at a glance, not as a drop of ink)
    const tar = new THREE.MeshStandardMaterial({ color: '#2b1a0e', roughness: 0.15, metalness: 0.25, emissive: '#1a0c03', emissiveIntensity: 0.4 });
    const pit = new THREE.Group();
    pit.rotation.x = 0.55; pit.position.y = 0.55;
    g.add(pit);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.25, 0.18, 40), tar);
    pit.add(pool);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.14, 10, 40), new THREE.MeshStandardMaterial({ color: '#8a5a2b', flatShading: true }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.06;
    pit.add(rim);
    // bubbles with warm highlights
    for (let i = 0; i < 6; i++) {
      const r = 0.1 + (i % 3) * 0.06;
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), tar);
      b.position.set(Math.cos(i * 1.7 + 0.4) * 0.75, 0.08, Math.sin(i * 1.7 + 0.4) * 0.6);
      b.scale.y = 0.7;
      pit.add(b);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 8, 6), glow('#ffb35c'));
      hl.position.set(b.position.x - r * 0.35, 0.08 + r * 0.45, b.position.z + r * 0.3);
      pit.add(hl);
    }
    // the sinking traffic cone, tilted, with a white stripe
    const cone = new THREE.Group();
    cone.position.set(0.15, 0.05, 0.1); cone.rotation.z = -0.3; cone.rotation.x = -0.45; cone.scale.setScalar(1.45);
    pit.add(cone);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.0, 20), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.5 }));
    body.position.y = 0.45;
    cone.add(body);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.14, 20), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }));
    stripe.position.y = 0.5;
    cone.add(stripe);
    // tar clinging to the bottom of the cone + a drip strand
    const cling = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12), tar);
    cling.scale.set(1, 0.45, 1); cling.position.y = 0.02;
    cone.add(cling);
    const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.6, 8), tar);
    strand.position.set(-0.55, 0.3, 0.2);
    pit.add(strand);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), tar);
    drop.position.set(-0.55, 0.65, 0.2); drop.scale.y = 1.3;
    pit.add(drop);
  } else if (card === 'healingRain') {
    // a fluffy cloud raining glowing green drops over a little heart
    const cloud = new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 0.9 });
    for (const [x, y, r] of [[0, 1.55, 0.42], [-0.45, 1.45, 0.32], [0.45, 1.45, 0.34], [-0.2, 1.75, 0.3], [0.25, 1.72, 0.28]] as const) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), cloud);
      c.position.set(x, y, 0);
      g.add(c);
    }
    for (let i = 0; i < 7; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glow(i % 2 ? '#7dffb0' : '#8fe8ff'));
      d.position.set(-0.6 + i * 0.2, 1.0 - (i % 3) * 0.22, 0.1);
      d.scale.y = 1.8;
      g.add(d);
    }
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.3); heart.bezierCurveTo(-0.6, 0.1, -0.3, 0.55, 0, 0.25); heart.bezierCurveTo(0.3, 0.55, 0.6, 0.1, 0, -0.3);
    const h = new THREE.Mesh(new THREE.ExtrudeGeometry(heart, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }), glow('#5dff9a'));
    h.position.set(0, 0.35, -0.05);
    g.add(h);
  } else {
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.4 + i * 0.25, 0.07, 8, 40, Math.PI * 1.6), glow(i % 2 ? '#2ff3ff' : '#ff3df2'));
      r.rotation.set(0.3, 0, i * 1.3);
      r.position.y = 1;
      g.add(r);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), glow('#ffffff'));
    core.position.y = 1;
    g.add(core);
  }
  return g;
}

/** Render every card portrait. Returns data URLs (PNG). */
export function renderCardArt(size = { w: 320, h: 400 }): Partial<Record<CardId, string>> {
  const renderer = sharedRenderer();
  if (!renderer) return {};
  const canvas = renderer.domElement;
  sizeShared(renderer, size.w, size.h);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b6f8a', 2.2));
  const key = new THREE.DirectionalLight('#fff4e0', 2.6);
  key.position.set(2, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9fd0ff', 1.4);
  rim.position.set(-3, 2, -4);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, size.w / size.h, 0.1, 50);
  const out: Partial<Record<CardId, string>> = {};
  for (const id of CARD_IDS) {
    const def = CARDS[id];
    const [c1, c2] = BG[def.kind];
    // gradient backdrop drawn into a texture
    const bg = document.createElement('canvas');
    bg.width = 4; bg.height = 64;
    const g2 = bg.getContext('2d')!;
    const grad = g2.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, c1); grad.addColorStop(1, c2);
    g2.fillStyle = grad; g2.fillRect(0, 0, 4, 64);
    const bgTex = new THREE.CanvasTexture(bg);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = bgTex;
    const kind = CARD_MODEL[id];
    const model = kind ? modelGroup(builtUnit(kind, 'high'), 0) : spellGroup(id);
    const height = kind ? unitDef(kind).height : 2;
    // three-quarter view, slightly from above
    model.rotation.y = kind === 'laserDrone' ? 0.5 : 0.45;
    if (kind === 'alienSwarm') model.scale.setScalar(1.5);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    const span = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 1.15) * 1.08;
    void height;
    const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.position.set(centre.x, centre.y + span * 0.22, centre.z + dist * 1.05);
    camera.lookAt(centre.x, centre.y - span * 0.02, centre.z);
    renderer.render(scene, camera);
    if (renderer.getContext().isContextLost()) break; // iOS took the context: cards fall back to name + icon
    out[id] = canvas.toDataURL('image/png');
    scene.remove(model);
    bgTex.dispose();
  }
  trimShared();
  return out;
}
