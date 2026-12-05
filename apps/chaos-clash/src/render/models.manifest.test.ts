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
      // much smaller than the 3-4 MB sources
      expect(m.high.bytes).toBeLessThan(m.sourceBytes / 6);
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
