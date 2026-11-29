// Pure, frame-rate independent maths for a first-person controller.
// No DOM or three.js here so it can be unit tested directly.

export interface Vec2 { x: number; z: number }

export interface MoveParams {
  /** walking speed, metres / second */
  walkSpeed: number;
  /** multiplier while sprinting (Shift) */
  sprintMultiplier: number;
  /** how quickly velocity reaches the target while input is held (1/s) */
  acceleration: number;
  /** how quickly velocity decays to zero when input is released (1/s) */
  damping: number;
}

export const DEFAULT_MOVE: MoveParams = {
  walkSpeed: 1.6,
  sprintMultiplier: 2.0,
  acceleration: 10,
  damping: 8,
};

export const MAX_PITCH = (85 * Math.PI) / 180;

/** Fraction to move toward a target this frame for exponential smoothing at `rate` (1/s). */
export function smoothingFactor(rate: number, dt: number): number {
  if (rate <= 0) return 0;
  return 1 - Math.exp(-rate * dt);
}

/** Camera forward on the ground plane for a yaw (three.js: yaw 0 looks down -Z). */
export function forwardFromYaw(yaw: number): Vec2 {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export function rightFromYaw(yaw: number): Vec2 {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

/**
 * Converts input axes (strafe = right +, forward = forward +) into a
 * world-space direction. Magnitude is preserved up to 1 so analogue
 * joysticks can walk slowly; diagonal keyboard input is normalised.
 */
export function wishDirection(strafe: number, forward: number, yaw: number): Vec2 {
  const f = forwardFromYaw(yaw);
  const r = rightFromYaw(yaw);
  let x = f.x * forward + r.x * strafe;
  let z = f.z * forward + r.z * strafe;
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  return { x, z };
}

/** Advances velocity toward the wished velocity with smooth acceleration / damping. */
export function stepVelocity(vel: Vec2, wish: Vec2, sprint: boolean, dt: number, p: MoveParams = DEFAULT_MOVE): Vec2 {
  const speed = p.walkSpeed * (sprint ? p.sprintMultiplier : 1);
  const target = { x: wish.x * speed, z: wish.z * speed };
  const hasInput = Math.hypot(wish.x, wish.z) > 1e-4;
  const k = smoothingFactor(hasInput ? p.acceleration : p.damping, dt);
  const x = vel.x + (target.x - vel.x) * k;
  const z = vel.z + (target.z - vel.z) * k;
  // snap tiny velocities to zero so the camera truly comes to rest
  if (!hasInput && Math.hypot(x, z) < 1e-3) return { x: 0, z: 0 };
  return { x, z };
}

export function clampPitch(pitch: number, max = MAX_PITCH): number {
  return Math.max(-max, Math.min(max, pitch));
}

/** Apply a look delta (radians, +dx = turn right, +dy = look down). */
export function applyLook(yaw: number, pitch: number, dx: number, dy: number, invertY = false): { yaw: number; pitch: number } {
  return {
    yaw: wrapAngle(yaw - dx),
    pitch: clampPitch(pitch - (invertY ? -dy : dy)),
  };
}

export function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  a = ((a + Math.PI) % t + t) % t - Math.PI;
  return a;
}

/** Shortest signed difference b - a between two angles. */
export function angleDelta(a: number, b: number): number {
  return wrapAngle(b - a);
}

/**
 * Maps a raw joystick offset (pixels from the base) to axes in [-1, 1],
 * with a dead zone and a gentle response curve for fine control.
 */
export function joystickAxes(dx: number, dy: number, radius: number, deadZone = 0.12): { strafe: number; forward: number } {
  const len = Math.hypot(dx, dy);
  if (len === 0 || radius <= 0) return { strafe: 0, forward: 0 };
  const n = Math.min(1, len / radius);
  if (n < deadZone) return { strafe: 0, forward: 0 };
  const t = (n - deadZone) / (1 - deadZone);
  const mag = t * t * (3 - 2 * t) * 0.35 + t * 0.65; // eased but still linear-ish
  return { strafe: (dx / len) * mag, forward: (-dy / len) * mag };
}
