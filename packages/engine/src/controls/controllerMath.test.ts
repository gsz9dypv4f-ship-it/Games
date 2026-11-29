import { describe, expect, it } from 'vitest';
import {
  applyLook, clampPitch, forwardFromYaw, joystickAxes, MAX_PITCH, rightFromYaw,
  smoothingFactor, stepVelocity, wishDirection, wrapAngle, angleDelta, DEFAULT_MOVE,
} from './controllerMath';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('directions', () => {
  it('yaw 0 looks down -Z with +X to the right', () => {
    const f = forwardFromYaw(0), r = rightFromYaw(0);
    close(f.x, 0); close(f.z, -1); close(r.x, 1); close(r.z, 0);
  });
  it('positive yaw turns left (counter-clockwise from above)', () => {
    const f = forwardFromYaw(Math.PI / 2);
    close(f.x, -1); close(f.z, 0);
  });
  it('normalises diagonal keyboard input but keeps analogue magnitude', () => {
    const d = wishDirection(1, 1, 0);
    close(Math.hypot(d.x, d.z), 1);
    const half = wishDirection(0, 0.5, 0);
    close(Math.hypot(half.x, half.z), 0.5);
  });
});

describe('velocity smoothing', () => {
  it('accelerates toward walk speed and converges', () => {
    let v = { x: 0, z: 0 };
    const wish = wishDirection(0, 1, 0);
    v = stepVelocity(v, wish, false, 1 / 60);
    expect(-v.z).toBeGreaterThan(0);
    expect(-v.z).toBeLessThan(DEFAULT_MOVE.walkSpeed);
    for (let i = 0; i < 300; i++) v = stepVelocity(v, wish, false, 1 / 60);
    close(-v.z, DEFAULT_MOVE.walkSpeed, 1e-3);
  });
  it('sprint is faster', () => {
    let v = { x: 0, z: 0 };
    for (let i = 0; i < 300; i++) v = stepVelocity(v, wishDirection(0, 1, 0), true, 1 / 60);
    close(-v.z, DEFAULT_MOVE.walkSpeed * DEFAULT_MOVE.sprintMultiplier, 1e-3);
  });
  it('damps to exactly zero when input is released', () => {
    let v = { x: 1, z: 1 };
    for (let i = 0; i < 300; i++) v = stepVelocity(v, { x: 0, z: 0 }, false, 1 / 60);
    expect(v).toEqual({ x: 0, z: 0 });
  });
  it('is frame-rate independent', () => {
    const run = (fps: number) => {
      let v = { x: 0, z: 0 };
      for (let i = 0; i < fps / 4; i++) v = stepVelocity(v, { x: 1, z: 0 }, false, 1 / fps);
      return v.x;
    };
    close(run(40), run(120), 1e-9);
    close(smoothingFactor(10, 0.5), 1 - Math.exp(-5));
  });
});

describe('look', () => {
  it('clamps pitch', () => {
    expect(clampPitch(10)).toBe(MAX_PITCH);
    expect(clampPitch(-10)).toBe(-MAX_PITCH);
    expect(applyLook(0, 0, 0, 100).pitch).toBe(-MAX_PITCH);
  });
  it('inverts Y when asked', () => {
    expect(applyLook(0, 0, 0, 0.1).pitch).toBeCloseTo(-0.1);
    expect(applyLook(0, 0, 0, 0.1, true).pitch).toBeCloseTo(0.1);
  });
  it('moving the mouse right turns right (yaw decreases)', () => {
    expect(applyLook(0, 0, 0.1, 0).yaw).toBeCloseTo(-0.1);
  });
  it('wraps angles to [-pi, pi)', () => {
    close(wrapAngle(3 * Math.PI), -Math.PI);
    close(angleDelta(Math.PI - 0.1, -Math.PI + 0.1), 0.2);
  });
});

describe('joystick', () => {
  it('has a dead zone', () => {
    expect(joystickAxes(2, 0, 60)).toEqual({ strafe: 0, forward: 0 });
  });
  it('full push up = full forward', () => {
    const a = joystickAxes(0, -60, 60);
    close(a.forward, 1); close(a.strafe, 0);
  });
  it('clamps beyond the radius', () => {
    const a = joystickAxes(200, 0, 60);
    close(a.strafe, 1);
  });
});
