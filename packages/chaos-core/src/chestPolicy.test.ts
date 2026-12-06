import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, registerCard, type CardId, type CardRarity } from './balance';
import { CHESTS, chestCardWeight, chestOdds, REACTOR_REX_CHEST_ODDS, rollChest, type ChestKind } from './economy';

const rex = 'reactorRex' as CardId;
// Test this worktree independently of the separately authored card. Integrated builds exercise the real definition.
if (!CARD_IDS.includes(rex)) registerCard({ ...CARDS.scrapBot, id: rex, name: 'Reactor Rex', rarity: 'god', modifiers: [] as unknown as typeof CARDS.scrapBot.modifiers });
const other = 'testChestGod' as CardId;
registerCard({ ...CARDS.scrapBot, id: other, name: 'Test Chest GOD', rarity: 'god', modifiers: [] as unknown as typeof CARDS.scrapBot.modifiers });
const tiers: CardRarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic', 'god'];
const kinds = Object.keys(CHESTS) as ChestKind[];

describe('any-arena chest policy', () => {
  it('preserves a base chance for unowned cards and caps the small same-rarity bias', () => {
    expect([undefined, 3, 1, 0, 99].map(chestCardWeight)).toEqual([25, 20, 22, 22, 20]);
    const owned = new Set<CardId>(['scrapBot', 'laserDrone']);
    const p = { scrapBot: { count: 0 }, laserDrone: { count: 99 } };
    expect(rollChest('chaos', 0, 9, owned, p)).toEqual(rollChest('chaos', 0, 9, owned, p));
  });

  it('offers both GOD routes for every chest and keeps fixed exact odds for Reactor Rex', () => {
    expect(REACTOR_REX_CHEST_ODDS.chaos).toBe(0.005);
    expect(REACTOR_REX_CHEST_ODDS.legendary).toBe(0.001);
    for (const k of kinds) {
      const o = chestOdds(k);
      expect(o.reactorRex).toBeGreaterThan(0);
      expect(o.otherGod).toBeGreaterThan(0);
      expect(o.reactorRex + o.otherGod).toBeLessThan(o.mythic);
    }
    for (const k of ['chaos', 'legendary'] as const) {
      let rexDrops = 0;
      let otherGod = 0;
      const owned = new Set(CARD_IDS);
      const sample = 35_000;
      for (let s = 0; s < sample; s++) {
        const result = rollChest(k, 0, s).cards;
        const count = result.filter(c => c.card === rex).length;
        rexDrops += count;
        otherGod += Number(result.some(c => c.card !== rex && c.rarity === 'god'));
        if (count) expect(rollChest(k, 4, s, owned, { [rex]: { count: 0 } }).cards.some(c => c.card === rex)).toBe(true);
      }
      expect(otherGod).toBeGreaterThan(0);
      expect(rexDrops / sample).toBeCloseTo(REACTOR_REX_CHEST_ODDS[k], 2);
      expect(rexDrops / sample).toBeGreaterThan(REACTOR_REX_CHEST_ODDS[k] * 0.72);
      expect(rexDrops / sample).toBeLessThan(REACTOR_REX_CHEST_ODDS[k] * 1.28);
    }
  });

  it('has a strictly decreasing expected copy ladder in every chest and at both arena extremes', () => {
    for (const kind of kinds) for (const a of [0, 4]) {
      const copies = Object.fromEntries(tiers.map(r => [r, 0])) as Record<CardRarity, number>;
      for (let s = 0; s < 16_000; s++) {
        for (const item of rollChest(kind, a, s).cards) copies[item.rarity] += item.count;
      }
      for (let i = 1; i < tiers.length; i++) {
        expect(copies[tiers[i - 1]], `${kind} arena ${a}: ${tiers[i - 1]} vs ${tiers[i]}`).toBeGreaterThan(copies[tiers[i]]);
      }
    }
  });
});
