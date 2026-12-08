// Ambient presentation for the four themed bakes. One shared 384×64 atlas,
// one instanced batch per active arena, no simulation or light/shadow changes.
import * as THREE from 'three/webgpu';
import { instancedBufferAttribute, texture, uv, vec2, vec3 } from 'three/tsl';
import type { BakedArenaId } from './arenaBakedAssets';
import { ARENA_LIFE_ANCHORS } from './arenaLifeAnchors';
import { gfx } from './materials';

const CELL = 64;
const KINDS = { neon: 0, steam: 1, pool: 2, indicator: 3, mote: 4, flag: 5 } as const;
const CELLS = Object.keys(KINDS).length;
const CAP = 16;
const SAMPLE_HZ = 24;

export function sceneryMotionAllowed() {
  return typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function paintAtlas() {
  const c = document.createElement('canvas');
  c.width = CELL * CELLS; c.height = CELL;
  const g = c.getContext('2d')!;
  const glow = (x: number, y: number, r: number, strength = 1) => {
    const p = g.createRadialGradient(x, y, 0, x, y, r);
    p.addColorStop(0, `rgba(255,255,255,${strength})`);
    p.addColorStop(0.35, `rgba(255,255,255,${strength * 0.37})`);
    p.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = p; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const draw = (i: number, f: () => void) => { g.save(); g.translate(CELL * i, 0); f(); g.restore(); };
  const stroke = (line: number, a: number) => {
    g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = line; g.lineCap = 'round'; g.stroke();
  };
  draw(KINDS.neon, () => {
    g.save(); g.translate(32, 32); g.scale(2.35, 0.44); glow(0, 0, 12, 0.72); g.restore();
    g.beginPath(); g.moveTo(8, 32); g.lineTo(56, 32); stroke(15, 0.80);
    g.beginPath(); g.moveTo(12, 31); g.lineTo(46, 31); stroke(4.4, 1);
  });
  draw(KINDS.steam, () => {
    glow(34, 21, 17, 0.49); glow(26, 34, 13, 0.48); glow(33, 42, 10, 0.44);
    g.beginPath(); g.moveTo(26, 52); g.bezierCurveTo(36, 47, 16, 35, 31, 30); stroke(3.5, 0.65);
  });
  draw(KINDS.pool, () => {
    glow(32, 32, 27, 0.55);
    for (const [r, a, off] of [[23, 0.78, 0.1], [15, 0.80, 2.4], [8, 0.64, 1.6]]) {
      g.beginPath(); g.arc(32, 32, r, off, off + 4.7); stroke(2.15, a);
    }
  });
  draw(KINDS.indicator, () => {
    glow(32, 32, 28, 0.76);
    g.fillStyle = 'rgba(255,255,255,.84)'; g.beginPath(); g.roundRect(13, 22, 38, 20, 5); g.fill();
    g.fillStyle = 'white'; g.fillRect(19, 26, 23, 6);
  });
  draw(KINDS.mote, () => {
    glow(32, 32, 24, 0.7);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 14); g.lineTo(37, 27); g.lineTo(50, 32);
    g.lineTo(37, 37); g.lineTo(32, 50); g.lineTo(27, 37); g.lineTo(14, 32); g.lineTo(27, 27); g.closePath(); g.fill();
  });
  draw(KINDS.flag, () => {
    // Thin pole and layered cloth in one texture. Navy paint stays untinted via proportional shading.
    g.fillStyle = '#526579'; g.fillRect(8, 10, 5, 47);
    g.fillStyle = '#eff7ff'; g.fillRect(9, 11, 1, 45);
    g.beginPath(); g.moveTo(12, 13); g.bezierCurveTo(25, 6, 42, 20, 56, 10);
    g.lineTo(49, 27); g.lineTo(56, 39); g.bezierCurveTo(42, 47, 27, 32, 12, 40); g.closePath();
    g.fillStyle = '#e1e9ff'; g.fill(); g.strokeStyle = '#253553'; g.lineWidth = 2.6; g.stroke();
    g.beginPath(); g.moveTo(20, 18); g.bezierCurveTo(31, 12, 38, 26, 47, 20); stroke(3, 0.95);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  return t;
}

type Life = { update(seconds: number): void; dispose(): void };
export function mountArenaLife(group: THREE.Group, id: BakedArenaId, tier: 'low' | 'high'): Life | null {
  const anchors = ARENA_LIFE_ANCHORS[id];
  if (tier === 'low' || !sceneryMotionAllowed() || !anchors?.length) return null;
  const count = Math.min(CAP, anchors.length);
  const atlas = paintAtlas(), geometry = new THREE.PlaneGeometry(1, 1);
  const stage = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const rgb = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const la = vec2(instancedBufferAttribute(stage, 'vec2') as unknown as ReturnType<typeof vec2>);
  const tint = vec3(instancedBufferAttribute(rgb, 'vec3') as unknown as ReturnType<typeof vec3>);
  const cell = la.x.add(0.5).floor();
  const coords = vec2(uv().x.mul(60).add(2).add(cell.mul(CELL)).div(CELL * CELLS), uv().y.mul(60).add(2).div(CELL));
  const paint = texture(atlas, coords);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  // Flat quads need no separate transparent back/front pass.
  mat.forceSinglePass = true;
  mat.colorNode = paint.rgb.mul(tint);
  mat.opacityNode = paint.a.mul(la.y);
  const mesh = new THREE.InstancedMesh(geometry, mat, count);
  mesh.name = `arena-life-${id}`;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  group.add(mesh);
  const day = new THREE.Color();
  for (let i = 0; i < count; i++) {
    day.set(anchors[i].color);
    rgb.setXYZ(i, day.r, day.g, day.b);
  }

  const pos = new THREE.Vector3(), size = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let frame = -1;
  const update = (seconds: number) => {
    const visible = gfx.tier !== 'low';
    if (!visible) { mesh.visible = false; return; }
    mesh.visible = true;
    const sample = Math.floor(seconds * SAMPLE_HZ);
    if (frame === sample) return;
    frame = sample;
    const t = sample / SAMPLE_HZ;
    for (let i = 0; i < count; i++) {
      const a = anchors[i], phase = a.phase * Math.PI * 2;
      let alpha = 0.5, x = a.x, y = a.y, z = a.z, width = a.width, height = a.height;
      let yaw = a.yaw ?? 0, pitch = 0, roll = 0;
      switch (a.kind) {
        case 'neon': {
          pitch = -Math.PI / 2;
          // Smooth, offset hum: no rapid flashing, but enough travel at phone size.
          const on = 0.5 + 0.5 * Math.sin(t * 2.0 + phase);
          alpha = 0.14 + 0.82 * on;
          break;
        }
        case 'indicator': { const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + phase); alpha = 0.17 + 0.78 * pulse ** 5; break; }
        case 'pool': {
          pitch = -Math.PI / 2;
          const shimmer = Math.sin(t * 1.67 + phase);
          width *= 1 + shimmer * 0.075; height *= 1 + shimmer * 0.075;
          yaw += t * 0.065;
          alpha = 0.42 + shimmer * 0.18;
          break;
        }
        case 'steam': {
          const p = (t * 0.18 + a.phase) % 1;
          y += p * 1.5; x += p * 0.36; width *= 0.86 + 0.52 * p; height *= 0.8 + 0.6 * p;
          alpha = Math.sin(p * Math.PI) * 0.35;
          break;
        }
        case 'mote': {
          const p = (t * 0.13 + a.phase) % 1;
          x += Math.sin(t * 0.8 + phase) * 0.5; z += Math.cos(t * 0.7 + phase) * 0.25;
          y += p * 0.96; alpha = Math.sin(p * Math.PI) * 0.70;
          break;
        }
        case 'flag': {
          const wave = Math.sin(t * 2.6 + phase);
          yaw += wave * 0.21; roll = wave * 0.075; width *= 0.93 + 0.075 * wave;
          x += Math.cos(yaw) * width * 0.34; z -= Math.sin(yaw) * width * 0.34;
          // The cloth reads as painted fabric rather than as a gameplay flare.
          alpha = 0.91;
          break;
        }
      }
      rotation.setFromEuler(euler.set(pitch, yaw, roll));
      matrix.compose(pos.set(x, y, z), rotation, size.set(width, height, 1));
      mesh.setMatrixAt(i, matrix);
      stage.setXY(i, KINDS[a.kind], alpha);
    }
    mesh.instanceMatrix.needsUpdate = true;
    stage.needsUpdate = true;
  };
  update(0);
  return { update, dispose: () => { mesh.removeFromParent(); mesh.dispose(); geometry.dispose(); mat.dispose(); atlas.dispose(); } };
}
