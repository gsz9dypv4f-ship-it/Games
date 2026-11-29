import * as THREE from 'three';
import { BlendFunction, Effect } from 'postprocessing';

const fragment = /* glsl */ `
uniform vec3 fogColor;
uniform float strength;   // 0..1, already includes how visible the fog point is
uniform vec2 fogScreen;   // where the fog's centre is on screen (uv), may be off-screen
uniform float spread;     // how far across the screen the haze reaches

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float d = distance(uv, fogScreen);
  float f = strength * (1.0 - smoothstep(0.0, spread, d));
  outputColor = vec4(mix(inputColor.rgb, fogColor, clamp(f, 0.0, 0.85)), inputColor.a);
}
`;

/**
 * A gentle haze towards one spot in the room (e.g. an unscanned corner), so a
 * gap reads as "in shadow" rather than missing. Screen-space, so it also works
 * on Gaussian splats (which don't write depth). Call track(camera) every frame.
 */
export class DirectionalFogEffect extends Effect {
  amount: number;
  readonly center = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();

  constructor(opts: { color: THREE.ColorRepresentation; center: [number, number, number]; amount: number }) {
    super('DirectionalFogEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['fogColor', new THREE.Uniform(new THREE.Color(opts.color))],
        ['strength', new THREE.Uniform(0)],
        ['fogScreen', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['spread', new THREE.Uniform(0.9)],
      ]),
    });
    this.amount = opts.amount;
    this.center.fromArray(opts.center);
  }

  setColor(c: THREE.ColorRepresentation) {
    (this.uniforms.get('fogColor')!.value as THREE.Color).set(c);
  }

  track(camera: THREE.PerspectiveCamera) {
    const toFog = this.tmp.copy(this.center).sub(camera.position);
    const dist = toFog.length();
    camera.getWorldDirection(this.fwd);
    const facing = THREE.MathUtils.clamp(toFog.normalize().dot(this.fwd), -1, 1);
    // stronger when facing it and when close to it
    const visible = THREE.MathUtils.smoothstep(facing, -0.2, 0.6);
    const near = 1 - THREE.MathUtils.smoothstep(dist, 1.0, 5.0);
    this.uniforms.get('strength')!.value = this.amount * visible * (0.45 + 0.55 * near);
    // project to screen; clamp so an off-screen point still tints that side
    const p = this.tmp.copy(this.center).project(camera);
    const behind = facing < 0;
    const sx = THREE.MathUtils.clamp(behind ? -p.x : p.x, -1.6, 1.6);
    const sy = THREE.MathUtils.clamp(behind ? -p.y : p.y, -1.6, 1.6);
    (this.uniforms.get('fogScreen')!.value as THREE.Vector2).set(sx * 0.5 + 0.5, sy * 0.5 + 0.5);
  }
}
