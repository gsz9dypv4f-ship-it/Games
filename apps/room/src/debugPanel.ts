import * as THREE from 'three';
import { copyText, createDebugGui, sampleSplatCenters, setGapShade, TONE_MAPPING_MODES } from '@games/engine';
import type { RoomApp } from './main';

const DEG = Math.PI / 180;

/** ?debug panel: tweak the scan transform/room/camera live and copy the result. */
export async function setupDebug(app: RoomApp) {
  const gui = await createDebugGui('Room debug');
  const { scan, controller, post, dyn } = app;
  scan.transform.adjustDeg ??= [0, 0, 0];

  // ---- overlays ----
  const overlays = new THREE.Group();
  app.scene.add(overlays);
  let gridMesh: THREE.Mesh | null = null;
  const buildGridOverlay = () => {
    if (gridMesh) { overlays.remove(gridMesh); gridMesh.geometry.dispose(); (gridMesh.material as THREE.Material).dispose(); gridMesh = null; }
    const g = app.grid;
    if (!g) return;
    const data = new Uint8Array(g.width * g.height * 4);
    for (let i = 0; i < g.width * g.height; i++) {
      const b = g.cells[i];
      data.set(b ? [255, 60, 60, 150] : [60, 255, 120, 40], i * 4);
    }
    const tex = new THREE.DataTexture(data, g.width, g.height);
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    const w = g.width * g.cellSize, h = g.height * g.cellSize;
    gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    gridMesh.rotation.x = Math.PI / 2; // texture row 0 -> -Z (origin side)
    gridMesh.position.set(g.originX + w / 2, 0.02, g.originZ + h / 2);
    overlays.add(gridMesh);
  };
  const boxHelper = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(0xf2b45a));
  overlays.add(boxHelper);
  const floorGrid = new THREE.GridHelper(10, 20, 0x88ccff, 0x335577);
  overlays.add(floorGrid);
  const updateBox = () => {
    const r = scan.room, i = scan.camera.inset;
    boxHelper.box.min.set(r.min[0] + i, 0, r.min[2] + i);
    boxHelper.box.max.set(r.max[0] - i, r.max[1], r.max[2] - i);
  };
  const view = { gridOverlay: false, boundsBox: true, floorGrid: true };
  const refreshOverlays = () => {
    if (view.gridOverlay && !gridMesh) buildGridOverlay();
    if (gridMesh) gridMesh.visible = view.gridOverlay;
    boxHelper.visible = view.boundsBox;
    floorGrid.visible = view.floorGrid;
    updateBox();
  };
  refreshOverlays();

  // ---- transform ----
  const t = scan.transform;
  const tf = gui.addFolder('Scan transform (saved to scan.json)');
  const tproxy = {
    rotX: t.rotationDeg[0], rotY: t.rotationDeg[1], rotZ: t.rotationDeg[2],
    pitch: t.adjustDeg![0], yaw: t.adjustDeg![1], roll: t.adjustDeg![2],
    posX: t.position[0], posY: t.position[1], posZ: t.position[2], scale: t.scale,
  };
  const applyT = () => {
    t.rotationDeg = [tproxy.rotX, tproxy.rotY, tproxy.rotZ];
    t.adjustDeg = [tproxy.pitch, tproxy.yaw, tproxy.roll];
    t.position = [tproxy.posX, tproxy.posY, tproxy.posZ];
    t.scale = tproxy.scale;
    app.applyTransform();
  };
  tf.add(tproxy, 'pitch', -30, 30, 0.1).name('Level: pitch °').onChange(applyT);
  tf.add(tproxy, 'roll', -30, 30, 0.1).name('Level: roll °').onChange(applyT);
  tf.add(tproxy, 'yaw', -180, 180, 0.5).name('Turn room °').onChange(applyT);
  tf.add(tproxy, 'posY', -3, 3, 0.005).name('Floor height (move up/down)').onChange(applyT);
  tf.add(tproxy, 'posX', -10, 10, 0.01).name('Shift X').onChange(applyT);
  tf.add(tproxy, 'posZ', -10, 10, 0.01).name('Shift Z').onChange(applyT);
  tf.add(tproxy, 'scale', 0.05, 5, 0.001).name('Scale (metres per unit)').onChange(applyT);
  const raw = tf.addFolder('Base rotation (from pipeline)');
  raw.add(tproxy, 'rotX', -180, 180, 0.1).onChange(applyT);
  raw.add(tproxy, 'rotY', -180, 180, 0.1).onChange(applyT);
  raw.add(tproxy, 'rotZ', -180, 180, 0.1).onChange(applyT);
  raw.close();

  // ---- room / camera ----
  const rc = gui.addFolder('Room & camera');
  const r = scan.room;
  const rproxy = { minX: r.min[0], maxX: r.max[0], minZ: r.min[2], maxZ: r.max[2], height: r.max[1] };
  const applyR = () => {
    scan.room.min = [rproxy.minX, 0, rproxy.minZ];
    scan.room.max = [rproxy.maxX, rproxy.height, rproxy.maxZ];
    app.applyCameraConfig();
    updateBox();
  };
  rc.add(scan.camera, 'eyeHeight', 0.8, 2.2, 0.01).name('Eye height (m)').onChange(() => app.applyCameraConfig());
  rc.add(scan.camera, 'fov', 40, 100, 1).name('Field of view °').onChange(() => app.applyCameraConfig());
  rc.add(scan.camera, 'inset', 0, 1, 0.01).name('Wall margin (m)').onChange(() => { app.applyCameraConfig(); updateBox(); });
  rc.add(scan.camera, 'radius', 0.05, 0.6, 0.01).name('Body radius (m)').onChange(() => app.applyCameraConfig());
  rc.add(rproxy, 'minX', -15, 0, 0.01).name('Room min X').onChange(applyR);
  rc.add(rproxy, 'maxX', 0, 15, 0.01).name('Room max X').onChange(applyR);
  rc.add(rproxy, 'minZ', -15, 0, 0.01).name('Room min Z').onChange(applyR);
  rc.add(rproxy, 'maxZ', 0, 15, 0.01).name('Room max Z').onChange(applyR);
  rc.add(rproxy, 'height', 1.8, 6, 0.01).name('Ceiling height').onChange(applyR);
  rc.add(controller, 'collisionEnabled').name('Furniture collision');
  rc.add(view, 'gridOverlay').name('Show walk grid').onChange(refreshOverlays);
  rc.add(view, 'boundsBox').name('Show bounds box').onChange(refreshOverlays);
  rc.add(view, 'floorGrid').name('Show y=0 floor grid').onChange(refreshOverlays);
  const actions = {
    setSpawn: () => {
      scan.camera.spawn = [+controller.x.toFixed(3), +controller.z.toFixed(3)];
      scan.camera.yawDeg = +((controller.yaw / DEG).toFixed(1));
    },
    goSpawn: () => controller.teleport(scan.camera.spawn[0], scan.camera.spawn[1], scan.camera.yawDeg * DEG),
    floorCheck: () => {
      if (!app.mesh) return;
      const pts = sampleSplatCenters(app.mesh).map((p) => p.y).sort((a, b) => a - b);
      const pct = (p: number) => pts[Math.floor((p / 100) * (pts.length - 1))];
      const msg = `Splat heights: 1%=${pct(1).toFixed(2)} 5%=${pct(5).toFixed(2)} 50%=${pct(50).toFixed(2)} 95%=${pct(95).toFixed(2)} 99%=${pct(99).toFixed(2)} m`;
      console.info(msg);
      alert(msg);
    },
    copy: async () => {
      const json = JSON.stringify(scan, null, 2) + '\n';
      const ok = await copyText(json);
      alert(ok ? 'scan.json copied. Paste it to Claude (or into public/scans/<name>/scan.json).' : 'Clipboard blocked, so scan.json was downloaded instead.');
    },
  };
  rc.add(actions, 'setSpawn').name('Set spawn here');
  rc.add(actions, 'goSpawn').name('Go to spawn');
  rc.add(actions, 'floorCheck').name('Measure floor (splat heights)');

  // ---- gaps & clean-up ----
  const gc = gui.addFolder('Gaps & clean-up');
  const cov = scan.cover;
  const part = (name: string) => app.cover?.getObjectByName(name) ?? null;
  const gproxy = {
    ceiling: !!cov?.ceiling?.enabled, floor: !!cov?.floor?.enabled, walls: !!cov?.gapWalls?.enabled,
    shade: cov?.gapWalls?.shade ?? 0.55, fog: !!cov?.fog?.enabled, fogAmount: cov?.fog?.amount ?? 0.35,
    ceilingY: cov?.ceiling?.y ?? scan.room.max[1],
    // Spark discards splat pixels fainter than this; raising it hides faint floaters live
    faintCutoff: app.spark.minAlpha,
  };
  if (cov?.backdrop) {
    gc.add({ on: cov.backdrop.enabled }, 'on').name('Colour-matched backdrop').onChange((v: boolean) => { cov.backdrop!.enabled = v; const m = part('backdrop'); if (m) m.visible = v; });
  }
  if (cov?.ceiling) {
    gc.add(gproxy, 'ceiling').name('Flat ceiling (older)').onChange((v: boolean) => { cov.ceiling!.enabled = v; const m = part('ceiling'); if (m) m.visible = v; });
    gc.add(gproxy, 'ceilingY', 1.8, 4.5, 0.01).name('Ceiling height (m)').onChange((v: number) => { cov.ceiling!.y = v; const m = part('ceiling'); if (m) m.position.y = v; });
  }
  if (cov?.floor) gc.add(gproxy, 'floor').name('Flat floor fill (older)').onChange((v: boolean) => { cov.floor!.enabled = v; const m = part('floor'); if (m) m.visible = v; });
  if (cov?.gapWalls) {
    gc.add(gproxy, 'walls').name('Flat gap walls (older)').onChange((v: boolean) => { cov.gapWalls!.enabled = v; const m = part('gapWalls'); if (m) m.visible = v; });
    gc.add(gproxy, 'shade', 0.2, 1, 0.01).name('…their shadow (1 = none)').onChange((v: number) => { cov.gapWalls!.shade = v; if (app.cover) setGapShade(app.cover, v); });
  }
  if (cov?.fog && app.fog) {
    gc.add(gproxy, 'fog').name('Haze towards gap').onChange((v: boolean) => { cov.fog!.enabled = v; post.setFog(v ? app.fog : null); });
    gc.add(gproxy, 'fogAmount', 0, 1, 0.01).name('Haze amount').onChange((v: number) => { cov.fog!.amount = v; app.fog!.amount = v; });
  }
  gc.add(gproxy, 'faintCutoff', 0, 0.4, 0.005).name('Floater threshold (hide faint)').onChange((v: number) => { app.spark.minAlpha = v; });
  if (!cov) gc.add({ note: 'This scan has no cover data' }, 'note').disable();

  // ---- rendering ----
  const rf = gui.addFolder('Rendering');
  const fx = {
    effects: post.enabled,
    bloom: post.bloomEnabled,
    intensity: post.bloom.intensity,
    threshold: post.bloom.luminanceMaterial.threshold,
    vignette: post.vignette.darkness,
    tone: post.toneMapping.mode,
  };
  rf.add(fx, 'effects').name('Post effects').onChange((v: boolean) => { post.enabled = v; });
  rf.add(fx, 'bloom').name('Bloom').onChange((v: boolean) => post.setBloom(v));
  rf.add(fx, 'intensity', 0, 2, 0.01).name('Bloom intensity').onChange((v: number) => { post.bloom.intensity = v; });
  rf.add(fx, 'threshold', 0, 1, 0.01).name('Bloom threshold').onChange((v: number) => { post.bloom.luminanceMaterial.threshold = v; });
  rf.add(fx, 'vignette', 0, 1, 0.01).name('Vignette').onChange((v: number) => { post.vignette.darkness = v; });
  rf.add(fx, 'tone', TONE_MAPPING_MODES).name('Tone mapping').onChange((v: number) => { post.toneMapping.mode = v; });
  rf.add(dyn, 'enabled').name('Dynamic resolution');
  rf.add(dyn, 'scale', 0.3, 1, 0.01).name('Resolution scale').listen().onChange(() => app.resize());
  rf.add(controller.params, 'walkSpeed', 0.3, 5, 0.1).name('Walk speed (m/s)');
  rf.add(controller.params, 'acceleration', 1, 30, 0.5).name('Acceleration');
  rf.add(controller.params, 'damping', 1, 30, 0.5).name('Damping');
  rf.close();

  gui.add(actions, 'copy').name('📋 Copy config JSON');
  if (matchMedia('(max-width: 600px)').matches) gui.close();
}
