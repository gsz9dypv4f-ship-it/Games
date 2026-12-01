import { describe, expect, it } from 'vitest';
import { CARDS } from './balance';
import { newProfile } from './economy';
import { load, serialize } from './save';
import { buy, isBought, shopItems } from './shop';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 1, 10);
const player = () => { const p = newProfile(77); p.tutorial = 'done'; p.coins = 5000; p.gems = 1000; return p; };

describe('shop (coins and gems only)', () => {
  it('free gift, 2 card deals from found cards, offer, chests, coin bundles; no Chaos Chest, no GOD cards', () => {
    const p = player();
    const items = shopItems(p, T0);
    expect(items.filter((i) => i.kind === 'gift')).toHaveLength(1);
    const deals = items.filter((i) => i.kind === 'card');
    expect(deals.length).toBe(2);
    for (const d of deals) if (d.kind === 'card') { expect(p.cards[d.card]).toBeTruthy(); expect(CARDS[d.card].rarity).not.toBe('god'); }
    expect(items.some((i) => i.kind === 'chest' && i.chest === 'chaos')).toBe(false);
    expect(items.filter((i) => i.kind === 'coins')).toHaveLength(3);
    expect(items.filter((i) => i.kind === 'offer')).toHaveLength(1);
  });

  it('daily deals refresh every day and are the same within a day', () => {
    const p = player();
    const ids = (t: number) => JSON.stringify(shopItems(p, t).filter((i) => i.kind === 'card'));
    expect(ids(T0)).toBe(ids(T0 + 3600e3));
    const days = new Set([0, 1, 2, 3, 4].map((d) => ids(T0 + d * DAY)));
    expect(days.size).toBeGreaterThan(1);
  });

  it('buying: pays, grants, once a day for deals; chests and coins any time', () => {
    const p = player();
    const items = shopItems(p, T0);
    const deal = items.find((i) => i.kind === 'card')!;
    if (deal.kind !== 'card') throw new Error();
    const before = p.cards[deal.card]!.count, coins = p.coins;
    expect(buy(p, deal.id, T0).ok).toBe(true);
    expect(p.cards[deal.card]!.count).toBe(before + deal.count);
    expect(p.coins).toBe(coins - deal.price.coins);
    expect(isBought(p, deal, T0)).toBe(true);
    expect(buy(p, deal.id, T0)).toEqual({ ok: false, reason: 'Already bought today.' });
    // next day: new deals, new gift
    expect(isBought(p, shopItems(p, T0 + DAY).find((i) => i.kind === 'gift')!, T0 + DAY)).toBe(false);
    const gems = p.gems;
    const r = buy(p, 'chest:gold', T0);
    expect(r.ok && r.chest?.kind).toBe('gold');
    expect(p.gems).toBeLessThanOrEqual(gems - 160 + 8); // the chest gives a few gems back
    expect(buy(p, 'chest:gold', T0).ok).toBe(true); // chests can be bought again
    const c2 = p.coins;
    expect(buy(p, 'coins:1000', T0).ok).toBe(true);
    expect(p.coins).toBe(c2 + 1000);
  });

  it('refuses when you cannot afford it, and the free gift costs nothing', () => {
    const p = player();
    p.coins = 0; p.gems = 0;
    const deal = shopItems(p, T0).find((i) => i.kind === 'card')!;
    expect(buy(p, deal.id, T0)).toEqual({ ok: false, reason: 'Not enough coins.' });
    expect(buy(p, 'chest:silver', T0)).toEqual({ ok: false, reason: 'Not enough gems.' });
    const gift = shopItems(p, T0).find((i) => i.kind === 'gift')!;
    expect(buy(p, gift.id, T0).ok).toBe(true);
    expect(buy(p, gift.id, T0).ok).toBe(false);
  });

  it('purchases survive save/load', () => {
    const p = player();
    const gift = shopItems(p, T0).find((i) => i.kind === 'gift')!;
    buy(p, gift.id, T0);
    const back = load(serialize(p), null, 1).profile;
    expect(isBought(back, gift, T0)).toBe(true);
  });
});
