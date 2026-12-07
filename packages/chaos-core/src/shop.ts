// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH - SHOP (in-game currency only: coins and gems, which   ║
// ║  are earned by playing. There is no real money anywhere.)           ║
// ╚══════════════════════════════════════════════════════════════════════╝
// - a free daily gift
// - 3 daily card deals (coins), refreshed every day, from cards you've found
// - chests for gems (never the Chaos Chest: GOD cards stay drop-only)
// - coin bundles for gems
// - a weekly special offer
// Everything is seeded by player + day, so a refresh shows the same deals.
import { CARDS, type CardId, type CardRarity } from './balance';
import { arenaIndex, dayNumber, rewardArena, grantCards, grantChest, type ChestKind, type ChestReward, type Profile } from './economy';
import { Rng } from './rng';

export type ShopItem =
  | { id: string; kind: 'gift'; reward: { coins: number } | { chest: ChestKind } }
  | { id: string; kind: 'card'; card: CardId; count: number; price: { coins: number } }
  | { id: string; kind: 'chest'; chest: ChestKind; price: { gems: number } }
  | { id: string; kind: 'coins'; coins: number; price: { gems: number } }
  | { id: string; kind: 'offer'; name: string; coins: number; chest: ChestKind; price: { gems: number } };

/** how many copies / what price a daily card deal has, by rarity */
export const DEAL: Record<CardRarity, { count: number; coins: number }> = {
  common: { count: 10, coins: 100 }, rare: { count: 3, coins: 300 }, epic: { count: 1, coins: 1000 },
  legendary: { count: 1, coins: 15000 }, mythic: { count: 1, coins: 30000 }, god: { count: 0, coins: 0 },
};
export const SHOP_CHESTS: Array<{ chest: ChestKind; gems: number }> = [{ chest: 'silver', gems: 60 }, { chest: 'gold', gems: 160 }, { chest: 'legendary', gems: 450 }];
export const COIN_BUNDLES: Array<{ coins: number; gems: number }> = [{ coins: 1000, gems: 60 }, { coins: 5000, gems: 250 }, { coins: 20000, gems: 900 }];
const OFFERS: Array<{ name: string; coins: number; chest: ChestKind; gems: number }> = [
  { name: 'Builder Bundle', coins: 2500, chest: 'gold', gems: 220 },
  { name: 'Arena Rush', coins: 1500, chest: 'silver', gems: 120 },
  { name: 'Treasure Trove', coins: 6000, chest: 'legendary', gems: 560 },
];

export const weekNumber = (now: number, tz = 0) => Math.floor((dayNumber(now, tz) + 3) / 7); // weeks start on Monday
/** ms until the weekly offer changes */
export const msToWeekEnd = (now: number, tz = 0) => ((weekNumber(now, tz) + 1) * 7 - 3) * 86400000 + tz * 60000 - now;

export interface ShopState { day: number; bought: string[] }

/** today's shop for this player */
export function shopItems(p: Profile, now: number, tz = 0): ShopItem[] {
  const day = dayNumber(now, tz);
  const rng = new Rng((p.seed ^ Math.imul(day, 0x9e3779b1)) >>> 0);
  const arena = arenaIndex(p.trophies);
  const owned = (Object.keys(p.cards) as CardId[]).filter((c) => CARDS[c].rarity !== 'god');
  const pick = (rarities: CardRarity[]) => {
    const list = owned.filter((c) => rarities.includes(CARDS[c].rarity));
    return list.length ? list[rng.int(list.length)] : null;
  };
  const items: ShopItem[] = [];
  items.push({ id: `gift:${day}`, kind: 'gift', reward: day % 4 === 3 ? { chest: 'wooden' } : { coins: Math.round(60 * (1 + rewardArena(arena) * 0.5)) } });
  const used = new Set<CardId>();
  // two card deals next to the free gift (like the reference layout): a common/rare one and a rarer one
  for (const [slot, rs] of [[0, ['common', 'rare']], [1, ['epic', 'rare', 'legendary']]] as Array<[number, CardRarity[]]>) {
    let c = pick(rs);
    for (let t = 0; t < 6 && c && used.has(c); t++) c = pick(rs);
    if (!c || used.has(c)) continue;
    used.add(c);
    const d = DEAL[CARDS[c].rarity];
    items.push({ id: `card:${day}:${slot}`, kind: 'card', card: c, count: d.count, price: { coins: Math.round(d.coins * (1 + rewardArena(arena) * 0.25)) } });
  }
  const week = weekNumber(now, tz);
  const o = OFFERS[week % OFFERS.length];
  items.push({ id: `offer:${week}`, kind: 'offer', name: o.name, coins: o.coins, chest: o.chest, price: { gems: o.gems } });
  for (const c of SHOP_CHESTS) items.push({ id: `chest:${c.chest}`, kind: 'chest', chest: c.chest, price: { gems: c.gems } });
  for (const b of COIN_BUNDLES) items.push({ id: `coins:${b.coins}`, kind: 'coins', coins: b.coins, price: { gems: b.gems } });
  return items;
}

/** items bought today (daily items and the weekly offer can only be bought once) */
function shopState(p: Profile, now: number, tz: number): ShopState {
  const day = dayNumber(now, tz);
  const s = p.shop;
  if (!s || s.day !== day) {
    // keep the weekly offer's purchase across days of the same week
    const keep = (s?.bought ?? []).filter((id) => id === `offer:${weekNumber(now, tz)}`);
    p.shop = { day, bought: keep };
  }
  return p.shop!;
}

export function isBought(p: Profile, item: ShopItem, now: number, tz = 0) {
  if (item.kind === 'chest' || item.kind === 'coins') return false; // always available
  return shopState(p, now, tz).bought.includes(item.id);
}

export type BuyResult = { ok: true; chest?: { kind: ChestKind; reward: ChestReward }; coins?: number; cards?: { card: CardId; count: number } } | { ok: false; reason: string };

export function buy(p: Profile, itemId: string, now: number, tz = 0): BuyResult {
  const item = shopItems(p, now, tz).find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: 'This deal has ended.' };
  if (isBought(p, item, now, tz)) return { ok: false, reason: 'Already bought today.' };
  const price = 'price' in item ? item.price : null;
  if (price && 'coins' in price && p.coins < price.coins) return { ok: false, reason: 'Not enough coins.' };
  if (price && 'gems' in price && p.gems < price.gems) return { ok: false, reason: 'Not enough gems.' };
  if (price && 'coins' in price) p.coins -= price.coins;
  if (price && 'gems' in price) p.gems -= price.gems;
  const st = shopState(p, now, tz);
  if (item.kind !== 'chest' && item.kind !== 'coins') st.bought.push(item.id);
  p.stats.shopBuys = (p.stats.shopBuys ?? 0) + 1;
  const arena = arenaIndex(p.trophies);
  switch (item.kind) {
    case 'gift':
      if ('coins' in item.reward) { p.coins += item.reward.coins; return { ok: true, coins: item.reward.coins }; }
      return { ok: true, chest: { kind: item.reward.chest, reward: grantChest(p, item.reward.chest, arena) } };
    case 'card':
      grantCards(p, item.card, item.count);
      return { ok: true, cards: { card: item.card, count: item.count } };
    case 'chest':
      return { ok: true, chest: { kind: item.chest, reward: grantChest(p, item.chest, arena) } };
    case 'coins':
      p.coins += item.coins;
      return { ok: true, coins: item.coins };
    case 'offer':
      p.coins += item.coins;
      return { ok: true, coins: item.coins, chest: { kind: item.chest, reward: grantChest(p, item.chest, arena) } };
  }
}
