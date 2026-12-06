import * as THREE from 'three/webgpu';
import { attribute, vec4 } from 'three/tsl';
import { MOD_BY_ID, type Entity, type Simulation } from '@games/chaos-core';
import { toWorldInto } from './coords';
import { RING_SCALE } from './unitSize';

const MAX_AURAS = 96;
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

type Paint = readonly [THREE.Color, number];
type Point = readonly [number, number, number];
type Sample = readonly [Point, Paint];
const swatch = (color: number, alpha: number): Paint => [new THREE.Color(color), alpha];

/** Derived from current simulation state, not the card's own rarity or rendered model. */
export function hasUnstoppableAura(e: Entity): boolean {
  if (!e.alive || !(e.hp > 0) || (e.kind !== 'unit' && e.kind !== 'building')) return false;
  if ((e.hidden ?? 0) > 0 || e.tunnelling) return false;
  for (const id of e.mods) if (MOD_BY_ID[id]?.rarity === 'unstoppable') return true;
  return false;
}

function auraGeometry(): THREE.BufferGeometry {
  const positions: number[] = [], rgba: number[] = [];
  const vertex = ([p, [c, a]]: Sample) => { positions.push(...p); rgba.push(c.r, c.g, c.b, a); };
  const quad = (a: Sample, b: Sample, c: Sample, d: Sample) => {
    vertex(a); vertex(b); vertex(c);
    vertex(a); vertex(c); vertex(d);
  };
  const polar = (p: number, r: number, h: number): Point => [r * Math.cos(p), h, r * Math.sin(p)];
  const band = (
    start: number, sweep: number, steps: number, y: number, radii: readonly number[],
    colors: readonly Paint[], taper: (x: number) => number = () => 1,
  ) => {
    const mid = (radii[0] + radii[radii.length - 1]) / 2;
    const sample = (u: number, i: number): Sample => {
      const t = taper(u);
      return [polar(start + sweep * u, mid + (radii[i] - mid) * t, y), colors[i]];
    };
    for (let i = 0; i < steps; i++) {
      const a = i / steps, b = (i + 1) / steps;
      for (let j = 0; j + 1 < radii.length; j++) {
        quad(sample(a, j), sample(b, j), sample(b, j + 1), sample(a, j + 1));
      }
    }
  };
  const clearGold = swatch(0xffa322, 0);
  const goldHaze = swatch(0xffbc34, 0.48);
  const darkLip = swatch(0x9f421c, 0.76);
  const caramel = swatch(0xfc9f22, 0.94);
  const enamel = swatch(0xffda53, 0.99);
  const glint = swatch(0xfff5bf, 0.99);
  const rose = swatch(0xdf387e, 0.77);
  const roseLight = swatch(0xff8dd9, 0.87);
  const white = swatch(0xfffbef, 0.98);
  const warmEdge = swatch(0xffad32, 0.53);

  // The true team ring is inside radius 1.0. Leave its center entirely untouched.
  // A feathered, hollow amber glow and a narrow deep-orange enamel keyline
  // hold up on bright grass just as well as on a dark arena.
  band(0, TAU, 36, 0, [1.06, 1.19, 1.46, 1.60], [clearGold, goldHaze, goldHaze, clearGold]);
  band(0, TAU, 36, 0.01, [1.18, 1.21, 1.24, 1.32, 1.35, 1.39], [clearGold, darkLip, caramel, enamel, caramel, clearGold]);
  const taper = (x: number) => Math.max(0.13, Math.sin(x * Math.PI) ** 0.62);
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + 0.16;
    // Short clean highlights on the gold enamel; separate outward hot-pink
    // dashes signal top-tier, with real gaps instead of a second full ring.
    band(a, 1.22, 7, 0.025, [1.252, 1.29, 1.327], [enamel, glint, enamel], taper);
    band(a + 0.28, 0.72, 6, 0.027, [1.45, 1.49, 1.535], [rose, roseLight, rose], taper);
    band(a + 1.25, 0.22, 3, 0.032, [1.41, 1.47, 1.51], [warmEdge, white, warmEdge], taper);

    // Narrow folded pennant: a warm body with a cream bevel and a tiny
    // rose trailing tip. Low enough not to block the character's face.
    const b = a + 0.71;
    const a0: Sample = [polar(b - 0.22, 1.26, 0.02), [warmEdge[0], 0]];
    const a1: Sample = [polar(b + 0.19, 1.36, 0.065), caramel];
    const a2: Sample = [polar(b + 0.28, 1.5, 0.48), enamel];
    const a3: Sample = [polar(b + 0.16, 1.53, 0.68), warmEdge];
    const p0: Sample = [polar(b - 0.09, 1.29, 0.03), caramel];
    const p1: Sample = [polar(b + 0.10, 1.45, 0.36), glint];
    const p2: Sample = [polar(b + 0.18, 1.49, 0.62), white];
    vertex(a0); vertex(p0); vertex(p1);
    vertex(a0); vertex(p1); vertex(a3);
    vertex(p0); vertex(a1); vertex(a2);
    vertex(p0); vertex(a2); vertex(p1);
    vertex(p1); vertex(a2); vertex(a3);
    vertex(p1); vertex(a3); vertex(p2);

    // Detached angular fleck, spaced far enough to read as a spark rather
    // than broaden the ground halo. All accents share the same draw.
    const s = b - 0.28;
    vertex([polar(s, 1.57, 1.08), white]);
    vertex([polar(s - 0.08, 1.60, 0.68), glint]);
    vertex([polar(s, 1.56, 0.61), rose]);
    vertex([polar(s, 1.57, 1.08), white]);
    vertex([polar(s, 1.56, 0.61), rose]);
    vertex([polar(s + 0.10, 1.52, 0.71), roseLight]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('auraPaint', new THREE.Float32BufferAttribute(rgba, 4));
  return g;
}

/** One hollow, depth-tested instanced effect, created only for actual upgrades. */
export class UnstoppableAura {
  private readonly prefs = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private readonly matrix = new THREE.Matrix4();
  private readonly origin = new THREE.Vector3();
  private readonly yaw = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene) {}

  private create(): THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial> {
    const p = vec4(attribute('auraPaint', 'vec4'));
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false, side: THREE.DoubleSide,
    });
    // All facets should draw once, not twice for double-sided sorted transparency.
    mat.forceSinglePass = true;
    mat.colorNode = p.rgb;
    mat.opacityNode = p.a;
    const mesh = new THREE.InstancedMesh(auraGeometry(), mat, MAX_AURAS);
    mesh.name = 'UNSTOPPABLE crown aura';
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    this.mesh = mesh;
    return mesh;
  }

  update(sim: Simulation, alpha: number, elapsed: number): void {
    if (this.disposed) return;
    const t = this.prefs?.matches || !Number.isFinite(elapsed) ? 0 : elapsed;
    const lerp = Number.isFinite(alpha) ? THREE.MathUtils.clamp(alpha, 0, 1) : 1;
    let count = 0;
    for (const e of sim.entities) {
      if (!hasUnstoppableAura(e) || !Number.isFinite(e.radius) || e.radius <= 0) continue;
      const x = Number.isFinite(e.px) ? e.px + (e.x - e.px) * lerp : e.x;
      const y = Number.isFinite(e.py) ? e.py + (e.y - e.py) * lerp : e.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const mesh = this.mesh ?? this.create();
      const small = e.variant === 'miniBot' || e.card === 'alienSwarm' || e.card === 'laserDrone' || e.card === 'ratPack';
      const ringRadius = e.radius * (small ? 1.5 : 1.15) * RING_SCALE;
      const radius = Math.max(0.34, ringRadius * 1.16);
      const phase = ((e.id * 2654435761) >>> 0) / 4294967296 * TAU;
      // A few percent of breathing honors the non-reduced setting without flashes.
      // Keep the ground ring disjoint from team colour even at the narrowest size.
      const pulse = 1 + (t ? Math.sin(t * 2.4 + phase) * 0.035 : 0);
      toWorldInto(this.origin, x, y, 0.075);
      this.yaw.setFromAxisAngle(UP, phase + t * 0.28);
      this.size.set(radius * pulse, Math.min(1.4, radius) * pulse, radius * pulse);
      mesh.setMatrixAt(count++, this.matrix.compose(this.origin, this.yaw, this.size));
      if (count === MAX_AURAS) break;
    }
    if (this.mesh) {
      this.mesh.count = count;
      this.mesh.visible = count > 0;
      if (count) {
        // Upload only active transforms after the initial buffer allocation.
        this.mesh.instanceMatrix.clearUpdateRanges();
        this.mesh.instanceMatrix.addUpdateRange(0, count * 16);
        this.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.mesh) return;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh = null;
  }
}
