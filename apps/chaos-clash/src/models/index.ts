// Model registry: which model each entity uses, built once per quality tier.
import type { CardId, Entity } from '@games/chaos-core';
import { buildParts, Kit, type BuiltPart, type Detail, type ModelDef } from './kit';
import { mainTowerParts, sideTowerParts } from './towers';
import { UNIT_MODELS, type UnitModelKind } from './units';

export { UNIT_MODELS, type UnitModelKind };

/** Units are drawn bigger than their collision size so they read well on a
 *  phone (about 1.6x the Phase 2 size). Tuned per model so big units (Titan,
 *  Goo) don't swallow the lane and the six swarm aliens don't pile up. */
export const UNIT_VISUAL_SCALE = 2.0;
const VISUAL: Partial<Record<UnitModelKind, number>> = {
  streetBrawler: 1.75, hacker: 1.6, raptorRider: 2.15, mechTitan: 1.44, gooMonster: 1.75, smallGoo: 1.75,
  // small units are drawn a bit bigger again so they're easy to spot on a phone
  alienSwarm: 2.15, laserDrone: 2.4, miniBot: 2.3, turret: 1.75,
  ratPack: 2.2, rocketKid: 2.0, teslaCoil: 1.75, cyberYeti: 1.5, octoOverlord: 1.6, junkGolem: 1.45,
};
export function visualScale(kind: UnitModelKind): number {
  return VISUAL[kind] ?? UNIT_VISUAL_SCALE;
}

/** Which model an entity uses (mini-bots and small goos have their own). */
export function modelKind(e: Pick<Entity, 'card' | 'variant'>): UnitModelKind | null {
  if (e.variant === 'miniBot') return 'miniBot';
  if (e.variant === 'smallGoo') return 'smallGoo';
  // cards drawn from a model file (GOD scans etc.) have no code-built model
  return e.card && e.card in UNIT_MODELS ? (e.card as UnitModelKind) : null;
}

/** The model shown on each card (spells have no unit model). */
export const CARD_MODEL: Partial<Record<CardId, UnitModelKind>> = {
  scrapBot: 'scrapBot', laserDrone: 'laserDrone', streetBrawler: 'streetBrawler', alienSwarm: 'alienSwarm', hacker: 'hacker',
  mechTitan: 'mechTitan', raptorRider: 'raptorRider', gooMonster: 'gooMonster', turret: 'turret',
  ratPack: 'ratPack', rocketKid: 'rocketKid', teslaCoil: 'teslaCoil', cyberYeti: 'cyberYeti', octoOverlord: 'octoOverlord', junkGolem: 'junkGolem',
};

const cache = new Map<string, BuiltPart[]>();

export function builtUnit(kind: UnitModelKind, detail: Detail): BuiltPart[] {
  const key = `${kind}:${detail}`;
  let parts = cache.get(key);
  if (!parts) {
    // mini variants share the parent's geometry
    const base = kind === 'miniBot' ? 'scrapBot' : kind === 'smallGoo' ? 'gooMonster' : kind;
    const baseKey = `${base}:${detail}`;
    parts = cache.get(baseKey) ?? buildParts(UNIT_MODELS[base].build(new Kit(detail)));
    cache.set(baseKey, parts);
    cache.set(key, parts);
  }
  return parts;
}

export function builtTower(type: 'main' | 'side', detail: Detail): BuiltPart[] {
  const key = `tower-${type}:${detail}`;
  let parts = cache.get(key);
  if (!parts) {
    parts = buildParts((type === 'main' ? mainTowerParts : sideTowerParts)(new Kit(detail)));
    cache.set(key, parts);
  }
  return parts;
}

export function unitDef(kind: UnitModelKind): ModelDef {
  return UNIT_MODELS[kind];
}
