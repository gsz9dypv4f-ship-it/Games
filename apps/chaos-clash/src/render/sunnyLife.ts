// Small authored details over the baked Sunny Park; field and prop placements stay fixed.
import * as THREE from 'three/webgpu';
import { attribute, color, mix, positionLocal, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';

type Pool = { x: number; y: number; z: number; r: number };
type Clock = ReturnType<typeof uniform<'float'>>;

function fountainGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], tex: number[] = [], idx: number[] = [];
  const segments = 10, sides = 5;
  // Offset from the stone post; three outward arches and one higher jet.
  for (let jet = 0; jet < 4; jet++) {
    const start = pos.length / 3;
    const azimuth = 0.30 + jet * Math.PI * 2 / 3 + (jet === 3 ? 0.8 : 0);
    const c = Math.cos(azimuth), s = Math.sin(azimuth);
    const radial = jet === 3 ? 0.30 : 0.60;
    const lift = jet === 3 ? 1.26 : 1;
    for (let j = 0; j <= segments; j++) {
      const t = j / segments, r = 0.24 + radial * t;
      const y = (0.33 * (1 - t) + 0.67 * Math.sin(Math.PI * t)) * lift;
      const width = 0.026 + 0.022 * Math.sin(Math.PI * t);
      for (let k = 0; k < sides; k++) {
        const a = k * Math.PI * 2 / sides, u = Math.cos(a) * width;
        pos.push(c * r - s * u, y + Math.sin(a) * width, s * r + c * u);
        tex.push(t, (jet + k / sides) / 4);
      }
    }
    for (let j = 0; j < segments; j++) for (let k = 0; k < sides; k++) {
      const a = start + j * sides + k, b = start + j * sides + (k + 1) % sides;
      idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  geo.setIndex(idx);
  return geo;
}

export function sunnyFountainJets(group: THREE.Group, pools: Pool[], clock: Clock): (() => void) | undefined {
  // The large promenade pools already have baked water arcs. Only the plain
  // small basins get this raised jet silhouette; all pools keep their ripples.
  const spots = pools.filter((p) => p.r < 2);
  if (!spots.length) return;
  const geometry = fountainGeometry();
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const along = uv().x;
  const phase = along.mul(16).sub(clock.mul(6.2)).add(uv().y.mul(12));
  const glints = smoothstep(0.3, 0.92, sin(phase)).mul(0.66).add(0.31);
  mat.colorNode = mix(color('#38b9cf'), color('#d8fbfa'), glints);
  mat.positionNode = positionLocal.add(vec3(0, sin(phase).mul(sin(along.mul(Math.PI))).mul(0.07), 0));
  const mesh = new THREE.InstancedMesh(geometry, mat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => mesh.setMatrixAt(i, m.makeScale(p.r, p.r * 0.84, p.r).setPosition(p.x, p.y + 0.025, p.z)));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.10;
  mesh.name = 'sunny-life-fountain-jets';
  group.add(mesh);
  return () => { mesh.dispose(); geometry.dispose(); mat.dispose(); };
}

export function sunnyFlags(group: THREE.Group, clock: Clock, moving: boolean): () => void {
  const pos: number[] = [], col: number[] = [], cloth: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  const push = (x: number, y: number, z: number, hex: string, amplitude = 0, phase = 0) => {
    c.set(hex); pos.push(x, y, z); col.push(c.r, c.g, c.b); cloth.push(amplitude, phase);
  };
  const cylinder = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: string) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 7);
    const pts = g.getAttribute('position'), ix = g.getIndex()!;
    const head = pos.length / 3;
    for (let j = 0; j < pts.count; j++) push(pts.getX(j) + x, pts.getY(j) + y, pts.getZ(j) + z, hex);
    for (let j = 0; j < ix.count; j++) idx.push(head + ix.getX(j));
    g.dispose();
  };
  // On the paths between the lamps, outside the field. Warm park colours,
  // rather than competing with red/blue actors or health bars.
  for (const side of [-1, 1]) {
    const x = side * 15.44, z = -21.0, top = 2.56, w = 0.90;
    cylinder(0.16, 0.22, 0.16, x, 0.04, z, '#d4b68c');
    cylinder(0.054, 0.065, 2.54, x, 1.28, z, '#26705d');
    cylinder(0.025, 0.104, 0.14, x, 2.65, z, '#ffdc7c');
    const n = 7, head = pos.length / 3;
    for (let j = 0; j <= n; j++) {
      const u = j / n, h = 0.78 * (1 - u * 0.80);
      const dx = x - side * u * w, dz = z + side * u * 0.11;
      const a = u ** 1.7, phase = u * 4.4 + side;
      push(dx, top - 0.12 * u, dz, j === n ? '#fff1a5' : '#ffcd55', a, phase);
      push(dx, top - 0.12 * u - h * 0.25, dz, side === -1 ? '#e99842' : '#b390de', a, phase);
      push(dx, top - 0.12 * u - h, dz, side === -1 ? '#dc724b' : '#8661b7', a, phase);
    }
    for (let j = 0; j < n; j++) for (let k = 0; k < 2; k++) {
      const a = head + j * 3 + k;
      idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('cloth', new THREE.Float32BufferAttribute(cloth, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 0.28;
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, vertexColors: true, toneMapped: false });
  if (moving) {
    const flex = attribute<'vec2'>('cloth', 'vec2');
    const pulse = sin(clock.mul(3.2).sub(flex.y)).mul(flex.x);
    mat.positionNode = positionLocal.add(vec3(0, pulse.mul(0.12), pulse.mul(0.21)));
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sunny-life-flags';
  group.add(mesh);
  return () => { geo.dispose(); mat.dispose(); };
}

/** Original contact point and rest transforms, no duplicate tree mesh or shadow. */
export function bendParkTree(out: THREE.Matrix4, rest: number[], time: number): THREE.Matrix4 {
  out.fromArray(rest);
  if (time === 0) return out;
  const phase = rest[12] * 0.29 + rest[14] * 0.31;
  const e = out.elements;
  e[4] += e[5] * Math.sin(time * 1.68 + phase) * 0.064;
  e[6] += e[5] * Math.sin(time * 1.32 + phase + 1) * 0.043;
  return out;
}

export function sunnyMotionTime(time: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : time;
}
