// Chest rewards: any card in any arena, the new-card boost, and Reactor Rex's own drop chances.
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, registerCard, type CardDef, type CardId } from './balance';
import { SECRET_CODES } from './codes';
import { CHESTS, chestPool, NEW_CARD_BOOST, rollChest, SPECIAL_DROPS, type ChestKind } from './economy';

const REX = 'reactorRex' as CardId;
const rexIn = (kind: ChestKind, seeds: number) => {
  let n = 0;
  for (let s = 0; s < seeds; s++) if (rollChest(kind, 2, s).cards.some((c) => c.card === REX)) n++;
  return n;
};

describe('chest rewards', () => {
  it('every card except GOD and dev cards can drop, whatever the arena', () => {
    const pool = chestPool();
    expect(pool.length).toBeGreaterThan(40);
    for (const c of pool) expect(CARDS[c].rarity === 'god' || !!CARDS[c].dev).toBe(false);
  });

  it('cards you do not own yet come up more often', () => {
    const commons = chestPool().filter((c) => CARDS[c].rarity === 'common');
    const target = commons[0];
    const count = (owned: Set<CardId>) => {
      let n = 0;
      for (let s = 0; s < 1500; s++) if (rollChest('silver', 0, s, owned).cards.some((c) => c.card === target)) n++;
      return n;
    };
    const allOwned = new Set(chestPool());
    const allButTarget = new Set(chestPool().filter((c) => c !== target));
    const base = count(allOwned), boosted = count(allButTarget);
    expect(NEW_CARD_BOOST).toBeGreaterThan(1);
    expect(boosted).toBeGreaterThan(base * 1.8);
  });

  it('Reactor Rex: 0.5% from Chaos Chests, 0.1% from Legendary Chests, never anything else', () => {
    expect(SPECIAL_DROPS.find((s) => s.card === REX)?.chance).toEqual({ chaos: 0.005, legendary: 0.001 });
    // not in the game yet: the roll happens but nothing drops
    expect(REX in CARDS).toBe(false);
    const before = rollChest('chaos', 2, 123);
    expect(rexIn('chaos', 3000)).toBe(0);
    registerCard({ id: REX as CardId, name: 'Reactor Rex', cost: 9, kind: 'unit', rarity: 'god', unique: true, icon: '', description: '',
      unit: { hp: 6000, damage: 300, hitSpeed: 1.5, speed: 0.8, range: 1, sight: 7, radius: 1, targets: 'ground' }, modifiers: [] } as unknown as CardDef);
    try {
      const chaos = rexIn('chaos', 40_000) / 40_000;
      expect(chaos).toBeGreaterThan(0.0035);
      expect(chaos).toBeLessThan(0.0065);
      const legendary = rexIn('legendary', 60_000) / 60_000;
      expect(legendary).toBeGreaterThan(0.0005);
      expect(legendary).toBeLessThan(0.0016);
      for (const k of ['wooden', 'silver', 'gold'] as const) expect(rexIn(k, 3000)).toBe(0);
      // Rex has its own chance: the general GOD roll never picks it
      expect(CHESTS.chaos.godChance).toBeGreaterThan(0);
      // a chest without a Rex hit is unchanged by Rex arriving
      const after = rollChest('chaos', 2, 123);
      if (!after.cards.some((c) => c.card === REX)) expect(after).toEqual(before);
    } finally {
      delete (CARDS as Record<string, unknown>)[REX];
      CARD_IDS.splice(CARD_IDS.indexOf(REX as CardId), 1);
    }
  });

  it('Reactor Rex secret code is stored only as a salted hash and grants the card (saved until it arrives)', () => {
    const e = SECRET_CODES.find((c) => c.reward.type === 'card' && c.reward.card === REX);
    expect(e).toBeDefined();
    expect(e!.salt).toMatch(/^[0-9a-f]{16}$/);
    expect(e!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(e!.repeatable).toBeFalsy();
  });
});
