// Ultra graphics (part 2): hand-painted arena floors.
// Each arena gets its own surface (grass, rooftop slabs, packed dirt, alien moss, lab
// plating), real worn paths along both lanes with plazas round the towers (cobbles,
// steel plates, bone flagstones, walkways), a kerb with a soft shadow, and baked
// ambient occlusion along the edges and the river. Everything is painted once into
// the field texture, so it costs nothing per frame and looks the same on every tier.
import { ARENA, towerSpots } from '@games/chaos-core';
import { proceduralBase, type BaseArenaId, type ArenaTheme } from './arenaThemes';

type G = CanvasRenderingContext2D;
type Rnd = () => number;

export function seeded(seed: number): Rnd {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const TILE = 256; // pattern tile size in pixels (4 x 4 arena squares at 64 px per square)

function patternCanvas(draw: (g: G, r: Rnd) => void, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  draw(c.getContext('2d')!, seeded(seed));
  return c;
}

const hex = (h: string, a = 1) => {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** lighten (k > 0) or darken (k < 0) a #rrggbb colour */
const shade = (h: string, k: number) => {
  const n = parseInt(h.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
const pick = <T,>(r: Rnd, a: T[]) => a[Math.floor(r() * a.length) % a.length];

function roundRect(g: G, x: number, y: number, w: number, h: number, rad: number) {
  const q = Math.min(rad, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + q, y); g.lineTo(x + w - q, y); g.quadraticCurveTo(x + w, y, x + w, y + q);
  g.lineTo(x + w, y + h - q); g.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  g.lineTo(x + q, y + h); g.quadraticCurveTo(x, y + h, x, y + h - q);
  g.lineTo(x, y + q); g.quadraticCurveTo(x, y, x + q, y);
  g.closePath();
}

/** a painted stone / plate: body colour, sunlit top-left rim, shaded bottom-right, dark gap */
function paver(g: G, x: number, y: number, w: number, h: number, col: string, gap: string, rad: number, r: Rnd) {
  roundRect(g, x, y, w, h, rad); g.fillStyle = gap; g.fill();
  const b = 2;
  roundRect(g, x + b, y + b, w - b * 2, h - b * 2, rad * 0.8);
  const grd = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  grd.addColorStop(0, shade(col, 0.22)); grd.addColorStop(0.5, col); grd.addColorStop(1, shade(col, -0.16));
  g.fillStyle = grd; g.fill();
  // soft highlight on the top edge, a little speckle
  g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x + b + rad * 0.6, y + b + 1.5); g.lineTo(x + w - b - rad * 0.6, y + b + 1.5); g.stroke();
  for (let i = 0; i < 3; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
    g.beginPath(); g.arc(x + b + r() * (w - b * 2), y + b + r() * (h - b * 2), 1 + r() * 2, 0, Math.PI * 2); g.fill();
  }
}

/** running-bond cobbles filling the tile (wraps cleanly: rows divide the tile) */
function cobbles(g: G, r: Rnd, colors: string[], gap: string, rows = 8) {
  g.fillStyle = gap; g.fillRect(0, 0, TILE, TILE);
  const h = TILE / rows;
  for (let j = 0; j < rows; j++) {
    let x = j % 2 ? -h * 0.6 : 0;
    while (x < TILE) {
      const w = h * (0.9 + r() * 0.6);
      const col = pick(r, colors);
      paver(g, x, j * h, w, h, col, gap, h * 0.32, r);
      if (x + w > TILE) paver(g, x - TILE, j * h, w, h, col, gap, h * 0.32, r); // wrap
      x += w;
    }
  }
}

/** square plates with rivets (wraps: n plates per tile) */
function plates(g: G, r: Rnd, colors: string[], gap: string, n: number, rivet: string, stripe?: string) {
  g.fillStyle = gap; g.fillRect(0, 0, TILE, TILE);
  const s = TILE / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * s, y = j * s;
    paver(g, x, y, s, s, pick(r, colors), gap, 4, r);
    g.fillStyle = rivet;
    for (const [cx, cy] of [[8, 8], [s - 8, 8], [8, s - 8], [s - 8, s - 8]]) { g.beginPath(); g.arc(x + cx, y + cy, 2.6, 0, Math.PI * 2); g.fill(); }
    if (stripe && (i + j) % 3 === 0) { // tread pattern on some plates
      g.strokeStyle = stripe; g.lineWidth = 2;
      for (let k = 14; k < s - 10; k += 9) { g.beginPath(); g.moveTo(x + k, y + 12); g.lineTo(x + k + 6, y + s - 12); g.stroke(); }
    }
  }
}

/** short strokes of grass / fibre over the whole tile */
function blades(g: G, r: Rnd, dark: string, light: string, n: number, len = 6) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = r() * TILE, y = r() * TILE;
    g.strokeStyle = r() < 0.5 ? `rgba(${dark},${0.18 + r() * 0.18})` : `rgba(${light},${0.16 + r() * 0.18})`;
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - len * (0.5 + r() * 0.6)); g.stroke();
  }
}

/** soft blobs of colour (large-scale variation so the floor is never flat) */
function blobs(g: G, r: Rnd, w: number, h: number, n: number, cols: string[], a: number, size: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = size * (0.5 + r());
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, hex(pick(r, cols), a)); gr.addColorStop(1, hex(pick(r, cols), 0));
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

interface GroundStyle {
  /** the field surface (tile) */
  base: (g: G, r: Rnd, T: ArenaTheme) => void;
  /** the path surface (tile) */
  path: (g: G, r: Rnd, T: ArenaTheme) => void;
  /** kerb colour round the paths ('hazard' = yellow/black stripes) */
  kerb: string;
  /** big soft colour variation over the field */
  vary: string[];
  /** extra painted details off the paths (flowers, oil stains, glowing veins...) */
  decor: (g: G, r: Rnd, x: number, y: number) => void;
}

const checker = (g: G, a: string, b: string) => {
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * 64, j * 64, 64, 64); }
};

const STYLES: Record<BaseArenaId, GroundStyle> = {
  // lush mowed park grass, warm grey cobble paths, white-and-yellow flowers
  sunny: {
    base: (g, r, T) => {
      checker(g, T.checker[0], T.checker[1]);
      blades(g, r, T.tuftDark, T.tuftLight, 2600, 7);
      for (let i = 0; i < 26; i++) { // tufts
        const cx = r() * TILE, cy = r() * TILE;
        for (let b = 0; b < 6; b++) {
          const ang = -Math.PI / 2 + (r() - 0.5) * 1.4, len = 6 + r() * 6;
          g.strokeStyle = `rgba(${T.tuftDark},0.5)`; g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len); g.stroke();
          g.strokeStyle = `rgba(${T.tuftLight},0.55)`; g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(cx + Math.cos(ang) * len * 0.55, cy + Math.sin(ang) * len * 0.55); g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len); g.stroke();
        }
      }
    },
    path: (g, r) => cobbles(g, r, ['#d9cdb4', '#cbbd9f', '#e2d7c0', '#bfb092', '#d3c4a6'], '#8a7a62', 8),
    kerb: '#8f8270',
    vary: ['#2f7a2a', '#b6e46a', '#5aa83a', '#e8f59a'],
    decor: (g, r, x, y) => {
      if (r() < 0.55) return;
      const col = pick(r, ['#ffffff', '#fff27a', '#ffb0d0', '#ffffff', '#c9b8ff']);
      for (let k = 0; k < 5; k++) {
        const fx = x + (r() - 0.5) * 22, fy = y + (r() - 0.5) * 16;
        g.fillStyle = 'rgba(40,90,30,0.35)'; g.beginPath(); g.arc(fx + 1, fy + 1.5, 3.4, 0, Math.PI * 2); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(fx, fy, 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffcf3a'; g.beginPath(); g.arc(fx, fy, 1.2, 0, Math.PI * 2); g.fill();
      }
    },
  },
  // rooftop: big concrete slabs with tar seams; paths of pink-lit tiles
  neon: {
    base: (g, r, T) => {
      checker(g, T.checker[0], T.checker[1]);
      g.strokeStyle = 'rgba(40,40,70,0.55)'; g.lineWidth = 3;
      for (let k = 0; k <= TILE; k += 128) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, TILE); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(TILE, k); g.stroke(); }
      for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(30,30,60,0.12)' : 'rgba(255,255,255,0.12)'; g.fillRect(r() * TILE, r() * TILE, 2, 2); }
      for (let i = 0; i < 3; i++) blobs(g, r, TILE, TILE, 1, ['#3a3a5a'], 0.12, 40);
      // wet roof: pink and cyan sign light pooling on the slabs, so the floor is not a flat lilac
      blobs(g, r, TILE, TILE, 5, ['#ff4fd8', '#3ad8ff', '#7a5cff'], 0.2, 46);
    },
    path: (g, r) => plates(g, r, ['#7d78b0', '#8a84bc', '#736ea4'], '#3a3060', 4, 'rgba(255,120,230,0.9)'),
    kerb: '#ff4fd8',
    vary: ['#3a3a66', '#c8c0ff', '#ff7ae0'],
    decor: (g, r, x, y) => {
      if (r() < 0.8) return;
      // painted arrows / tags on the roof
      g.save(); g.translate(x, y); g.rotate(pick(r, [0, Math.PI / 2, Math.PI, -Math.PI / 2]));
      g.fillStyle = pick(r, ['rgba(255,240,120,0.45)', 'rgba(80,240,255,0.4)', 'rgba(255,120,220,0.4)']);
      g.beginPath(); g.moveTo(-10, 6); g.lineTo(0, -10); g.lineTo(10, 6); g.lineTo(4, 6); g.lineTo(4, 14); g.lineTo(-4, 14); g.lineTo(-4, 6); g.closePath(); g.fill();
      g.restore();
    },
  },
  // packed dirt and sand; paths of riveted steel plates; oil stains and bolts
  junkyard: {
    base: (g, r, T) => {
      checker(g, T.checker[0], T.checker[1]);
      for (let i = 0; i < 1400; i++) { // grit
        g.fillStyle = r() < 0.5 ? 'rgba(110,80,45,0.22)' : 'rgba(255,240,200,0.22)';
        g.beginPath(); g.arc(r() * TILE, r() * TILE, 0.8 + r() * 1.8, 0, Math.PI * 2); g.fill();
      }
      for (let i = 0; i < 10; i++) { // pebbles
        const x = r() * TILE, y = r() * TILE, s = 3 + r() * 4;
        g.fillStyle = 'rgba(80,60,40,0.35)'; g.beginPath(); g.ellipse(x + 1, y + 2, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = pick(r, ['#b9a582', '#a08c6a', '#c8b896']); g.beginPath(); g.ellipse(x, y, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
      }
    },
    path: (g, r) => plates(g, r, ['#8d8f94', '#7c7e84', '#9a9ca2', '#86766a'], '#3a3632', 2, 'rgba(60,58,56,0.9)', 'rgba(60,60,66,0.35)'),
    kerb: '#5a4a3a',
    vary: ['#7a5a36', '#f0d8a8', '#5a4632'],
    decor: (g, r, x, y) => {
      const p = r();
      if (p < 0.12) { // oil stain
        const rad = 10 + r() * 14;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(30,26,30,0.55)'); gr.addColorStop(0.7, 'rgba(50,40,60,0.3)'); gr.addColorStop(1, 'rgba(50,40,60,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rad, rad * 0.75, r() * 3, 0, Math.PI * 2); g.fill();
      } else if (p < 0.2) { // bolt / nut
        g.fillStyle = '#6a6a70'; g.beginPath();
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); }
        g.closePath(); g.fill(); g.fillStyle = '#3a3a40'; g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill();
      } else if (p < 0.26) { // tyre tracks
        g.strokeStyle = 'rgba(90,66,40,0.35)'; g.lineWidth = 5; g.setLineDash([4, 3]);
        g.beginPath(); g.moveTo(x - 30, y); g.quadraticCurveTo(x, y - 14, x + 30, y + 4); g.stroke();
        g.beginPath(); g.moveTo(x - 30, y + 10); g.quadraticCurveTo(x, y - 4, x + 30, y + 14); g.stroke();
        g.setLineDash([]);
      }
    },
  },
  // alien moss: violet with glowing cyan-green veins; paths of pale bone flagstones
  alien: {
    base: (g, r, T) => {
      checker(g, T.checker[0], T.checker[1]);
      blades(g, r, '60,30,110', '200,170,255', 1800, 4);
      for (let i = 0; i < 40; i++) { // spongy dimples
        const x = r() * TILE, y = r() * TILE, s = 3 + r() * 4;
        g.fillStyle = 'rgba(60,30,110,0.35)'; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(220,200,255,0.3)'; g.beginPath(); g.arc(x - 1, y - 1, s * 0.45, 0, Math.PI * 2); g.fill();
      }
    },
    path: (g, r) => cobbles(g, r, ['#e9e0c8', '#d8ccb0', '#f2ead6', '#cfc2a2'], '#5a3a8a', 5),
    kerb: '#2fd0b0',
    vary: ['#3a1a6a', '#c0a0ff', '#2fd0b0'],
    decor: (g, r, x, y) => {
      if (r() < 0.75) return;
      // glowing vein
      g.strokeStyle = 'rgba(120,255,200,0.55)'; g.lineWidth = 2.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y);
      let px = x, py = y;
      for (let k = 0; k < 5; k++) { px += (r() - 0.5) * 26; py += (r() - 0.5) * 26; g.lineTo(px, py); }
      g.stroke();
      g.fillStyle = 'rgba(160,255,120,0.75)'; g.beginPath(); g.arc(px, py, 2.6, 0, Math.PI * 2); g.fill();
    },
  },
  // lab plating: grey floor panels; walkways of tread plate with hazard kerbs
  lab: {
    base: (g, _r, T) => {
      // calm 2x2-square floor panels: flat colour, a soft sheen, thin seams and corner rivets
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const x = i * 128, y = j * 128;
        g.fillStyle = (i + j) % 2 ? T.checker[0] : T.checker[1]; g.fillRect(x, y, 128, 128);
        const gr = g.createLinearGradient(x, y, x, y + 128);
        gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
        g.fillStyle = gr; g.fillRect(x, y, 128, 128);
        // (no fine brushed lines: at the battle camera's angle they turned into moire bands)
        const sh = g.createRadialGradient(x + 40, y + 36, 4, x + 40, y + 36, 90);
        sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = sh; g.fillRect(x, y, 128, 128);
        g.strokeStyle = 'rgba(60,70,92,0.7)'; g.lineWidth = 2.5; g.strokeRect(x + 1, y + 1, 126, 126);
        g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 3, y + 3.5); g.lineTo(x + 125, y + 3.5); g.stroke();
        g.fillStyle = 'rgba(70,80,100,0.75)';
        for (const [cx, cy] of [[9, 9], [119, 9], [9, 119], [119, 119]]) { g.beginPath(); g.arc(x + cx, y + cy, 2.6, 0, Math.PI * 2); g.fill(); }
      }
    },
    path: (g, r) => plates(g, r, ['#c9d2e0', '#b8c2d2', '#d4dce8'], '#6a7488', 4, 'rgba(90,100,120,0.9)', 'rgba(110,120,140,0.4)'),
    kerb: 'hazard',
    vary: ['#5a6a8a', '#e8f0ff', '#3df0ff'],
    decor: (g, r, x, y) => {
      if (r() < 0.85) return;
      // floor vent grille
      g.fillStyle = 'rgba(40,48,66,0.7)'; roundRect(g, x - 12, y - 8, 24, 16, 3); g.fill();
      g.strokeStyle = 'rgba(160,180,210,0.6)'; g.lineWidth = 1.5;
      for (let k = -8; k <= 8; k += 4) { g.beginPath(); g.moveTo(x + k, y - 6); g.lineTo(x + k, y + 6); g.stroke(); }
    },
  },
};

const hazardPattern = (g: G) => {
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const h = c.getContext('2d')!;
  h.fillStyle = '#ffd84a'; h.fillRect(0, 0, 24, 24);
  h.fillStyle = '#2a2a30';
  h.beginPath(); h.moveTo(0, 0); h.lineTo(12, 0); h.lineTo(0, 12); h.closePath(); h.fill();
  h.beginPath(); h.moveTo(24, 0); h.lineTo(24, 12); h.lineTo(12, 24); h.lineTo(0, 24); h.closePath(); h.fill();
  return g.createPattern(c, 'repeat')!;
};

/**
 * Paint one half of the field (sim rows y0..y1, team = whose half) into a canvas of
 * width W*px and height (y1-y0)*px. Canvas top = far end of the half.
 */
export function paintField(g: G, T: ArenaTheme, y0: number, y1: number, team: 0 | 1, px: number, seed: number) {
  const st = STYLES[proceduralBase(T.id)];
  const W = ARENA.width, rows = y1 - y0;
  const cw = W * px, ch = rows * px;
  const r = seeded(seed);
  const X = (x: number) => x * px, Y = (y: number) => (y1 - y) * px;
  const scale = px / 64; // patterns are painted at 64 px per square

  // 1) surface, then large soft colour variation
  const base = g.createPattern(patternCanvas((h, rr) => st.base(h, rr, T), seed + 1), 'repeat')!;
  g.save(); g.scale(scale, scale); g.fillStyle = base; g.fillRect(0, 0, cw / scale, ch / scale); g.restore();
  blobs(g, r, cw, ch, 70, st.vary, 0.1, px * 2.2);

  // 2) paths: lanes from each side tower to its bridge, plazas round the towers,
  //    and diagonal walks from the king tower to the side towers
  const spots = towerSpots(team);
  const king = spots[0], side = spots.slice(1);
  const riverEdge = team ? ARENA.riverMax : ARENA.riverMin;
  const toward = team ? -1 : 1; // direction from the towers to the river in sim y
  const paths = new Path2D();
  const rect = (x0: number, ya: number, x1: number, yb: number) => {
    const top = Math.min(Y(ya), Y(yb)), h = Math.abs(Y(ya) - Y(yb));
    paths.rect(X(x0), top, (x1 - x0) * px, h);
  };
  const circle = (x: number, y: number, rad: number) => { paths.moveTo(X(x) + rad * px, Y(y)); paths.arc(X(x), Y(y), rad * px, 0, Math.PI * 2); };
  const walk = (ax: number, ay: number, bx: number, by: number, wdt: number) => {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), nx = -dy / l * wdt / 2, ny = dx / l * wdt / 2;
    paths.moveTo(X(ax + nx), Y(ay + ny)); paths.lineTo(X(bx + nx), Y(by + ny)); paths.lineTo(X(bx - nx), Y(by - ny)); paths.lineTo(X(ax - nx), Y(ay - ny)); paths.closePath();
  };
  for (const s of side) {
    rect(s.x - 1.15, s.y, s.x + 1.15, riverEdge + toward * 0.3);
    circle(s.x, s.y, 2.35);
    walk(king.x + Math.sign(s.x - king.x) * 2.2, king.y + toward * 1.2, s.x - Math.sign(s.x - king.x) * 1.6, s.y - toward * 0.9, 1.5);
  }
  {
    const half = 3.0, top = Math.min(Y(king.y - half), Y(king.y + half));
    const rr = new Path2D(); // rounded plaza under the king tower
    const x = X(king.x - half), w = half * 2 * px, q = px * 1.2;
    rr.moveTo(x + q, top); rr.lineTo(x + w - q, top); rr.quadraticCurveTo(x + w, top, x + w, top + q);
    rr.lineTo(x + w, top + w - q); rr.quadraticCurveTo(x + w, top + w, x + w - q, top + w);
    rr.lineTo(x + q, top + w); rr.quadraticCurveTo(x, top + w, x, top + w - q); rr.lineTo(x, top + q); rr.quadraticCurveTo(x, top, x + q, top); rr.closePath();
    paths.addPath(rr);
  }

  // decor off the paths (painted before the paths, so the paths cover any overlap)
  for (let i = 0; i < W * rows * 0.7; i++) st.decor(g, r, r() * cw, r() * ch);

  // soft shadow round the paths (two wide dark strokes), then the kerb ring
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(20,20,30,0.10)'; g.lineWidth = px * 0.55; g.stroke(paths);
  g.strokeStyle = 'rgba(20,20,30,0.14)'; g.lineWidth = px * 0.36; g.stroke(paths);
  g.strokeStyle = st.kerb === 'hazard' ? hazardPattern(g) : st.kerb; g.lineWidth = px * 0.22; g.stroke(paths);
  g.restore();
  // the path surface
  const pat = g.createPattern(patternCanvas((h, rr) => st.path(h, rr, T), seed + 2), 'repeat')!;
  g.save(); g.clip(paths, 'nonzero'); g.scale(scale, scale); g.fillStyle = pat; g.fillRect(0, 0, cw / scale, ch / scale); g.restore();
  // wear on the paths: darker, dustier middles where troops walk, lighter worn edges
  g.save(); g.clip(paths, 'nonzero');
  for (const s of side) {
    const ya = Y(s.y), yb = Y(riverEdge);
    const gr = g.createLinearGradient(X(s.x - 1.15), 0, X(s.x + 1.15), 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(60,40,20,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0.10)');
    g.fillStyle = gr; g.fillRect(X(s.x - 1.15), Math.min(ya, yb), 2.3 * px, Math.abs(yb - ya));
  }
  for (let i = 0; i < 40; i++) { // scuffs
    const x = r() * cw, y = r() * ch, rad = px * (0.3 + r() * 0.6);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(70,50,30,0.16)'); gr.addColorStop(1, 'rgba(70,50,30,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.restore();
  // a crisp inner lip on the kerb (light) so the path reads as set into the ground
  g.save(); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = px * 0.04; g.stroke(paths); g.restore();

  // 3) baked ambient occlusion: darker along the side edges, the far end and the river bank
  const edge = (x0: number, yA: number, x1: number, yB: number, a: number) => {
    const gr = g.createLinearGradient(x0, yA, x1, yB);
    gr.addColorStop(0, `rgba(16,18,30,${a})`); gr.addColorStop(1, 'rgba(16,18,30,0)');
    g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
  };
  edge(0, 0, px * 1.4, 0, 0.34);
  edge(cw, 0, cw - px * 1.4, 0, 0.34);
  const farTop = team === 1; // red half: canvas top is the far end of the arena
  if (farTop) { edge(0, 0, 0, px * 1.6, 0.36); edge(0, ch, 0, ch - px * 1.1, 0.3); }
  else { edge(0, ch, 0, ch - px * 1.6, 0.36); edge(0, 0, 0, px * 1.1, 0.3); }
}
