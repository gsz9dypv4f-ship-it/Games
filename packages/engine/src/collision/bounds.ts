// Keeping the player inside a room: an inset bounding box plus an optional
// top-down walk grid (furniture). Pure maths, no DOM.

export interface Box2 { minX: number; minZ: number; maxX: number; maxZ: number }

export interface WalkGridData {
  cellSize: number;
  origin: [number, number];
  width: number;
  height: number;
  /** base64 bitset, row-major, 1 = blocked */
  blocked: string;
}

/** Shrinks a box by `inset` on every side (never inverting it). */
export function insetBox(b: Box2, inset: number): Box2 {
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const hx = Math.max(0, (b.maxX - b.minX) / 2 - inset);
  const hz = Math.max(0, (b.maxZ - b.minZ) / 2 - inset);
  return { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
}

export function clampToBox(x: number, z: number, b: Box2): { x: number; z: number } {
  return {
    x: Math.min(b.maxX, Math.max(b.minX, x)),
    z: Math.min(b.maxZ, Math.max(b.minZ, z)),
  };
}

export function decodeBits(base64: string, length: number): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}

export class WalkGrid {
  readonly cellSize: number;
  readonly originX: number;
  readonly originZ: number;
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;

  constructor(data: WalkGridData | { cellSize: number; origin: [number, number]; width: number; height: number; cells: Uint8Array }) {
    this.cellSize = data.cellSize;
    this.originX = data.origin[0];
    this.originZ = data.origin[1];
    this.width = data.width;
    this.height = data.height;
    this.cells = 'cells' in data ? data.cells : decodeBits(data.blocked, data.width * data.height);
  }

  /** Outside the grid counts as blocked. */
  isBlocked(gx: number, gz: number): boolean {
    if (gx < 0 || gz < 0 || gx >= this.width || gz >= this.height) return true;
    return this.cells[gz * this.width + gx] === 1;
  }

  cellAt(x: number, z: number): [number, number] {
    return [Math.floor((x - this.originX) / this.cellSize), Math.floor((z - this.originZ) / this.cellSize)];
  }

  isBlockedAt(x: number, z: number): boolean {
    const [gx, gz] = this.cellAt(x, z);
    return this.isBlocked(gx, gz);
  }

  /**
   * Pushes a circle (the player's body) out of blocked cells. Returns the
   * corrected position; motion along walls is preserved so you slide.
   */
  resolveCircle(x: number, z: number, radius: number, iterations = 8): { x: number; z: number } {
    const cs = this.cellSize;
    const reach = Math.ceil(radius / cs) + 1;
    for (let it = 0; it < iterations; it++) {
      // Find the deepest overlap and resolve only that one, then repeat.
      // Resolving one contact at a time avoids drift at corners.
      let best = -1, bx = 0, bz = 0;
      const [cx, cz] = this.cellAt(x, z);
      for (let gz = cz - reach; gz <= cz + reach; gz++) {
        for (let gx = cx - reach; gx <= cx + reach; gx++) {
          if (!this.isBlocked(gx, gz)) continue;
          const minX = this.originX + gx * cs, minZ = this.originZ + gz * cs;
          const maxX = minX + cs, maxZ = minZ + cs;
          const px = Math.max(minX, Math.min(x, maxX));
          const pz = Math.max(minZ, Math.min(z, maxZ));
          const dx = x - px, dz = z - pz;
          const d = Math.hypot(dx, dz);
          if (d >= radius) continue;
          let nx: number, nz: number, depth: number;
          if (d > 1e-9) {
            depth = radius - d; nx = x + (dx / d) * depth; nz = z + (dz / d) * depth;
          } else {
            // Centre inside the cell: leave by the nearest side that opens onto a free cell.
            const sides = [
              { dist: x - minX, free: !this.isBlocked(gx - 1, gz), nx: minX - radius, nz: z },
              { dist: maxX - x, free: !this.isBlocked(gx + 1, gz), nx: maxX + radius, nz: z },
              { dist: z - minZ, free: !this.isBlocked(gx, gz - 1), nx: x, nz: minZ - radius },
              { dist: maxZ - z, free: !this.isBlocked(gx, gz + 1), nx: x, nz: maxZ + radius },
            ].sort((a, b) => (Number(b.free) - Number(a.free)) || (a.dist - b.dist));
            depth = radius + sides[0].dist + (sides[0].free ? 0 : cs); nx = sides[0].nx; nz = sides[0].nz;
          }
          if (depth > best) { best = depth; bx = nx; bz = nz; }
        }
      }
      if (best < 0) break;
      x = bx; z = bz;
    }
    return { x, z };
  }

  /** Nearest free cell centre to (x, z), searching outward. */
  nearestFree(x: number, z: number, radius = 0): { x: number; z: number } {
    const [cx, cz] = this.cellAt(x, z);
    const need = Math.ceil(radius / this.cellSize);
    const free = (gx: number, gz: number) => {
      for (let dz = -need; dz <= need; dz++) for (let dx = -need; dx <= need; dx++) if (this.isBlocked(gx + dx, gz + dz)) return false;
      return true;
    };
    for (let r = 0; r < Math.max(this.width, this.height); r++) {
      for (let gz = cz - r; gz <= cz + r; gz++) for (let gx = cx - r; gx <= cx + r; gx++) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r) continue;
        if (free(gx, gz)) return { x: this.originX + (gx + 0.5) * this.cellSize, z: this.originZ + (gz + 0.5) * this.cellSize };
      }
    }
    return { x, z };
  }
}

/**
 * Moves from (x, z) by (dx, dz), sub-stepping so fast motion can't tunnel
 * through thin furniture, then clamps to the box.
 */
export function moveWithCollision(
  x: number, z: number, dx: number, dz: number,
  box: Box2, grid: WalkGrid | null, radius: number,
): { x: number; z: number } {
  const dist = Math.hypot(dx, dz);
  const maxStep = grid ? grid.cellSize * 0.4 : Infinity;
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  let p = { x, z };
  for (let i = 0; i < steps; i++) {
    p = { x: p.x + dx / steps, z: p.z + dz / steps };
    if (grid) p = grid.resolveCircle(p.x, p.z, radius);
    p = clampToBox(p.x, p.z, box);
  }
  return p;
}
