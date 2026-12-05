// The optimised scanned models (scripts/build-models.mjs output): all 14 present,
// both levels of detail, inside their triangle budgets, small, and rigged.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = new URL('../../public/models/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8')) as Record<string, { rig: string; sourceBytes: number; high: { file: string; tris: number; bytes: number; rig: Record<string, number[]> }; low: { file: string; tris: number; bytes: number } }>;
const BUDGET: Record<string, [number, number]> = {
  scrapBot: [10500, 4400], streetBrawler: [10500, 4400], hacker: [10500, 4400], mechTitan: [16800, 6600], raptorRider: [12600, 5500],
  laserDrone: [8400, 3300], alienSwarm: [3150, 1300], gooMonster: [8400, 3300], turret: [12600, 5500], sideTower: [16800, 6600], mainTower: [18900, 7700],
  stormWyrm: [18900, 7350], voidColossus: [16800, 6300], ravenQueen: [12600, 5250],
};

describe('scanned models', () => {
  it('all 14 models, two levels of detail each, inside their budgets', () => {
    expect(Object.keys(manifest).sort()).toEqual(Object.keys(BUDGET).sort());
    for (const [kind, m] of Object.entries(manifest)) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size).toBe(m[lv].bytes);
      }
      expect(m.high.tris).toBeLessThanOrEqual(BUDGET[kind][0]);
      expect(m.low.tris).toBeLessThanOrEqual(BUDGET[kind][1]);
      expect(m.low.tris).toBeLessThan(m.high.tris);
      // much smaller than the 3-6 MB sources (Blender models also carry a skeleton, skin weights and 7 clips: a fixed cap)
      if ((m as { pipeline?: string }).pipeline === 'blender') { expect(m.high.bytes, kind).toBeLessThan(1_000_000); expect(m.low.bytes, kind).toBeLessThan(450_000); }
      else expect(m.high.bytes).toBeLessThan(m.sourceBytes / 6);
      expect(m.low.bytes).toBeLessThan(m.high.bytes);
    }
  });
  it('humanoids have legs, arms and a head; the raptor a tail; the drone four rotors; turret / towers an aiming head', () => {
    for (const k of ['scrapBot', 'streetBrawler', 'hacker', 'mechTitan', 'voidColossus', 'ravenQueen']) expect(Object.keys(manifest[k].high.rig).sort()).toEqual(['armL', 'armR', 'head', 'legL', 'legR']);
    expect(Object.keys(manifest.raptorRider.high.rig).sort()).toEqual(['head', 'legL', 'legR', 'tail']);
    expect(Object.keys(manifest.laserDrone.high.rig).sort()).toEqual(['rotor0', 'rotor1', 'rotor2', 'rotor3']);
    for (const k of ['turret', 'sideTower', 'mainTower']) expect(Object.keys(manifest[k].high.rig)).toEqual(['head']);
    // pivots are inside the normalised model (height 1, facing +Z)
    for (const m of Object.values(manifest)) for (const p of Object.values(m.high.rig)) { expect(p[1]).toBeGreaterThanOrEqual(0); expect(p[1]).toBeLessThanOrEqual(1); }
  });
});

describe('Blender-made models (tools/blender)', () => {
  const blender = Object.entries(manifest as Record<string, { pipeline?: string; rig: string; art?: string; anim?: { fps: number; stride: number; impact: number; clips: Record<string, { frames: number; loop: boolean }> } }>).filter(([, m]) => m.pipeline === 'blender');
  it('the Street Brawler is one of them', () => expect(blender.map(([k]) => k)).toContain('streetBrawler'));
  it('each has a skeleton, every clip, a stride, an impact moment and its card picture', () => {
    for (const [kind, m] of blender) {
      expect(m.rig, kind).toBe('skinned');
      expect(Object.keys(m.anim!.clips).sort(), kind).toEqual(expect.arrayContaining(['attack', 'death', 'deploy', 'hit', 'idle', 'walk']));
      expect(m.anim!.clips.idle.loop && m.anim!.clips.walk.loop && !m.anim!.clips.death.loop, kind).toBe(true);
      expect(m.anim!.stride, kind).toBeGreaterThan(0.05);
      expect(m.anim!.impact, kind).toBeGreaterThan(0.1);
      expect(m.anim!.impact, kind).toBeLessThan((m.anim!.clips.attack.frames - 1) / m.anim!.fps);
      expect(existsSync(new URL(m.art!, DIR)), kind).toBe(true);
    }
  });
});
