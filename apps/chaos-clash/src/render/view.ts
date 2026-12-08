import { prefersLessMotion } from '../accessibility';
// Renderer + camera. Uses three's WebGPURenderer (WebGL2 backend fallback when
// WebGPU isn't available) via the shared engine, and frames the arena so it
// fills the space between the top bar and the card tray.
// Sharpness: renders at the device's pixel ratio (up to 2 on high, 1.5 on low),
// always with 4x MSAA. Adaptive quality: if the frame rate drops below ~50
// it steps down (bloom off -> lower pixel ratio, never under 85% -> sun
// shadows off) and steps back up once it's been stable near 60 for a while.
// High tier adds bloom on glowing parts.
import * as THREE from 'three/webgpu';
import { ARENA, towerSpots } from '@games/chaos-core';
import { createRenderer } from '@games/engine';
import { float, length, mix, mrt, output, pass, screenUV, smoothstep, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { bloomState, GRADE, gfx, gradeAmount, gradeRGB, PHONE_TROOP_SCALE, troopDraw } from './materials';
export { GRADE };
import { fromWorld } from './coords';

/** Overnight update: three render tiers (plus Auto in the settings).
 *  low: no post-processing, no sun shadows, pixel ratio up to 1.25 (fast on Chromebooks);
 *  medium: one output pass (colour grade + vignette), 1024 sun shadows, pixel ratio up to 1.5;
 *  high: medium + selective bloom on glowing parts, 2048 shadows, pixel ratio up to 2. */
export type Quality = 'low' | 'medium' | 'high';

/** Update D colour grading (Medium/High: the output pass; Low pays nothing): the grade
 *  itself (materials.ts gradeRGB) and a soft dark vignette */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function grade(c: any) {
  const v = float(1).sub(smoothstep(0.45, 0.95, length(screenUV.sub(0.5)).mul(1.25)).mul(GRADE.vignette));
  return vec4(mix(c.rgb, gradeRGB(c.rgb).mul(v), gradeAmount), 1);
}
const UP = new THREE.Vector3(0, 1, 0);

export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
  renderer!: THREE.WebGPURenderer;
  backend = '';
  private basePixelRatio = 1;
  private pixelRatio = 1;
  private prMin = 1;
  private prMax = 1;
  /** adaptive-quality state (read by tests / the perf report) */
  readonly adaptive = { level: 0, bloom: true, shadows: true, steps: 0 };
  private fpsAcc = 0;
  private fpsFrames = 0;
  private goodFor = 0;
  /** world hook so adaptive quality can turn sun shadows off/on */
  setShadows: ((on: boolean) => void) | null = null;
  private target = new THREE.Vector3();
  private baseCamPos = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** fraction of the screen height covered by the bottom card tray */
  bottomInset = 0.28;
  topInset = 0.08;
  width = 1;
  height = 1;

  private pipeline: THREE.RenderPipeline | null = null;
  quality: Quality;

  constructor(quality: Quality) {
    this.quality = quality;
  }

  /** forceWebGL: use the WebGL2 backend even where WebGPU is available */
  async init(parent: HTMLElement, forceWebGL = false) {
    const created = await createRenderer({ backend: 'webgpu', antialias: true, forceWebGL });
    this.renderer = created.renderer as unknown as THREE.WebGPURenderer;
    this.backend = created.kind;
    this.renderer.domElement.className = 'cc-canvas';
    parent.appendChild(this.renderer.domElement);
    this.setQuality(this.quality);
  }

  /** Swap to the other backend in place (same scene, same canvas position). */
  async switchBackend(forceWebGL: boolean) {
    const old = this.renderer;
    const parent = old.domElement.parentElement;
    this.pipeline?.dispose();
    this.pipeline = null;
    const created = await createRenderer({ backend: 'webgpu', antialias: true, forceWebGL });
    this.renderer = created.renderer as unknown as THREE.WebGPURenderer;
    this.backend = created.kind;
    this.renderer.domElement.className = old.domElement.className;
    parent?.replaceChild(this.renderer.domElement, old.domElement);
    this.renderer.shadowMap.enabled = old.shadowMap.enabled;
    this.renderer.shadowMap.type = old.shadowMap.type;
    try { old.dispose(); } catch { /* the old device may already be gone */ }
    this.setQuality(this.quality);
    this.resize(this.width, this.height);
  }

  /** Compile every shader the scene can use (main pass and shadow pass), so nothing stutters
   *  the first time it appears. Empty instanced meshes are made drawable with ONE zero-size
   *  instance (invisible even if a frame is drawn meanwhile), then restored. */
  /** compile one object's shaders without stalling (main + shadow / post passes: it is drawn,
   *  out of sight, in the next two real frames before it's removed) */
  async warmObject(obj: THREE.Object3D) {
    try { await this.renderer.compileAsync(obj, this.camera, this.scene); } catch { /* compiled on first draw */ }
    await new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));
  }

  /** set while a battle is on screen (see render) */
  warmOnResize = false;
  private drawnSize = '';
  private sizeTmp = new THREE.Vector2();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  /** make the empty instanced meshes drawable with ONE zero-size (invisible) instance; returns the undo */
  /** An instanced batch with no copies still costs a draw call (and a shadow-pass one) in three:
   *  hide those for the frame, and show them again once they have copies. Batches hidden on
   *  purpose are never touched (only ones this hid come back). */
  private hideEmptyBatches() {
    this.scene.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh) return;
      if (im.count === 0 && im.visible) { im.visible = false; im.userData.emptyHidden = true; }
      else if (im.count > 0 && im.userData.emptyHidden) { im.visible = true; delete im.userData.emptyHidden; }
    });
  }

  private showHidden(): () => void {
    const restore: Array<() => void> = [];
    this.scene.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh || im.count > 0) return;
      const vis = im.visible, fc = im.frustumCulled;
      im.setMatrixAt(0, this.zero);
      im.instanceMatrix.needsUpdate = true;
      im.count = 1; im.visible = true; im.frustumCulled = false;
      restore.push(() => { if (im.count === 1) { im.count = 0; im.visible = vis; } im.frustumCulled = fc; });
    });
    return () => { for (const r of restore) r(); };
  }

  async warmUp() {
    const oldSize = this.renderer.getDrawingBufferSize(this.sizeTmp);
    const key = `${oldSize.x}x${oldSize.y}`;
    const restore: Array<() => void> = [this.showHidden()];
    const plain: Array<THREE.Mesh & { count: number }> = [];
    this.scene.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh) return;
      // the scanned units are plain meshes drawn N times from their own pose buffer, hidden while
      // none are on the field: draw them far below the arena so their shaders get built now
      // (they used to compile the moment each unit first appeared)
      const m = o as THREE.Mesh & { count?: number };
      if (!m.isMesh || typeof m.count !== 'number' || m.count > 0) return;
      const vis = m.visible, fc = m.frustumCulled, y = m.position.y;
      m.count = 1; m.visible = true; m.frustumCulled = false; m.position.y = y - 1000; m.updateMatrixWorld();
      plain.push(m as THREE.Mesh & { count: number });
      restore.push(() => { if (m.count === 1 || m.count === 2) { m.count = 0; m.visible = vis; } m.frustumCulled = fc; m.position.y = y; m.updateMatrixWorld(); });
    });
    // three.js builds one pipeline for these meshes with a single copy on the field and another
    // (per mesh) once there are more: build both. compileAsync covers drawing straight to the
    // screen; battles go through the post-processing and shadow passes, so one real, out-of-sight
    // frame down that path builds those versions too.
    const frame = () => { try { if (this.pipeline) this.pipeline.render(); else this.renderer.render(this.scene, this.camera); } catch { /* next frame draws anyway */ } };
    try {
      for (const copies of plain.length ? [1, 2] : [1]) {
        for (const m of plain) m.count = copies;
        try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* older backends: compiled on first draw */ }
        frame();
      }
      const size = this.renderer.getDrawingBufferSize(this.sizeTmp);
      if (key === `${size.x}x${size.y}`) this.drawnSize = key; // don't prime the identical size again on the first visible frame
    } finally {
      for (const r of restore) r();
    }
  }

  setQuality(q: Quality) {
    this.quality = q;
    gfx.tier = q;
    const dpr = window.devicePixelRatio || 1;
    // start: up to 2x on high, 1.5x on low (phones); low may climb to 2x when the
    // device keeps a steady 60 fps; never below 85% of the start value
    this.basePixelRatio = Math.min(dpr, q === 'low' ? 1.25 : q === 'medium' ? 1.5 : 2);
    this.prMax = Math.min(dpr, q === 'low' ? 1.5 : 2);
    this.prMin = Math.max(Math.min(dpr, 1), this.basePixelRatio * 0.85);
    this.pixelRatio = this.basePixelRatio;
    Object.assign(this.adaptive, { level: 0, bloom: q === 'high', shadows: q !== 'low', steps: 0 });
    this.goodFor = 0;
    this.setupBloom(q === 'high');
    this.setShadows?.(q !== 'low');
    this.applySize();
  }

  /** Selective bloom: only materials tagged with `bloomIntensity` (glowing parts) bloom. */
  private setupBloom(on: boolean) {
    this.pipeline?.dispose();
    this.pipeline = null;
    bloomState.active = false;
    if (!this.renderer) return;
    if (!on) {
      // Medium (and High with bloom dropped): no bloom, but still one cheap output pass for
      // the colour grade and vignette; Low draws straight to the screen
      if (this.quality === 'low') return;
      try {
        const scenePass = pass(this.scene, this.camera, { samples: 4 });
        const pipe = new THREE.RenderPipeline(this.renderer);
        pipe.outputNode = grade(scenePass.getTextureNode('output'));
        this.pipeline = pipe;
      } catch (err) { console.warn('grade pass unavailable', err); this.pipeline = null; }
      return;
    }
    try {
      const scenePass = pass(this.scene, this.camera, { samples: 4 });
      scenePass.setMRT(mrt({ output, bloomIntensity: float(0) }));
      const col = scenePass.getTextureNode('output');
      const mask = scenePass.getTextureNode('bloomIntensity');
      const glow = bloom(col.mul(mask.r), 0.85, 0.35, 0.0);
      const pipe = new THREE.RenderPipeline(this.renderer);
      pipe.outputNode = grade(col.add(glow));
      this.pipeline = pipe;
      bloomState.active = true;
    } catch (err) {
      console.warn('bloom unavailable', err);
      this.pipeline = null;
    }
  }

  get bloomOn() { return !!this.pipeline; }

  /** Fit the camera so the whole arena is visible between the top bar and the card tray. */
  resize(width: number, height: number, sunnyCameraLab = false) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.applySize();
    const cam = this.camera;
    cam.aspect = this.width / this.height;
    const portrait = this.height > this.width;
    // troops drawn bigger on a portrait phone (visual only)
    troopDraw.screen = portrait && this.width < 700 ? PHONE_TROOP_SCALE : 1;
    // narrow lens, almost top-down with a slight tilt from behind your
    // towers: the far side stays as big as the near side
    // Lab uses an unwarped perspective camera and the same View.pick inverse.
    cam.fov = sunnyCameraLab ? 18 : (portrait ? 22 : 20);
    const tilt = THREE.MathUtils.degToRad(sunnyCameraLab ? 60 : 50);
    const dir = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
    // fit the playing field edge to edge (just the field, not the meadow),
    // plus the top of the enemy main tower at the far end
    // a sliver of the outermost columns may run off the sides so the arena is bigger
    const hw = ARENA.width / 2 + (sunnyCameraLab ? 0.12 : -0.55), hd = ARENA.height / 2 + 0.1;
    const corners = [
      new THREE.Vector3(-hw, 0, hd), new THREE.Vector3(hw, 0, hd),
      new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, 0, -hd),
      // the top of the enemy main tower plus its health bar
      new THREE.Vector3(0, 8.6, -(ARENA.height / 2 - (towerSpots(0).find((t) => t.type === 'main')?.y ?? 4.75)) - 1.1),
    ];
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
      let lo = 5, hi = sunnyCameraLab ? 480 : 220;
      for (let i = 0; i < 36; i++) {
        const mid = (lo + hi) / 2;
        place(mid);
        const b = band();
        if (b.maxX <= 1.0 && b.maxY - b.minY <= yMax - yMin) hi = mid; else lo = mid;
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
    this.fitDist = d;
    this.fitFog();
    this.fitDir.copy(dir);
    this.fitTarget.copy(this.target);
    if (this.flipped) {
      // online as the second player: look from the other end (turned 180° around the arena centre)
      cam.position.set(-cam.position.x, cam.position.y, -cam.position.z);
      cam.lookAt(-this.target.x, this.target.y, -this.target.z);
      cam.updateMatrixWorld();
    }
    this.baseCamPos.copy(cam.position);
  }

  /** The haze only covers the far-away scenery: it starts past the arena's far edge whatever
   *  the camera distance (a bigger field puts the camera further back). Call after building a world. */
  fitFog() {
    const d = this.fitDist || 60;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog && 'near' in fog) { fog.near = d + ARENA.height * 0.75; fog.far = fog.near + 110; }
    this.camera.far = Math.max(260, d + ARENA.height * 2 + 120);
    this.camera.updateProjectionMatrix();
  }

  private flipped = false;
  /** view the battle from team 1's end (online second player) */
  setFlipped(on: boolean) {
    if (on === this.flipped) return;
    this.flipped = on;
    this.resize(this.width, this.height);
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
    if (this.slotMode) { this.slotW = 0; return; } // re-applied when the battle view comes back
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
  }

  private slotMode = false;
  private slotW = 0;
  private slotH = 0;

  /** Draw another scene (the menu diorama) into a rectangle of the screen: the
   *  canvas itself is moved over that rectangle (`rect` relative to the canvas'
   *  parent), with a transparent background. `clipTop/clipBottom` hide the parts
   *  scrolled out of view. */
  renderInto(scene: THREE.Scene, camera: THREE.PerspectiveCamera, rect: { x: number; y: number; w: number; h: number }, clipTop = 0, clipBottom = 0) {
    const c = this.renderer.domElement;
    const w = Math.max(2, Math.round(rect.w)), h = Math.max(2, Math.round(rect.h));
    if (!this.slotMode) { this.slotMode = true; c.classList.add('slot'); this.slotW = 0; }
    c.style.left = `${rect.x}px`; c.style.top = `${rect.y}px`; c.style.width = `${w}px`; c.style.height = `${h}px`;
    c.style.clipPath = clipTop > 0 || clipBottom > 0 ? `inset(${Math.max(0, clipTop)}px 0 ${Math.max(0, clipBottom)}px 0)` : '';
    if (w !== this.slotW || h !== this.slotH) {
      this.slotW = w; this.slotH = h;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
    }
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    this.renderer.render(scene, camera);
    this.stats.drawCalls = info.render.drawCalls;
    this.stats.triangles = info.render.triangles;
  }

  /** back to the full-screen battle canvas */
  leaveSlot() {
    if (!this.slotMode) return;
    this.slotMode = false;
    const c = this.renderer.domElement;
    c.classList.remove('slot');
    c.style.left = c.style.top = c.style.width = c.style.height = c.style.clipPath = '';
    this.applySize();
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
    this.adapt(dt);
    const cam = this.camera;
    if (shake > 0 && !prefersLessMotion()) {
      const a = shake * 0.35;
      cam.position.set(this.baseCamPos.x + (Math.random() - 0.5) * a, this.baseCamPos.y + (Math.random() - 0.5) * a, this.baseCamPos.z + (Math.random() - 0.5) * a);
    } else cam.position.copy(this.baseCamPos);
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    // a new drawing size (the battle screen's resize right after it opens, or adaptive quality)
    // means new pipelines for everything: build the hidden units' ones in this same frame too,
    // instead of one hitch per unit kind later when each first appears
    const size = this.renderer.getDrawingBufferSize(this.sizeTmp);
    const key = `${size.x}x${size.y}`;
    const prime = this.warmOnResize && key !== this.drawnSize;
    this.drawnSize = key;
    this.hideEmptyBatches();
    const restore = prime ? this.showHidden() : null;
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, cam);
    restore?.();
    // a priming frame also draws every hidden unit kind once: it's not what a battle costs, so
    // the stats (?perf overlay, speed tests) keep the last normal frame's numbers
    if (prime) return;
    this.stats.drawCalls = info.render.drawCalls;
    this.stats.triangles = info.render.triangles;
  }

  /** TEST HOOK: move the battle camera closer to an arena point (close-up screenshots); null = normal */
  closeup(at: THREE.Vector3 | null, dist = 14) {
    if (!at) { this.resize(this.width, this.height); return; }
    this.baseCamPos.copy(this.fitDir).normalize().multiplyScalar(dist).add(at);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(at);
    this.camera.updateMatrixWorld();
  }

  /** Adaptive quality: measured over 2 s windows. */
  /** off under browser automation (the software GPU there is always slow); tests can turn it on */
  adaptiveOn = !navigator.webdriver;

  private adapt(dt: number) {
    if (!this.adaptiveOn || dt <= 0 || dt > 0.5) return; // tab switches / hitches
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc < 2) return;
    const fps = this.fpsFrames / this.fpsAcc;
    this.fpsAcc = 0; this.fpsFrames = 0;
    const a = this.adaptive;
    if (fps < 50) {
      this.goodFor = 0;
      if (a.bloom && this.pipeline) { this.setupBloom(false); a.bloom = false; }
      else if (this.pixelRatio > this.prMin + 0.01) { this.pixelRatio = Math.max(this.prMin, this.pixelRatio - 0.25); this.applySize(); }
      else if (a.shadows) { a.shadows = false; this.setShadows?.(false); }
      else { this.slowAtBottom++; if (this.slowAtBottom >= 2 && this.onTierDown) { this.slowAtBottom = 0; this.onTierDown(); } return; }
      a.level++; a.steps++;
    } else if (fps >= 57) {
      this.slowAtBottom = 0;
      this.goodFor += 2;
      if (this.goodFor < 6) return;
      this.goodFor = 0;
      if (!a.shadows && this.quality !== 'low') { a.shadows = true; this.setShadows?.(true); }
      else if (this.pixelRatio < this.basePixelRatio - 0.01) { this.pixelRatio = Math.min(this.basePixelRatio, this.pixelRatio + 0.25); this.applySize(); }
      else if (this.quality === 'high' && !a.bloom) { this.setupBloom(true); a.bloom = !!this.pipeline; }
      else if (this.pixelRatio < this.prMax - 0.01) { this.pixelRatio = Math.min(this.prMax, this.pixelRatio + 0.25); this.applySize(); }
      else return;
      a.level = Math.max(0, a.level - 1); a.steps++;
    } else this.goodFor = 0;
  }

  /** Auto quality: called when this tier is already at its lightest and still under ~50 fps */
  onTierDown: (() => void) | null = null;
  private slowAtBottom = 0;

  /** last frame's draw calls / triangles (all passes: shadows, scene, bloom) */
  readonly stats = { drawCalls: 0, triangles: 0 };
}
