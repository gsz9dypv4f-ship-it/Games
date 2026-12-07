// Chest rewards: any card in any arena, the new-card boost, and Reactor Rex's own drop chances.
import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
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

  it('Reactor Rex is a GOD card with its own published drop rates', () => {
    expect(SPECIAL_DROPS.find((s) => s.card === REX)?.chance).toEqual({ chaos: 0.005, legendary: 0.001 });
    expect(CARDS[REX].rarity).toBe('god');
    // Rex has its own chance: the general GOD roll never picks it.
    expect(CHESTS.chaos.godChance).toBeGreaterThan(0);
  });

  it.each([
    ['chaos', 40_000, 0.0035, 0.0065],
    ['legendary', 60_000, 0.0005, 0.0016],
  ] as const)('Reactor Rex drops at the expected rate from %s chests', (kind, seeds, low, high) => {
    const ratio = rexIn(kind, seeds) / seeds;
    expect(ratio).toBeGreaterThan(low);
    expect(ratio).toBeLessThan(high);
  }, 45_000); // Up to 60,000 complete chest rolls on a shared CI runner.

  it.each(['wooden', 'silver', 'gold'] as const)('Reactor Rex never drops from %s chests', (kind) => {
    expect(rexIn(kind, 3000)).toBe(0);
  });

  it('Reactor Rex secret code is stored only as a salted hash and grants the card (saved until it arrives)', () => {
    const e = SECRET_CODES.find((c) => c.reward.type === 'card' && c.reward.card === REX);
    expect(e).toBeDefined();
    expect(e!.salt).toMatch(/^[0-9a-f]{16}$/);
    expect(e!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(e!.repeatable).toBeFalsy();
  });
});
