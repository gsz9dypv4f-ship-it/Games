import { describe, expect, it } from 'vitest';
import { applyOp, equippedEmotes, newProfile, profileFromProgress, progressOf, TROPHY_ROAD } from './index';

describe('earned battle reactions', () => {
  it('requires the verified Road reward and stores only one to four owned, unique IDs', () => {
    const p = newProfile(19);
    const slots = (ids: string[]) => applyOp(p, { t: 'emoteSlots', ids, at: 0, tz: 0 });
    expect(equippedEmotes(p)).toEqual(['laugh', 'wow', 'angry', 'gg']);
    expect(slots(['yeticheer'])).toMatchObject({ ok: false });
    const i = TROPHY_ROAD.findIndex((m) => m.reward.type === 'cosmetic' && m.reward.id === 'yeticheer');
    expect(i).toBeGreaterThan(25);
    const road = { t: 'road', i, at: 0, tz: 0 } as const;
    expect(applyOp(p, road, { verifiedTrophies: 89 })).toMatchObject({ ok: false });
    expect(applyOp(p, road, { verifiedTrophies: 90 })).toMatchObject({ ok: true });
    expect(slots(['yeticheer', 'yeticheer'])).toMatchObject({ ok: false });
    expect(slots(['yeticheer', 'wrong'])).toMatchObject({ ok: false });
    expect(slots(['yeticheer', 'laugh'])).toMatchObject({ ok: true });
    expect(equippedEmotes(profileFromProgress(progressOf(p)))).toEqual(['yeticheer', 'laugh']);
  });

  it('grants one Overload via an eligible Gold Chest or verified achievement', () => {
    const p = newProfile(30);
    p.chests[0] = { kind: 'gold', arena: 0, unlockStart: 1, unlockEnd: 2 };
    const open = { t: 'open', slot: 0, gems: false, at: 3, tz: 0 } as const;
    expect(applyOp(p, open, { verifiedTrophies: 180 })).toMatchObject({ ok: true, value: { unlockedCosmetics: ['back.rally', 'overload'] } });
    const ach = { t: 'ach', id: 'cosmeticOverload', at: 3, tz: 0 } as const;
    expect(applyOp(p, ach, { verifiedTrophies: 400 })).toMatchObject({ ok: true });
    expect(p.cosmetics.owned.filter((id) => id === 'overload')).toHaveLength(1);
    const alternate = newProfile(31);
    expect(applyOp(alternate, ach, { verifiedTrophies: 399 })).toMatchObject({ ok: false });
    expect(applyOp(alternate, ach, { verifiedTrophies: 400 })).toMatchObject({ ok: true });
    expect(alternate.cosmetics.owned).toContain('overload');
  });
});
