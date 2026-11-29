import type { Capabilities } from '../capabilities';
import type { QualitySetting } from '../settings';

export type Tier = 'low' | 'high';

export interface TierSettings {
  tier: Tier;
  /** cap on renderer pixel ratio */
  maxPixelRatio: number;
  /** lowest dynamic resolution scale we'll drop to */
  minScale: number;
  bloom: boolean;
  /** fps the dynamic resolution tries to hold */
  targetFps: number;
  /** use the lighter (decimated) splat file */
  mobileAsset: boolean;
}

export function resolveTier(setting: QualitySetting, caps: Pick<Capabilities, 'lowPower' | 'isMobile' | 'devicePixelRatio' | 'deviceMemory'>): TierSettings {
  const tier: Tier = setting === 'auto' ? (caps.lowPower ? 'low' : 'high') : setting;
  // Phones always get the lighter file: iOS Safari kills tabs that use too much memory.
  const mobileAsset = caps.isMobile || (caps.deviceMemory !== undefined && caps.deviceMemory <= 4) || tier === 'low';
  const dpr = caps.devicePixelRatio || 1;
  if (tier === 'low') {
    return { tier, maxPixelRatio: Math.min(dpr, caps.isMobile ? 1.5 : 1), minScale: 0.5, bloom: false, targetFps: caps.isMobile ? 30 : 50, mobileAsset };
  }
  return { tier, maxPixelRatio: Math.min(dpr, caps.isMobile ? 2 : 1.75), minScale: 0.55, bloom: true, targetFps: caps.isMobile ? 30 : 58, mobileAsset };
}

/**
 * Dynamic resolution: watches frame times and nudges the render scale so
 * the frame rate stays near the target. Pure logic; caller applies `scale`.
 */
export class DynamicResolution {
  scale = 1;
  fps = 60;
  enabled = true;
  private acc = 0;
  private frames = 0;
  private goodStreak = 0;

  constructor(public targetFps: number, public minScale = 0.5, public maxScale = 1, public window = 1.0) {}

  /** Feed a frame's dt in seconds. Returns true when `scale` changed. */
  sample(dt: number): boolean {
    if (dt <= 0 || dt > 0.5) return false; // ignore tab switches / hitches
    this.acc += dt;
    this.frames++;
    if (this.acc < this.window) return false;
    this.fps = this.frames / this.acc;
    this.acc = 0;
    this.frames = 0;
    if (!this.enabled) return false;
    const before = this.scale;
    if (this.fps < this.targetFps * 0.9) {
      // drop faster the worse it is
      const ratio = this.fps / this.targetFps;
      this.scale = Math.max(this.minScale, this.scale * Math.max(0.75, Math.sqrt(ratio)));
      this.goodStreak = 0;
    } else if (this.fps >= this.targetFps * 0.98 || this.fps > 57) {
      // only climb back after sustained headroom, in small steps
      this.goodStreak++;
      if (this.goodStreak >= 2) this.scale = Math.min(this.maxScale, this.scale + 0.05);
    } else this.goodStreak = 0;
    this.scale = Math.round(this.scale * 100) / 100;
    return this.scale !== before;
  }
}
