import type * as THREE from 'three';
import { insetBox, moveWithCollision, type Box2, type WalkGrid } from '../collision/bounds';
import { applyLook, DEFAULT_MOVE, stepVelocity, wishDirection, type MoveParams, type Vec2 } from './controllerMath';
import { createInputState, type InputSource } from './input';

export interface FirstPersonOptions {
  eyeHeight: number;
  /** floor height in world space */
  floorY?: number;
  /** room box (world XZ); camera is clamped to it after `inset` */
  bounds: Box2;
  inset?: number;
  /** body radius for walk-grid collision */
  radius?: number;
  grid?: WalkGrid | null;
  move?: Partial<MoveParams>;
}

/** Fixed-eye-height walking camera with smoothing and collision. */
export class FirstPersonController {
  yaw = 0;
  pitch = 0;
  x = 0;
  z = 0;
  velocity: Vec2 = { x: 0, z: 0 };
  invertY = false;
  enabled = true;
  collisionEnabled = true;
  readonly sources: InputSource[] = [];
  readonly input = createInputState();
  params: MoveParams;
  opts: Required<Omit<FirstPersonOptions, 'move' | 'grid'>> & { grid: WalkGrid | null };
  private box: Box2;

  constructor(private readonly camera: THREE.PerspectiveCamera, options: FirstPersonOptions) {
    this.params = { ...DEFAULT_MOVE, ...options.move };
    this.opts = {
      eyeHeight: options.eyeHeight, floorY: options.floorY ?? 0, bounds: options.bounds,
      inset: options.inset ?? 0.3, radius: options.radius ?? 0.25, grid: options.grid ?? null,
    };
    this.box = insetBox(this.opts.bounds, this.opts.inset);
    camera.rotation.order = 'YXZ';
  }

  configure(patch: Partial<FirstPersonOptions>) {
    Object.assign(this.opts, patch);
    if (patch.move) this.params = { ...this.params, ...patch.move };
    this.box = insetBox(this.opts.bounds, this.opts.inset);
  }

  addSource(s: InputSource) {
    this.sources.push(s);
  }

  teleport(x: number, z: number, yaw?: number, pitch = 0) {
    const p = this.opts.grid && this.collisionEnabled ? this.opts.grid.nearestFree(x, z, this.opts.radius) : { x, z };
    this.x = p.x;
    this.z = p.z;
    if (yaw !== undefined) this.yaw = yaw;
    this.pitch = pitch;
    this.velocity = { x: 0, z: 0 };
    this.apply();
  }

  update(dt: number) {
    dt = Math.min(dt, 0.1); // a hitch shouldn't fling you across the room
    const s = this.input;
    s.strafe = 0; s.forward = 0; s.sprint = false; s.lookX = 0; s.lookY = 0;
    if (this.enabled) for (const src of this.sources) src.update(s, dt);

    const look = applyLook(this.yaw, this.pitch, s.lookX, s.lookY, this.invertY);
    this.yaw = look.yaw;
    this.pitch = look.pitch;

    const strafe = Math.max(-1, Math.min(1, s.strafe));
    const forward = Math.max(-1, Math.min(1, s.forward));
    const wish = this.enabled ? wishDirection(strafe, forward, this.yaw) : { x: 0, z: 0 };
    this.velocity = stepVelocity(this.velocity, wish, s.sprint, dt, this.params);

    const grid = this.collisionEnabled ? this.opts.grid : null;
    const p = moveWithCollision(this.x, this.z, this.velocity.x * dt, this.velocity.z * dt, this.box, grid, this.opts.radius);
    // If we hit something, drop the velocity component we couldn't use.
    if (dt > 0) {
      const ax = (p.x - this.x) / dt, az = (p.z - this.z) / dt;
      if (Math.abs(ax) < Math.abs(this.velocity.x) * 0.5) this.velocity.x = ax;
      if (Math.abs(az) < Math.abs(this.velocity.z) * 0.5) this.velocity.z = az;
    }
    this.x = p.x;
    this.z = p.z;
    this.apply();
  }

  private apply() {
    this.camera.position.set(this.x, this.opts.floorY + this.opts.eyeHeight, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
