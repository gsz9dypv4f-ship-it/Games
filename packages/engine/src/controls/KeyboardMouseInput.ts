import type { InputSource, InputState } from './input';

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** radians per pixel of mouse movement at sensitivity 1 */
const MOUSE_RADIANS_PER_PX = 0.0022;

/**
 * WASD / arrows to move, Shift to sprint, mouse look through Pointer Lock.
 * If pointer lock isn't available (some embedded browsers) you can
 * click-and-drag to look instead.
 */
export class KeyboardMouseInput implements InputSource {
  private down = new Set<string>();
  private dx = 0;
  private dy = 0;
  private dragging = false;
  private disposers: Array<() => void> = [];
  enabled = true;
  sensitivity = 1;
  onLockChange?: (locked: boolean) => void;

  constructor(private readonly element: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.disposers.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code in KEYS || e.code.startsWith('Shift')) {
        this.down.add(e.code);
        e.preventDefault();
      }
    });
    on(window, 'keyup', (e: KeyboardEvent) => this.down.delete(e.code));
    on(window, 'blur', () => this.down.clear());
    on(document, 'mousemove', (e: MouseEvent) => {
      if (!this.enabled) return;
      if (this.isLocked() || this.dragging) {
        // Some browsers report a huge spike on the first event after locking.
        if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
        this.dx += e.movementX;
        this.dy += e.movementY;
      }
    });
    on(element, 'mousedown', (e: MouseEvent) => {
      if (e.button === 0 && !this.isLocked()) this.dragging = true;
    });
    on(window, 'mouseup', () => { this.dragging = false; });
    on(document, 'pointerlockchange', () => {
      this.down.clear();
      this.onLockChange?.(this.isLocked());
    });
  }

  isLocked(): boolean {
    return document.pointerLockElement === this.element;
  }

  async lock(): Promise<boolean> {
    if (!this.element.requestPointerLock) return false;
    try {
      // unadjustedMovement gives raw mouse input where supported
      await (this.element.requestPointerLock as (o?: unknown) => Promise<void> | void).call(this.element, { unadjustedMovement: true });
      return true;
    } catch {
      try {
        await this.element.requestPointerLock();
        return true;
      } catch {
        return false;
      }
    }
  }

  unlock(): void {
    if (this.isLocked()) document.exitPointerLock();
  }

  update(state: InputState): void {
    let strafe = 0, forward = 0;
    for (const code of this.down) {
      const k = KEYS[code];
      if (k) { strafe += k[0]; forward += k[1]; }
    }
    state.strafe += Math.max(-1, Math.min(1, strafe));
    state.forward += Math.max(-1, Math.min(1, forward));
    state.sprint ||= this.down.has('ShiftLeft') || this.down.has('ShiftRight');
    state.lookX += this.dx * MOUSE_RADIANS_PER_PX * this.sensitivity;
    state.lookY += this.dy * MOUSE_RADIANS_PER_PX * this.sensitivity;
    this.dx = 0;
    this.dy = 0;
  }

  dispose(): void {
    for (const d of this.disposers) d();
  }
}
