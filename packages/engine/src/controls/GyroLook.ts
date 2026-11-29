import * as THREE from 'three';
import { angleDelta } from './controllerMath';
import type { InputSource, InputState } from './input';

type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>;

/**
 * Optional "look by moving the phone". It adds the phone's rotation since
 * the last frame to the camera, so it combines with drag-to-look.
 * On iOS the permission prompt must come from a tap: call `enable()` from a
 * click handler.
 */
export class GyroLook implements InputSource {
  private active = false;
  private last: { yaw: number; pitch: number } | null = null;
  private pending = { x: 0, y: 0 };
  private readonly q = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly zee = new THREE.Vector3(0, 0, 1);
  private readonly q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90deg about X
  private readonly q0 = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private handler = (e: DeviceOrientationEvent) => this.onOrientation(e);

  static isSupported(): boolean {
    return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  }

  get enabled(): boolean {
    return this.active;
  }

  /** Must be called from a user gesture on iOS. Resolves false if denied. */
  async enable(): Promise<boolean> {
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: PermissionFn };
    if (typeof DOE?.requestPermission === 'function') {
      try {
        if ((await DOE.requestPermission()) !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.last = null;
    window.addEventListener('deviceorientation', this.handler);
    this.active = true;
    return true;
  }

  disable(): void {
    window.removeEventListener('deviceorientation', this.handler);
    this.active = false;
    this.last = null;
  }

  private onOrientation(e: DeviceOrientationEvent) {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const deg = Math.PI / 180;
    const orient = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * deg;
    // Same maths as three's old DeviceOrientationControls.
    this.euler.set(e.beta * deg, e.alpha * deg, -e.gamma * deg, 'YXZ');
    this.q.setFromEuler(this.euler);
    this.q.multiply(this.q1);
    this.q.multiply(this.q0.setFromAxisAngle(this.zee, -orient));
    this.v.set(0, 0, -1).applyQuaternion(this.q);
    const yaw = Math.atan2(-this.v.x, -this.v.z);
    const pitch = Math.asin(Math.max(-1, Math.min(1, this.v.y)));
    if (this.last) {
      const dy = angleDelta(this.last.yaw, yaw);
      const dp = pitch - this.last.pitch;
      // ignore wild jumps (e.g. gimbal flip when pointing straight up)
      if (Math.abs(dy) < 0.5 && Math.abs(dp) < 0.5) {
        this.pending.x -= dy; // our lookX: + = turn right = yaw decreases
        this.pending.y -= dp;
      }
    }
    this.last = { yaw, pitch };
  }

  update(state: InputState): void {
    state.lookX += this.pending.x;
    state.lookY += this.pending.y;
    this.pending.x = this.pending.y = 0;
  }

  dispose(): void {
    this.disable();
  }
}
