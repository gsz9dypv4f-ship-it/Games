// Simple stand-ins for the parts of a room a scan didn't capture: a ceiling,
// a floor fill and plain "in shadow" walls where nothing was photographed.
// They are deliberately soft and dim so they read as intentional, not as fake detail.
import * as THREE from 'three';

export interface GapWall {
  x1: number; z1: number; x2: number; z2: number;
  color: string;
}

export interface BackdropMap { width: number; height: number; rgb: string }
export interface BackdropConfig {
  enabled: boolean;
  sides: Array<BackdropMap & { side: string; axis: 'x' | 'z'; at: number; from: number; to: number; paint?: string }>;
  floor: BackdropMap & { y: number; x0: number; z0: number; x1: number; z1: number };
  ceiling: BackdropMap & { y: number; x0: number; z0: number; x1: number; z1: number };
}

export interface CoverConfig {
  backdrop?: BackdropConfig | null;
  ceiling?: { enabled: boolean; y: number; color: string } | null;
  floor?: { enabled: boolean; color: string } | null;
  gapWalls?: { enabled: boolean; shade: number; walls: GapWall[] } | null;
}

export interface RoomBox { min: [number, number, number]; max: [number, number, number] }

/** Texture: opaque middle, alpha fading to 0 over `edge` (0..0.5) of each side. */
function softEdgeTexture(edgeU: number, edgeV: number, shadeTopBottom = 0): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      const au = edgeU > 0 ? smooth(Math.min(1, Math.min(u, 1 - u) / edgeU)) : 1;
      const av = edgeV > 0 ? smooth(Math.min(1, Math.min(v, 1 - v) / edgeV)) : 1;
      // darker towards top & bottom, like soft ambient occlusion in corners
      const shade = 1 - shadeTopBottom * Math.pow(Math.abs(v - 0.5) * 2, 2);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * shade);
      img.data[i + 3] = Math.round(255 * au * av);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function material(color: string, map: THREE.Texture, multiply = 1): THREE.MeshBasicMaterial {
  const col = new THREE.Color(color).multiplyScalar(multiply);
  return new THREE.MeshBasicMaterial({
    color: col, map, transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: false, toneMapped: true,
  });
}

/** Small deterministic noise so the grain looks the same every visit. */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * base64 RGB colour map (row 0 first) -> texture, upscaled smoothly and given
 * a fine plaster-like grain so it reads as a surface in focus, not a blur.
 */
function mapTexture(m: BackdropMap, flipRows = false, grain = 0.05, scale = 8): THREE.Texture {
  const bin = atob(m.rgb);
  const small = document.createElement('canvas');
  small.width = m.width; small.height = m.height;
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(m.width, m.height);
  for (let y = 0; y < m.height; y++) {
    // canvas rows run top-down; texture v runs bottom-up, so row 0 goes last
    const sy = flipRows ? y : m.height - 1 - y;
    for (let x = 0; x < m.width; x++) {
      const s = (sy * m.width + x) * 3, d = (y * m.width + x) * 4;
      img.data[d] = bin.charCodeAt(s); img.data[d + 1] = bin.charCodeAt(s + 1); img.data[d + 2] = bin.charCodeAt(s + 2); img.data[d + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  const big = document.createElement('canvas');
  big.width = m.width * scale; big.height = m.height * scale;
  const ctx = big.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, big.width, big.height);
  if (grain > 0) {
    const data = ctx.getImageData(0, 0, big.width, big.height);
    for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) {
      // two octaves: fine speckle + soft mottling
      const n = (hash(x, y) - 0.5) * 0.6 + (hash(x >> 2, y >> 2) - 0.5) * 0.4;
      const k = 1 + n * grain * 2;
      const i = (y * big.width + x) * 4;
      data.data[i] = Math.min(255, data.data[i] * k);
      data.data[i + 1] = Math.min(255, data.data[i + 1] * k);
      data.data[i + 2] = Math.min(255, data.data[i + 2] * k);
    }
    ctx.putImageData(data, 0, 0);
  }
  const t = new THREE.CanvasTexture(big);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * A closed, colour-matched box just behind the scanned walls (plus floor and
 * ceiling). Anywhere the scan has a hole you see the room's own colours,
 * blurred, instead of black. Drawn before the splats so real detail sits on top.
 */
export function createBackdrop(b: BackdropConfig): THREE.Group {
  const g = new THREE.Group();
  g.name = 'backdrop';
  g.visible = b.enabled;
  const mat = (t: THREE.Texture) => new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, fog: false });
  const h = b.ceiling.y;
  for (const s of b.sides) {
    const len = s.to - s.from;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), mat(mapTexture(s)));
    const mid = (s.from + s.to) / 2;
    if (s.axis === 'x') { m.rotation.y = -Math.PI / 2; m.position.set(s.at, h / 2, mid); } // texture u runs along +z
    else m.position.set(mid, h / 2, s.at); // texture u runs along +x
    m.renderOrder = -3;
    m.name = `backdrop-${s.side}`;
    g.add(m);
    if (s.paint) {
      // Crisp skirting board and cornice in the room's paint colour, so plain
      // stretches read as a real painted wall rather than a blur. Where the
      // real scanned wall is in front, it simply covers them.
      const paint = new THREE.Color(s.paint);
      const trim = (height: number, depth: number, y: number, tint: number) => {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(s.axis === 'x' ? depth : len, height, s.axis === 'x' ? len : depth),
          new THREE.MeshBasicMaterial({ color: paint.clone().multiplyScalar(tint), fog: false }),
        );
        const inward = -Math.sign(s.at) * (depth / 2 + 0.005);
        if (s.axis === 'x') box.position.set(s.at + inward, y, mid); else box.position.set(mid, y, s.at + inward);
        box.renderOrder = -3;
        g.add(box);
      };
      trim(0.13, 0.025, 0.065, 1.12);       // skirting board: a touch lighter than the wall
      trim(0.012, 0.03, 0.135, 0.8);        // its shadow line on top
      trim(0.09, 0.07, h - 0.045, 1.08);    // cornice
      trim(0.015, 0.075, h - 0.1, 0.85);    // cornice shadow
    }
  }
  for (const key of ['floor', 'ceiling'] as const) {
    const f = b[key];
    const w = f.x1 - f.x0, d = f.z1 - f.z0;
    // floor plane faces up (rows must be flipped), ceiling faces down
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(mapTexture(f, key === 'floor', key === 'floor' ? 0.08 : 0.03)));
    m.rotation.x = key === 'floor' ? -Math.PI / 2 : Math.PI / 2;
    m.position.set((f.x0 + f.x1) / 2, f.y, (f.z0 + f.z1) / 2);
    m.renderOrder = -3;
    m.name = `backdrop-${key}`;
    g.add(m);
  }
  return g;
}

/**
 * Builds the cover meshes. Returns a group with named children
 * ("ceiling", "floor", "gapWalls") so they can be toggled individually.
 */
export function createCoverMeshes(cover: CoverConfig, room: RoomBox): THREE.Group {
  const group = new THREE.Group();
  group.name = 'cover';
  if (cover.backdrop) group.add(createBackdrop(cover.backdrop));
  const w = room.max[0] - room.min[0], d = room.max[2] - room.min[2];
  const cx = (room.min[0] + room.max[0]) / 2, cz = (room.min[2] + room.max[2]) / 2;

  if (cover.ceiling) {
    const pad = 0.6; // reaches a little past the walls, fading out where it meets the scan
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + pad * 2, d + pad * 2), material(cover.ceiling.color, softEdgeTexture(0.12, 0.12)));
    m.rotation.x = Math.PI / 2;
    m.position.set(cx, cover.ceiling.y, cz);
    m.name = 'ceiling';
    m.visible = cover.ceiling.enabled;
    m.renderOrder = -2;
    group.add(m);
  }
  if (cover.floor) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.4, d + 0.4), material(cover.floor.color, softEdgeTexture(0.08, 0.08), 0.9));
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, -0.015, cz); // just under the scanned floor so real splats win
    m.name = 'floor';
    m.visible = cover.floor.enabled;
    m.renderOrder = -2;
    group.add(m);
  }
  if (cover.gapWalls) {
    const walls = new THREE.Group();
    walls.name = 'gapWalls';
    walls.visible = cover.gapWalls.enabled;
    const height = cover.ceiling?.y ?? room.max[1];
    for (const g of cover.gapWalls.walls) {
      const len = Math.hypot(g.x2 - g.x1, g.z2 - g.z1);
      const extra = 0.35; // overlap the real wall on both ends; soft ends hide the seam
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(len + extra * 2, height + 0.1),
        material(g.color, softEdgeTexture(Math.min(0.45, extra / (len + extra * 2) * 2.2), 0.02, 0.35), cover.gapWalls.shade),
      );
      const mx = (g.x1 + g.x2) / 2, mz = (g.z1 + g.z2) / 2;
      m.position.set(mx, height / 2, mz);
      // Lie flat along the wall line, facing into the room (never twisted towards the centre).
      const along = Math.atan2(g.x2 - g.x1, g.z2 - g.z1); // angle of the wall line
      m.rotation.y = along + Math.PI / 2;
      const nx = Math.sin(m.rotation.y), nz = Math.cos(m.rotation.y);
      if (nx * (cx - mx) + nz * (cz - mz) < 0) m.rotation.y += Math.PI;
      m.userData.baseColor = g.color;
      m.renderOrder = -2;
      walls.add(m);
    }
    group.add(walls);
  }
  return group;
}

/** Re-shade gap walls (debug slider). */
export function setGapShade(group: THREE.Group, shade: number) {
  const walls = group.getObjectByName('gapWalls');
  walls?.children.forEach((m) => {
    const mat = (m as THREE.Mesh).material as THREE.MeshBasicMaterial;
    mat.color.set(m.userData.baseColor as string).multiplyScalar(shade);
  });
}
