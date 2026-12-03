// Battle-tab centrepiece: a rich 3D "toy tile" of the current arena with both
// teams' towers, drawn by the MAIN renderer (WebGPU or WebGL2, same painted
// materials as the battle; no second graphics context).
// The menu only holds an empty slot element; while the Battle tab is showing,
// the game canvas is moved over that slot and draws this scene into it
// (see View.renderInto), with a transparent background so the menu pattern
// shows around the island.
import * as THREE from 'three/webgpu';
import { builtTower } from '../models';
import { builtDiorama, DIO, type DioPaletteId } from '../models/diorama';
import type { BuiltPart } from '../models/kit';
import { makeMaterials } from './materials';

export class Diorama {
  /** placeholder the canvas is laid over */
  readonly slot = document.createElement('div');
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.5, 80);
  private island = new THREE.Group();
  private parts = new Map<string, THREE.Object3D>();
  private rings: THREE.Object3D[] = [];
  visible = false;
  private arena = 'sunny';

  constructor() {
    this.slot.className = 'cc-diorama';
    this.slot.setAttribute('role', 'img');
    this.slot.setAttribute('aria-label', 'Sunny Park arena');
    this.build();
  }

  private add(parts: BuiltPart[], team: 0 | 1, mats: ReturnType<typeof makeMaterials>, into: THREE.Object3D, keep = false) {
    for (const p of parts) {
      if (p.name.startsWith('crack')) continue; // battle damage only
      const holder = new THREE.Group();
      holder.position.copy(p.pivot);
      const inner = new THREE.Group();
      inner.position.copy(p.pivot).multiplyScalar(-1);
      holder.add(inner);
      if (p.lit[team]) inner.add(new THREE.Mesh(p.lit[team]!, mats.lit));
      if (p.glow[team]) inner.add(new THREE.Mesh(p.glow[team]!, mats.glow));
      if (p.outline) inner.add(new THREE.Mesh(p.outline, mats.outline));
      into.add(holder);
      if (keep) this.parts.set(p.name, holder);
      if (p.name === 'ring') this.rings.push(holder);
    }
  }

  private build() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#fff6e6', '#6a7a4a', 1.9));
    const sun = new THREE.DirectionalLight('#ffe9c8', 2.5);
    sun.position.set(-4, 9, 6);
    s.add(sun);
    const mats = makeMaterials(0.035, 0.32, false);
    // soft shadow under the tile
    const shadowTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      gr.addColorStop(0, 'rgba(5,10,40,0.55)'); gr.addColorStop(1, 'rgba(5,10,40,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(DIO.W * 1.5, DIO.D * 1.3), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -1.75;
    this.island.add(shadow);
    this.add(builtDiorama(this.arena as DioPaletteId), 0, mats, this.island, true);
    // towers: blue near, red far; same models as the battle
    for (const team of [0, 1] as const) {
      DIO.towers[team].forEach(([x, z], i) => {
        const g = new THREE.Group();
        this.add(builtTower(i === 0 ? 'main' : 'side', 'high'), team, i === 0 ? makeMaterials(0.035 / 0.3, 0.32, false) : makeMaterials(0.035 / 0.28, 0.32, false), g);
        g.scale.setScalar(i === 0 ? 0.3 : 0.28);
        g.position.set(x, 0.06, z);
        g.rotation.y = team === 0 ? Math.PI : 0;
        this.island.add(g);
      });
    }
    s.add(this.island);
  }

  /** show another arena's tile (rebuilt on change) */
  setArena(id: string) {
    if (id === this.arena) return;
    this.arena = id;
    this.island.clear();
    this.parts.clear();
    this.rings.length = 0;
    this.scene.clear();
    this.build();
  }

  /** animate (call before drawing) */
  update(time: number, aspect: number) {
    this.island.rotation.y = Math.sin(time * 0.25) * 0.14;
    this.island.position.y = Math.sin(time * 0.9) * 0.05;
    const f0 = this.parts.get('flag0'), f1 = this.parts.get('flag1'), banner = this.parts.get('banner');
    if (f0) f0.rotation.y = Math.sin(time * 3.1) * 0.25;
    if (f1) f1.rotation.y = Math.sin(time * 2.7 + 1) * 0.25;
    if (banner) banner.rotation.x = Math.sin(time * 1.6) * 0.06;
    for (const r of this.rings) r.rotation.y = time * 0.9;
    // frame the whole tile: closer on tall slots, further on wide ones
    const cam = this.camera;
    cam.aspect = aspect;
    const fitH = 11.2, fitW = 8.3; // world extents to keep in view (tight: the tile fills its slot)
    const vFov = THREE.MathUtils.degToRad(cam.fov);
    const distH = fitH / 2 / Math.tan(vFov / 2);
    const distW = fitW / 2 / (Math.tan(vFov / 2) * aspect);
    const d = Math.max(distH, distW) * 0.92;
    const tilt = THREE.MathUtils.degToRad(48);
    cam.position.set(0, Math.sin(tilt) * d - 0.3, Math.cos(tilt) * d);
    cam.lookAt(0, -0.5, 0.1);
    cam.updateProjectionMatrix();
  }
}
