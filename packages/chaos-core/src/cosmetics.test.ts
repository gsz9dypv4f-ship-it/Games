import { describe, expect, it } from 'vitest';
import {
  ARENAS, COSMETICS, TROPHY_ROAD, adoptProgress, applyOp, exportCode, importCode, newProfile,
  progressOf, profileFromProgress, towerSkinFor,
} from './index';

const earnRoad = (p: ReturnType<typeof newProfile>, id: string, verifiedTrophies: number) =>
  applyOp(p, { t: 'road', i: TROPHY_ROAD.findIndex((m) => m.reward.type === 'cosmetic' && m.reward.id === id), at: 0, tz: 0 }, { verifiedTrophies });

describe('cosmetics catalogue, loadout and progress codec', () => {
  it('defines two different styles per arena and unique IDs', () => {
    expect(new Set(COSMETICS.map((x) => x.id)).size).toBe(COSMETICS.length);
    for (const a of ARENAS) {
      const matching = COSMETICS.filter((c) => c.kind === 'towerSkin' && c.arena === a.id);
      expect(matching).toHaveLength(2);
      expect(new Set(matching.map((c) => c.colors.join(','))).size).toBe(2);
    }
  });

  it('grants by verified thresholds permanently and rejects locked or out-of-arena equipment', () => {
    const p = newProfile(84185);
    expect(applyOp(p, { t: 'cosmetic', id: 'skin.sunny.kite', arena: 'sunny', at: 0, tz: 0 })).toEqual({ ok: false, reason: 'cosmetic not earned' });
    p.trophies = p.bestTrophies = 9999;
    expect(earnRoad(p, 'badge.rival', 39)).toMatchObject({ ok: false });
    expect(p.cosmetics.owned).not.toContain('badge.rival');
    expect(earnRoad(p, 'badge.rival', 40)).toMatchObject({ ok: true });
    expect(earnRoad(p, 'badge.rival', 40)).toMatchObject({ ok: false });
    expect(earnRoad(p, 'skin.sunny.kite', 40)).toMatchObject({ ok: true });
    expect(p.cosmetics.owned.filter((s) => s === 'badge.rival')).toHaveLength(1);
    expect(p.cosmetics.owned).not.toContain('badge.ace');
    expect(applyOp(p, { t: 'cosmetic', id: 'skin.sunny.kite', arena: 'neon', at: 0, tz: 0 })).toEqual({ ok: false, reason: 'wrong arena for skin' });
    expect(applyOp(p, { t: 'cosmetic', id: 'badge.rival', arena: 'sunny', at: 0, tz: 0 })).toEqual({ ok: false, reason: 'not an arena cosmetic' });
    expect(applyOp(p, { t: 'cosmetic', id: 'skin.sunny.kite', arena: 'sunny', at: 0, tz: 0 })).toMatchObject({ ok: true });
    expect(towerSkinFor(p, 0)?.id).toBe('skin.sunny.kite');
    expect(towerSkinFor(p, 1)).toBe(undefined);
  });

  it('round-trips typed loadouts and adopts authoritative selections instead of local claims', () => {
    const p = newProfile(4);
    expect(earnRoad(p, 'skin.sunny.kite', 2500)).toMatchObject({ ok: true });
    expect(earnRoad(p, 'skin.neon.arcade', 2500)).toMatchObject({ ok: true });
    const badge = { t: 'ach', id: 'cosmeticAce', at: 2, tz: 0 } as const;
    expect(applyOp(p, badge, { verifiedTrophies: 399 })).toMatchObject({ ok: false });
    expect(applyOp(p, badge, { verifiedTrophies: 400 })).toMatchObject({ ok: true });
    const open = { t: 'open', slot: 0, gems: false, at: 5, tz: 0 } as const;
    p.chests[0] = { kind: 'gold', arena: 0, unlockStart: 1, unlockEnd: 2 };
    expect(applyOp(p, open, { verifiedTrophies: 40 })).toMatchObject({ ok: true, value: { unlockedCosmetics: ['back.rally'] } });
    for (const [id, arena] of [['skin.sunny.kite', 'sunny'], ['skin.neon.arcade', 'neon'], ['back.rally', undefined], ['badge.ace', undefined]] as const) {
      expect(applyOp(p, { t: 'cosmetic', id, arena, at: 0, tz: 0 })).toMatchObject({ ok: true });
    }
    expect(importCode(exportCode(p), p.seed)).toMatchObject({ ok: true, profile: { cosmetics: p.cosmetics } });
    expect(profileFromProgress(progressOf(p)).cosmetics).toEqual(p.cosmetics);
    const client = newProfile(5);
    client.cosmetics.owned.push('badge.chaos');
    client.cosmetics.badge = 'badge.chaos';
    adoptProgress(client, progressOf(p));
    expect(client.cosmetics).toEqual(p.cosmetics);
    expect(client.cosmetics.owned).not.toContain('badge.chaos');
  });

  it('accepts old snapshots and repairs wrong-category, locked and mismatched saved selections', () => {
    const p = newProfile(6);
    const legacy = progressOf(p);
    delete legacy.cosmeticsEquipped;
    legacy.cosmeticsOwned = ['back.bolt'];
    expect(profileFromProgress(legacy).cosmetics).toMatchObject({ arenaSkins: {}, badge: 'badge.none', cardBack: 'back.classic' });
    const bad = { ...legacy, cosmeticsOwned: ['back.bolt', 'skin.neon.arcade', 'badge.rival', 'not-real'], cosmeticsEquipped: {
      towerSkin: 'back.bolt', cardBack: 'badge.rival', badge: 'badge.ace', arenaSkins: { sunny: 'skin.neon.arcade', neon: 'back.bolt' }, emoteSlots: [],
    } };
    const restored = profileFromProgress(bad);
    expect(restored.cosmetics).toMatchObject({ towerSkin: 'skin.classic', cardBack: 'back.classic', badge: 'badge.none', arenaSkins: {} });
    expect(restored.cosmetics.owned).not.toContain('not-real');
  });
});
