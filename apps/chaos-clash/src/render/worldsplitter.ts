import { type Camera, Vector3 } from 'three/webgpu';
import { flipbookSample } from './battleFlipbookData';

const CAP = 4;
type Slot = { el: HTMLElement; world: Vector3; age: number; last: number; active: boolean };

/** Small, projected alpha flipbook. The negative space leaves troops visible while
 * the perimeter stays above piles of units even when a heavy rig covers the ground. */
export class WorldsplitterOverlay {
  readonly ready: Promise<void>;
  private playable = false;
  private disposed = false;
  private opts = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private layer = document.createElement('div');
  private v = new Vector3();
  private slots: Slot[] = [];
  private sample = { frame: 0, opacity: 0 };
  private width = 0;
  private height = 0;

  constructor(parent: HTMLElement, quality: 'low' | 'high') {
    this.layer.className = 'cc-worldsplitter-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    parent.append(this.layer);
    const file = `${import.meta.env.BASE_URL}vfx/worldsplitter-${quality}.webp`;
    for (let i = 0; i < CAP; i++) {
      const el = document.createElement('div');
      el.className = 'cc-worldsplitter-frame';
      el.style.backgroundImage = `url("${file}")`;
      el.hidden = true;
      this.layer.append(el);
      this.slots.push({ el, world: new Vector3(), age: 0, last: -1, active: false });
    }
    const image = new Image();
    image.src = file;
    this.ready = image.decode().then(() => {
      this.playable = !this.disposed && image.width > 0 && image.width * 3 === image.height * 4;
    }).catch(() => { /* the real-battle ring and debris below still show */ });
  }

  emit(_kind: 'worldsplitter', world: Vector3): boolean {
    if (!this.playable) return false;
    const slot = this.slots.find((s) => !s.active);
    if (!slot) return false;
    slot.world.copy(world);
    slot.age = 0;
    slot.last = -1;
    slot.active = true;
    return true;
  }

  update(dt: number, camera: Camera, width: number, height: number) {
    const reduced = this.opts?.matches ?? false;
    if (width !== this.width || height !== this.height) {
      const factor = Math.max(.65, Math.min(1.28, width / 390, height / 845));
      this.layer.style.setProperty('--cc-rift-size', `${Math.round(202 * factor)}px`);
      this.width = width;
      this.height = height;
    }
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += dt * 1000;
      const f = flipbookSample('worldsplitter', slot.age, reduced, this.sample);
      if (!f) { slot.el.hidden = true; slot.active = false; continue; }
      this.v.copy(slot.world).project(camera);
      slot.el.hidden = this.v.z < -1 || this.v.z > 1;
      if (slot.el.hidden) continue;
      slot.el.style.transform = `translate3d(${((this.v.x + 1) * width / 2).toFixed(1)}px,${((1 - this.v.y) * height / 2).toFixed(1)}px,0) translate(-50%,-50%)`;
      if (slot.last !== f.frame) {
        slot.el.style.backgroundPosition = `${(f.frame % 4) * 100 / 3}% ${Math.floor(f.frame / 4) * 50}%`;
        slot.last = f.frame;
      }
      slot.el.style.opacity = String(f.opacity);
    }
  }

  dispose() {
    this.disposed = true;
    this.layer.remove();
  }
}
