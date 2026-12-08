import { describe, expect, it } from 'vitest';
import { CARDS, deckProblem, levelMult, registerCard, type CardDef, type CardId } from './balance';
import {
  ACHIEVEMENTS, addXp, applyBattle, ARENAS, arenaIndex, CHEST_CYCLE, CHESTS, chestState, claimAchievement, claimQuest, claimRoad,
  gemsToOpen, grantChest, newProfile, openChest, PLAYER_XP, questProgress, refreshQuests, rollChest, setDeckCard, startUnlock, STARTER_CARDS,
  STARTER_DECK, trophyChange, TROPHY_ROAD, upgradeCard, upgradeCost, rewardArena, type BattleSummary,
} from './economy';
import { shopItems } from './shop';
import { checksum, exportCode, importCode, load, migrateV1, serialize } from './save';
import { Simulation } from './sim';

const H = 3600 * 1000;
const T0 = Date.UTC(2026, 10, 30, 9, 0, 0);
const win: BattleSummary = { result: 'win', crowns: 1, elixir: 30, chaosPicks: 2, deployed: { alienSwarm: 3 } };
const loss: BattleSummary = { result: 'loss', crowns: 0, elixir: 25, chaosPicks: 1, deployed: {} };
const pastTutorial = () => { const p = newProfile(1234); p.tutorial = 'done'; return p; };

describe('card levels', () => {
  it('each level is about +10% HP and damage, exactly 1x at level 1', () => {
    expect(levelMult(1)).toBe(1);
    expect(levelMult(2)).toBe(1.1);
    expect(levelMult(10)).toBeCloseTo(2.358, 3);
  });

  it('the battle uses card levels: a level-5 Brawler has more HP than a level-1 one', () => {
    const deck = STARTER_DECK.slice() as CardId[];
    const hpOf = (level: number) => {
      const sim = new Simulation({ seed: 1, decks: [deck, deck], levels: [{ streetBrawler: level }, {}] });
      sim.setEnergy(0, 10);
      while (!sim.players[0].hand.includes('streetBrawler')) { sim.players[0].hand.push(sim.players[0].queue.shift()!); sim.players[0].hand.shift(); }
      sim.queue({ tick: sim.tick, team: 0, type: 'play', card: 'streetBrawler', x: 9, y: 10 });
      sim.step();
      return sim.entities.find((e) => e.card === 'streetBrawler')!.maxHp;
    };
    expect(hpOf(1)).toBe(CARDS.streetBrawler.unit!.hp);
    expect(hpOf(5)).toBe(Math.round(CARDS.streetBrawler.unit!.hp * levelMult(5)));
  });

  it('tower level = player level scales tower HP and damage', () => {
    const sim = new Simulation({ seed: 1, decks: [STARTER_DECK, STARTER_DECK], towerLevels: [3, 1] });
    const t0 = sim.entities.find((e) => e.kind === 'tower' && e.team === 0 && e.towerType === 'main')!;
    const t1 = sim.entities.find((e) => e.kind === 'tower' && e.team === 1 && e.towerType === 'main')!;
    expect(t0.maxHp).toBe(Math.round(t1.maxHp * levelMult(3)));
  });

  it('battles with levels stay deterministic', () => {
    const run = () => {
      const sim = new Simulation({ seed: 77, decks: [STARTER_DECK, STARTER_DECK], levels: [{ scrapBot: 4, alienSwarm: 2 }, { laserDrone: 3 }], towerLevels: [2, 3] });
      for (let i = 0; i < 200; i++) {
        if (i % 40 === 0) { const c = sim.players[0].hand[0]; sim.queue({ tick: sim.tick, team: 0, type: 'play', card: c, x: 6, y: 12 }); }
        sim.step();
      }
      return JSON.stringify(sim.entities.map((e) => [e.id, Math.round(e.x * 1000), e.hp]));
    };
    expect(run()).toBe(run());
  });
});

describe('upgrade costs', () => {
  it('rarer cards need fewer copies but more coins', () => {
    const c = upgradeCost('scrapBot', 3)!, r = upgradeCost('turret', 3)!, e = upgradeCost('hacker', 3)!, l = upgradeCost('mechTitan', 3)!;
    expect(c.copies).toBeGreaterThan(r.copies);
    expect(r.copies).toBeGreaterThanOrEqual(e.copies);
    expect(e.copies).toBeGreaterThanOrEqual(l.copies);
    expect(c.coins).toBeLessThan(r.coins);
    expect(r.coins).toBeLessThan(e.coins);
    expect(e.coins).toBeLessThan(l.coins);
    expect(upgradeCost('scrapBot', 10)).toBeNull();
  });

  it('upgrading pays copies + coins, raises the level and gives XP', () => {
    const p = pastTutorial();
    p.cards.scrapBot = { level: 1, count: 5 };
    p.coins = 1000;
    const r = upgradeCard(p, 'scrapBot');
    expect(r.ok).toBe(true);
    expect(p.cards.scrapBot).toEqual({ level: 2, count: 3 });
    expect(p.coins).toBe(1000 - upgradeCost('scrapBot', 1)!.coins);
    expect(p.xp).toBe(upgradeCost('scrapBot', 1)!.xp);
    p.cards.scrapBot.count = 50; p.coins = 0;
    expect(upgradeCard(p, 'scrapBot')).toEqual({ ok: false, reason: 'not enough coins' });
  });

  it('player levels up from XP', () => {
    const p = newProfile(1);
    expect(addXp(p, PLAYER_XP[0] + PLAYER_XP[1])).toBe(2);
    expect(p.level).toBe(3);
  });
});

describe('deck rules', () => {
  const mythic: CardDef = {
    id: 'testMythic' as CardId, name: 'Test Mythic', cost: 5, kind: 'unit', rarity: 'mythic', icon: '', description: 'test',
    unit: { hp: 1000, damage: 100, hitSpeed: 1, speed: 1, range: 0.8, sight: 6, radius: 0.5, targets: 'ground' },
    ability: { name: 'Rally', description: 'heal', cost: 2, cooldown: 8, effect: { kind: 'heal', fraction: 0.5 } },
    modifiers: [
      { id: 'testMythic.a', card: 'testMythic' as CardId, rarity: 'rare', name: 'a', description: 'a', effect: { hpMult: 1.1 } },
      { id: 'testMythic.b', card: 'testMythic' as CardId, rarity: 'epic', name: 'b', description: 'b', effect: { hpMult: 1.1 } },
      { id: 'testMythic.c', card: 'testMythic' as CardId, rarity: 'legendary', name: 'c', description: 'c', effect: { hpMult: 1.1 } },
    ],
  };
  registerCard(mythic);
  registerCard({ ...mythic, id: 'testMythic2' as CardId, name: 'Test Mythic 2', modifiers: mythic.modifiers.map((m) => ({ ...m, id: m.id + '2', card: 'testMythic2' as CardId })) as CardDef['modifiers'] });
  registerCard({ ...mythic, id: 'testGod' as CardId, name: 'Test GOD', rarity: 'god', ability: undefined, modifiers: mythic.modifiers.map((m) => ({ ...m, id: m.id + 'g', card: 'testGod' as CardId })) as CardDef['modifiers'] });

  it('max 1 Mythic and 1 GOD per deck', () => {
    const base = STARTER_DECK.slice(0, 6) as string[];
    expect(deckProblem([...base, 'testMythic', 'testGod'])).toBeNull();
    expect(deckProblem([...base, 'testMythic', 'testMythic2'])).toMatch(/Mythic/);
    expect(deckProblem([...base, 'scrapBot', 'testMythic'])).toMatch(/different/);
    const p = pastTutorial();
    p.cards['testMythic' as CardId] = { level: 1, count: 0 };
    p.cards['testMythic2' as CardId] = { level: 1, count: 0 };
    expect(setDeckCard(p, 0, 'testMythic' as CardId)).toBeNull();
    expect(setDeckCard(p, 1, 'testMythic2' as CardId)).toMatch(/Mythic/);
  });

  it('Mythic ability: only while the unit is on the field, costs 2 elixir, then cools down; the bot uses it too', () => {
    const deck = [...STARTER_DECK.slice(0, 7), 'testMythic'] as CardId[];
    const sim = new Simulation({ seed: 3, decks: [deck, deck] });
    const M = 'testMythic' as CardId;
    sim.setEnergy(0, 10);
    expect(sim.canUseAbility(0, M)).toEqual({ ok: false, reason: 'not on the field' });
    const p = sim.players[0];
    while (!p.hand.includes(M)) { p.hand.push(p.queue.shift()!); p.queue.push(p.hand.shift()!); }
    sim.queue({ tick: sim.tick, team: 0, type: 'play', card: M, x: 9, y: 10 });
    sim.step();
    const u = sim.entities.find((e) => e.card === M)!;
    u.hp = 100;
    const before = sim.energyOf(0);
    expect(sim.canUseAbility(0, M).ok).toBe(true);
    sim.queue({ tick: sim.tick, team: 0, type: 'ability', card: M });
    sim.step();
    expect(u.hp).toBe(100 + 500);
    expect(sim.energyOf(0)).toBeLessThan(before - 1.9 + 0.1);
    expect(sim.canUseAbility(0, M)).toEqual({ ok: false, reason: 'cooling down' });
    for (let i = 0; i < 8 * 20; i++) sim.step();
    sim.setEnergy(0, 10);
    expect(sim.canUseAbility(0, M).ok).toBe(true);
    // ordinary cards have no ability button
    expect(sim.canUseAbility(0, 'scrapBot').ok).toBe(false);
  });
});

describe('chests', () => {
  it('the cycle is mostly Wooden, with Silver, Gold, 2 Legendary and 1 Chaos per 120', () => {
    const n = (k: string) => CHEST_CYCLE.filter((c) => c === k).length;
    expect(CHEST_CYCLE.length).toBe(120);
    expect(n('chaos')).toBe(1);
    expect(n('legendary')).toBe(2);
    expect(n('wooden')).toBeGreaterThan(n('silver'));
    expect(n('silver')).toBeGreaterThan(n('gold'));
  });

  it('wins fill free slots from the cycle; a full set of slots gives nothing', () => {
    const p = pastTutorial();
    const kinds = [] as string[];
    for (let i = 0; i < 5; i++) { const r = applyBattle(p, win, T0); kinds.push(String(r.chest)); if (i === 4) expect(r.slotsFull).toBe(true); }
    expect(kinds.slice(0, 4)).toEqual(CHEST_CYCLE.slice(0, 4));
    expect(kinds[4]).toBe('null');
    expect(applyBattle(p, loss, T0).chest).toBeNull();
  });

  it('timers use real time: only one unlocks at a time, keeps running while closed, gems finish it', () => {
    const p = pastTutorial();
    const M = 60_000;
    p.chests = [{ kind: 'wooden', arena: 0, unlockStart: null, unlockEnd: null }, { kind: 'gold', arena: 0, unlockStart: null, unlockEnd: null }, null, null];
    expect(startUnlock(p, 0, T0)).toBeNull();
    expect(startUnlock(p, 1, T0 + M)).toBe('another chest is unlocking');
    expect(chestState(p.chests[0]!, T0 + 2 * M)).toBe('unlocking');
    expect(gemsToOpen(p.chests[0]!, T0 + 2 * M)).toBe(1); // 3 min left = 1 gem
    expect(gemsToOpen(p.chests[1]!, T0)).toBe(20); // 1 h locked
    // the game was closed for 5 minutes
    expect(chestState(p.chests[0]!, T0 + 5 * M)).toBe('ready');
    expect(openChest(p, 1, T0, false)).toEqual({ ok: false, reason: 'still locked' });
    p.gems = 100;
    const r = openChest(p, 1, T0, true);
    expect(r.ok && r.gemsSpent).toBe(20);
    expect(startUnlock(p, 0, T0)).toBe('already unlocking');
  });

  it('chest times: wooden 5 min, silver 30 min, gold 1 h, legendary 3 h, chaos 4 h; full skips cost 2 / 10 / 20 / 60 / 80 gems', () => {
    expect(Object.fromEntries(Object.entries(CHESTS).map(([k, d]) => [k, d.minutes]))).toEqual({ wooden: 5, silver: 30, gold: 60, legendary: 180, chaos: 240 });
    const locked = (kind: keyof typeof CHESTS) => gemsToOpen({ kind, arena: 0, unlockStart: null, unlockEnd: null }, T0);
    expect(['wooden', 'silver', 'gold', 'legendary', 'chaos'].map((k) => locked(k as keyof typeof CHESTS))).toEqual([2, 10, 20, 60, 80]);
  });

  it('a chest already unlocking in an old save gets the new, shorter time', () => {
    const p = pastTutorial();
    p.chests = [{ kind: 'legendary', arena: 0, unlockStart: T0, unlockEnd: T0 + 24 * H }, { kind: 'silver', arena: 0, unlockStart: null, unlockEnd: null }, null, null];
    const r = load(serialize(p), null, 1);
    expect(r.profile.chests[0]).toMatchObject({ unlockStart: T0, unlockEnd: T0 + 3 * H });
    expect(r.profile.chests[1]).toMatchObject({ unlockEnd: null });
  });

  it('rewards scale with the arena, and any card can drop in any arena', () => {
    const a0 = rollChest('silver', 0, 42), a3 = rollChest('silver', 3, 42);
    const total = (r: typeof a0) => r.cards.reduce((s, c) => s + c.count, 0);
    expect(total(a3)).toBeGreaterThan(total(a0));
    expect(a3.coins).toBeGreaterThan(a0.coins);
    const seen = new Set<string>();
    for (let s = 0; s < 200; s++) for (const st of rollChest('gold', 0, s).cards) seen.add(st.card);
    expect([...seen].some((c) => !ARENAS[0].cards.includes(c as CardId))).toBe(true);
    const lab = new Set(ARENAS.find(a=>a.id==='lab')!.cards);
    expect([...seen].some((c) => lab.has(c as CardId))).toBe(true);
    // Legendary chests always contain a legendary card once one is unlocked
    expect(rollChest('legendary', 4, 7).cards.some((c) => c.rarity === 'legendary')).toBe(true);
    expect(rollChest('silver', 1, 9)).toEqual(rollChest('silver', 1, 9)); // seeded
  });

  it('GOD cards only ever come from Chaos Chests, at a tiny chance', () => {
    let gods = 0;
    for (let s = 0; s < 4000; s++) if (rollChest('chaos', 2, s).cards.some((c) => c.rarity === 'god')) gods++;
    expect(gods).toBeGreaterThan(0);
    expect(gods / 4000).toBeLessThan(0.02);
    for (const k of ['wooden', 'silver', 'gold', 'legendary'] as const) {
      expect(CHESTS[k].godChance).toBe(0);
      for (let s = 0; s < 300; s++) expect(rollChest(k, 4, s).cards.some((c) => c.rarity === 'god')).toBe(false);
    }
  });
});

describe('trophies & road', () => {
  it('+30 a win, -20 a loss, never below the current arena start', () => {
    expect(trophyChange(100, 'win')).toBe(30);
    expect(trophyChange(100, 'loss')).toBe(-20);
    expect(trophyChange(410, 'loss')).toBe(-10); // Neon Rooftop starts at 400
    expect(trophyChange(400, 'loss')).toBe(0);
    expect(trophyChange(5, 'loss')).toBe(-5);
    expect(arenaIndex(999)).toBe(1);
    expect(arenaIndex(3500)).toBe(4);
  });

  it('road rewards are claimed once, after reaching them', () => {
    const p = pastTutorial();
    expect(claimRoad(p, 0, T0)).toBeNull();
    p.bestTrophies = TROPHY_ROAD[0].trophies;
    const coins = p.coins;
    expect(claimRoad(p, 0, T0)).toEqual(TROPHY_ROAD[0].reward);
    expect(p.coins).toBeGreaterThan(coins);
    expect(claimRoad(p, 0, T0)).toBeNull();
  });
});

describe('quests & achievements', () => {
  it('3 daily quests that reset at midnight and count only today', () => {
    const p = pastTutorial();
    p.stats.wins = 10;
    refreshQuests(p, T0);
    expect(p.quests.list).toHaveLength(3);
    expect(p.quests.list[0].id.startsWith('win')).toBe(true);
    const q = p.quests.list[0];
    expect(questProgress(p, q)).toBe(0);
    applyBattle(p, win, T0); applyBattle(p, win, T0);
    expect(questProgress(p, q)).toBe(2);
    if (q.id === 'win2') { expect(claimQuest(p, q.id)).not.toBeNull(); expect(claimQuest(p, q.id)).toBeNull(); }
    const day = p.quests.day;
    refreshQuests(p, T0 + 24 * H);
    expect(p.quests.day).toBe(day + 1);
    expect(p.quests.list.every((x) => !x.claimed)).toBe(true);
  });

  it('achievements pay gems once', () => {
    const p = pastTutorial();
    applyBattle(p, win, T0);
    const gems = p.gems;
    expect(claimAchievement(p, 'firstWin')).toBe(ACHIEVEMENTS[0].gems);
    expect(p.gems).toBe(gems + ACHIEVEMENTS[0].gems);
    expect(claimAchievement(p, 'firstWin')).toBeNull();
    expect(claimAchievement(p, 'wins10')).toBeNull();
  });
});

describe('tutorial', () => {
  it('first battle -> instant chest with the 2 missing deck cards -> first upgrade -> done', () => {
    const p = newProfile(5);
    expect(Object.keys(p.cards).sort()).toEqual(STARTER_CARDS.slice().sort());
    const r = applyBattle(p, loss, T0); // even a loss gives the tutorial chest
    expect(r.chest).toBe('wooden');
    expect(p.tutorial).toBe('chest');
    const o = openChest(p, 0, T0);
    expect(o.ok).toBe(true);
    expect(p.cards.freezePulse).toBeTruthy();
    expect(p.cards.raptorRider).toBeTruthy();
    expect(p.tutorial).toBe('upgrade');
    p.cards.scrapBot!.count = 2; p.coins = 100;
    expect(upgradeCard(p, 'scrapBot').ok).toBe(true);
    expect(p.tutorial).toBe('done');
  });
});

describe('saving', () => {
  it('save -> load round trip, checksum catches edits', () => {
    const p = pastTutorial();
    applyBattle(p, win, T0);
    grantChest(p, 'gold', 0);
    const stored = serialize(p);
    const back = load(stored, null, 9);
    expect(back.status).toBe('loaded');
    expect(back.profile).toEqual(p);
    const hacked = stored.replace(`\\"gems\\":${p.gems}`, '\\"gems\\":99999');
    expect(hacked).not.toBe(stored);
    expect(load(hacked, null, 9).status).toBe('tampered');
    expect(load('not json', null, 9).status).toBe('corrupt');
  });

  it('migrates the old v1 save (trophies, coins, deck kept; tutorial skipped)', () => {
    const v1 = { deck: ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'], trophies: 420, coins: 777, gems: 33, name: 'Ana' };
    const r = load(null, v1, 3);
    expect(r.status).toBe('migrated');
    expect(r.profile.trophies).toBe(420);
    expect(r.profile.coins).toBe(777);
    expect(r.profile.deck).toEqual(v1.deck);
    expect(r.profile.cards.mechTitan).toBeTruthy(); // was in their deck
    expect(r.profile.cards.hacker).toBeTruthy(); // Neon Rooftop card at 420
    expect(r.profile.tutorial).toBe('done');
    expect(migrateV1({}, 1).deck).toEqual(STARTER_DECK);
    expect(load(null, null, 1).status).toBe('new');
  });

  it('save codes move progress and reject edited codes', () => {
    const p = pastTutorial();
    p.coins = 4321; p.trophies = 777; p.bestTrophies = 777; p.cards.hacker = { level: 3, count: 4 };
    const code = exportCode(p);
    expect(code.startsWith('CC2-')).toBe(true);
    const r = importCode(code, 1);
    expect(r.ok && r.profile).toEqual(p);
    const parts = code.split('-');
    const evil = `${parts[0]}-${parts[1].slice(0, -2)}xx-${parts[2]}`;
    expect(importCode(evil, 1).ok).toBe(false);
    expect(importCode('hello', 1).ok).toBe(false);
    expect(checksum('a')).not.toBe(checksum('b'));
  });

  it('the save code carries the online identity (id + secret key + tag) to the new device', () => {
    const p = pastTutorial();
    p.name = 'Milo';
    p.account = { id: 'a'.repeat(32), key: 'b'.repeat(64), tag: '4821', nextRename: 123, asked: true };
    const r = importCode(exportCode(p), 1);
    expect(r.ok && r.profile.account).toEqual(p.account);
    expect(r.ok && r.profile.name).toBe('Milo');
    // a broken identity is dropped rather than half-kept
    const bad = pastTutorial();
    bad.account = { id: 'nope', key: 'b'.repeat(64) };
    const r2 = importCode(exportCode(bad), 1);
    expect(r2.ok && r2.profile.account).toBeUndefined();
  });
});

describe('chest growth above Lab (owner decision 2026-12-07)', () => {
  const avg = (kind: keyof typeof CHESTS, arena: number) => {
    let cards = 0, coins = 0;
    for (let s = 1; s <= 300; s++) { const r = rollChest(kind, arena, s * 7919); cards += r.cards.reduce((a, c) => a + c.count, 0); coins += r.coins; }
    return { cards: cards / 300, coins: coins / 300 };
  };
  it('arenas 1-5 keep their full steps; each arena above Lab adds a quarter step', () => {
    expect([0, 1, 2, 3, 4].map(rewardArena)).toEqual([0, 1, 2, 3, 4]);
    expect(rewardArena(5)).toBeCloseTo(4.25);
    expect(rewardArena(9)).toBeCloseTo(5.25);
  });
  it('an arena-10 Gold chest gives far less than the old 132 cards / 6.4x coins', () => {
    const a1 = avg('gold', 0), lab = avg('gold', 4), top = avg('gold', 9);
    expect(lab.cards).toBe(72); // unchanged for live players
    expect(top.cards).toBeGreaterThan(lab.cards);
    expect(top.cards).toBeLessThanOrEqual(90);
    expect(top.coins / a1.coins).toBeLessThan(4.3);
    expect(top.coins / lab.coins).toBeLessThan(1.25);
  });
  it('every chest type grows gently above Lab and never shrinks', () => {
    for (const kind of Object.keys(CHESTS) as Array<keyof typeof CHESTS>) {
      const lab = avg(kind, 4), top = avg(kind, 9);
      expect(top.cards).toBeGreaterThanOrEqual(lab.cards);
      expect(top.cards / lab.cards).toBeLessThan(1.3);
      expect(top.coins / lab.coins).toBeLessThan(1.3);
      for (let a = 5; a <= 9; a++) expect(avg(kind, a).cards).toBeGreaterThanOrEqual(avg(kind, a - 1).cards);
    }
  });
  it('the shop gift and card-deal prices follow the same gentle curve', () => {
    const shopAt = (trophies: number) => { const p = newProfile(42); p.trophies = trophies; return shopItems(p, Date.UTC(2026, 11, 10)); };
    const gift = (t: number) => { const g = shopAt(t).find((i) => i.kind === 'gift'); return g && g.kind === 'gift' && 'coins' in g.reward ? g.reward.coins : 0; };
    expect(gift(ARENAS[4].trophies)).toBe(Math.round(60 * 3));
    expect(gift(ARENAS[9].trophies)).toBe(Math.round(60 * (1 + 5.25 * 0.5)));
  });
});
