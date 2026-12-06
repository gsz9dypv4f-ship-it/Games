// Every card must have a 3D model (or a spell emblem for its card art) and
// working animations. Runs in node: models only use core three.js.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS } from '@games/chaos-core';
import { builtTower, builtUnit, CARD_MODEL, modelKind, unitDef, UNIT_MODELS, type UnitModelKind } from './index';
import type { AnimState, PartPose } from './kit';
import { spellGroup } from '../render/cardArt';

const tris = (parts: ReturnType<typeof builtUnit>, team: 0 | 1) =>
  parts.reduce((n, p) => n + [p.lit[team], p.glow[team]].reduce((m, g) => m + (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0), 0), 0);

function colorsOf(parts: ReturnType<typeof builtUnit>, team: 0 | 1): string {
  return parts.map((p) => [p.lit[team], p.glow[team]].map((g) => (g ? Array.from(g.attributes.color.array as Float32Array).map((v) => v.toFixed(2)).join() : '')).join('|')).join('#');
}

describe('card models', () => {
  for (const id of CARD_IDS) {
    const def = CARDS[id];
    it(`${id} has a model or emblem for its card art`, () => {
      if (def.kind === 'spell') {
        const g = spellGroup(id);
        expect(g.children.length).toBeGreaterThan(0);
        return;
      }
      const kind = CARD_MODEL[id];
      // A directly loaded skinned model does not need a duplicate code-built mesh.
      if (!kind && def.model) {
        for (const file of [def.model.file, def.model.lowFile]) {
          expect(file, id + ' needs both authored LODs').toMatch(/^models\/.+\.glb$/);
          expect(existsSync(new URL('../../public/' + file, import.meta.url)), String(file)).toBe(true);
        }
        return;
      }
      expect(kind, `${id} needs a model`).toBeDefined();
      expect(modelKind({ card: id, variant: 'normal' })).toBe(kind);
    });
  }

  for (const kind of Object.keys(UNIT_MODELS) as UnitModelKind[]) {
    describe(kind, () => {
      const def = unitDef(kind);
      it('builds for both teams at both detail levels', () => {
        for (const detail of ['low', 'high'] as const) {
          const parts = builtUnit(kind, detail);
          expect(parts.length).toBeGreaterThan(0);
          for (const team of [0, 1] as const) {
            expect(parts.some((p) => p.lit[team] || p.glow[team])).toBe(true);
            for (const p of parts) for (const g of [p.lit[team], p.glow[team]]) {
              if (!g) continue;
              expect(g.attributes.position.count).toBeGreaterThan(0);
              expect(g.attributes.color, `${kind}.${p.name} needs vertex colours`).toBeDefined();
            }
          }
          // team colours really differ (blue vs red panels / lights)
          expect(colorsOf(parts, 0)).not.toBe(colorsOf(parts, 1));
        }
        // the low tier is never heavier than the high tier, and stays phone-friendly
        expect(tris(builtUnit(kind, 'low'), 0)).toBeLessThanOrEqual(tris(builtUnit(kind, 'high'), 0));
        // the Storm Wyrm is the biggest creature (big wings): a little more room
        expect(tris(builtUnit(kind, 'high'), 0)).toBeLessThan(kind === 'alienSwarm' ? 8500 : kind === 'stormWyrm' || kind === 'smallWyrm' ? 15000 : 12000);
        expect(tris(builtUnit(kind, 'low'), 0)).toBeLessThan(kind === 'alienSwarm' ? 3000 : 6000);
      });

      it('animates: idle, move, attack, deploy, special all give finite poses', () => {
        const names = new Set(builtUnit(kind, 'high').map((p) => p.name));
        let posed = 0;
        for (const st of [
          { age: 2, phase: 0, move: 0, attack: 99, time: 3.1, seed: 0.3, deploy: 1, special: false },
          { age: 2, phase: 1.7, move: 1, attack: 99, time: 4.2, seed: 0.6, deploy: 1, special: false },
          { age: 2, phase: 2.2, move: 0, attack: 0.1, time: 5.3, seed: 0.1, deploy: 1, special: false },
          { age: 0.1, phase: 0, move: 0, attack: 99, time: 0.1, seed: 0.9, deploy: 0.2, special: false },
          { age: 3, phase: 4, move: 1, attack: 99, time: 6, seed: 0.5, deploy: 1, special: true },
        ] satisfies AnimState[]) {
          const out: Record<string, PartPose> = {};
          def.anim(st, out);
          for (const [part, pose] of Object.entries(out)) {
            expect(names.has(part), `${kind} animates unknown part "${part}"`).toBe(true);
            for (const v of Object.values(pose)) expect(Number.isFinite(v)).toBe(true);
            posed++;
          }
        }
        expect(posed, `${kind} needs animations`).toBeGreaterThan(0);
        // walking must actually move something compared to standing still
        const idle: Record<string, PartPose> = {}, walk: Record<string, PartPose> = {};
        def.anim({ age: 2, phase: 0.8, move: 0, attack: 99, time: 2, seed: 0.5, deploy: 1, special: false }, idle);
        def.anim({ age: 2, phase: 0.8, move: 1, attack: 99, time: 2, seed: 0.5, deploy: 1, special: false }, walk);
        if (kind !== 'turret' && kind !== 'teslaCoil' && kind !== 'bubbleCannon' && kind !== 'boomBox' && kind !== 'phoenixEgg' && kind !== 'skyHarpoon' && kind !== 'beehive') expect(JSON.stringify(walk)).not.toBe(JSON.stringify(idle)); // buildings don't walk
      });

      it('has a death effect and debris colours', () => {
        expect(['shatter', 'splat', 'pop', 'poof']).toContain(def.death);
        expect(def.debris.length).toBeGreaterThan(0);
        expect(def.height).toBeGreaterThan(0);
        expect(def.scale).toBeGreaterThan(0);
      });
    });
  }

  it('towers build for both teams', () => {
    for (const type of ['main', 'side'] as const) for (const detail of ['low', 'high'] as const) {
      const parts = builtTower(type, detail);
      expect(parts.length).toBeGreaterThan(1);
      expect(colorsOf(parts, 0)).not.toBe(colorsOf(parts, 1));
    }
  });
});
