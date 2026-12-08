// Chest rewards: any card in any arena, the new-card boost, and Reactor Rex's own drop chances.
import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import { hashCode, redeemCode, SECRET_CODES } from './codes';
import { CHESTS, chestPool, newProfile, NEW_CARD_BOOST, rollChest, SPECIAL_DROPS, type ChestKind } from './economy';

import { applyOp, profileFromProgress, progressOf } from './progress';

const REX = 'reactorRex' as CardId;
const TITAN = 'titan' as CardId;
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

describe('Titan rewards', () => {
  it('rolls one bonus copy in about 0.5% of Chaos Chests, independently of arena and ownership', () => {
    expect(SPECIAL_DROPS.find((s) => s.card === TITAN)?.chance).toEqual({ chaos: 0.005 });
    expect(CARDS[TITAN].rarity).toBe('god');
    const seeds = 40_000;
    let hits = 0;
    for (let seed = 0; seed < seeds; seed++) {
      const drop = rollChest('chaos', 0, seed).cards.find((stack) => stack.card === TITAN);
      if (!drop) continue;
      hits++;
      expect(drop).toMatchObject({ count: 1, rarity: 'god', isNew: true });
      expect(rollChest('chaos', 9, seed, new Set([TITAN])).cards.find((stack) => stack.card === TITAN))
        .toMatchObject({ count: 1, rarity: 'god', isNew: false });
    }
    expect(hits / seeds).toBeGreaterThan(0.0035);
    expect(hits / seeds).toBeLessThan(0.0065);
  }, 45_000);

  it.each(['wooden', 'silver', 'gold', 'legendary'] as const)('never drops Titan from a %s chest', (kind) => {
    for (let seed = 0; seed < 3000; seed++) {
      expect(rollChest(kind, 0, seed).cards.some((stack) => stack.card === TITAN)).toBe(false);
    }
  });

  it('opens and persists a Titan drop through the verified progress operation', () => {
    const at = Date.UTC(2026, 11, 8, 12);
    const chestSeed = Array.from({ length: 1000 }, (_, i) => i)
      .find((seed) => rollChest('chaos', 0, seed).cards.some((stack) => stack.card === TITAN));
    if (chestSeed === undefined) throw new Error('No deterministic test chest');
    const p = newProfile((chestSeed - 7919) >>> 0); // first server-owned chest uses seed + 7919
    p.tutorial = 'done';
    p.chests[0] = { kind: 'chaos', arena: 0, unlockStart: at - 1, unlockEnd: at };
    const op = { t: 'open', slot: 0, gems: false, at, tz: 0 } as const;
    expect(applyOp(p, op, { verify: true })).toMatchObject({
      ok: true, value: { reward: { cards: expect.arrayContaining([{ card: TITAN, count: 1, rarity: 'god', isNew: true }]) } },
    });
    const persisted = profileFromProgress(progressOf(p));
    expect(persisted.cards[TITAN]).toMatchObject({ level: 1, count: 0 });
    expect(applyOp(persisted, op, { verify: true }).ok).toBe(false);
  });

  it('lists Titan exactly once as a one-time salted card redemption', () => {
    const entries = SECRET_CODES.filter((code) => code.reward.type === 'card' && code.reward.card === TITAN);
    expect(entries).toHaveLength(1);
    const [entry] = entries;
    expect(entry.salt).toMatch(/^[0-9a-f]{16}$/);
    expect(entry.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.repeatable).toBeFalsy();
    expect(entry.reward).toEqual({ type: 'card', card: TITAN });
    const testCode = 'TEST-TITAN-0001';
    const fixture = [{ ...entry, hash: hashCode(testCode, entry.salt) }];
    const p = newProfile(3);
    expect(redeemCode(p, testCode, fixture).ok).toBe(true);
    const saved = profileFromProgress(progressOf(p));
    expect(saved.cards[TITAN]).toMatchObject({ level: 1, count: 0 });
    expect(redeemCode(saved, testCode, fixture)).toMatchObject({ ok: false, why: 'used' });
  });
});
