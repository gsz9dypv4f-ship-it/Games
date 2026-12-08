import { isAlternatePalette } from '../accessibility';
// Model registry: which model each entity uses, built once per quality tier.
import type { CardId, Entity } from '@games/chaos-core';
import { buildParts, Kit, type BuiltPart, type Detail, type ModelDef } from './kit';
import { mainTowerParts, sideTowerParts } from './towers';
import { FRONTIER_UNIT_MODELS, UNIT_MODELS, type UnitModelKind } from './units';

export { UNIT_MODELS, type UnitModelKind };
// Keep an inexpensive built-in fallback for existing roster units with lazy art.
export const LAZY_ROSTER_REPLACEMENTS: ReadonlySet<string> = new Set(['skateGoblins', 'pogoBot', 'rocketKid', 'fireflyDrones', 'beehive', 'bubbleCannon']);
export const DECK_ONLY_MODEL_IDS: ReadonlySet<string> = new Set([...Object.keys(FRONTIER_UNIT_MODELS), 'phoenix', 'sabreTooth', 'jetpackChimp', 'graffitiKid']);
export const FRONTIER_MODEL_IDS: ReadonlySet<string> = new Set([...DECK_ONLY_MODEL_IDS, ...LAZY_ROSTER_REPLACEMENTS]);

/** Units are drawn bigger than their collision size so they read well on a
 *  phone (about 1.6x the Phase 2 size). Tuned per model so big units (Titan,
 *  Goo) don't swallow the lane and the six swarm aliens don't pile up. */
/** Which model an entity uses (mini-bots and small goos have their own). */
export function modelKind(e: Pick<Entity, 'card' | 'variant'>): UnitModelKind | null {
  if (e.variant === 'miniBot') return 'miniBot';
  if (e.variant === 'smallGoo') return 'smallGoo';
  if (e.variant === 'smallWyrm') return 'smallWyrm';
  if (e.variant === 'raven') return 'raven';
  if (e.variant === 'bee') return 'bee';
  if (e.variant === 'voidShard') return 'voidShard';
  if (e.variant === 'phoenixEgg') return 'phoenixEgg';
  // cards drawn from a model file (GOD scans etc.) have no code-built model
  return e.card && e.card in UNIT_MODELS ? (e.card as UnitModelKind) : null;
}

/** The model shown on each card (spells have no unit model). */
export const CARD_MODEL: Partial<Record<CardId, UnitModelKind>> = {
  scrapBot: 'scrapBot', laserDrone: 'laserDrone', streetBrawler: 'streetBrawler', alienSwarm: 'alienSwarm', hacker: 'hacker',
  mechTitan: 'mechTitan', raptorRider: 'raptorRider', gooMonster: 'gooMonster', turret: 'turret',
  ratPack: 'ratPack', rocketKid: 'rocketKid', teslaCoil: 'teslaCoil', cyberYeti: 'cyberYeti', octoOverlord: 'octoOverlord', junkGolem: 'junkGolem',
  stormWyrm: 'stormWyrm',
  voidColossus: 'voidColossus', ravenQueen: 'ravenQueen', mechaShark: 'mechaShark', graffitiKid: 'graffitiKid',
  skateGoblins: 'skateGoblins', bubbleCannon: 'bubbleCannon', fireflyDrones: 'fireflyDrones', pogoBot: 'pogoBot',
  sabreTooth: 'sabreTooth', ninjaFrog: 'ninjaFrog', boomBox: 'boomBox', jetpackChimp: 'jetpackChimp', woollyMammoth: 'woollyMammoth', thunderRhino: 'thunderRhino', phoenix: 'phoenix',
  riftjawLeviathan: 'riftjawLeviathan', pinballPunk: 'pinballPunk', grudgeGorilla: 'grudgeGorilla', wreckingDuchess: 'wreckingDuchess',
  mimicMuncher: 'mimicMuncher', boomerangBakery: 'boomerangBakery',
  mushroomMob: 'mushroomMob', skyHarpoon: 'skyHarpoon', mirrorKnight: 'mirrorKnight', snowballRoller: 'snowballRoller', lanternGhost: 'lanternGhost', beehive: 'beehive',
  sneakquake:'sneakquake', bumperworks:'bumperworks',whistleworks:'whistleworks',lidLarcenists:'lidLarcenists',
  bellhopBehemoth:'bellhopBehemoth',mutinyMoon:'mutinyMoon',jetRinkCourier:'jetRinkCourier',
  zeppelinZapper:'zeppelinZapper',theGrandBrass:'theGrandBrass',
  // the GOD card (registered by chaos-core's godCards.ts, outside the static CardId union)
  ['reactorRex' as CardId]: 'reactorRex',
  ['titan' as CardId]: 'titan',
};

const cache = new Map<string, BuiltPart[]>();

export function builtUnit(kind: UnitModelKind, detail: Detail): BuiltPart[] {
  const key = `${kind}:${detail}:${+isAlternatePalette()}`;
  let parts = cache.get(key);
  if (!parts) {
    // mini variants share the parent's geometry
    const base = kind === 'miniBot' ? 'scrapBot' : kind === 'smallGoo' ? 'gooMonster' : kind === 'smallWyrm' ? 'stormWyrm' : kind;
    const baseKey = `${base}:${detail}:${+isAlternatePalette()}`;
    parts = cache.get(baseKey) ?? buildParts(UNIT_MODELS[base].build(new Kit(detail)));
    cache.set(baseKey, parts);
    cache.set(key, parts);
  }
  return parts;
}

export function builtTower(type: 'main' | 'side', detail: Detail): BuiltPart[] {
  const key = `tower-${type}:${detail}:${+isAlternatePalette()}`;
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
