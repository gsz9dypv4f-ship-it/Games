// The optimised 3D models in public/models: the scans (scripts/build-models.mjs), the artist's
// rigged units (scripts/pack-astra-units.mjs) and the procedural Blender models of the GOD cards
// (tools/blender + scripts/pack-blender-models.mjs). Both levels of detail, inside their triangle
// budgets (docs/art-specs.md), small, and rigged.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = new URL('../../public/models/', import.meta.url);
type Level = { file: string; tris: number; bytes: number; rig: Record<string, number[]>; bones?: number };
type Entry = {
  rig: string; sourceBytes: number; high: Level; low: Level; pipeline?: string; heightK?: number; sharedRig?: boolean;
  anim?: { fps: number; stride: number; impact: number; impactAlt?: number; altUse?: string; clips: Record<string, { frames: number; loop: boolean }> };
};
const manifest = JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8')) as Record<string, Entry>;

// ---- scans (Tripo, auto-rigged) ----
const BUDGET: Record<string, [number, number]> = {
  hacker: [10500, 4400], raptorRider: [12600, 5500],
  alienSwarm: [3150, 1300], gooMonster: [8400, 3300], sideTower: [16800, 6600], mainTower: [18900, 7700],
  stormWyrm: [18900, 7350],
};
const scans = Object.entries(manifest).filter(([, m]) => m.pipeline === undefined);

describe('scanned models', () => {
  it('the stock scans, two levels of detail each, inside their budgets', () => {
    expect(scans.map(([k]) => k).sort()).toEqual(Object.keys(BUDGET).sort());
    for (const [kind, m] of scans) {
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
  it('humanoids have legs, arms and a head; the raptor a tail; towers an aiming head', () => {
    expect(Object.keys(manifest.hacker.high.rig).sort()).toEqual(['armL', 'armR', 'head', 'legL', 'legR']);
    expect(Object.keys(manifest.raptorRider.high.rig).sort()).toEqual(['head', 'legL', 'legR', 'tail']);
    for (const k of ['sideTower', 'mainTower']) expect(Object.keys(manifest[k].high.rig)).toEqual(['head']);
    // pivots are inside the normalised model (height 1, facing +Z)
    for (const [, m] of scans) for (const p of Object.values(m.high.rig)) { expect(p[1]).toBeGreaterThanOrEqual(0); expect(p[1]).toBeLessThanOrEqual(1); }
  });
});

// ---- Astra's rigged units ----
/** docs/art-specs.md triangle budgets (high / low) */
const CLASS = { troop: [10000, 4000], swarm: [3000, 1200], medium: [12000, 5000], giant: [16000, 6000] } as const;
const ASTRA_CLASS: Record<string, keyof typeof CLASS> = {
  riftjawLeviathan: 'giant', pinballPunk: 'troop', grudgeGorilla: 'troop', wreckingDuchess: 'medium', mimicMuncher: 'troop', boomerangBakery: 'medium',
  mechTitan: 'giant', scrapBot: 'troop', laserDrone: 'troop', streetBrawler: 'troop', turret: 'medium', teslaCoil: 'medium', cyberYeti: 'giant',
  junkGolem: 'giant', voidColossus: 'giant', ravenQueen: 'medium', mechaShark: 'troop', ninjaFrog: 'troop', boomBox: 'medium',
  woollyMammoth: 'giant', thunderRhino: 'medium', mushroomMob: 'swarm', mirrorKnight: 'troop', snowballRoller: 'troop', lanternGhost: 'troop',
};
/** known overages, reported to the artist: the Thunder Rhino's high model is 12,580 triangles
 *  (4.8% over the 12,000 mount budget; art-specs allows ~5% for a Mythic / heavy unit) */
const OVER: Record<string, number> = { thunderRhino: 12580 };
const astra = Object.entries(manifest).filter(([, m]) => m.pipeline === 'astra');
const roster = JSON.parse(readFileSync(new URL('../../art-astra/review/roster/roster-assets.json', import.meta.url), 'utf8')) as { models: { id: string; selection: string }[] };

describe("Astra's rigged units (art-astra/units)", () => {
  it('exactly the units the roster review approved for new art', () => {
    const approved = roster.models.filter((m) => m.selection === 'art').map((m) => m.id).sort();
    expect(astra.map(([k]) => k).sort()).toEqual(approved);
    expect(Object.keys(ASTRA_CLASS).sort()).toEqual(approved);
  });
  it('both levels of detail, inside the art-spec budgets, small', () => {
    for (const [kind, m] of astra) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size, `${kind} ${lv}`).toBe(m[lv].bytes);
      }
      const [hi, lo] = CLASS[ASTRA_CLASS[kind]];
      expect(m.high.tris, kind).toBeLessThanOrEqual(OVER[kind] ?? hi);
      expect(m.low.tris, kind).toBeLessThanOrEqual(lo);
      expect(m.low.tris, kind).toBeLessThan(m.high.tris);
      // a skeleton, skin weights and 6-7 clips ride along: a fixed cap rather than a share of the source
      expect(m.high.bytes, kind).toBeLessThan(800_000);
      expect(m.low.bytes, kind).toBeLessThan(400_000);
      expect(m.low.bytes, kind).toBeLessThan(m.high.bytes);
    }
  });
  it('each has a skeleton shared by both levels, every clip, a contact moment and its on-screen height', () => {
    for (const [kind, m] of astra) {
      expect(m.rig, kind).toBe('skinned');
      expect(m.sharedRig, kind).toBe(true);
      expect(m.high.bones, kind).toBeGreaterThan(3);
      const a = m.anim!;
      expect(Object.keys(a.clips), kind).toEqual(expect.arrayContaining(['attack', 'death', 'deploy', 'hit', 'idle', 'walk']));
      expect(a.clips.idle.loop && a.clips.walk.loop && !a.clips.death.loop && !a.clips.attack.loop, kind).toBe(true);
      expect(a.stride, kind).toBeGreaterThanOrEqual(0);
      expect(a.impact, kind).toBeGreaterThan(0.1);
      expect(a.impact, kind).toBeLessThan((a.clips.attack.frames - 1) / a.fps);
      if (a.altUse) { expect(a.clips.attack_alt, kind).toBeDefined(); expect(a.impactAlt!, kind).toBeLessThan((a.clips.attack_alt.frames - 1) / a.fps); }
      expect(m.heightK, kind).toBeGreaterThan(0.5);
      expect(m.heightK, kind).toBeLessThan(2.5);
    }
  });
  it('the README contact frames are used where Astra gave them', () => {
    expect(manifest.mechTitan.anim!.impact).toBeCloseTo(15 / 30);
    expect(manifest.mechTitan.heightK).toBeCloseTo(1.5519643193, 8);
    expect(manifest.cyberYeti.anim!.impact).toBeCloseTo(14 / 30);
    expect(manifest.streetBrawler.anim!.impact).toBeCloseTo(9 / 30);
    expect(manifest.scrapBot.anim!.stride).toBe(0.14);
    expect(manifest.thunderRhino.anim!.altUse).toBe('charge');
  });
});

// ---- the GOD cards' procedural Blender models ----
/** per card: [high, low] triangle budget */
const BLENDER_BUDGET: Record<string, [number, number]> = { reactorRex: [16000, 6000] };
const blender = Object.entries(manifest).filter(([, m]) => m.pipeline === 'blender');

describe('procedural Blender models (GOD cards)', () => {
  it('exactly the GOD cards, both levels inside their budgets, small', () => {
    expect(blender.map(([k]) => k).sort()).toEqual(Object.keys(BLENDER_BUDGET).sort());
    for (const [kind, m] of blender) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size, `${kind} ${lv}`).toBe(m[lv].bytes);
      }
      expect(m.high.tris, kind).toBeLessThanOrEqual(BLENDER_BUDGET[kind][0]);
      expect(m.low.tris, kind).toBeLessThanOrEqual(BLENDER_BUDGET[kind][1]);
      expect(m.low.tris, kind).toBeLessThan(m.high.tris);
      expect(m.high.bytes, kind).toBeLessThan(1_000_000);
      expect(m.low.bytes, kind).toBeLessThan(m.high.bytes);
    }
  });
  it('a shared skeleton, every clip (the stomp both ways), a contact moment and its on-screen height', () => {
    for (const [kind, m] of blender) {
      expect(m.rig, kind).toBe('skinned');
      expect(m.sharedRig, kind).toBe(true);
      expect(m.high.bones, kind).toBeGreaterThan(3);
      const a = m.anim!;
      expect(Object.keys(a.clips), kind).toEqual(expect.arrayContaining(['attack', 'attack_alt', 'death', 'deploy', 'hit', 'idle', 'walk']));
      expect(a.clips.idle.loop && a.clips.walk.loop && !a.clips.death.loop && !a.clips.attack.loop, kind).toBe(true);
      expect(a.stride, kind).toBeGreaterThan(0);
      expect(a.impact, kind).toBeGreaterThan(0.1);
      expect(a.impact, kind).toBeLessThan((a.clips.attack.frames - 1) / a.fps);
      expect(a.altUse, kind).toBe('alternate');
      expect(a.impactAlt!, kind).toBeLessThan((a.clips.attack_alt.frames - 1) / a.fps);
      expect(m.heightK, kind).toBeGreaterThan(0.5);
      expect(m.heightK, kind).toBeLessThan(2.5);
    }
  });
  it('Reactor Rex is drawn about as big as the Void Colossus', () => {
    // footprint radius 1.3 vs 1.25 (chaos-core): the same drawn height within 5%
    const rex = 1.3 * manifest.reactorRex.heightK!, vc = 1.25 * manifest.voidColossus.heightK!;
    expect(Math.abs(rex / vc - 1)).toBeLessThan(0.05);
  });
});
