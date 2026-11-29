import * as THREE from 'three';
import {
  BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';

export interface PostFXOptions {
  bloom: boolean;
}

export const TONE_MAPPING_MODES = {
  'Neutral (recommended)': ToneMappingMode.NEUTRAL,
  'AgX': ToneMappingMode.AGX,
  'ACES': ToneMappingMode.ACES_FILMIC,
  'Linear (none)': ToneMappingMode.LINEAR,
} as const;

/**
 * Subtle bloom + vignette + tone mapping (pmndrs/postprocessing).
 *
 * Tone mapping: scans are already "photographed" colours, so heavy filmic
 * curves wash them out. Khronos PBR Neutral keeps everything below ~80%
 * brightness untouched and only rolls off the brightest highlights.
 * When effects are off we render directly with no tone mapping at all.
 */
export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: BloomEffect;
  readonly vignette: VignetteEffect;
  readonly toneMapping: ToneMappingEffect;
  private pass: EffectPass;
  private bloomOn: boolean;
  private fog: Effect | null = null;
  enabled = true;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    opts: PostFXOptions,
  ) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.82,
      luminanceSmoothing: 0.2,
      intensity: 0.35,
      radius: 0.65,
    });
    this.vignette = new VignetteEffect({ offset: 0.32, darkness: 0.42 });
    this.toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    this.bloomOn = opts.bloom;
    this.pass = this.buildPass();
    this.composer.addPass(this.pass);
  }

  private buildPass(): EffectPass {
    const effects: Effect[] = [];
    if (this.bloomOn) effects.push(this.bloom);
    if (this.fog) effects.push(this.fog);
    effects.push(this.vignette, this.toneMapping);
    return new EffectPass(this.camera, ...effects);
  }

  setBloom(on: boolean) {
    if (on === this.bloomOn) return;
    this.bloomOn = on;
    this.rebuild();
  }

  /** Add/remove an extra effect (e.g. DirectionalFogEffect) before vignette + tone mapping. */
  setFog(effect: Effect | null) {
    if (effect === this.fog) return;
    this.fog = effect;
    this.rebuild();
  }

  private rebuild() {
    this.composer.removePass(this.pass);
    this.pass.dispose();
    this.pass = this.buildPass();
    this.composer.addPass(this.pass);
  }

  get bloomEnabled() {
    return this.bloomOn;
  }

  setSize(w: number, h: number) {
    this.composer.setSize(w, h, false);
  }

  render(dt: number) {
    if (this.enabled) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.composer.dispose();
  }
}
