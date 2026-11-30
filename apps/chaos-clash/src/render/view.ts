// Renderer + camera. Uses three's WebGPURenderer (WebGL2 backend fallback when
// WebGPU isn't available) via the shared engine, and frames the arena so it
// fits above the card tray in portrait (phones) and landscape (laptops).
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';
import { createRenderer, detectCapabilities, DynamicResolution } from '@games/engine';
import { fromWorld } from './world';

export type Quality = 'low' | 'high';
const UP = new THREE.Vector3(0, 1, 0);

export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
  renderer!: THREE.WebGPURenderer;
  backend = '';
  readonly dyn: DynamicResolution;
  private basePixelRatio = 1;
  private target = new THREE.Vector3();
  private baseCamPos = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** fraction of the screen height covered by the bottom card tray */
  bottomInset = 0.28;
  topInset = 0.08;
  width = 1;
  height = 1;

  constructor(readonly quality: Quality) {
    this.dyn = new DynamicResolution(detectCapabilities().isMobile ? 40 : 55, 0.55);
  }

  async init(parent: HTMLElement) {
    const caps = detectCapabilities();
    const created = await createRenderer({ backend: 'webgpu', antialias: this.quality === 'high' && !caps.isMobile });
    this.renderer = created.renderer as unknown as THREE.WebGPURenderer;
    this.backend = created.kind;
    this.renderer.domElement.className = 'cc-canvas';
    parent.appendChild(this.renderer.domElement);
    this.setQuality(this.quality);
  }

  setQuality(q: Quality) {
    const dpr = window.devicePixelRatio || 1;
    const mobile = detectCapabilities().isMobile;
    this.basePixelRatio = q === 'low' ? Math.min(dpr, mobile ? 1.5 : 1) : Math.min(dpr, mobile ? 2 : 1.75);
    this.dyn.scale = 1;
    this.applySize();
  }

  /** Fit the camera so the whole arena is visible between the top bar and the card tray. */
  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.applySize();
    const cam = this.camera;
    cam.aspect = this.width / this.height;
    const portrait = this.height > this.width;
    cam.fov = portrait ? 46 : 34;
    // tilt: steeper in portrait so the far side doesn't get tiny
    const tilt = THREE.MathUtils.degToRad(portrait ? 58 : 63);
    const dir = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
    // arena corners (+ a margin for towers / bars)
    const hw = ARENA.width / 2 + 0.8, hd = ARENA.height / 2 + 0.6;
    const corners = [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]].flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 4.5, z)]);
    const yMin = -1 + 2 * this.bottomInset, yMax = 1 - 2 * this.topInset;
    const place = (d: number) => {
      cam.position.copy(dir).multiplyScalar(d).add(this.target);
      cam.lookAt(this.target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
    };
    const band = () => {
      let minY = Infinity, maxY = -Infinity, maxX = 0;
      for (const c of corners) { const p = c.clone().project(cam); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); maxX = Math.max(maxX, Math.abs(p.x)); }
      return { minY, maxY, maxX };
    };
    this.target.set(0, 0, 0);
    let d = 60;
    // alternate: fit the distance, then slide along z so the arena sits in the free band
    for (let iter = 0; iter < 4; iter++) {
      let lo = 5, hi = 220;
      for (let i = 0; i < 36; i++) {
        const mid = (lo + hi) / 2;
        place(mid);
        const b = band();
        if (b.maxX <= 0.97 && b.maxY - b.minY <= yMax - yMin) hi = mid; else lo = mid;
      }
      d = hi;
      for (let i = 0; i < 12; i++) {
        place(d);
        const b = band();
        const err = (b.minY + b.maxY) / 2 - (yMin + yMax) / 2;
        if (Math.abs(err) < 0.002) break;
        // looking at a point nearer the viewer moves the arena up the screen, so go the other way
        this.target.z -= err * d * 0.35;
      }
    }
    place(d);
    this.baseCamPos.copy(cam.position);
    this.fitDist = d;
    this.fitDir.copy(dir);
    this.fitTarget.copy(this.target);
  }

  private fitDist = 60;
  private fitDir = new THREE.Vector3(0, 1, 1);
  private fitTarget = new THREE.Vector3();
  private menuPos = new THREE.Vector3();

  /** Menu backdrop: drift slowly around the arena (the match camera is fixed). */
  menuCamera(time: number) {
    const a = Math.sin(time * 0.08) * 0.32;
    this.menuPos.copy(this.fitDir).multiplyScalar(this.fitDist * 0.82).applyAxisAngle(UP, a);
    this.menuPos.y += 2;
    this.baseCamPos.copy(this.menuPos).add(this.fitTarget);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.fitTarget.x, 0, this.fitTarget.z - 2);
  }

  private applySize() {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(this.basePixelRatio * this.dyn.scale);
    this.renderer.setSize(this.width, this.height, false);
  }

  /** Screen point -> arena tile coords (or null if off the ground plane). */
  pick(clientX: number, clientY: number): { x: number; y: number } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, hit)) return null;
    return fromWorld(hit);
  }

  render(dt: number, shake: number) {
    if (this.dyn.sample(dt)) this.applySize();
    const cam = this.camera;
    if (shake > 0) {
      const a = shake * 0.35;
      cam.position.set(this.baseCamPos.x + (Math.random() - 0.5) * a, this.baseCamPos.y + (Math.random() - 0.5) * a, this.baseCamPos.z + (Math.random() - 0.5) * a);
    } else cam.position.copy(this.baseCamPos);
    this.renderer.render(this.scene, cam);
  }
}
