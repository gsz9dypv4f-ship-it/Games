// Secret codes: hashing, matching, rewards, once per player, pending unlocks, rate limit.
// (Made-up test codes only: the real ones are never written down in the repo.)
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, registerCard, type CardDef, type CardId } from './balance';
import { claimPendingCards, CODE_ATTEMPTS, hashCode, normalizeCode, redeemCode, SECRET_CODES, type CodeReward, type SecretCode } from './codes';
import { newProfile } from './economy';
import { load, serialize } from './save';

const reload = (p: ReturnType<typeof newProfile>) => load(serialize(p), null, 1).profile;

const entry = (code: string, reward: CodeReward, salt = 'testsalt0001'): SecretCode => ({ salt, hash: hashCode(code, salt), reward });
const T = Date.UTC(2026, 11, 1, 12);

describe('secret codes', () => {
  const list: SecretCode[] = [
    entry('TEST-COIN-0001', { type: 'coins', amount: 50_000 }),
    entry('TEST-GEMS-0002', { type: 'gems', amount: 5_000 }, 'othersalt'),
    entry('TEST-CHST-0003', { type: 'chests', kind: 'legendary', count: 3 }),
    entry('TEST-OCTO-0004', { type: 'card', card: 'octoOverlord', count: 500 }),
    entry('TEST-DXTR-0005', { type: 'card', card: 'testDexter' }),
    entry('TEST-MEGA-0006', { type: 'bundle', rewards: [{ type: 'allCards' }, { type: 'coins', amount: 100_000 }, { type: 'gems', amount: 10_000 }] }),
  ];

  it('stores only salted hashes: the real table has no readable codes, each entry its own salt', () => {
    expect(SECRET_CODES.length).toBeGreaterThanOrEqual(8);
    for (const c of SECRET_CODES) {
      expect(c.hash).toMatch(/^[0-9a-f]{64}$/);
      // Reactor Rex uses a 128-bit salt; the deployed older hashes keep their original salts.
      const rex = c.reward.type === 'card' && c.reward.card === 'reactorRex';
      expect(c.salt).toMatch(rex ? /^[0-9a-f]{32}$/ : /^[0-9a-f]{16}$/);
    }
    expect(new Set(SECRET_CODES.map((c) => c.salt)).size).toBe(SECRET_CODES.length);
    // the same code with another salt gives another hash
    expect(hashCode('ABCD', 'a')).not.toBe(hashCode('ABCD', 'b'));
  });

  it('the Chaos Chest + gems codes: their rewards are in the table (instant chest, 5 / 20 / 50 chests, 100,000 gems)', () => {
    const r = SECRET_CODES.map((c) => c.reward);
    expect(r).toContainEqual({ type: 'chests', kind: 'chaos', count: 1, open: true });
    for (const n of [5, 20, 50]) expect(r).toContainEqual({ type: 'chests', kind: 'chaos', count: n });
    expect(r).toContainEqual({ type: 'gems', amount: 100_000 });
  });

  it('an instant Chaos Chest opens at once (even with free slots) with the normal Chaos Chest odds; once per player', () => {
    const l = [entry('TEST-CHAO-0007', { type: 'chests', kind: 'chaos', count: 1, open: true })];
    const p = newProfile(4); p.tutorial = 'done';
    const r = redeemCode(p, 'TEST-CHAO-0007', l, T);
    if (!r.ok) throw new Error(r.reason);
    expect(r.granted.chestsToSlots).toEqual([]);
    expect(r.granted.chestsOpened).toHaveLength(1);
    expect(r.granted.chestsOpened[0].kind).toBe('chaos');
    expect(p.chests.every((c) => c === null)).toBe(true);
    expect(r.granted.chestsOpened[0].reward.cards.reduce((a, c) => a + c.count, 0)).toBeGreaterThanOrEqual(70); // a Chaos Chest's cards
    expect(redeemCode(p, 'TEST-CHAO-0007', l, T)).toMatchObject({ ok: false, why: 'used' });
  });

  it('5 / 20 / 50 Chaos Chests fill the free slots and the rest open straight away (like the Legendary chest code)', () => {
    for (const n of [5, 20, 50]) {
      const l = [entry(`TEST-CHAO-00${n}`, { type: 'chests', kind: 'chaos', count: n })];
      const p = newProfile(5); p.tutorial = 'done';
      p.chests[0] = { kind: 'wooden', arena: 0, unlockStart: null, unlockEnd: null }; // one slot already taken
      const coins0 = p.coins;
      const r = redeemCode(p, `TEST-CHAO-00${n}`, l, T);
      if (!r.ok) throw new Error(r.reason);
      expect(r.granted.chestsToSlots).toEqual(['chaos', 'chaos', 'chaos']);
      expect(r.granted.chestsOpened).toHaveLength(n - 3);
      expect(p.chests.filter((c) => c?.kind === 'chaos')).toHaveLength(3);
      expect(p.coins).toBeGreaterThan(coins0); // opened chests paid out
    }
  });

  it('instant Chaos Chests share 5% Mythic and the fixed 0.5% Reactor Rex rate', async () => {
    const { CHESTS, REACTOR_REX_CHEST_ODDS } = await import('./economy');
    expect(CHESTS.chaos.mythicChance).toBe(0.05);
    expect(REACTOR_REX_CHEST_ODDS.chaos).toBe(0.005);
    expect(CHESTS.chaos.godChance).toBeGreaterThan(0);
  });

  it('100,000 gems', () => {
    const l = [entry('TEST-GEMS-0008', { type: 'gems', amount: 100_000 })];
    const p = newProfile(6);
    const g0 = p.gems;
    expect(redeemCode(p, 'TEST-GEMS-0008', l, T).ok).toBe(true);
    expect(p.gems).toBe(g0 + 100_000);
  });

  it('matching ignores case, spaces and dashes', () => {
    expect(normalizeCode(' test-coin 0001 ')).toBe('TESTCOIN0001');
    for (const typed of ['TEST-COIN-0001', 'test-coin-0001', 'testcoin0001', ' Test Coin 0001 ', 'TEST–COIN–0001']) {
      const p = newProfile(1);
      expect(redeemCode(p, typed, list, T).ok, typed).toBe(true);
    }
  });

  it('each code gives its reward once per player', () => {
    const p = newProfile(1);
    const coins = p.coins, gems = p.gems;
    expect(redeemCode(p, 'TEST-COIN-0001', list, T)).toMatchObject({ ok: true, granted: { coins: 50_000 } });
    expect(p.coins).toBe(coins + 50_000);
    expect(redeemCode(p, 'test coin 0001', list, T)).toMatchObject({ ok: false, why: 'used', reason: 'Already redeemed.' });
    expect(p.coins).toBe(coins + 50_000);
    expect(redeemCode(p, 'TEST-GEMS-0002', list, T)).toMatchObject({ ok: true, granted: { gems: 5_000 } });
    expect(p.gems).toBe(gems + 5_000);
    // survives a save + load
    const back = reload(p);
    expect(redeemCode(back, 'TEST-GEMS-0002', list, T)).toMatchObject({ ok: false, why: 'used' });
  });

  it('chests go into free slots; with no free slot they are opened straight away', () => {
    const p = newProfile(1);
    p.chests = [null, { kind: 'wooden', arena: 0, unlockStart: null, unlockEnd: null }, null, { kind: 'silver', arena: 0, unlockStart: null, unlockEnd: null }];
    const r = redeemCode(p, 'TEST-CHST-0003', list, T);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.granted.chestsToSlots).toEqual(['legendary', 'legendary']);
    expect(r.granted.chestsOpened.map((c) => c.kind)).toEqual(['legendary']);
    expect(r.granted.chestsOpened[0].reward.cards.length).toBeGreaterThan(0);
    expect(p.chests.filter((c) => c?.kind === 'legendary')).toHaveLength(2);
  });

  it('a card code unlocks the card plus the copies', () => {
    const p = newProfile(1);
    const r = redeemCode(p, 'TEST-OCTO-0004', list, T);
    expect(r.ok && r.granted.cards).toEqual([{ card: 'octoOverlord', count: 500, isNew: true }]);
    expect(p.cards.octoOverlord).toEqual({ level: 1, count: 500 });
  });

  it('a card that is not in the game yet is saved, and granted as soon as it is added', () => {
    const p = newProfile(1);
    const r = redeemCode(p, 'TEST-DXTR-0005', list, T);
    expect(r.ok && r.granted.pending).toEqual(['testDexter']);
    expect(claimPendingCards(p)).toEqual([]);
    // still saved after a reload
    const q = reload(p);
    expect(q.pendingCards).toEqual([{ card: 'testDexter', count: 0 }]);
    registerCard({ id: 'testDexter' as CardId, name: 'Test Dexter', cost: 9, kind: 'unit', rarity: 'god', unique: true, icon: '', description: '',
      unit: { hp: 6000, damage: 300, hitSpeed: 1.5, speed: 0.8, range: 1, sight: 7, radius: 1, targets: 'ground' }, modifiers: [] } as unknown as CardDef);
    try {
      expect(claimPendingCards(q)).toEqual(['testDexter']);
      expect(q.cards['testDexter' as CardId]).toEqual({ level: 1, count: 0 });
      expect(q.pendingCards).toBeUndefined();
      expect(claimPendingCards(q)).toEqual([]); // only once
    } finally {
      delete (CARDS as Record<string, unknown>).testDexter;
      CARD_IDS.splice(CARD_IDS.indexOf('testDexter' as CardId), 1);
    }
  });

  it('the mega pack unlocks every card (not test-only ones) plus coins and gems', () => {
    const p = newProfile(1);
    const coins = p.coins;
    registerCard({ id: 'testDevOnly' as CardId, name: 'Dev', cost: 1, kind: 'unit', rarity: 'god', dev: true, icon: '', description: '',
      unit: { hp: 1, damage: 1, hitSpeed: 1, speed: 1, range: 1, sight: 1, radius: 0.5, targets: 'ground' }, modifiers: [] } as unknown as CardDef);
    try {
      expect(redeemCode(p, 'TEST-MEGA-0006', list, T).ok).toBe(true);
      for (const c of CARD_IDS) if (!CARDS[c].dev) expect(p.cards[c], c).toBeTruthy();
      expect(p.cards['testDevOnly' as CardId]).toBeUndefined();
      expect(p.cards.octoOverlord && p.cards.junkGolem).toBeTruthy();
      expect(p.coins).toBe(coins + 100_000);
    } finally {
      delete (CARDS as Record<string, unknown>).testDevOnly;
      CARD_IDS.splice(CARD_IDS.indexOf('testDevOnly' as CardId), 1);
    }
  });

  it('a repeatable all-cards code gives only missing cards (no coins or gems), again and again', () => {
    const l: SecretCode[] = [{ ...entry('TEST-ALLC-0009', { type: 'allCards' }), repeatable: true }];
    const p = newProfile(3);
    const coins = p.coins, gems = p.gems;
    const had = Object.keys(p.cards).length;
    const levelBefore = { ...p.cards.streetBrawler! };
    const r = redeemCode(p, 'test allc 0009', l, T);
    if (!r.ok) throw new Error(r.reason);
    for (const c of CARD_IDS) if (!CARDS[c].dev) expect(p.cards[c], c).toBeTruthy();
    expect(r.granted.cards.length).toBe(Object.keys(p.cards).length - had); // only the missing ones
    expect(r.granted.cards.every((c) => c.isNew)).toBe(true);
    expect(p.cards.streetBrawler).toEqual(levelBefore); // owned cards untouched
    expect(p.coins).toBe(coins);
    expect(p.gems).toBe(gems);
    expect(p.codes ?? []).not.toContain(l[0].hash); // not used up
    // nothing left to give: a friendly message, not "Already redeemed", and no wrong-try penalty
    expect(redeemCode(p, 'TEST-ALLC-0009', l, T)).toMatchObject({ ok: false, why: 'nothing-new', reason: 'You already have every card' });
    expect(p.codeFails ?? []).toHaveLength(0);
    // a new card arrives in an update: the same code gives just that card (also after a reload)
    registerCard({ id: 'testNewCard' as CardId, name: 'New', cost: 1, kind: 'unit', rarity: 'common', icon: '', description: '',
      unit: { hp: 1, damage: 1, hitSpeed: 1, speed: 1, range: 1, sight: 1, radius: 0.5, targets: 'ground' }, modifiers: [] } as unknown as CardDef);
    try {
      const q = reload(p);
      const again = redeemCode(q, 'TEST-ALLC-0009', l, T);
      if (!again.ok) throw new Error(again.reason);
      expect(again.granted.cards.map((c) => c.card)).toEqual(['testNewCard']);
      expect(redeemCode(q, 'TEST-ALLC-0009', l, T)).toMatchObject({ ok: false, why: 'nothing-new' });
    } finally {
      delete (CARDS as Record<string, unknown>).testNewCard;
      CARD_IDS.splice(CARD_IDS.indexOf('testNewCard' as CardId), 1);
    }
  });

  it('the real table has exactly one repeatable code, and it only gives cards', () => {
    const rep = SECRET_CODES.filter((c) => c.repeatable);
    expect(rep.map((c) => c.reward)).toEqual([{ type: 'allCards' }]);
  });

  it('wrong codes are refused, and only 5 wrong tries a minute are allowed', () => {
    const p = newProfile(1);
    expect(redeemCode(p, '', list, T)).toMatchObject({ ok: false, why: 'empty' });
    for (let i = 0; i < CODE_ATTEMPTS.max; i++) expect(redeemCode(p, `WRONG-${i}`, list, T + i * 1000)).toMatchObject({ ok: false, why: 'invalid', reason: 'Invalid code.' });
    // 6th try within the minute: wait, even for a right code
    const slow = redeemCode(p, 'TEST-COIN-0001', list, T + 10_000);
    expect(slow).toMatchObject({ ok: false, why: 'slow-down' });
    expect(slow.ok === false && slow.retryInMs).toBe(50_000);
    // a minute after the first wrong try, it works again
    expect(redeemCode(p, 'TEST-COIN-0001', list, T + 60_001).ok).toBe(true);
    // the rate limit survives a reload
    const q = newProfile(2);
    for (let i = 0; i < 5; i++) redeemCode(q, `NOPE${i}`, list, T);
    expect(redeemCode(reload(q), 'TEST-COIN-0001', list, T + 1000)).toMatchObject({ why: 'slow-down' });
  });
});
