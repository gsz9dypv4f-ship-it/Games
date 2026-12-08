import { NEXT_ARENA_CARDS } from './expansionNextCatalogue';
import './godCards'; // registers the GOD cards (Reactor Rex) wherever the sim, chests or codes are used
import type { QuestJournal } from './questJournal';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH - ECONOMY & PROGRESSION DATA + RULES                    ║
// ║  Rarities, upgrade costs, player XP, arenas, chests, trophies, the   ║
// ║  trophy road, daily quests and achievements. Plain data + pure       ║
// ║  functions over a Profile object (time is always passed in), so it   ║
// ║  runs the same on a server and is fully unit-tested.                 ║
// ║  No real money anywhere: coins and gems are earned by playing.       ║
// ╚══════════════════════════════════════════════════════════════════════╝
import { CARD_IDS, CARDS, LEVELS, deckProblem, type CardId, type CardRarity } from './balance';
import { Rng } from './rng';

// ------------------------------------------------------------------ rarities

export interface RarityDef {
  name: string;
  /** frame colour (UI) */
  color: string;
  /** copies needed to go from level n to n+1 (index 0 = 1->2) */
  copies: number[];
  /** coins needed for the same step */
  coins: number[];
  /** player XP for the same step */
  xp: number[];
}

const BASE_COINS = [10, 30, 80, 200, 500, 1200, 2500, 5000, 10000];
const BASE_XP = [4, 8, 15, 25, 40, 60, 90, 130, 180];
const scale = (a: number[], k: number) => a.map((v) => Math.round(v * k));

/** Rarer cards need fewer copies but more coins (and give more XP). */
export const RARITY: Record<CardRarity, RarityDef> = {
  common: { name: 'Common', color: '#9fb6cc', copies: [2, 4, 10, 20, 50, 100, 200, 400, 800], coins: BASE_COINS, xp: BASE_XP },
  rare: { name: 'Rare', color: '#ff9f2e', copies: [1, 2, 4, 10, 20, 40, 80, 160, 320], coins: scale(BASE_COINS, 2), xp: scale(BASE_XP, 1.5) },
  epic: { name: 'Epic', color: '#b05cff', copies: [1, 1, 2, 4, 10, 20, 40, 80, 160], coins: scale(BASE_COINS, 4), xp: scale(BASE_XP, 2) },
  legendary: { name: 'Legendary', color: '#3df0e0', copies: [1, 1, 1, 2, 4, 6, 10, 15, 25], coins: scale(BASE_COINS, 8), xp: scale(BASE_XP, 3) },
  mythic: { name: 'Mythic', color: '#ff4fd8', copies: [1, 1, 1, 1, 2, 3, 5, 8, 12], coins: scale(BASE_COINS, 12), xp: scale(BASE_XP, 4) },
  god: { name: 'GOD', color: '#ffd84a', copies: [1, 1, 1, 1, 1, 2, 3, 4, 6], coins: scale(BASE_COINS, 20), xp: scale(BASE_XP, 6) },
};

export const rarityOf = (card: CardId): CardRarity => CARDS[card].rarity;

export interface UpgradeCost { copies: number; coins: number; xp: number }
/** cost to upgrade from `level` to `level + 1` (null at max level) */
export function upgradeCost(card: CardId, level: number): UpgradeCost | null {
  if (level >= LEVELS.max) return null;
  const r = RARITY[rarityOf(card)];
  const i = Math.max(0, level - 1);
  return { copies: r.copies[i], coins: r.coins[i], xp: r.xp[i] };
}

// ------------------------------------------------------------------ player level

/** XP needed to go from player level n to n+1 (index 0 = level 1->2). Player level 14 is the cap. */
export const PLAYER_XP = [20, 50, 100, 180, 300, 480, 750, 1100, 1600, 2300, 3200, 4400, 6000];
export const PLAYER_MAX_LEVEL = PLAYER_XP.length + 1;
export const WIN_XP = 12;
export const LOSS_XP = 4;

// ------------------------------------------------------------------ arenas

export interface ArenaDef {
  id: 'sunny' | 'neon' | 'junkyard' | 'alien' | 'lab' | 'glacier-relay' | 'sunken-foundry' | 'crownfall-citadel' | 'thunder-mesa' | 'celestial-observatory';
  name: string;
  /** trophies needed */
  trophies: number;
  /** cards that start dropping from chests here */
  cards: CardId[];
}

export const ARENAS: ArenaDef[] = [
  { id: 'sunny', name: 'Sunny Park', trophies: 0, cards: ['scrapBot', 'alienSwarm', 'streetBrawler', 'laserDrone', 'turret', 'plasmaBomb', 'freezePulse', 'raptorRider', 'fireflyDrones', 'pogoBot', 'jetpackChimp', 'mushroomMob', 'uTurnSiren'] },
  { id: 'neon', name: 'Neon Rooftop', trophies: 400, cards: ['hacker', 'rocketKid', 'ratPack', 'skateGoblins', 'graffitiKid', 'ninjaFrog', 'boomBox', 'lanternGhost', 'tarPit', 'pinballPunk', 'floorIsLava'] },
  { id: 'junkyard', name: 'Junkyard', trophies: 1000, cards: ['gooMonster', 'teslaCoil', 'junkGolem', 'bubbleCannon', 'mechaShark', 'sabreTooth', 'woollyMammoth', 'skyHarpoon', 'snowballRoller', 'grudgeGorilla', 'boomerangBakery'] },
  { id: 'alien', name: 'Alien World', trophies: 2000, cards: ['portal', 'gravityWell', 'octoOverlord', 'stormWyrm', 'ravenQueen', 'timeWarp', 'thunderRhino', 'beehive', 'healingRain', 'mimicMuncher', 'wreckingDuchess'] },
  { id: 'lab', name: 'Lab', trophies: 3500, cards: ['mechTitan', 'meteorStrike', 'cyberYeti', 'voidColossus', 'phoenix', 'mirrorKnight', 'riftjawLeviathan'] },
  { id: 'glacier-relay', name: 'Glacier Relay', trophies: 5300, cards: [] },
  { id: 'sunken-foundry', name: 'Sunken Foundry', trophies: 7400, cards: [] },
  { id: 'crownfall-citadel', name: 'Crownfall Citadel', trophies: 9800, cards: [] },
  { id: 'thunder-mesa', name: 'Thunder Mesa', trophies: 12500, cards: [] },
  { id: 'celestial-observatory', name: 'Celestial Observatory', trophies: 15500, cards: [] },
];
for (const [card, arena] of NEXT_ARENA_CARDS) ARENAS[arena]!.cards.push(card);
/** the cards a new player owns (Commons + 2 Rares) */
export const STARTER_CARDS: CardId[] = ['scrapBot', 'alienSwarm', 'streetBrawler', 'laserDrone', 'turret', 'plasmaBomb'];
/** the tutorial's first chest completes the deck with these two */
export const TUTORIAL_CARDS: CardId[] = ['freezePulse', 'raptorRider'];
export const STARTER_DECK: CardId[] = [...STARTER_CARDS, ...TUTORIAL_CARDS];

/** Arena used to scale rewards: full steps up to Lab (index 4), then a quarter step per arena,
 *  so the frontier arenas grow gently (arena-10 Gold: ~87 cards, not 132). Owner decision 2026-12-07. */
export const REWARD_FULL_STEPS = 4;
export const REWARD_STEP_ABOVE_LAB = 0.25;
export const rewardArena = (arena: number) =>
  Math.min(arena, REWARD_FULL_STEPS) + Math.max(0, arena - REWARD_FULL_STEPS) * REWARD_STEP_ABOVE_LAB;
export const arenaIndex = (trophies: number) => {
  let i = 0;
  for (let k = 0; k < ARENAS.length; k++) if (trophies >= ARENAS[k].trophies) i = k;
  return i;
};
/** every card that can drop at this arena (all earlier arenas' cards too) */
export const cardPool = (arena: number): CardId[] => ARENAS.slice(0, arena + 1).flatMap((a) => a.cards).filter((c) => c in CARDS)
  // future cards: any registered card whose rarity is Mythic/GOD drops from their own sources (see chests)
  .concat(CARD_IDS.filter((c) => (CARDS[c].rarity === 'mythic') && !ARENAS.some((a) => a.cards.includes(c))));

// ------------------------------------------------------------------ trophies

export const TROPHIES = { win: 30, loss: 20 };
/** trophy change for a result; you can't drop below the start of your current arena */
export function trophyChange(trophies: number, result: 'win' | 'loss' | 'draw'): number {
  if (result === 'win') return TROPHIES.win;
  if (result === 'draw') return 0;
  const floor = ARENAS[arenaIndex(trophies)].trophies;
  const drop = Math.min(TROPHIES.loss, Math.max(0, trophies - floor));
  return drop ? -drop : 0;
}

// ------------------------------------------------------------------ chests

export type ChestKind = 'wooden' | 'silver' | 'gold' | 'legendary' | 'chaos';
export interface ChestDef {
  name: string;
  /** unlock time (Update C: wooden 5 min, silver 30 min, gold 1 h, legendary 3 h, chaos 4 h) */
  minutes: number;
  /** card copies at arena 1; +`cardsPerArena` per later arena */
  cards: number; cardsPerArena: number;
  coins: [number, number];
  gems: [number, number];
  /** chance per chest of one guaranteed better card */
  rareChance: number; epicChance: number; legendaryChance: number; mythicChance: number; godChance: number;
  /** guaranteed minimum rarity for one stack */
  guaranteed?: CardRarity;
}

export const CHESTS: Record<ChestKind, ChestDef> = {
  wooden: { name: 'Wooden Chest', minutes: 5, cards: 4, cardsPerArena: 2, coins: [20, 40], gems: [0, 1], rareChance: 0.6, epicChance: 0.04, legendaryChance: 0.002, mythicChance: 0, godChance: 0 },
  silver: { name: 'Silver Chest', minutes: 30, cards: 10, cardsPerArena: 5, coins: [60, 110], gems: [1, 3], rareChance: 1, epicChance: 0.12, legendaryChance: 0.006, mythicChance: 0.001, godChance: 0 },
  gold: { name: 'Gold Chest', minutes: 60, cards: 24, cardsPerArena: 12, coins: [200, 320], gems: [4, 8], rareChance: 1, epicChance: 0.5, legendaryChance: 0.03, mythicChance: 0.004, godChance: 0 },
  legendary: { name: 'Legendary Chest', minutes: 180, cards: 30, cardsPerArena: 10, coins: [500, 700], gems: [10, 15], rareChance: 1, epicChance: 1, legendaryChance: 1, mythicChance: 0.02, godChance: 0, guaranteed: 'legendary' },
  chaos: { name: 'Chaos Chest', minutes: 240, cards: 70, cardsPerArena: 25, coins: [1500, 2200], gems: [40, 60], rareChance: 1, epicChance: 1, legendaryChance: 0.35, mythicChance: 0.05, godChance: 0.005, guaranteed: 'epic' },
};

/** The fixed repeating cycle of chests earned from wins (120 long): mostly Wooden,
 *  Silver every 3rd, Gold every 12th, 2 Legendary and 1 Chaos Chest. */
export const CHEST_CYCLE: ChestKind[] = Array.from({ length: 120 }, (_, i) =>
  i === 99 ? 'chaos' : i === 39 || i === 79 ? 'legendary' : i % 12 === 11 ? 'gold' : i % 3 === 2 ? 'silver' : 'wooden');

export interface ChestSlot {
  kind: ChestKind;
  /** arena when earned (rewards scale with it) */
  arena: number;
  /** ms timestamp when unlocking started (null = locked, waiting) */
  unlockStart: number | null;
  /** ms timestamp when it can be opened */
  unlockEnd: number | null;
}
export const CHEST_SLOTS = 4;
export const chestMs = (k: ChestKind) => CHESTS[k].minutes * 60 * 1000;
/** "5 min", "30 min", "1 h", "3 h" */
export const chestTimeText = (k: ChestKind) => { const m = CHESTS[k].minutes; return m < 60 ? `${m} min` : `${m / 60} h`; };
/** one gem per started GEM_MINUTES left */
export const GEM_MINUTES = 3;

export type ChestState = 'locked' | 'unlocking' | 'ready';
export function chestState(c: ChestSlot, now: number): ChestState {
  if (c.unlockEnd === null) return 'locked';
  return now >= c.unlockEnd ? 'ready' : 'unlocking';
}
/** gems to open now: 1 gem per started 3 minutes left (a 30 min Silver chest = 10 gems) */
export function gemsToOpen(c: ChestSlot, now: number): number {
  const left = c.unlockEnd === null ? chestMs(c.kind) : Math.max(0, c.unlockEnd - now);
  return left <= 0 ? 0 : Math.max(1, Math.ceil(left / (GEM_MINUTES * 60 * 1000)));
}

export interface ChestReward {
  coins: number;
  gems: number;
  /** card stacks in reveal order (common first, best last) */
  cards: Array<{ card: CardId; count: number; rarity: CardRarity; isNew: boolean }>;
}

/** GOD cards with their own per-chest rate, independently of the generic GOD pool. */
export const SPECIAL_DROPS: ReadonlyArray<{
  card: string;
  chance: Partial<Record<ChestKind, number>>;
  /** A separate deterministic stream for a bonus copy, preserving existing chest results. */
  bonusStream?: number;
}> = [
  { card: 'reactorRex', chance: { chaos: 0.005, legendary: 0.001 } },
  { card: 'titan', chance: { chaos: 0.005 }, bonusStream: 0x91e10da5 },
];
/** a card you don't own yet is this many times likelier to be picked (within its rarity) */
export const NEW_CARD_BOOST = 3;
/** every card a chest can give, whatever the arena (arena only scales the amounts) */
export const chestPool = (): CardId[] => CARD_IDS.filter((c) => !CARDS[c].dev && CARDS[c].rarity !== 'god');

/** Roll a chest's contents. Seeded, so the same profile + chest number always gives the same result.
 *  Any card can drop in any arena; cards not owned yet get a NEW_CARD_BOOST. */
export function rollChest(kind: ChestKind, arena: number, seed: number, owned: ReadonlySet<CardId> = new Set()): ChestReward {
  const d = CHESTS[kind];
  const rng = new Rng((seed ^ 0x51ed27) >>> 0);
  const between = ([a, b]: [number, number]) => a + rng.int(b - a + 1);
  const step = rewardArena(arena);
  const arenaK = 1 + step * 0.6;
  const coins = Math.round(between(d.coins) * arenaK);
  const gems = between(d.gems);
  let total = Math.round(d.cards + d.cardsPerArena * step);
  const pool = chestPool();
  const special = new Set(SPECIAL_DROPS.map((s) => s.card));
  const byRarity = (r: CardRarity) => pool.filter((c) => CARDS[c].rarity === r);
  const out: ChestReward['cards'] = [];
  const pick = (list: CardId[]) => {
    // weighted: unowned cards (and not already in this chest) count NEW_CARD_BOOST times
    const w = list.map((c) => (owned.has(c) || out.some((s) => s.card === c) ? 1 : NEW_CARD_BOOST));
    let x = rng.next() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { x -= w[i]; if (x < 0) return list[i]; }
    return list[list.length - 1];
  };
  const put = (card: CardId, n: number, r: CardRarity) => {
    const have = out.find((s) => s.card === card);
    if (have) have.count += n; else out.push({ card, count: n, rarity: r, isNew: !owned.has(card) });
    total -= n;
  };
  const add = (r: CardRarity, n: number) => {
    let list = byRarity(r);
    // GOD cards only come from Chaos Chests; ones with their own SPECIAL_DROPS chance only from that
    if (r === 'god') list = CARD_IDS.filter((c) => CARDS[c].rarity === 'god' && !CARDS[c].dev && !special.has(c));
    if (!list.length || n <= 0) return false;
    put(pick(list), n, r);
    return true;
  };
  // Always consume the legacy rolls, even for chest kinds without a chance, to keep old seeds stable.
  for (const s of SPECIAL_DROPS) {
    if (s.bonusStream !== undefined) continue;
    const hit = rng.next() < (s.chance[kind] ?? 0);
    if (hit && s.card in CARDS) put(s.card as CardId, 1, CARDS[s.card as CardId].rarity);
  }
  // other special drops (each one card)
  if (d.godChance > 0 && rng.next() < d.godChance) add('god', 1);
  if (d.mythicChance > 0 && rng.next() < d.mythicChance) add('mythic', 1);
  if (d.guaranteed === 'legendary' || rng.next() < d.legendaryChance) add('legendary', 1) || add('epic', 2);
  const epicN = d.guaranteed === 'epic' ? Math.max(1, Math.round(total * 0.05)) : rng.next() < d.epicChance ? Math.max(1, Math.round(total * 0.04)) : 0;
  if (epicN) add('epic', epicN) || add('rare', epicN * 3);
  const rareN = rng.next() < d.rareChance ? Math.max(1, Math.round(total * 0.22)) : 0;
  if (rareN) { const a = Math.ceil(rareN * 0.6); add('rare', a); if (rareN - a > 0) add('rare', rareN - a); }
  // the rest: commons, split over up to 3 different cards
  const commonN = Math.max(0, total);
  const parts = commonN >= 6 ? 3 : commonN >= 2 ? 2 : 1;
  let left = commonN;
  for (let i = 0; i < parts && left > 0; i++) {
    const n = i === parts - 1 ? left : Math.max(1, Math.round(commonN / parts));
    add('common', n);
    left -= n;
  }
  for (const s of SPECIAL_DROPS) {
    const chance = s.chance[kind];
    if (s.bonusStream === undefined || !chance || !(s.card in CARDS)) continue;
    if (new Rng((seed ^ s.bonusStream) >>> 0).next() < chance) {
      const card = s.card as CardId;
      put(card, 1, CARDS[card].rarity);
    }
  }
  const order: CardRarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic', 'god'];
  out.sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
  return { coins, gems, cards: out };
}

// ------------------------------------------------------------------ trophy road

export type RoadReward =
  | { type: 'coins'; amount: number }
  | { type: 'gems'; amount: number }
  | { type: 'chest'; chest: ChestKind }
  | { type: 'arena'; arena: number }
  | { type: 'cosmetic'; id: string };

export type CosmeticArena = ArenaDef['id'];
export interface Cosmetic {
  id: string;
  kind: 'towerSkin' | 'cardBack' | 'badge' | 'emote';
  name: string;
  colors: [string, string];
  /** An arena-only skin. Original Trophy Road skins still work in all arenas. */
  arena?: CosmeticArena;
  /** Eligibility from relay-verified leaderboard trophies, not migrated progress. */
  verifiedTrophies?: number;
  chestKinds?: readonly ChestKind[];
  achievement?: string;
  /** Edition-specific, server-verified Season Pass reward. */
  seasonEdition?: number;
}

export interface CosmeticLoadout {
  towerSkin: string;
  cardBack: string;
  badge: string;
  emoteSlots: string[];
  arenaSkins: Partial<Record<CosmeticArena, string>>;
}
export interface PlayerCosmetics extends CosmeticLoadout { owned: string[] }

export const defaultCosmetics = (): PlayerCosmetics => ({
  owned: ['skin.classic', 'back.classic', 'badge.none'],
  towerSkin: 'skin.classic', cardBack: 'back.classic', badge: 'badge.none', arenaSkins: {}, emoteSlots: [],
});
/** Earned arena pennants. Armor remains faction-coloured. */
export const FRONTIER_TOWER_SKINS: readonly Cosmetic[] = [
  { id: 'skin.glacier-relay.aurora-pennant', kind: 'towerSkin', arena: 'glacier-relay', name: 'Aurora Pennant', colors: ['#8be8f9', '#5269aa'], verifiedTrophies: 5300 },
  { id: 'skin.glacier-relay.relay-lantern', kind: 'towerSkin', arena: 'glacier-relay', name: 'Relay Lantern', colors: ['#ffc776', '#427fbd'], verifiedTrophies: 6200 },
  { id: 'skin.sunken-foundry.tide-guard', kind: 'towerSkin', arena: 'sunken-foundry', name: 'Tide Guard', colors: ['#75e6be', '#57415a'], verifiedTrophies: 7400 },
  { id: 'skin.sunken-foundry.brass-valve', kind: 'towerSkin', arena: 'sunken-foundry', name: 'Brass Valve', colors: ['#ffc567', '#4b8c7b'], verifiedTrophies: 8500 },
  { id: 'skin.crownfall-citadel.court-pennant', kind: 'towerSkin', arena: 'crownfall-citadel', name: 'Court Pennant', colors: ['#ffcf65', '#624577'], verifiedTrophies: 9800 },
  { id: 'skin.crownfall-citadel.aqueduct-order', kind: 'towerSkin', arena: 'crownfall-citadel', name: 'Aqueduct Order', colors: ['#9ae7f5', '#955446'], verifiedTrophies: 11100 },
  { id: 'skin.thunder-mesa.storm-marshal', kind: 'towerSkin', arena: 'thunder-mesa', name: 'Storm Marshal', colors: ['#f7a374', '#593a76'], verifiedTrophies: 12500 },
  { id: 'skin.thunder-mesa.copper-signal', kind: 'towerSkin', arena: 'thunder-mesa', name: 'Copper Signal', colors: ['#ffcb73', '#5c5cad'], verifiedTrophies: 14000 },
  { id: 'skin.celestial-observatory.starlight-pennant', kind: 'towerSkin', arena: 'celestial-observatory', name: 'Starlight Pennant', colors: ['#bdaaff', '#364faf'], verifiedTrophies: 15500 },
  { id: 'skin.celestial-observatory.golden-orbit', kind: 'towerSkin', arena: 'celestial-observatory', name: 'Golden Orbit', colors: ['#f8d687', '#5a4690'], verifiedTrophies: 17400 },
];

export const COSMETICS: Cosmetic[] = [
  { id: 'skin.classic', kind: 'towerSkin', name: 'Classic', colors: ['#2f9bff', '#ffffff'] },
  { id: 'skin.gold', kind: 'towerSkin', name: 'Gold Trim', colors: ['#ffcf3a', '#7a4a00'] },
  { id: 'skin.neon', kind: 'towerSkin', name: 'Neon Glow', colors: ['#ff3df2', '#2ff3ff'] },
  { id: 'skin.alien', kind: 'towerSkin', name: 'Alien Tech', colors: ['#7dff3a', '#5a1fb0'] },
  { id: 'back.classic', kind: 'cardBack', name: 'Classic', colors: ['#3d6fe0', '#1d3f9e'] },
  { id: 'back.bolt', kind: 'cardBack', name: 'Lightning', colors: ['#6d2c9e', '#ffcf4a'] },
  { id: 'back.circuit', kind: 'cardBack', name: 'Circuit', colors: ['#0e5a4a', '#3df0e0'] },
  { id: 'back.lab', kind: 'cardBack', name: 'Lab Hazard', colors: ['#202430', '#ffd84a'] },
  { id: 'skin.sunny.kite', kind: 'towerSkin', arena: 'sunny', name: 'Kite Parade', colors: ['#ffd858', '#e65e8a'], verifiedTrophies: 40 },
  { id: 'skin.sunny.fountain', kind: 'towerSkin', arena: 'sunny', name: 'Fountain Guard', colors: ['#66eee2', '#2746b5'], verifiedTrophies: 180 },
  { id: 'skin.neon.arcade', kind: 'towerSkin', arena: 'neon', name: 'Arcade Ace', colors: ['#ff66cd', '#504de9'], verifiedTrophies: 400 },
  { id: 'skin.neon.pixel', kind: 'towerSkin', arena: 'neon', name: 'Pixel Blast', colors: ['#fbd852', '#653bb7'], verifiedTrophies: 700 },
  { id: 'skin.junkyard.derrick', kind: 'towerSkin', arena: 'junkyard', name: 'Derrick Crew', colors: ['#ffbf4c', '#813b44'], verifiedTrophies: 1000 },
  { id: 'skin.junkyard.rally', kind: 'towerSkin', arena: 'junkyard', name: 'Scrap Rally', colors: ['#fb9159', '#5a3ba2'], verifiedTrophies: 1500 },
  { id: 'skin.alien.crystal', kind: 'towerSkin', arena: 'alien', name: 'Crystal Crown', colors: ['#d291ff', '#502aac'], verifiedTrophies: 2000 },
  { id: 'skin.alien.spore', kind: 'towerSkin', arena: 'alien', name: 'Spore Patrol', colors: ['#c6f55f', '#6350b6'], verifiedTrophies: 2600 },
  { id: 'skin.lab.reactor', kind: 'towerSkin', arena: 'lab', name: 'Reactor Core', colors: ['#90fba2', '#304f98'], verifiedTrophies: 3500 },
  { id: 'skin.lab.cryostat', kind: 'towerSkin', arena: 'lab', name: 'Cryostat', colors: ['#82f5ff', '#7954c4'], verifiedTrophies: 4200 },
  { id: 'back.rally', kind: 'cardBack', name: 'Rally Stripe', colors: ['#ffb34a', '#9f4146'], verifiedTrophies: 40, chestKinds: ['gold'] },
  { id: 'back.starfield', kind: 'cardBack', name: 'Starfield', colors: ['#795eea', '#ffd867'], verifiedTrophies: 2200 },
  { id: 'back.reactor', kind: 'cardBack', name: 'Reactor Seal', colors: ['#47d8aa', '#20538f'], verifiedTrophies: 1000, chestKinds: ['legendary', 'chaos'] },
  { id: 'badge.none', kind: 'badge', name: 'No badge', colors: ['#8298bb', '#233a72'] },
  { id: 'badge.rival', kind: 'badge', name: 'Rising Rival', colors: ['#9abadf', '#2b5ab4'], verifiedTrophies: 40 },
  { id: 'badge.ace', kind: 'badge', name: 'Arena Ace', colors: ['#ffcb49', '#b0612f'], verifiedTrophies: 400, achievement: 'cosmeticAce' },
  { id: 'badge.chaos', kind: 'badge', name: 'Chaos Champion', colors: ['#ff88de', '#813bd4'], verifiedTrophies: 2000, achievement: 'cosmeticChaos' },
  { id: 'skin.season.arcade-crown', kind: 'towerSkin', name: 'Arcade Crown', colors: ['#b654f6', '#ffe887'], seasonEdition: 0 },
  { id: 'neonarcadesalute', kind: 'emote', name: 'Arcade Salute', colors: ['#67ecff', '#aa4cf2'], seasonEdition: 0 },
  { id: 'skin.season.copper-shift', kind: 'towerSkin', name: 'Copper Shift', colors: ['#f99444', '#5af0c9'], seasonEdition: 1 },
  { id: 'junkyardbonk', kind: 'emote', name: 'Scrap Bonk', colors: ['#f88c40', '#ffe080'], seasonEdition: 1 },
  { id: 'skin.season.spore-night', kind: 'towerSkin', name: 'Spore Night', colors: ['#b85ef2', '#c4ff79'], seasonEdition: 2 },
  { id: 'alienblinks', kind: 'emote', name: 'Alien Blinks', colors: ['#c2ff64', '#a368f4'], seasonEdition: 2 },
  { id: 'skin.season.ionic-leak', kind: 'towerSkin', name: 'Ionic Leak', colors: ['#42e4e3', '#f7d36e'], seasonEdition: 3 },
  { id: 'labboil', kind: 'emote', name: 'Lab Boil', colors: ['#78fcce', '#577cea'], seasonEdition: 3 },
  { id: 'yeticheer', kind: 'emote', name: 'Yeti Cheer', colors: ['#a1efff', '#3166bc'], verifiedTrophies: 90 },
  { id: 'overload', kind: 'emote', name: 'Overload', colors: ['#ffac51', '#db4f8c'], verifiedTrophies: 180, chestKinds: ['gold'], achievement: 'cosmeticOverload' },
  ...FRONTIER_TOWER_SKINS,
];

export const cosmeticById = (id: unknown): Cosmetic | undefined => typeof id === 'string' ? COSMETICS.find((c) => c.id === id) : undefined;

export const FREE_EMOTES = ['laugh', 'wow', 'angry', 'gg', 'cry', 'cool', 'think', 'chaos'] as const;
const INITIAL_EMOTES = ['laugh', 'wow', 'angry', 'gg'] as const;
export function isFreeEmote(id: unknown): boolean { return (FREE_EMOTES as readonly unknown[]).includes(id); }
export function isEarnableEmote(id: unknown): boolean { return cosmeticById(id)?.kind === 'emote'; }
export function canEquipEmote(p: Profile, id: unknown): id is string {
  return typeof id === 'string' && (isFreeEmote(id) || (isEarnableEmote(id) && p.cosmetics.owned.includes(id)));
}
export function equippedEmotes(p: Profile): string[] {
  const ids = p.cosmetics.emoteSlots.length ? p.cosmetics.emoteSlots : (p.emotes ?? INITIAL_EMOTES).filter(isFreeEmote);
  const legal = ids.filter((id) => canEquipEmote(p, id));
  return legal.length ? legal : [...INITIAL_EMOTES];
}
export function equipEmoteSlots(p: Profile, ids: unknown): string | null {
  if (!Array.isArray(ids) || !ids.length || ids.length > 4 || new Set(ids).size !== ids.length) return 'choose one to four different emotes';
  if (!ids.every((id) => canEquipEmote(p, id))) return 'emote not earned';
  p.cosmetics.emoteSlots = ids.slice();
  return null;
}

export function grantChestCosmetics(p: Profile, kind: ChestKind, verifiedTrophies = 0): string[] {
  const newlyEarned = COSMETICS.filter((c) => c.chestKinds?.includes(kind)
    && verifiedTrophies >= (c.verifiedTrophies ?? Infinity) && !p.cosmetics.owned.includes(c.id)).map((c) => c.id);
  p.cosmetics.owned.push(...newlyEarned);
  return newlyEarned;
}

export function equipCosmetic(p: Profile, id: unknown, arena?: unknown): string | null {
  const c = cosmeticById(id);
  if (!c) return 'unknown cosmetic';
  if (c.kind === 'emote') return 'equip an emote in the reaction tray';
  if (!p.cosmetics.owned.includes(c.id)) return 'cosmetic not earned';
  if (arena !== undefined && !ARENAS.some((a) => a.id === arena)) return 'unknown arena';
  if (c.kind !== 'towerSkin' && arena !== undefined) return 'not an arena cosmetic';
  if (c.arena && c.arena !== arena) return 'wrong arena for skin';
  if (c.kind === 'towerSkin' && arena !== undefined) p.cosmetics.arenaSkins[arena as CosmeticArena] = c.id;
  else p.cosmetics[c.kind] = c.id;
  return null;
}

/** Aura/pennant trims are cosmetic only; retain the team's main armor color. */
export function towerSkinFor(p: Profile, arena: number): Cosmetic | undefined {
  const key = ARENAS[arena]?.id;
  const id = (key && p.cosmetics.arenaSkins[key]) || p.cosmetics.towerSkin;
  return id === 'skin.classic' ? undefined : cosmeticById(id);
}

export const TROPHY_ROAD: Array<{ trophies: number; reward: RoadReward; verified?: true }> = [
  { trophies: 30, reward: { type: 'coins', amount: 100 } },
  { trophies: 60, reward: { type: 'chest', chest: 'silver' } },
  { trophies: 100, reward: { type: 'gems', amount: 10 } },
  { trophies: 150, reward: { type: 'coins', amount: 200 } },
  { trophies: 200, reward: { type: 'chest', chest: 'gold' } },
  { trophies: 250, reward: { type: 'cosmetic', id: 'back.bolt' } },
  { trophies: 300, reward: { type: 'gems', amount: 20 } },
  { trophies: 400, reward: { type: 'arena', arena: 1 } },
  { trophies: 500, reward: { type: 'coins', amount: 500 } },
  { trophies: 600, reward: { type: 'chest', chest: 'gold' } },
  { trophies: 700, reward: { type: 'cosmetic', id: 'skin.gold' } },
  { trophies: 850, reward: { type: 'gems', amount: 30 } },
  { trophies: 1000, reward: { type: 'arena', arena: 2 } },
  { trophies: 1200, reward: { type: 'chest', chest: 'legendary' } },
  { trophies: 1400, reward: { type: 'coins', amount: 1500 } },
  { trophies: 1600, reward: { type: 'cosmetic', id: 'back.circuit' } },
  { trophies: 1800, reward: { type: 'gems', amount: 50 } },
  { trophies: 2000, reward: { type: 'arena', arena: 3 } },
  { trophies: 2300, reward: { type: 'chest', chest: 'gold' } },
  { trophies: 2600, reward: { type: 'cosmetic', id: 'skin.neon' } },
  { trophies: 3000, reward: { type: 'chest', chest: 'legendary' } },
  { trophies: 3500, reward: { type: 'arena', arena: 4 } },
  { trophies: 3800, reward: { type: 'cosmetic', id: 'back.lab' } },
  { trophies: 4200, reward: { type: 'chest', chest: 'chaos' } },
  { trophies: 4600, reward: { type: 'cosmetic', id: 'skin.alien' } },
  { trophies: 5000, reward: { type: 'gems', amount: 150 } },
  // Append-only: existing claimed milestones store their numeric index.
  ...COSMETICS.filter((c) => c.verifiedTrophies !== undefined && !c.chestKinds && !c.achievement)
    .map((c): { trophies: number; reward: RoadReward; verified: true } => ({ trophies: c.verifiedTrophies!, reward: { type: 'cosmetic', id: c.id }, verified: true })),
  // Arena milestones append after the existing numeric road claim indices.
  { trophies: 5300, reward: { type: 'arena', arena: 5 }, verified: true },
  { trophies: 7400, reward: { type: 'arena', arena: 6 }, verified: true },
  { trophies: 9800, reward: { type: 'arena', arena: 7 }, verified: true },
  { trophies: 12500, reward: { type: 'arena', arena: 8 }, verified: true },
  { trophies: 15500, reward: { type: 'arena', arena: 9 }, verified: true },
];

// ------------------------------------------------------------------ quests & achievements

export type StatKey = 'wins' | 'battles' | 'towers' | 'crowns3' | 'elixir' | 'chaosPicks' | 'upgrades' | 'chestsOpened' | `deploy:${CardId}`;
export interface QuestDef { id: string; text: string; stat: StatKey; goal: number; coins: number; gems: number }
export const QUEST_POOL: QuestDef[] = [
  { id: 'win2', text: 'Win 2 battles', stat: 'wins', goal: 2, coins: 120, gems: 2 },
  { id: 'win4', text: 'Win 4 battles', stat: 'wins', goal: 4, coins: 250, gems: 5 },
  { id: 'play3', text: 'Play 3 battles', stat: 'battles', goal: 3, coins: 100, gems: 1 },
  { id: 'towers3', text: 'Destroy 3 towers', stat: 'towers', goal: 3, coins: 150, gems: 2 },
  { id: 'towers6', text: 'Destroy 6 towers', stat: 'towers', goal: 6, coins: 260, gems: 4 },
  { id: 'elixir60', text: 'Spend 60 elixir', stat: 'elixir', goal: 60, coins: 120, gems: 1 },
  { id: 'chaos3', text: 'Pick 3 chaos upgrades', stat: 'chaosPicks', goal: 3, coins: 120, gems: 2 },
  { id: 'swarm10', text: 'Deploy 10 Alien Swarms', stat: 'deploy:alienSwarm', goal: 10, coins: 150, gems: 2 },
  { id: 'bots8', text: 'Deploy 8 Scrap Bots', stat: 'deploy:scrapBot', goal: 8, coins: 120, gems: 1 },
  { id: 'brawl6', text: 'Deploy 6 Street Brawlers', stat: 'deploy:streetBrawler', goal: 6, coins: 120, gems: 1 },
  { id: 'drone6', text: 'Deploy 6 Laser Drones', stat: 'deploy:laserDrone', goal: 6, coins: 120, gems: 1 },
  { id: 'bomb4', text: 'Cast 4 Plasma Bombs', stat: 'deploy:plasmaBomb', goal: 4, coins: 140, gems: 2 },
  { id: 'upgrade1', text: 'Upgrade a card', stat: 'upgrades', goal: 1, coins: 80, gems: 2 },
];

export interface AchievementDef { id: string; text: string; stat: StatKey | 'maxCardLevel' | 'cardsFound' | 'bestTrophies' | 'verifiedTrophies'; goal: number; gems: number }
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'firstWin', text: 'Win your first battle', stat: 'wins', goal: 1, gems: 10 },
  { id: 'wins10', text: 'Win 10 battles', stat: 'wins', goal: 10, gems: 20 },
  { id: 'wins50', text: 'Win 50 battles', stat: 'wins', goal: 50, gems: 50 },
  { id: 'wins200', text: 'Win 200 battles', stat: 'wins', goal: 200, gems: 120 },
  { id: 'towers25', text: 'Destroy 25 towers', stat: 'towers', goal: 25, gems: 20 },
  { id: 'towers100', text: 'Destroy 100 towers', stat: 'towers', goal: 100, gems: 60 },
  { id: 'three', text: 'Win a 3-crown victory', stat: 'crowns3', goal: 1, gems: 15 },
  { id: 'chests10', text: 'Open 10 chests', stat: 'chestsOpened', goal: 10, gems: 15 },
  { id: 'chests50', text: 'Open 50 chests', stat: 'chestsOpened', goal: 50, gems: 50 },
  { id: 'lvl5', text: 'Upgrade a card to level 5', stat: 'maxCardLevel', goal: 5, gems: 25 },
  { id: 'lvl8', text: 'Upgrade a card to level 8', stat: 'maxCardLevel', goal: 8, gems: 60 },
  { id: 'found12', text: 'Find 20 different cards', stat: 'cardsFound', goal: 20, gems: 80 },
  { id: 'neon', text: 'Reach Neon Rooftop', stat: 'bestTrophies', goal: 400, gems: 20 },
  { id: 'junk', text: 'Reach the Junkyard', stat: 'bestTrophies', goal: 1000, gems: 40 },
  { id: 'alien', text: 'Reach Alien World', stat: 'bestTrophies', goal: 2000, gems: 80 },
  { id: 'lab', text: 'Reach the Lab', stat: 'bestTrophies', goal: 3500, gems: 150 },
  { id: 'cosmeticAce', text: 'Arena Ace badge: reach 400 verified trophies', stat: 'verifiedTrophies', goal: 400, gems: 0 },
  { id: 'cosmeticChaos', text: 'Chaos Champion badge: reach 2,000 verified trophies', stat: 'verifiedTrophies', goal: 2000, gems: 0 },
  { id: 'cosmeticOverload', text: 'Overload emote: reach 400 verified trophies', stat: 'verifiedTrophies', goal: 400, gems: 0 },
];

// ------------------------------------------------------------------ the profile

export interface OwnedCard { level: number; count: number }
/** base: the quest's stat value when it was handed out (progress = stat now - base) */
export interface QuestState { id: string; base: number; claimed: boolean }
export type TutorialStep = 'battle' | 'chest' | 'upgrade' | 'done';
export const ONBOARDING_TIPS = ['cards', 'road', 'modes'] as const;
export type OnboardingTip = (typeof ONBOARDING_TIPS)[number];

export interface Profile {
  v: number;
  /** random per player: seeds chest contents and daily quest choice */
  seed: number;
  name: string;
  coins: number;
  gems: number;
  xp: number;
  level: number;
  trophies: number;
  bestTrophies: number;
  cards: Partial<Record<CardId, OwnedCard>>;
  deck: CardId[];
  chests: Array<ChestSlot | null>;
  /** position in CHEST_CYCLE */
  cycle: number;
  road: { claimed: number[] };
  cosmetics: PlayerCosmetics;
  quests: { day: number; list: QuestState[] };
  questJournal?: QuestJournal;
  achievements: Record<string, { claimed: boolean }>;
  stats: Record<string, number>;
  tutorial: TutorialStep;
  /** First-open tips acknowledged on this account. No gameplay or reward effect. */
  onboardingTips: OnboardingTip[];
  /** hashes of redeemed secret codes */
  codes?: string[];
  /** unlocks from codes for cards that aren't in the game yet (granted when they arrive) */
  pendingCards?: Array<{ card: string; count: number }>;
  /** times of recent wrong code guesses (rate limit) */
  codeFails?: number[];
  /** daily login reward: last claimed day number and the current streak (1..7) */
  login?: { day: number; streak: number };
  /** shop purchases today (daily deals / gift / weekly offer are once only) */
  shop?: { day: number; bought: string[] };
  /** the 4 battle emotes the player has equipped */
  emotes?: string[];
  /** online identity (no login): a random id + secret key made on this device. It is part of
   *  the save code, so loading the code on another device keeps the same name#tag. */
  account?: PlayerAccount;
}

export interface PlayerAccount {
  id: string;
  key: string;
  /** the server-confirmed tag of the current name ("4821"); the name itself is Profile.name */
  tag?: string;
  /** when the name can next be changed (ms; null = now) */
  nextRename?: number | null;
  /** existing players are asked for a name once; true once they've seen the question */
  asked?: boolean;
  /** trophies the server has verified (what the leaderboard shows) and the rank there */
  vtrophies?: number;
  rank?: number | null;
}

export const PROFILE_VERSION = 2;

export function newProfile(seed: number, name = 'You'): Profile {
  const cards: Profile['cards'] = {};
  for (const c of STARTER_CARDS) cards[c] = { level: 1, count: 0 };
  return {
    v: PROFILE_VERSION, seed: seed >>> 0, name, coins: 100, gems: 10, xp: 0, level: 1, trophies: 0, bestTrophies: 0,
    cards, deck: STARTER_DECK.slice(), chests: Array(CHEST_SLOTS).fill(null), cycle: 0,
    road: { claimed: [] }, cosmetics: defaultCosmetics(),
    quests: { day: -1, list: [] }, achievements: {}, stats: {}, tutorial: 'battle', onboardingTips: [],
  };
}

export const owns = (p: Profile, c: CardId) => !!p.cards[c];

/** add card copies (the first copy unlocks the card) */
export function grantCards(p: Profile, c: CardId, n: number) {
  const o = p.cards[c];
  if (o) o.count += n; else p.cards[c] = { level: 1, count: Math.max(0, n - 1) };
  p.stats.cardsFound = Object.keys(p.cards).length;
}

// ---- daily login reward: a 7-day calendar, the streak restarts if you miss a day ----

export type LoginReward = { type: 'coins'; amount: number } | { type: 'gems'; amount: number } | { type: 'chest'; chest: ChestKind };
export const LOGIN_CALENDAR: LoginReward[] = [
  { type: 'coins', amount: 50 }, { type: 'gems', amount: 5 }, { type: 'coins', amount: 120 }, { type: 'chest', chest: 'silver' },
  { type: 'gems', amount: 10 }, { type: 'coins', amount: 250 }, { type: 'chest', chest: 'gold' },
];
/** what today's login reward is (null = already claimed today) */
export function loginStatus(p: Profile, now: number, tzOffsetMin = 0): { day: number; index: number; claimable: boolean } {
  const day = dayNumber(now, tzOffsetMin);
  const last = p.login?.day ?? -10;
  const streak = last === day - 1 ? (p.login!.streak % LOGIN_CALENDAR.length) + 1 : last === day ? p.login!.streak : 1;
  return { day, index: streak - 1, claimable: last !== day };
}
export function claimLogin(p: Profile, now: number, tzOffsetMin = 0): { reward: LoginReward; chest?: ChestReward } | null {
  const st = loginStatus(p, now, tzOffsetMin);
  if (!st.claimable) return null;
  p.login = { day: st.day, streak: st.index + 1 };
  const reward = LOGIN_CALENDAR[st.index];
  if (reward.type === 'coins') p.coins += reward.amount;
  else if (reward.type === 'gems') p.gems += reward.amount;
  else return { reward, chest: grantChest(p, reward.chest, arenaIndex(p.trophies)) };
  return { reward };
}
export const cardLevel = (p: Profile, c: CardId) => p.cards[c]?.level ?? 1;
/** levels to hand to the battle simulation */
export const deckLevels = (p: Profile): Partial<Record<CardId, number>> => Object.fromEntries(p.deck.map((c) => [c, cardLevel(p, c)]));
export const towerLevel = (p: Profile) => Math.min(PLAYER_MAX_LEVEL, p.level);

/** what a card needs right now: progress towards the next level */
export function cardProgress(p: Profile, c: CardId): { level: number; count: number; need: number; coins: number; canUpgrade: boolean; max: boolean } {
  const o = p.cards[c];
  if (!o) return { level: 0, count: 0, need: 0, coins: 0, canUpgrade: false, max: false };
  const cost = upgradeCost(c, o.level);
  if (!cost) return { level: o.level, count: o.count, need: 0, coins: 0, canUpgrade: false, max: true };
  return { level: o.level, count: o.count, need: cost.copies, coins: cost.coins, canUpgrade: o.count >= cost.copies && p.coins >= cost.coins, max: false };
}

const bump = (p: Profile, key: string, n = 1) => { p.stats[key] = (p.stats[key] ?? 0) + n; };

/** add XP; returns how many levels were gained */
export function addXp(p: Profile, xp: number): number {
  p.xp += xp;
  let gained = 0;
  while (p.level < PLAYER_MAX_LEVEL && p.xp >= PLAYER_XP[p.level - 1]) { p.xp -= PLAYER_XP[p.level - 1]; p.level++; gained++; }
  if (p.level >= PLAYER_MAX_LEVEL) p.xp = Math.min(p.xp, PLAYER_XP[PLAYER_XP.length - 1]);
  return gained;
}

/** Upgrade a card (copies + coins); returns the cost paid, or an error. */
export function upgradeCard(p: Profile, c: CardId): { ok: true; cost: UpgradeCost; level: number; levelsGained: number } | { ok: false; reason: string } {
  const o = p.cards[c];
  if (!o) return { ok: false, reason: 'not found yet' };
  const cost = upgradeCost(c, o.level);
  if (!cost) return { ok: false, reason: 'max level' };
  if (o.count < cost.copies) return { ok: false, reason: 'not enough cards' };
  if (p.coins < cost.coins) return { ok: false, reason: 'not enough coins' };
  o.count -= cost.copies;
  p.coins -= cost.coins;
  o.level++;
  bump(p, 'upgrades');
  p.stats.maxCardLevel = Math.max(p.stats.maxCardLevel ?? 1, o.level);
  if (p.tutorial === 'upgrade') p.tutorial = 'done';
  const levelsGained = addXp(p, cost.xp);
  return { ok: true, cost, level: o.level, levelsGained };
}

/** Swap a card into the deck (deck rules: 8 different, max 1 Mythic + 1 GOD). */
export function setDeckCard(p: Profile, slot: number, c: CardId): string | null {
  if (!owns(p, c)) return 'not found yet';
  const deck = p.deck.slice();
  const at = deck.indexOf(c);
  if (at >= 0) { [deck[at], deck[slot]] = [deck[slot], deck[at]]; }
  else deck[slot] = c;
  const problem = deckProblem(deck);
  if (problem) return problem;
  p.deck = deck;
  return null;
}

// ---- chests in slots ----

export function freeSlot(p: Profile) { return p.chests.findIndex((c) => c === null); }

/** start unlocking a chest (only one at a time) */
export function startUnlock(p: Profile, slot: number, now: number): string | null {
  const c = p.chests[slot];
  if (!c) return 'empty slot';
  if (c.unlockEnd !== null) return 'already unlocking';
  if (p.chests.some((o) => o && o.unlockEnd !== null && now < o.unlockEnd)) return 'another chest is unlocking';
  c.unlockStart = now;
  c.unlockEnd = now + chestMs(c.kind);
  return null;
}

/** open a chest: free if ready, else pays gems (if `useGems`). Adds the rewards. */
export function openChest(p: Profile, slot: number, now: number, useGems = false): { ok: true; reward: ChestReward; gemsSpent: number } | { ok: false; reason: string } {
  const c = p.chests[slot];
  if (!c) return { ok: false, reason: 'empty slot' };
  let gemsSpent = 0;
  if (chestState(c, now) !== 'ready') {
    if (!useGems) return { ok: false, reason: 'still locked' };
    gemsSpent = gemsToOpen(c, now);
    if (p.gems < gemsSpent) return { ok: false, reason: 'not enough gems' };
    p.gems -= gemsSpent;
  }
  p.chests[slot] = null;
  // the tutorial chest always completes the starter deck
  const reward = grantChest(p, c.kind, c.arena, p.tutorial === 'chest' ? [...TUTORIAL_CARDS.filter((x) => !owns(p, x)), 'scrapBot'] : undefined);
  return { ok: true, reward, gemsSpent };
}

/** roll + add a chest's contents (also used by trophy road chests and the tutorial chest) */
export function grantChest(p: Profile, kind: ChestKind, arena: number, forced?: CardId[]): ChestReward {
  const n = (p.stats.chestsOpened ?? 0) + 1;
  const owned = new Set(Object.keys(p.cards) as CardId[]);
  const reward = rollChest(kind, arena, (p.seed + n * 7919) >>> 0, owned);
  if (forced) for (const card of forced) {
    const have = reward.cards.find((s) => s.card === card);
    if (!have) reward.cards.unshift({ card, count: 2, rarity: CARDS[card].rarity, isNew: !owned.has(card) });
    else have.count = Math.max(have.count, 2);
  }
  p.coins += reward.coins;
  p.gems += reward.gems;
  for (const s of reward.cards) {
    const o = p.cards[s.card];
    if (o) o.count += s.count; else p.cards[s.card] = { level: 1, count: s.count - 1 }; // the first copy unlocks the card
  }
  p.stats.cardsFound = Object.keys(p.cards).length;
  bump(p, 'chestsOpened');
  if (p.tutorial === 'chest') p.tutorial = 'upgrade';
  return reward;
}

// ---- battles ----

export interface BattleSummary {
  result: 'win' | 'loss' | 'draw';
  /** enemy towers destroyed by the player */
  crowns: number;
  elixir: number;
  chaosPicks: number;
  /** cards the player deployed, by card */
  deployed: Partial<Record<CardId, number>>;
}
export interface BattleRewards {
  trophies: number;
  xp: number;
  levelsGained: number;
  chest: ChestKind | null;
  /** a win but every slot was full */
  slotsFull: boolean;
  quests: Array<{ id: string; text: string; progress: number; goal: number; done: boolean }>;
  newArena: number | null;
}

/** Both first-battle paths grant the same single guaranteed starter chest. */
export function finishFirstBattle(p: Profile, now: number): boolean {
  if (p.tutorial !== 'battle') return false;
  p.chests[0] = { kind: 'wooden', arena: 0, unlockStart: now, unlockEnd: now };
  p.tutorial = 'chest';
  return true;
}

/** Apply a finished battle to the profile: trophies, XP, chest, quest & stat progress. */
export function applyBattle(p: Profile, b: BattleSummary, now: number, tzOffsetMin = 0): BattleRewards {
  refreshQuests(p, now, tzOffsetMin);
  const arenaBefore = arenaIndex(p.trophies);
  const tro = trophyChange(p.trophies, b.result);
  p.trophies = Math.max(0, p.trophies + tro);
  p.bestTrophies = Math.max(p.bestTrophies, p.trophies);
  p.stats.bestTrophies = p.bestTrophies;
  bump(p, 'battles');
  if (b.result === 'win') bump(p, 'wins'); else if (b.result === 'loss') bump(p, 'losses'); else bump(p, 'draws');
  bump(p, 'towers', b.crowns);
  if (b.crowns >= 3) bump(p, 'crowns3');
  bump(p, 'elixir', b.elixir);
  bump(p, 'chaosPicks', b.chaosPicks);
  for (const [c, n] of Object.entries(b.deployed)) bump(p, `deploy:${c}`, n ?? 0);
  const xp = b.result === 'win' ? WIN_XP : LOSS_XP;
  const levelsGained = addXp(p, xp);
  let chest: ChestKind | null = null;
  let slotsFull = false;
  if (finishFirstBattle(p, now)) {
    chest = 'wooden';
  } else if (b.result === 'win') {
    const slot = freeSlot(p);
    if (slot >= 0) {
      chest = CHEST_CYCLE[p.cycle % CHEST_CYCLE.length];
      p.cycle++;
      p.chests[slot] = { kind: chest, arena: arenaIndex(p.trophies), unlockStart: null, unlockEnd: null };
    } else slotsFull = true;
  }
  const arenaAfter = arenaIndex(p.trophies);
  return {
    trophies: tro, xp, levelsGained, chest, slotsFull, newArena: arenaAfter > arenaBefore ? arenaAfter : null,
    quests: p.quests.list.map((q) => { const d = QUEST_BY_ID[q.id]; const prog = questProgress(p, q); return { id: q.id, text: d.text, progress: prog, goal: d.goal, done: prog >= d.goal }; }),
  };
}

// ---- daily quests ----

const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUEST_POOL.map((q) => [q.id, q]));
export const questDef = (id: string) => QUEST_BY_ID[id];
/** local day number (quests reset at local midnight); tzOffsetMin = Date#getTimezoneOffset() */
export const dayNumber = (now: number, tzOffsetMin = 0) => Math.floor((now - tzOffsetMin * 60000) / 86400000);
/** ms until the next reset */
export const msToReset = (now: number, tzOffsetMin = 0) => (dayNumber(now, tzOffsetMin) + 1) * 86400000 + tzOffsetMin * 60000 - now;

/** pick today's 3 quests (seeded by player + day); progress counts from the start of the day */
export function refreshQuests(p: Profile, now: number, tzOffsetMin = 0) {
  const day = dayNumber(now, tzOffsetMin);
  if (p.quests.day === day && p.quests.list.length) return false;
  const rng = new Rng((p.seed ^ (day * 2654435761)) >>> 0);
  const pool = QUEST_POOL.filter((q) => !q.stat.startsWith('deploy:') || owns(p, q.stat.slice(7) as CardId));
  const picks: QuestDef[] = [];
  // one "win" quest, then two others with different stats
  const wins = pool.filter((q) => q.stat === 'wins');
  picks.push(wins[rng.int(wins.length)]);
  while (picks.length < 3) {
    const q = pool[rng.int(pool.length)];
    if (!picks.some((x) => x.stat === q.stat)) picks.push(q);
  }
  p.quests = { day, list: picks.map((q) => ({ id: q.id, base: p.stats[q.stat] ?? 0, claimed: false })) };
  return true;
}
/** progress since the quest was handed out */
export const questProgress = (p: Profile, q: QuestState) => Math.min(QUEST_BY_ID[q.id].goal, (p.stats[QUEST_BY_ID[q.id].stat] ?? 0) - q.base);

export function claimQuest(p: Profile, id: string): { coins: number; gems: number } | null {
  const q = p.quests.list.find((x) => x.id === id);
  if (!q || q.claimed) return null;
  const d = QUEST_BY_ID[id];
  if (questProgress(p, q) < d.goal) return null;
  q.claimed = true;
  p.coins += d.coins; p.gems += d.gems;
  return { coins: d.coins, gems: d.gems };
}

// ---- achievements ----

export const achievementProgress = (p: Profile, a: AchievementDef, verifiedTrophies = p.account?.vtrophies ?? 0) => Math.min(a.goal, a.stat === 'verifiedTrophies' ? verifiedTrophies : a.stat === 'bestTrophies' ? p.bestTrophies : a.stat === 'cardsFound' ? Object.keys(p.cards).length : p.stats[a.stat] ?? (a.stat === 'maxCardLevel' ? 1 : 0));
export function claimAchievement(p: Profile, id: string, verifiedTrophies = 0): number | null {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a || p.achievements[id]?.claimed || achievementProgress(p, a, verifiedTrophies) < a.goal) return null;
  p.achievements[id] = { claimed: true };
  p.gems += a.gems;
  for (const c of COSMETICS) if (c.achievement === id && !p.cosmetics.owned.includes(c.id)) p.cosmetics.owned.push(c.id);
  return a.gems;
}

// ---- trophy road ----

export function claimRoad(p: Profile, index: number, now: number, verifiedTrophies = 0): RoadReward | null {
  const m = TROPHY_ROAD[index];
  if (!m || p.road.claimed.includes(index) || (m.verified ? verifiedTrophies : p.bestTrophies) < m.trophies) return null;
  p.road.claimed.push(index);
  const r = m.reward;
  if (r.type === 'coins') p.coins += r.amount;
  else if (r.type === 'gems') p.gems += r.amount;
  else if (r.type === 'cosmetic' && !p.cosmetics.owned.includes(r.id)) p.cosmetics.owned.push(r.id);
  else if (r.type === 'chest') { grantChest(p, r.chest, arenaIndex(p.trophies)); void now; }
  return r;
}

// ---- notifications (tab badges) ----

export function claimables(p: Profile, now: number) {
  return {
    upgrades: (Object.keys(p.cards) as CardId[]).filter((c) => cardProgress(p, c).canUpgrade).length,
    chests: p.chests.filter((c) => c && chestState(c, now) === 'ready').length,
    road: TROPHY_ROAD.filter((m, i) => (m.verified ? (p.account?.vtrophies ?? 0) : p.bestTrophies) >= m.trophies && !p.road.claimed.includes(i)).length,
    quests: p.quests.list.filter((q) => !q.claimed && questProgress(p, q) >= QUEST_BY_ID[q.id].goal).length,
    achievements: ACHIEVEMENTS.filter((a) => !p.achievements[a.id]?.claimed && achievementProgress(p, a) >= a.goal).length,
  };
}
