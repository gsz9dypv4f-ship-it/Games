import { joystickAxes } from './controllerMath';
import type { InputSource, InputState } from './input';

/**
 * Twin-zone touch controls:
 *  - left ~45% of the screen: a floating virtual joystick (appears where you touch)
 *  - right side: drag to look around
 * Uses Pointer Events, which iOS Safari supports, and tracks fingers by id
 * so you can move and look at the same time.
 */
export class TouchInput implements InputSource {
  private moveId: number | null = null;
  private lookId: number | null = null;
  private base = { x: 0, y: 0 };
  private knob = { x: 0, y: 0 };
  private lastLook = { x: 0, y: 0 };
  private lookDX = 0;
  private lookDY = 0;
  private readonly radius = 56;
  private disposers: Array<() => void> = [];
  private readonly baseEl: HTMLDivElement;
  private readonly knobEl: HTMLDivElement;
  enabled = true;
  sensitivity = 1;

  constructor(private readonly surface: HTMLElement, uiRoot: HTMLElement) {
    this.baseEl = document.createElement('div');
    this.baseEl.className = 'eng-joy-base';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'eng-joy-knob';
    this.baseEl.appendChild(this.knobEl);
    uiRoot.appendChild(this.baseEl);
    this.resetJoystickVisual();

    const on = (type: string, fn: (e: PointerEvent) => void) => {
      surface.addEventListener(type, fn as EventListener, { passive: false });
      this.disposers.push(() => surface.removeEventListener(type, fn as EventListener));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e));
    on('lostpointercapture', (e) => this.up(e));
  }

  private down(e: PointerEvent) {
    if (!this.enabled || e.pointerType === 'mouse') return;
    e.preventDefault();
    const leftZone = e.clientX < window.innerWidth * 0.45;
    if (leftZone && this.moveId === null) {
      this.moveId = e.pointerId;
      this.base = { x: e.clientX, y: e.clientY };
      this.knob = { ...this.base };
      this.baseEl.classList.add('active');
      this.placeJoystick();
    } else if (!leftZone && this.lookId === null) {
      this.lookId = e.pointerId;
      this.lastLook = { x: e.clientX, y: e.clientY };
    } else return;
    try { this.surface.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  private move(e: PointerEvent) {
    if (e.pointerId === this.moveId) {
      e.preventDefault();
      this.knob = { x: e.clientX, y: e.clientY };
      this.placeJoystick();
    } else if (e.pointerId === this.lookId) {
      e.preventDefault();
      this.lookDX += e.clientX - this.lastLook.x;
      this.lookDY += e.clientY - this.lastLook.y;
      this.lastLook = { x: e.clientX, y: e.clientY };
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.moveId) {
      this.moveId = null;
      this.baseEl.classList.remove('active');
      this.resetJoystickVisual();
    } else if (e.pointerId === this.lookId) {
      this.lookId = null;
    }
  }

  private placeJoystick() {
    const dx = this.knob.x - this.base.x, dy = this.knob.y - this.base.y;
    const len = Math.hypot(dx, dy);
    const k = len > this.radius ? this.radius / len : 1;
    this.baseEl.style.left = `${this.base.x}px`;
    this.baseEl.style.top = `${this.base.y}px`;
    this.baseEl.style.bottom = 'auto';
    this.knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  /** Idle: show a faint joystick hint in the bottom-left safe area. */
  private resetJoystickVisual() {
    this.baseEl.style.left = 'calc(env(safe-area-inset-left, 0px) + 96px)';
    this.baseEl.style.top = 'auto';
    this.baseEl.style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 40px)';
    this.knobEl.style.transform = 'translate(0px, 0px)';
  }

  /** Release every finger (e.g. when the game is paused). */
  reset() {
    this.moveId = null;
    this.lookId = null;
    this.lookDX = this.lookDY = 0;
    this.baseEl.classList.remove('active');
    this.resetJoystickVisual();
  }

  setVisible(v: boolean) {
    this.baseEl.style.display = v ? '' : 'none';
  }

  update(state: InputState): void {
    if (this.moveId !== null) {
      const a = joystickAxes(this.knob.x - this.base.x, this.knob.y - this.base.y, this.radius);
      state.strafe += a.strafe;
      state.forward += a.forward;
    }
    // A full-width drag turns about 180 degrees, whatever the screen size.
    const perPx = (Math.PI / Math.max(320, window.innerWidth)) * 1.1 * this.sensitivity;
    state.lookX += this.lookDX * perPx;
    state.lookY += this.lookDY * perPx;
    this.lookDX = this.lookDY = 0;
  }

  dispose(): void {
    for (const d of this.disposers) d();
    this.baseEl.remove();
  }
}
