// Model registry: which model each entity uses, built once per quality tier.
import type { CardId, Entity } from '@games/chaos-core';
import { buildParts, Kit, type BuiltPart, type Detail, type ModelDef } from './kit';
import { mainTowerParts, sideTowerParts } from './towers';
import { UNIT_MODELS, type UnitModelKind } from './units';

export { UNIT_MODELS, type UnitModelKind };

/** Units are drawn a bit bigger than their collision size so they read well on a phone. */
export const UNIT_VISUAL_SCALE = 1.3;

/** Which model an entity uses (mini-bots and small goos have their own). */
export function modelKind(e: Pick<Entity, 'card' | 'variant'>): UnitModelKind | null {
  if (e.variant === 'miniBot') return 'miniBot';
  if (e.variant === 'smallGoo') return 'smallGoo';
  return (e.card as UnitModelKind) ?? null;
}

/** The model shown on each card (spells have no unit model). */
export const CARD_MODEL: Partial<Record<CardId, UnitModelKind>> = {
  scrapBot: 'scrapBot', laserDrone: 'laserDrone', streetBrawler: 'streetBrawler', alienSwarm: 'alienSwarm', hacker: 'hacker',
  mechTitan: 'mechTitan', raptorRider: 'raptorRider', gooMonster: 'gooMonster', turret: 'turret',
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
