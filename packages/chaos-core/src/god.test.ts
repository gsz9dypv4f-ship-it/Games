import { describe, expect, it } from 'vitest';
import { CARDS, registerCard, type CardDef, type CardId } from './balance';
import { claimPendingCards, hashCode, redeemCode, type SecretCode } from './codes';
import { claimLogin, LOGIN_CALENDAR, loginStatus, newProfile, STARTER_DECK } from './economy';
import { sha256 } from './sha256';
import { Simulation } from './sim';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 1, 10);

describe('sha256', () => {
  it('matches the standard test vectors', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('a'.repeat(1000))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  });
});

describe('secret codes', () => {
  const god: CardDef = {
    id: 'testGod2' as CardId, name: 'Test God', cost: 9, kind: 'unit', rarity: 'god', icon: '', description: 'test', unique: true, render: 'realistic',
    unit: { hp: 9000, damage: 400, hitSpeed: 1.5, speed: 0.8, range: 1, sight: 7, radius: 1, targets: 'ground' },
    modifiers: ['a', 'b', 'c'].map((k, i) => ({ id: `testGod2.${k}`, card: 'testGod2' as CardId, rarity: (['common', 'rare', 'epic'] as const)[i], name: k, description: k, effect: { hpMult: 1.1 } })) as CardDef['modifiers'],
  };
  const list: SecretCode[] = [{ hash: hashCode('Hello World'), reward: { type: 'card', card: 'testGod2' } }, { hash: hashCode('gems please'), reward: { type: 'gems', amount: 50 } }];

  it('only hashes are stored; codes match ignoring case and spaces, once per player', () => {
    const p = newProfile(1);
    expect(redeemCode(p, 'nope', list).ok).toBe(false);
    const r = redeemCode(p, ' GEMS  please ', list);
    expect(r.ok && r.granted.gems).toBe(50);
    expect(redeemCode(p, 'gemsplease', list)).toMatchObject({ ok: false, why: 'used' });
  });

  it('a GOD card code saves the unlock until the card exists, then grants it', () => {
    const p = newProfile(1);
    const r = redeemCode(p, 'hello world', list);
    expect(r.ok && r.granted.pending).toEqual(['testGod2']);
    expect(p.cards['testGod2' as CardId]).toBeUndefined();
    expect(claimPendingCards(p)).toEqual([]);
    registerCard(god);
    expect(claimPendingCards(p)).toEqual(['testGod2']);
    expect(p.cards['testGod2' as CardId]).toEqual({ level: 1, count: 0 });
    expect(p.pendingCards).toBeUndefined();
  });

  it('GOD cards are unique: only one of yours on the field at a time', () => {
    if (!CARDS['testGod2' as CardId]) registerCard(god);
    const deck = [...STARTER_DECK.slice(0, 7), 'testGod2'] as CardId[];
    const sim = new Simulation({ seed: 2, decks: [deck, deck] });
    const pl = sim.players[0];
    sim.setEnergy(0, 10);
    while (!pl.hand.includes('testGod2' as CardId)) { pl.hand.push(pl.queue.shift()!); pl.queue.push(pl.hand.shift()!); }
    sim.queue({ tick: sim.tick, team: 0, type: 'play', card: 'testGod2' as CardId, x: 10, y: 8 });
    sim.step();
    expect(sim.entities.filter((e) => e.card === ('testGod2' as CardId)).length).toBe(1);
    // force it back into the hand: still can't play a second one
    if (!pl.hand.includes('testGod2' as CardId)) pl.hand[0] = 'testGod2' as CardId;
    sim.setEnergy(0, 10);
    expect(sim.canPlay(0, 'testGod2' as CardId, 10, 8)).toEqual({ ok: false, reason: 'already on the field' });
  });
});

describe('daily login reward', () => {
  it('7-day calendar, once a day, streak resets after a missed day', () => {
    const p = newProfile(3);
    const coins = p.coins;
    expect(loginStatus(p, T0).claimable).toBe(true);
    expect(claimLogin(p, T0)!.reward).toEqual(LOGIN_CALENDAR[0]);
    expect(p.coins).toBe(coins + 50);
    expect(claimLogin(p, T0 + 1000)).toBeNull();
    expect(claimLogin(p, T0 + DAY)!.reward).toEqual(LOGIN_CALENDAR[1]);
    expect(claimLogin(p, T0 + 2 * DAY)!.reward).toEqual(LOGIN_CALENDAR[2]);
    // missed a day -> back to day 1
    expect(claimLogin(p, T0 + 4 * DAY)!.reward).toEqual(LOGIN_CALENDAR[0]);
    // day 7 gives a chest, then it wraps around
    for (let d = 5; d <= 10; d++) claimLogin(p, T0 + d * DAY);
    expect(p.login!.streak).toBe(7);
    expect(claimLogin(p, T0 + 11 * DAY)!.reward).toEqual(LOGIN_CALENDAR[0]);
  });
});
