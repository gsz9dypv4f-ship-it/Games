// Update D: troops are drawn 1.5x bigger on screen (the arena, the camera and the
// collision circles stay the same). The model's base is sized to its footprint.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CARDS } from '@games/chaos-core';
import { builtUnit, unitDef, type UnitModelKind } from '../models';
import { DRAW_SCALE, HOVER_SCALE, hoverOf, unitScale } from './unitSize';

/** the model's footprint in the world at its draw scale (geometric mean of width and depth) */
function worldFoot(kind: UnitModelKind, radius: number) {
  const box = new THREE.Box3();
  for (const p of builtUnit(kind, 'low')) for (const g of [p.lit[0], p.glow[0]]) { if (g) { g.computeBoundingBox(); box.union(g.boundingBox!); } }
  return Math.sqrt((box.max.x - box.min.x) * (box.max.z - box.min.z)) * unitScale(kind, radius);
}

describe('troop size on screen', () => {
  it('every troop is 1.5x its old size: the base covers 1.5x its collision footprint fit', () => {
    expect(DRAW_SCALE).toBe(1.5);
    for (const kind of ['scrapBot', 'streetBrawler', 'mechTitan', 'woollyMammoth', 'boomBox', 'phoenix'] as UnitModelKind[]) {
      const r = (CARDS as Record<string, { unit?: { radius: number } }>)[kind].unit!.radius;
      const fit = Math.max(0.62, 2 * r * 1.3);
      expect(worldFoot(kind, r) / fit, kind).toBeCloseTo(1.5, 2);
    }
  });

  it('heights (where health bars sit) and flyer heights grow with it', () => {
    // (unitHeight = unitScale x model height for built-in models; unitScale carries DRAW_SCALE)
    expect(hoverOf('phoenix')).toBeCloseTo((unitDef('phoenix').hover ?? 0) * HOVER_SCALE, 6);
    expect(hoverOf('scrapBot')).toBe(0);
  });

  it('gameplay is unchanged: collision circles are the card values', () => {
    expect(CARDS.scrapBot.unit!.radius).toBe(0.4);
    expect(CARDS.mechTitan.unit!.radius).toBe(0.9);
  });
});
