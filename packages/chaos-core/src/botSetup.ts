// Who you fight in "Battle vs Bot": skill, deck, card levels, tower level and
// name, all picked from your trophies and one seed (same seed = same bot).
// The numbers to tweak live in botTiers.ts.
import { CARD_IDS, CARDS, deckProblem, LEVELS, type CardId } from './balance';
import { BOT_TIERS, TOP_TROPHIES, TUTORIAL_SKILL, type BotSkill, type BotTier } from './botTiers';
import { ARENAS, arenaIndex, PLAYER_MAX_LEVEL } from './economy';
import { NEXT_CARD_IDS } from './expansionNextCatalogue';
import { Rng } from './rng';

// ------------------------------------------------------------------ skill

/** the tier for a trophy count and how far through its arena you are (0..1) */
export function botTierAt(trophies: number): { tier: BotTier; index: number; t: number } {
  // Frontier presentation/progression must not alter signed bot match
  // reconstruction; higher trophies retain the final calibrated Lab opponent.
  const index = Math.min(arenaIndex(Math.max(0, trophies)),BOT_TIERS.length-1);
  const from = ARENAS[index].trophies;
  const to = index + 1 < BOT_TIERS.length ? ARENAS[index + 1].trophies : TOP_TROPHIES;
  const t = Math.max(0, Math.min(1, (trophies - from) / Math.max(1, to - from)));
  return { tier: BOT_TIERS[Math.min(index, BOT_TIERS.length - 1)], index, t };
}

/** the bot's skill at a trophy count: slides smoothly from the arena's start to end values */
export function botSkillFor(trophies: number): BotSkill {
  const { tier, t } = botTierAt(trophies);
  const out = {} as BotSkill;
  for (const k of Object.keys(tier.start) as Array<keyof BotSkill>) out[k] = tier.start[k] + (tier.end[k] - tier.start[k]) * t;
  return out;
}

// ------------------------------------------------------------------ cards

const isUnit = (c: CardId) => CARDS[c].kind !== 'spell';
/** hits flying units (a unit or building that targets air) */
export const hitsAir = (c: CardId) => isUnit(c) && CARDS[c].unit!.targets !== 'ground';
export const isSpell = (c: CardId) => CARDS[c].kind === 'spell';
export const isDamageSpell = (c: CardId) => isSpell(c) && (CARDS[c].spell?.damage ?? 0) > 0;
export const isBuilding = (c: CardId) => CARDS[c].kind === 'building';
/** cheap cycle card: a unit/building costing 3 or less */
export const isCheap = (c: CardId) => isUnit(c) && CARDS[c].cost <= 3;
/** a win condition: goes for buildings, or a big tank (1250+ HP) */
export const isWinCon = (c: CardId) => {
  const u = CARDS[c].unit;
  return !!u && CARDS[c].kind === 'unit' && (!!u.buildingsOnly || u.hp * (u.count ?? 1) >= 1250);
};
const isSwarm = (c: CardId) => (CARDS[c].unit?.count ?? 1) >= 3;
const special = (c: CardId) => CARDS[c].rarity === 'mythic' || CARDS[c].rarity === 'god';

const FRONTIER_BOT_DEBUT = BOT_TIERS.length; // Glacier Relay, not a restriction on player ownership.
const frontierCards: ReadonlySet<CardId> = new Set(NEXT_CARD_IDS);
/** Keep the calibrated starter/lower-ladder opponents on their familiar pool.
 * Frontier opponents add the new cards as they become eligible, regardless of
 * early player ownership (chests can still grant and players can use any card). */
export function botCardPool(arena: number): CardId[] {
  const own = ARENAS.slice(0, arena + 1).flatMap((a) => a.cards).filter((c) =>
    c in CARDS && (arena >= FRONTIER_BOT_DEBUT || !frontierCards.has(c)));
  const loose = arena >= BOT_TIERS.length - 1 ? CARD_IDS.filter((c) => special(c) && !ARENAS.some((a) => a.cards.includes(c))) : [];
  return Array.from(new Set([...own, ...loose]));
}

export type Archetype = 'balanced' | 'swarm' | 'heavy' | 'bait' | 'control';
const ARCHETYPE_WEIGHT: Record<Archetype, (c: CardId) => number> = {
  balanced: () => 1,
  swarm: (c) => ((CARDS[c].unit?.count ?? 1) >= 2 ? 4 : 1) * (isCheap(c) ? 2 : 1) * (CARDS[c].cost >= 6 ? 0.3 : 1),
  heavy: (c) => (isWinCon(c) ? 3 : 1) * (CARDS[c].cost >= 5 ? 2 : 1) * (isSwarm(c) ? 0.6 : 1),
  bait: (c) => (isSwarm(c) ? 3 : 1) * (isDamageSpell(c) ? 2 : 1) * (CARDS[c].cost <= 3 ? 2 : 1),
  control: (c) => (isBuilding(c) ? 4 : 1) * (isSpell(c) ? 2 : 1) * (CARDS[c].unit?.buildingsOnly ? 0.5 : 1),
};

/** A realistic random deck for an arena: a win condition, anti-air, a spell, cheap
 *  cycle cards and usually a building, max 1 Mythic + 1 GOD. Sometimes themed. */
export function buildBotDeck(arena: number, rng: Rng): { deck: CardId[]; archetype: Archetype } {
  const pool = botCardPool(arena);
  const tier = BOT_TIERS[Math.min(arena, BOT_TIERS.length - 1)];
  const r = rng.next();
  const archetype: Archetype = r < 0.55 ? 'balanced' : r < 0.67 ? 'swarm' : r < 0.78 ? 'heavy' : r < 0.89 ? 'bait' : 'control';
  const weight = ARCHETYPE_WEIGHT[archetype];
  const deck: CardId[] = [];
  const pick = (cands: CardId[]): CardId | null => {
    const c = cands.filter((x) => !deck.includes(x));
    if (!c.length) return null;
    let total = 0;
    for (const x of c) total += weight(x);
    let roll = rng.next() * total;
    for (const x of c) { roll -= weight(x); if (roll < 0) return x; }
    return c[c.length - 1];
  };
  const add = (c: CardId | null) => { if (c && !deck.includes(c) && deck.length < 8) deck.push(c); };
  const normal = pool.filter((c) => !special(c));
  // Mythic / GOD: their own rolls (never more than one of each)
  const mythics = pool.filter((c) => CARDS[c].rarity === 'mythic');
  if (mythics.length && rng.next() < tier.mythicChance) add(pick(mythics));
  const gods = pool.filter((c) => CARDS[c].rarity === 'god');
  if (gods.length && rng.next() < 0.25) add(pick(gods));
  // the must-haves
  if (!deck.some(isWinCon)) add(pick(normal.filter(isWinCon)));
  if (!deck.some(hitsAir)) add(pick(normal.filter(hitsAir)));
  if (rng.next() < 0.5) add(pick(normal.filter(hitsAir))); // often a second air defence
  if (!deck.some(isDamageSpell)) add(pick(normal.filter(isDamageSpell)) ?? pick(normal.filter(isSpell)));
  if (!deck.some(isBuilding) && rng.next() < 0.75) add(pick(normal.filter(isBuilding)));
  while (deck.filter(isCheap).length < 2) { const c = pick(normal.filter(isCheap)); if (!c) break; add(c); }
  // the rest, by the archetype's taste (no more than 3 spells or 2 buildings)
  for (let guard = 0; deck.length < 8 && guard < 40; guard++) {
    const room = normal.filter((c) => (!isSpell(c) || deck.filter(isSpell).length < 3) && (!isBuilding(c) || deck.filter(isBuilding).length < 2));
    const c = pick(room.length ? room : normal);
    if (!c) break;
    add(c);
  }
  // a tiny pool (the first arena has exactly 8 cards): take whatever is left
  for (const c of pool) if (deck.length < 8 && !special(c)) add(c);
  rng.shuffle(deck);
  if (deckProblem(deck)) throw new Error(`bot deck problem: ${deckProblem(deck)} (${deck.join(', ')})`);
  return { deck, archetype };
}

// ------------------------------------------------------------------ levels

/** Bot card levels: each card rolled inside the arena's level range, leaning
 *  higher the further into the arena you are. */
/** the average bot card level at a trophy count: slides up the arena's range
 *  as you climb (see levelAt in botTiers.ts); the rolls reach both ends */
export function botLevelMean(trophies: number): number {
  const { tier, t } = botTierAt(trophies);
  const [lo, hi] = tier.levels;
  const [a, b] = tier.levelAt;
  return lo + (hi - lo) * (a + (b - a) * t);
}

export function rollBotLevels(deck: readonly CardId[], trophies: number, rng: Rng): Partial<Record<CardId, number>> {
  const [lo, hi] = botTierAt(trophies).tier.levels;
  const mean = botLevelMean(trophies);
  const out: Partial<Record<CardId, number>> = {};
  for (const c of deck) {
    const spread = (rng.next() + rng.next() - 1) * 1.2; // -1.2..1.2, most near 0
    out[c] = Math.max(lo, Math.min(hi, Math.min(LEVELS.max, Math.round(mean + spread))));
  }
  return out;
}

/** the bot's player level for a trophy count (its towers use this level) */
export function botPlayerLevel(trophies: number): number {
  const { tier, t } = botTierAt(trophies);
  const [a, b] = tier.playerLevel;
  return Math.max(1, Math.min(PLAYER_MAX_LEVEL, Math.round(a + (b - a) * t)));
}

// ------------------------------------------------------------------ names

const FIRST = ['Turbo', 'Captain', 'Sir', 'Lil', 'Mega', 'Doctor', 'Sneaky', 'Cosmic', 'Rusty', 'Fuzzy', 'Grumpy', 'Lucky', 'Neon', 'Professor', 'Wobbly', 'Spicy', 'Sergeant', 'Baron', 'Tiny', 'Major'];
const SECOND = ['Noodle', 'Sprocket', 'Pickle', 'Gizmo', 'Waffle', 'Bolt', 'Muffin', 'Rivet', 'Nugget', 'Zapper', 'Pancake', 'Widget', 'Taco', 'Dynamo', 'Biscuit', 'Gadget', 'Meatball', 'Toaster', 'Bloop', 'Sparky'];

export function botName(rng: Rng): string {
  return `${rng.pick(FIRST)} ${rng.pick(SECOND)}`;
}

// ------------------------------------------------------------------ the whole opponent

export interface BotOpponent {
  name: string;
  trophies: number;
  skill: BotSkill;
  /** e.g. "beginner" (for tuning / tests) */
  label: string;
  archetype: Archetype;
  deck: CardId[];
  levels: Partial<Record<CardId, number>>;
  /** player level (name plate) = tower level */
  playerLevel: number;
}

/** Everything about the bot for a match, from the player's trophies and a seed. */
export function makeBotOpponent(trophies: number, seed: number, opts: { tutorial?: boolean } = {}): BotOpponent {
  const rng = new Rng((seed ^ 0x27d4eb2f) >>> 0);
  const name = botName(rng);
  const shown = Math.max(0, Math.round(trophies) + rng.int(81) - 40);
  if (opts.tutorial) {
    const { deck, archetype } = buildBotDeck(0, rng);
    return { name, trophies: shown, skill: { ...TUTORIAL_SKILL }, label: 'tutorial', archetype, deck, levels: Object.fromEntries(deck.map((c) => [c, 1])), playerLevel: 1 };
  }
  const { tier } = botTierAt(trophies);
  const { deck, archetype } = buildBotDeck(arenaIndex(Math.max(0,trophies)), rng);
  return { name, trophies: shown, skill: botSkillFor(trophies), label: tier.label, archetype, deck, levels: rollBotLevels(deck, trophies, rng), playerLevel: botPlayerLevel(trophies) };
}
