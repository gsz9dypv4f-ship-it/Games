import * as THREE from 'three';
import type { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';
import {
  createRenderer, createSplatRenderer, detectCapabilities, DynamicResolution, FirstPersonController, FpsCounter,
  GyroLook, Hud, isDebug, KeyboardMouseInput, loadSplat, LoadingScreen, lockPage, Loop, PauseScreen, PostFX,
  resolveTier, SettingsMenu, SettingsStore, showError, Toast, TouchInput, UIRoot, UnsupportedError, WalkGrid,
  type TierSettings,
  createCoverMeshes, DirectionalFogEffect,
} from '@games/engine';
import { ACTIVE_SCAN, APP_TITLE } from './config';
import { fetchScanConfig, scanBaseUrl, type ScanConfig } from './scan';

const DEG = Math.PI / 180;

/** Hooks for tests and the debug panel. */
export interface RoomApp {
  scan: ScanConfig;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controller: FirstPersonController;
  post: PostFX;
  dyn: DynamicResolution;
  holder: THREE.Group;
  spark: SparkRenderer;
  /** stand-in ceiling / floor / walls for unscanned areas (null if the scan has none) */
  cover: THREE.Group | null;
  fog: DirectionalFogEffect | null;
  mesh: SplatMesh | null;
  tier: TierSettings;
  applyTransform(): void;
  applyCameraConfig(): void;
  grid: WalkGrid | null;
  frames: number;
  /** test/debug hooks: pause the loop and draw frames on demand */
  pauseLoop(): void;
  resumeLoop(): void;
  renderFrame(dt?: number): void;
  resize(): void;
  entered: boolean;
  ready: boolean;
  usingMobileAsset: boolean;
}

declare global {
  interface Window { __room?: Partial<RoomApp> & { error?: string } }
}

async function main() {
  lockPage();
  const stage = document.createElement('div');
  stage.className = 'eng-stage';
  document.body.append(stage);
  const ui = new UIRoot();
  const loading = new LoadingScreen(ui.root, APP_TITLE, 'Loading the room…');
  window.__room = { ready: false, frames: 0 };

  const caps = detectCapabilities();
  if (!caps.webgl2) throw new UnsupportedError('This browser or device does not support WebGL 2, which is needed to draw the 3D scan.');

  const params = new URLSearchParams(location.search);
  const scanName = params.get('scan') || ACTIVE_SCAN;
  const settings = new SettingsStore('room-scan.settings.v1');
  let tier = resolveTier(settings.get().quality, caps);

  const scan = await fetchScanConfig(scanName);

  // ---- renderer / scene ----
  const { renderer } = await createRenderer({ backend: 'webgl2' });
  stage.append(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.setClearColor(0x0d0f12, 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0f12);
  // near = 0.15 m: splats closer than this would fill the screen as soft blobs
  const camera = new THREE.PerspectiveCamera(scan.camera.fov ?? 70, 1, 0.15, 200);
  const spark = createSplatRenderer(renderer, scene);
  const post = new PostFX(renderer, scene, camera, { bloom: tier.bloom });
  post.enabled = settings.get().effects;
  const dyn = new DynamicResolution(tier.targetFps, tier.minScale);

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    showError(ui.root, 'The graphics stopped', 'Your device ran out of graphics memory or reset the GPU. Reloading usually fixes it.', 'webglcontextlost', () => location.reload());
  });

  // holder = world-space fine-tune (debug "adjust"), mesh inside = generated transform
  const holder = new THREE.Group();
  scene.add(holder);

  // Cover-ups for what the scan didn't capture (ceiling, floor fill, gap walls, haze).
  const cover = scan.cover ? createCoverMeshes(scan.cover, scan.room) : null;
  if (cover) holder.add(cover);
  let fog: DirectionalFogEffect | null = null;
  if (scan.cover?.fog) {
    const f = scan.cover.fog;
    fog = new DirectionalFogEffect({ color: f.color, center: [f.center[0], 1.3, f.center[1]], amount: f.amount });
    if (f.enabled) post.setFog(fog);
  }

  // ---- sizing / dynamic resolution ----
  const resize = () => {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setPixelRatio(tier.maxPixelRatio * dyn.scale);
    renderer.setSize(w, h, false);
    post.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  window.visualViewport?.addEventListener('resize', resize);
  resize();

  // ---- controls ----
  const box = { minX: scan.room.min[0], maxX: scan.room.max[0], minZ: scan.room.min[2], maxZ: scan.room.max[2] };
  const grid = scan.collision?.mode === 'grid' && scan.collision.blocked ? new WalkGrid(scan.collision) : null;
  const controller = new FirstPersonController(camera, {
    eyeHeight: scan.camera.eyeHeight, bounds: box, inset: scan.camera.inset, radius: scan.camera.radius, grid,
  });
  const keyboard = new KeyboardMouseInput(renderer.domElement);
  const touch = new TouchInput(renderer.domElement, ui.root);
  const gyro = new GyroLook();
  controller.addSource(keyboard);
  controller.addSource(touch);
  controller.addSource(gyro);
  touch.setVisible(false);
  controller.enabled = false;

  const applySettings = () => {
    const s = settings.get();
    keyboard.sensitivity = s.lookSensitivity;
    touch.sensitivity = s.lookSensitivity;
    controller.invertY = s.invertY;
    post.enabled = s.effects;
  };
  applySettings();

  const app: RoomApp = {
    scan, scene, camera, renderer, controller, post, dyn, holder, spark, cover, fog, mesh: null, tier, grid,
    frames: 0, entered: false, ready: false, usingMobileAsset: tier.mobileAsset,
    pauseLoop: () => loop.stop(),
    resumeLoop: () => loop.start(),
    renderFrame: (dt = 1 / 60) => tick(dt),
    resize: () => resize(),
    applyTransform() {
      const t = scan.transform;
      if (app.mesh) {
        app.mesh.position.fromArray(t.position);
        app.mesh.rotation.set(t.rotationDeg[0] * DEG, t.rotationDeg[1] * DEG, t.rotationDeg[2] * DEG, 'XYZ');
        app.mesh.scale.setScalar(t.scale);
      }
      const a = t.adjustDeg ?? [0, 0, 0];
      holder.rotation.set(a[0] * DEG, a[1] * DEG, a[2] * DEG, 'YXZ');
    },
    applyCameraConfig() {
      camera.fov = scan.camera.fov;
      camera.updateProjectionMatrix();
      controller.configure({
        eyeHeight: scan.camera.eyeHeight, inset: scan.camera.inset, radius: scan.camera.radius,
        bounds: { minX: scan.room.min[0], maxX: scan.room.max[0], minZ: scan.room.min[2], maxZ: scan.room.max[2] },
      });
    },
  };
  window.__room = app;

  // ---- splat loading ----
  let loadToken = 0;
  async function loadScan(mobile: boolean) {
    const token = ++loadToken;
    const file = mobile ? scan.files.mobile : scan.files.desktop;
    loading.show();
    loading.setStatus(mobile ? 'Loading the room (lighter version for this device)…' : 'Loading the room…');
    const lodParam = params.get('lod');
    const lod = lodParam === null ? mobile : lodParam !== '0';
    const mesh = await loadSplat(scanBaseUrl(scan.name) + file.url, (p) => loading.setProgress(p.loaded, p.total ?? file.bytes), {
      lod,
      onDecode: () => loading.setStatus(lod ? 'Optimising the room for this device…' : 'Opening the room…'),
    });
    if (token !== loadToken) { mesh.dispose(); return; }
    loading.setStatus('Almost there…');
    if (app.mesh) { holder.remove(app.mesh); app.mesh.dispose(); }
    app.mesh = mesh;
    app.usingMobileAsset = mobile;
    holder.add(mesh);
    app.applyTransform();
  }

  await loadScan(tier.mobileAsset);
  controller.teleport(scan.camera.spawn[0], scan.camera.spawn[1], scan.camera.yawDeg * DEG);

  // ---- render loop (runs behind the "enter" screen too) ----
  const fps = isDebug() ? new FpsCounter(ui.root) : null;
  if (fps) fps.extra = () => `res ${(dyn.scale * 100).toFixed(0)}% · ${tier.tier}${app.usingMobileAsset ? ' · mobile file' : ''}`;
  let idleTime = 0;
  let idleAcc = 0;
  function tick(dt: number) {
    if (!app.entered) {
      // Behind the enter screen: a gentle look-around, drawn only a few times a
      // second so a slow GPU can't starve taps/clicks on the overlay.
      idleTime += dt;
      idleAcc += dt;
      if (idleAcc < 0.25 && app.frames > 0) return;
      idleAcc = 0;
      controller.yaw = scan.camera.yawDeg * DEG + Math.sin(idleTime * 0.25) * 0.25;
    }
    controller.update(dt);
    if (dyn.sample(dt)) resize();
    fog?.track(camera);
    post.render(dt);
    fps?.tick(dt);
    app.frames++;
  }
  const loop = new Loop(tick);
  loop.start();

  // ---- HUD, settings, pause ----
  const toast = new Toast(ui.root);
  const hud = new Hud(ui.root, {
    gyro: caps.touch && GyroLook.isSupported(),
    onGyro: async () => {
      if (gyro.enabled) { gyro.disable(); hud.setGyro(false); toast.show('Motion look off'); return; }
      let ok = false;
      try { ok = await gyro.enable(); } catch { ok = false; }
      hud.setGyro(ok);
      toast.show(ok ? 'Motion look on: move your phone to look around' : 'Motion access was not allowed. You can still drag to look.');
    },
  });
  const menu = new SettingsMenu(ui.root, settings, hud.settingsBtn);
  const pause = new PauseScreen(ui.root, caps.touch && !matchMedia('(pointer: fine)').matches ? 'Tap to keep exploring.' : 'Click to keep exploring. Press Esc any time to get your mouse back.');
  const usePointerLock = !caps.isMobile && matchMedia('(pointer: fine)').matches;

  menu.onChangeOpen = (open) => {
    if (open && keyboard.isLocked()) keyboard.unlock();
    controller.enabled = !open && app.entered && !pause.visible;
    if (!open && usePointerLock && app.entered && !pause.visible) void keyboard.lock();
  };
  pause.onResume = () => {
    pause.hide();
    if (menu.open) menu.toggle(false);
    controller.enabled = true;
    if (usePointerLock) void keyboard.lock();
  };
  keyboard.onLockChange = (locked) => {
    if (!locked && app.entered && usePointerLock && !menu.open) {
      controller.enabled = false;
      pause.show();
    }
  };

  settings.subscribe(async () => {
    applySettings();
    const next = resolveTier(settings.get().quality, caps);
    const assetChanged = next.mobileAsset !== app.usingMobileAsset;
    tier = next;
    app.tier = next;
    post.setBloom(next.bloom);
    dyn.targetFps = next.targetFps;
    dyn.minScale = next.minScale;
    dyn.scale = 1;
    resize();
    if (assetChanged) {
      try {
        await loadScan(next.mobileAsset);
        loading.hide();
      } catch (err) {
        fail(err);
      }
    }
  });

  // ---- enter ----
  app.ready = true;
  const touchFirst = caps.touch && !matchMedia('(pointer: fine)').matches;
  await loading.waitForEnter(
    touchFirst ? 'Tap to enter' : 'Click to enter',
    touchFirst ? 'Left thumb: move · Right thumb: look' : 'WASD / arrows to move · mouse to look · Shift to run · Esc to release',
  );
  // Entering must never depend on anything optional succeeding.
  const safely = (label: string, fn: () => void) => {
    try { fn(); } catch (err) { console.warn(`[enter] ${label} failed`, err); }
  };
  safely('hide overlay', () => loading.hide());
  app.entered = true;
  controller.enabled = true;
  safely('reset view', () => { controller.yaw = scan.camera.yawDeg * DEG; controller.pitch = 0; });
  safely('show HUD', () => { hud.el.hidden = false; });
  safely('show joystick', () => touch.setVisible(caps.touch));
  safely('focus', () => renderer.domElement.focus({ preventScroll: true }));
  if (usePointerLock) {
    // fire-and-forget: if the mouse can't be captured you can still drag to look
    keyboard.lock().then((ok) => { if (!ok) toast.show('Drag with the mouse to look around'); }, () => undefined);
  }

  if (isDebug()) {
    const { setupDebug } = await import('./debugPanel');
    await setupDebug(app);
  }
}

function fail(err: unknown) {
  console.error(err);
  const ui = document.querySelector<HTMLElement>('.eng-ui') ?? new UIRoot().root;
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (window.__room) window.__room.error = detail;
  if (err instanceof UnsupportedError) {
    showError(ui, 'Your browser can’t show this', `${err.message} Try a recent Safari, Chrome, Edge or Firefox, and make sure hardware acceleration is on.`, detail);
  } else {
    showError(ui, 'The room didn’t load', 'Something went wrong while downloading or opening the scan. Check your connection and try again.', detail, () => location.reload());
  }
}

main().catch(fail);
