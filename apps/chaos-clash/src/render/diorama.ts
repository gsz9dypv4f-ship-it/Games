// Battle-tab centrepiece: a small 3D diorama of the current arena (an island
// of checkered grass with the river, two bridges and both teams' towers),
// slowly turning. Drawn with the ONE shared offscreen renderer and copied into
// a plain 2D canvas (no extra WebGL context), only while the tab is shown.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { builtTower } from '../models';
import { modelGroup } from './cardArt';
import { sharedRenderer, sizeShared } from './offscreen';

export class Diorama {
  readonly canvas = document.createElement('canvas');
  private ctx2d = this.canvas.getContext('2d');
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private island = new THREE.Group();
  private raf = 0;
  private visible = false;
  private t0 = performance.now();

  constructor() {
    this.canvas.className = 'cc-diorama';
    this.build();
  }

  private build() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#eaf6ff', '#5b6b3a', 2.0));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
    sun.position.set(-4, 8, 5);
    s.add(sun);
    const toon = (c: string) => new THREE.MeshToonMaterial({ color: c });
    const W = 6, D = 9;
    // grass top: two-tone checker
    const cv = document.createElement('canvas');
    cv.width = W * 16; cv.height = D * 16;
    const g = cv.getContext('2d')!;
    for (let j = 0; j < D * 2; j++) for (let i = 0; i < W * 2; i++) { g.fillStyle = (i + j) % 2 ? '#78bd52' : '#9ad96e'; g.fillRect(i * 8, j * 8, 8, 8); }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshToonMaterial({ map: tex }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.04;
    const dirt = new THREE.Mesh(new RoundedBoxGeometry(W + 0.3, 1.2, D + 0.3, 2, 0.25), toon('#9a6a3e'));
    dirt.position.y = -0.6;
    const rim = new THREE.Mesh(new RoundedBoxGeometry(W + 0.5, 0.25, D + 0.5, 2, 0.12), toon('#5fae48'));
    rim.position.y = -0.1;
    const base = new THREE.Mesh(new RoundedBoxGeometry(W + 0.9, 0.5, D + 0.9, 2, 0.2), toon('#2b3a6b'));
    base.position.y = -1.35;
    const water = new THREE.Mesh(new THREE.BoxGeometry(W + 0.32, 0.2, 0.9), new THREE.MeshToonMaterial({ color: '#36b4ee' }));
    water.position.y = -0.02;
    this.island.add(base, dirt, rim, top, water);
    for (const x of [-1.8, 1.8]) {
      const br = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.14, 1.4, 1, 0.04), toon('#b97a42'));
      br.position.set(x, 0.1, 0);
      this.island.add(br);
    }
    const place = (type: 'main' | 'side', team: 0 | 1, x: number, z: number, sc: number) => {
      const m = modelGroup(builtTower(type, 'low'), team, 0.03);
      m.scale.setScalar(sc);
      m.position.set(x, 0, z);
      m.rotation.y = team === 0 ? Math.PI : 0;
      this.island.add(m);
    };
    place('main', 0, 0, 3.6, 0.32); place('side', 0, -1.8, 2.3, 0.3); place('side', 0, 1.8, 2.3, 0.3);
    place('main', 1, 0, -3.6, 0.32); place('side', 1, -1.8, -2.3, 0.3); place('side', 1, 1.8, -2.3, 0.3);
    // a few trees and flags on the corners
    for (const [x, z] of [[-2.7, 4.1], [2.7, 4.1], [-2.7, -4.1], [2.7, -4.1], [-2.8, 1.0], [2.8, -1.0]]) {
      const tr = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.3, 8), toon('#8a5a33'));
      trunk.position.y = 0.15;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), toon('#3f9e3a'));
      crown.position.y = 0.45;
      tr.add(trunk, crown);
      tr.position.set(x, 0, z);
      this.island.add(tr);
    }
    s.add(this.island);
  }

  /** Attach to a container and start/stop rendering with visibility. */
  setVisible(on: boolean) {
    if (on === this.visible) return;
    this.visible = on;
    if (on) this.loop(); else cancelAnimationFrame(this.raf);
  }

  private loop = () => {
    if (!this.visible) return;
    this.raf = requestAnimationFrame(this.loop);
    // ~30 fps is plenty for a slowly turning model
    this.skip = !this.skip;
    if (this.skip) return;
    const r = sharedRenderer();
    if (!r || !this.ctx2d) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(this.canvas.clientWidth * dpr), h = Math.round(this.canvas.clientHeight * dpr);
    if (w < 4 || h < 4) return;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    sizeShared(r, w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const t = (performance.now() - this.t0) / 1000;
    this.island.rotation.y = Math.sin(t * 0.2) * 0.3 + 0.3;
    this.camera.position.set(0, 10, 12);
    this.camera.lookAt(0, -0.6, 0);
    r.setClearColor(0x000000, 0);
    r.render(this.scene, this.camera);
    this.ctx2d.clearRect(0, 0, w, h);
    this.ctx2d.drawImage(r.domElement, 0, 0, w, h, 0, 0, w, h);
  };
  private skip = false;
}
